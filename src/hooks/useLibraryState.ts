import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  collection as fsCollection,
  doc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  clearSharedQuotaSnapshot,
  DAILY_WRITE_LIMIT,
  db,
  getSharedQuotaSnapshot,
  getUtcDayInt,
  handleFirestoreError,
  isQuotaOrPermissionError,
  isValidFirestoreId,
  OperationType,
  sanitizeActivityForFirestore,
  sanitizeAvatarUrl,
  sanitizeCollectionEntryForFirestore,
  sanitizeProfileForFirestore,
  sanitizeUsername,
  setSharedQuotaSnapshot,
} from '../firebase';
import { clearCommentsCache } from './useComments';
import {
  checkIsCatalogAdmin,
  clearCatalogAdminCache,
  deleteCloudCatalogSeries,
  deleteCloudCatalogVolume,
  fetchCloudCatalogOverlays,
  mergeHybridCatalog,
  saveCloudCatalogSeries,
  saveCloudCatalogVolume,
  type CloudCatalogSeriesRecord,
  type CloudCatalogVolumeRecord,
} from '../services/catalogAdmin';
import type {
  ActivityItem,
  ActivityType,
  AuthorRecord,
  CollectionEntry,
  MangaVolume,
  PublisherRecord,
  SeriesRecord,
  ToastItem,
  UserProfile,
} from '../types';
import { formatVolumeFullTitle, parseVolumeNumber, pluralRu, withBaseUrl } from '../utils/manga';

const STORAGE_THEME_KEY = 'ramen_ui_theme_v1';
const LEGACY_LOCAL_KEYS = [
  'ramen_ui_collection_v1',
  'ramen_ui_activities_v1',
  'ramen_ui_profile_v1',
  'ramen_ui_seeded_v1',
];

// Anti-spam & quota tuning constants (synchronized with firestore.rules)
const WRITE_DEBOUNCE_MS = 1600;
const MIN_COMMIT_GAP_MS = 1150;
const PROFILE_SAVE_COOLDOWN_MS = 3200;
const BATCH_SERIES_COOLDOWN_MS = 2500;
const MAX_OPS_PER_BATCH = 380;

interface QuotaState {
  quotaDay: number;
  quotaCount: number;
  lastWriteAtMs: number;
  updatedAtMs: number;
}

interface PendingActivityRecord {
  item: ActivityItem;
  volumeId?: string;
}

function buildFallbackOnlineProfile(user: User): UserProfile {
  const safeDisplayName = (user.displayName || '').trim();
  return {
    displayName: (safeDisplayName || 'Коллекционер').slice(0, 80),
    username: sanitizeUsername(safeDisplayName, user.uid),
    avatarUrl: sanitizeAvatarUrl(user.photoURL || ''),
    favoriteGenre: '',
    bio: '',
  };
}

function isCollectionEntryEmpty(entry: CollectionEntry | undefined): boolean {
  return !entry || (!entry.owned && !entry.read && !entry.wishlist && !entry.rating);
}

function normalizeEntryForDiff(entry: CollectionEntry | undefined) {
  if (isCollectionEntryEmpty(entry) || !entry) return null;
  return {
    owned: Boolean(entry.owned),
    read: Boolean(entry.read),
    wishlist: Boolean(entry.wishlist),
    rating: entry.rating && entry.rating > 0 ? Math.round(entry.rating) : 0,
    readAt: entry.readAt && entry.readAt > 0 ? Math.round(entry.readAt) : 0,
    ownedAt: entry.ownedAt && entry.ownedAt > 0 ? Math.round(entry.ownedAt) : 0,
  };
}

function areEntriesEqual(
  a: CollectionEntry | undefined,
  b: CollectionEntry | undefined
): boolean {
  const na = normalizeEntryForDiff(a);
  const nb = normalizeEntryForDiff(b);
  if (na === null && nb === null) return true;
  if (na === null || nb === null) return false;
  return (
    na.owned === nb.owned &&
    na.read === nb.read &&
    na.wishlist === nb.wishlist &&
    na.rating === nb.rating &&
    na.readAt === nb.readAt &&
    na.ownedAt === nb.ownedAt
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

interface UseLibraryStateOptions {
  authUser: User | null;
  authReady: boolean;
  isCloudVerified: boolean;
  onRequireAuth?: () => void;
}

export function useLibraryState({
  authUser,
  authReady,
  isCloudVerified,
  onRequireAuth,
}: UseLibraryStateOptions) {
  const [baseVolumes, setBaseVolumes] = useState<MangaVolume[]>([]);
  const [authors, setAuthors] = useState<AuthorRecord[]>([]);
  const [publishers, setPublishers] = useState<PublisherRecord[]>([]);
  const [baseSeriesDb, setBaseSeriesDb] = useState<SeriesRecord[]>([]);
  const [cloudVolumes, setCloudVolumes] = useState<CloudCatalogVolumeRecord[]>([]);
  const [cloudSeries, setCloudSeries] = useState<CloudCatalogSeriesRecord[]>([]);
  const [isAdmin, setIsAdmin] = useState<boolean>(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [cloudSyncing, setCloudSyncing] = useState(false);

  const { volumes, seriesDb } = useMemo(
    () => mergeHybridCatalog(baseVolumes, baseSeriesDb, cloudVolumes, cloudSeries),
    [baseVolumes, baseSeriesDb, cloudVolumes, cloudSeries]
  );

  const baseVolumeIds = useMemo(
    () => new Set(baseVolumes.map((v) => v.id)),
    [baseVolumes]
  );

  const [collection, setCollection] = useState<Record<string, CollectionEntry>>({});
  const [activities, setActivities] = useState<ActivityItem[]>([]);
  const [profile, setProfileState] = useState<UserProfile | null>(null);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    const saved = localStorage.getItem(STORAGE_THEME_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  });
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const cloudUid = authReady && isCloudVerified && authUser ? authUser.uid : null;
  const cloudUidRef = useRef<string | null>(cloudUid);
  cloudUidRef.current = cloudUid;

  // Authoritative cloud state snapshots (used for net-zero diffing & safe rollback)
  const cloudCollectionMapRef = useRef<Record<string, CollectionEntry>>({});
  const cloudCollectionDocIdsRef = useRef<Set<string>>(new Set());
  const cloudActivitiesRef = useRef<ActivityItem[]>([]);
  const cloudActivityDocIdsRef = useRef<Set<string>>(new Set());
  const cloudReadyRef = useRef<boolean>(false);

  // Quota & rate-limit tracking synced with /users/{uid}
  const quotaStateRef = useRef<QuotaState>({
    quotaDay: 0,
    quotaCount: 0,
    lastWriteAtMs: 0,
    updatedAtMs: 0,
  });
  const lastLocalCommitAtRef = useRef<number>(0);
  const lastProfileSaveAtRef = useRef<number>(0);
  const lastBatchSeriesAtRef = useRef<Record<string, number>>({});

  // Level 1 debounced batch queues
  const pendingCollectionRef = useRef<Map<string, CollectionEntry | undefined>>(new Map());
  const pendingActivityAddsRef = useRef<Map<string, PendingActivityRecord>>(new Map());
  const pendingActivityDeletesRef = useRef<Set<string>>(new Set());
  const flushTimerRef = useRef<number | null>(null);
  const isFlushingRef = useRef<boolean>(false);
  const needsReflushRef = useRef<boolean>(false);

  const collectionRef = useRef<Record<string, CollectionEntry>>(collection);
  useEffect(() => {
    collectionRef.current = collection;
  }, [collection]);
  const activitiesRef = useRef<ActivityItem[]>(activities);
  useEffect(() => {
    activitiesRef.current = activities;
  }, [activities]);

  // Clear legacy local-only profile/collection keys once so no stale local profile remains
  useEffect(() => {
    try {
      for (const key of LEGACY_LOCAL_KEYS) {
        localStorage.removeItem(key);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  // Apply theme class cleanly to <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem(STORAGE_THEME_KEY, theme);
    } catch {
      // ignore storage error
    }
  }, [theme]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback(
    (message: string, options?: { tone?: ToastItem['tone']; undo?: () => void }) => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev.slice(-2), { id, message, tone: options?.tone, undo: options?.undo }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4200);
    },
    []
  );

  const getEffectiveDailyCount = useCallback((today: number = getUtcDayInt()): number => {
    const uid = cloudUidRef.current;
    const shared = uid ? getSharedQuotaSnapshot(uid) : null;
    const sharedCount = shared && shared.quotaDay === today ? shared.quotaCount : 0;
    const localCount = quotaStateRef.current.quotaDay === today ? quotaStateRef.current.quotaCount : 0;
    return Math.max(sharedCount, localCount);
  }, []);

  // Compose displayed collection by overlaying pending local mutations on top of authoritative cloud snapshot
  const syncDisplayedCollection = useCallback(() => {
    const merged: Record<string, CollectionEntry> = { ...cloudCollectionMapRef.current };
    pendingCollectionRef.current.forEach((entry, volId) => {
      if (isCollectionEntryEmpty(entry) || !entry) {
        delete merged[volId];
      } else {
        merged[volId] = entry;
      }
    });
    setCollection(merged);
  }, []);

  const syncDisplayedActivities = useCallback(() => {
    const byId = new Map<string, ActivityItem>();
    for (const item of cloudActivitiesRef.current) {
      if (!pendingActivityDeletesRef.current.has(item.id)) {
        byId.set(item.id, item);
      }
    }
    pendingActivityAddsRef.current.forEach(({ item }) => {
      if (!pendingActivityDeletesRef.current.has(item.id)) {
        byId.set(item.id, item);
      }
    });
    const merged = Array.from(byId.values())
      .sort((a, b) => b.createdAtMs - a.createdAtMs)
      .slice(0, 120);
    setActivities(merged);
  }, []);

  const clearPendingQueues = useCallback(() => {
    if (flushTimerRef.current !== null) {
      window.clearTimeout(flushTimerRef.current);
      flushTimerRef.current = null;
    }
    pendingCollectionRef.current.clear();
    pendingActivityAddsRef.current.clear();
    pendingActivityDeletesRef.current.clear();
    needsReflushRef.current = false;
  }, []);

  // --- Level 1 + Level 2 Debounced Atomic Batch Flusher ---

  const flushPendingWritesRef = useRef<(forceImmediate?: boolean) => Promise<void>>(async () => {});

  const scheduleFlush = useCallback((delayMs: number = WRITE_DEBOUNCE_MS) => {
    if (flushTimerRef.current !== null) {
      window.clearTimeout(flushTimerRef.current);
    }
    flushTimerRef.current = window.setTimeout(() => {
      flushTimerRef.current = null;
      void flushPendingWritesRef.current(false);
    }, Math.max(0, delayMs));
  }, []);

  const flushPendingWrites = useCallback(
    async (forceImmediate = false) => {
      const uid = cloudUidRef.current;
      if (!uid || !cloudReadyRef.current) return;

      if (isFlushingRef.current) {
        needsReflushRef.current = true;
        return;
      }

      const hasPending =
        pendingCollectionRef.current.size > 0 ||
        pendingActivityAddsRef.current.size > 0 ||
        pendingActivityDeletesRef.current.size > 0;
      if (!hasPending) return;

      // Respect server-enforced 1s cooldown between write commits (including comment commits)
      const sharedSnap = getSharedQuotaSnapshot(uid);
      const lastWriteMs = Math.max(
        quotaStateRef.current.lastWriteAtMs,
        sharedSnap.lastWriteAtMs,
        lastLocalCommitAtRef.current
      );
      const elapsed = Date.now() - lastWriteMs;
      if (!forceImmediate && lastWriteMs > 0 && elapsed < MIN_COMMIT_GAP_MS) {
        scheduleFlush(MIN_COMMIT_GAP_MS - elapsed + 40);
        return;
      }

      isFlushingRef.current = true;
      needsReflushRef.current = false;

      // Snapshot & drain current queues so new edits arriving mid-commit are preserved for the next flush
      const colBatchEntries = Array.from(pendingCollectionRef.current.entries());
      pendingCollectionRef.current.clear();

      const actAddEntries = Array.from(pendingActivityAddsRef.current.entries());
      pendingActivityAddsRef.current.clear();

      const actDeleteIds = Array.from(pendingActivityDeletesRef.current);
      pendingActivityDeletesRef.current.clear();

      try {
        // Net-zero diffing against authoritative cloud snapshot
        const colDiffs: Array<{ volId: string; entry: CollectionEntry | undefined }> = [];
        const changedVolIds = new Set<string>();

        for (const [volId, nextEntry] of colBatchEntries) {
          if (!isValidFirestoreId(volId)) continue;
          const cloudEntry = cloudCollectionMapRef.current[volId];
          if (areEntriesEqual(nextEntry, cloudEntry)) {
            // Net-zero toggle (e.g. add -> remove before debounce): 0 Firestore writes
            continue;
          }
          colDiffs.push({
            volId,
            entry: isCollectionEntryEmpty(nextEntry) ? undefined : nextEntry,
          });
          changedVolIds.add(volId);
        }

        // Drop single-volume activities whose volume ended up with zero net change
        const validActAdds: ActivityItem[] = [];
        for (const [key, rec] of actAddEntries) {
          if (!isValidFirestoreId(rec.item.id) || !isValidFirestoreId(rec.item.volumeId)) continue;
          if (key.startsWith('vol:') && rec.volumeId && !changedVolIds.has(rec.volumeId)) {
            continue;
          }
          validActAdds.push(rec.item);
        }

        const validActDeletes = actDeleteIds.filter(
          (id) => isValidFirestoreId(id) && cloudActivityDocIdsRef.current.has(id)
        );

        const totalOps = colDiffs.length + validActAdds.length + validActDeletes.length;
        if (totalOps === 0) {
          // Everything cancelled out cleanly -> resync optimistic activities and skip Firestore completely
          syncDisplayedCollection();
          syncDisplayedActivities();
          return;
        }

        // Check daily 300-write quota BEFORE committing
        const today = getUtcDayInt();
        const usedToday = getEffectiveDailyCount(today);
        const remaining = DAILY_WRITE_LIMIT - usedToday;

        if (remaining <= 0 || totalOps > remaining) {
          syncDisplayedCollection();
          syncDisplayedActivities();
          if (remaining <= 0) {
            pushToast(
              `Достигнут дневной лимит сохранений (${DAILY_WRITE_LIMIT} в сутки). Попробуйте завтра.`,
              { tone: 'neutral' }
            );
          } else {
            pushToast(
              `Превышен дневной лимит сохранений: осталось ${remaining} из ${DAILY_WRITE_LIMIT} на сегодня.`,
              { tone: 'neutral' }
            );
          }
          return;
        }

        // Flatten all subcollection operations into safe chunks (<= MAX_OPS_PER_BATCH)
        type SubOp =
          | { kind: 'col'; volId: string; entry: CollectionEntry | undefined }
          | { kind: 'act_add'; item: ActivityItem }
          | { kind: 'act_del'; id: string };

        const allOps: SubOp[] = [
          ...colDiffs.map((d) => ({ kind: 'col' as const, volId: d.volId, entry: d.entry })),
          ...validActAdds.map((item) => ({ kind: 'act_add' as const, item })),
          ...validActDeletes.map((id) => ({ kind: 'act_del' as const, id })),
        ];

        let runningCount = usedToday;
        const userRef = doc(db, 'users', uid);

        for (let i = 0; i < allOps.length; i += MAX_OPS_PER_BATCH) {
          if (cloudUidRef.current !== uid) return;
          if (i > 0) {
            // Respect server 1s cooldown between consecutive batch chunks
            await sleep(MIN_COMMIT_GAP_MS);
          }

          const slice = allOps.slice(i, i + MAX_OPS_PER_BATCH);
          const batch = writeBatch(db);
          const addedColIds: string[] = [];
          const deletedColIds: string[] = [];
          const updatedColMap: Array<{ volId: string; entry: CollectionEntry }> = [];
          const addedActs: ActivityItem[] = [];
          const deletedActIds: string[] = [];
          let chunkOps = 0;

          for (const op of slice) {
            if (op.kind === 'col') {
              const docRef = doc(db, 'users', uid, 'collection', op.volId);
              if (!op.entry) {
                if (cloudCollectionDocIdsRef.current.has(op.volId)) {
                  batch.delete(docRef);
                  deletedColIds.push(op.volId);
                  chunkOps++;
                }
              } else {
                const payload = sanitizeCollectionEntryForFirestore(op.entry, uid, op.volId);
                if (cloudCollectionDocIdsRef.current.has(op.volId)) {
                  batch.update(docRef, {
                    owned: payload.owned,
                    read: payload.read,
                    wishlist: payload.wishlist,
                    rating: payload.rating,
                    readAt: payload.readAt,
                    ownedAt: payload.ownedAt,
                    updatedAt: serverTimestamp(),
                  });
                } else {
                  batch.set(docRef, {
                    ...payload,
                    createdAt: serverTimestamp(),
                    updatedAt: serverTimestamp(),
                  });
                  addedColIds.push(op.volId);
                }
                updatedColMap.push({ volId: op.volId, entry: op.entry });
                chunkOps++;
              }
            } else if (op.kind === 'act_add') {
              const payload = sanitizeActivityForFirestore(op.item, uid);
              batch.set(doc(db, 'users', uid, 'activities', op.item.id), {
                ...payload,
                createdAt: serverTimestamp(),
              });
              addedActs.push(op.item);
              chunkOps++;
            } else if (op.kind === 'act_del') {
              if (cloudActivityDocIdsRef.current.has(op.id)) {
                batch.delete(doc(db, 'users', uid, 'activities', op.id));
                deletedActIds.push(op.id);
                chunkOps++;
              }
            }
          }

          if (chunkOps === 0) continue;

          const nextQuotaCount = Math.min(DAILY_WRITE_LIMIT, runningCount + chunkOps);
          if (nextQuotaCount <= runningCount) {
            pushToast(
              `Достигнут дневной лимит сохранений (${DAILY_WRITE_LIMIT} в сутки). Попробуйте завтра.`,
              { tone: 'neutral' }
            );
            syncDisplayedCollection();
            syncDisplayedActivities();
            return;
          }

          // Pillar 7: Atomic quota tick on /users/{uid} in the exact same writeBatch
          batch.update(userRef, {
            quotaDay: today,
            quotaCount: nextQuotaCount,
            lastWriteAt: serverTimestamp(),
          });

          try {
            await batch.commit();
            const committedAt = Date.now();
            runningCount = nextQuotaCount;
            lastLocalCommitAtRef.current = committedAt;
            quotaStateRef.current = {
              ...quotaStateRef.current,
              quotaDay: today,
              quotaCount: nextQuotaCount,
              lastWriteAtMs: committedAt,
            };
            setSharedQuotaSnapshot(uid, quotaStateRef.current);

            // Advance authoritative cloud snapshots
            for (const id of addedColIds) cloudCollectionDocIdsRef.current.add(id);
            for (const id of deletedColIds) {
              cloudCollectionDocIdsRef.current.delete(id);
              delete cloudCollectionMapRef.current[id];
            }
            for (const { volId, entry } of updatedColMap) {
              cloudCollectionMapRef.current[volId] = entry;
            }
            for (const act of addedActs) {
              cloudActivityDocIdsRef.current.add(act.id);
              cloudActivitiesRef.current = [
                act,
                ...cloudActivitiesRef.current.filter((a) => a.id !== act.id),
              ].slice(0, 120);
            }
            for (const id of deletedActIds) {
              cloudActivityDocIdsRef.current.delete(id);
              cloudActivitiesRef.current = cloudActivitiesRef.current.filter((a) => a.id !== id);
            }
          } catch (err) {
            if (isQuotaOrPermissionError(err)) {
              console.warn('Firestore write blocked by quota or rate-limit rules:', err);
              syncDisplayedCollection();
              syncDisplayedActivities();
              const isOverLimit = getEffectiveDailyCount(today) >= DAILY_WRITE_LIMIT;
              pushToast(
                isOverLimit
                  ? `Достигнут дневной лимит сохранений (${DAILY_WRITE_LIMIT} в сутки). Попробуйте завтра.`
                  : 'Слишком частые изменения или достигнут дневной лимит. Подождите секунду и попробуйте снова.',
                { tone: 'neutral' }
              );
              return;
            }
            console.error('Firestore batch sync failed:', err);
            syncDisplayedCollection();
            syncDisplayedActivities();
            pushToast('Не удалось сохранить изменения в облаке', { tone: 'neutral' });
            return;
          }
        }
      } finally {
        isFlushingRef.current = false;
        const stillHasPending =
          needsReflushRef.current ||
          pendingCollectionRef.current.size > 0 ||
          pendingActivityAddsRef.current.size > 0 ||
          pendingActivityDeletesRef.current.size > 0;
        if (stillHasPending && cloudUidRef.current === uid) {
          scheduleFlush(MIN_COMMIT_GAP_MS);
        }
      }
    },
    [
      getEffectiveDailyCount,
      pushToast,
      scheduleFlush,
      syncDisplayedActivities,
      syncDisplayedCollection,
    ]
  );

  flushPendingWritesRef.current = flushPendingWrites;

  // Flush any buffered changes when user switches tabs or closes the page
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        if (flushTimerRef.current !== null) {
          window.clearTimeout(flushTimerRef.current);
          flushTimerRef.current = null;
        }
        void flushPendingWritesRef.current(true);
      }
    };
    const handlePageHide = () => {
      if (flushTimerRef.current !== null) {
        window.clearTimeout(flushTimerRef.current);
        flushTimerRef.current = null;
      }
      void flushPendingWritesRef.current(true);
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', handlePageHide);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', handlePageHide);
    };
  }, []);

  // Online-only profile, collection, and activities synced with Firestore
  useEffect(() => {
    if (!authReady) return;

    if (!cloudUid || !authUser) {
      clearPendingQueues();
      cloudReadyRef.current = false;
      cloudCollectionMapRef.current = {};
      cloudCollectionDocIdsRef.current = new Set();
      cloudActivitiesRef.current = [];
      cloudActivityDocIdsRef.current = new Set();
      quotaStateRef.current = { quotaDay: 0, quotaCount: 0, lastWriteAtMs: 0, updatedAtMs: 0 };
      clearSharedQuotaSnapshot();
      clearCommentsCache();
      setCloudSyncing(false);
      setCollection({});
      setActivities([]);
      setProfileState(authUser ? buildFallbackOnlineProfile(authUser) : null);
      return;
    }

    let active = true;
    const unsubs: Array<() => void> = [];

    const userPath = `users/${cloudUid}`;
    const collectionPath = `users/${cloudUid}/collection`;
    const activitiesPath = `users/${cloudUid}/activities`;

    setCloudSyncing(true);

    const userRef = doc(db, 'users', cloudUid!);
    const fallbackProfile = buildFallbackOnlineProfile(authUser!);
    let profileCreateStarted = false;

    // 1. Live online profile + server quota listener (auto-recovers across transient offline states)
    const unsubProfile = onSnapshot(
      userRef,
      (snap) => {
        if (!active) return;

        if (!snap.exists()) {
          if (snap.metadata.fromCache || profileCreateStarted) return;
          profileCreateStarted = true;
          const cleanProfile = sanitizeProfileForFirestore(fallbackProfile, cloudUid!);
          const today = getUtcDayInt();
          void setDoc(userRef, {
            ...cleanProfile,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
            quotaDay: today,
            quotaCount: 0,
            lastWriteAt: serverTimestamp(),
          })
            .then(() => {
              if (!active) return;
              const nowMs = Date.now();
              quotaStateRef.current = {
                quotaDay: today,
                quotaCount: 0,
                lastWriteAtMs: nowMs,
                updatedAtMs: nowMs,
              };
              setSharedQuotaSnapshot(cloudUid!, quotaStateRef.current);
              lastLocalCommitAtRef.current = nowMs;
              cloudReadyRef.current = true;
              setCloudSyncing(false);
            })
            .catch((err) => {
              profileCreateStarted = false;
              try {
                handleFirestoreError(err, OperationType.CREATE, userPath);
              } catch (handled) {
                console.error('Cloud sync failed:', handled);
                if (active) {
                  setCloudSyncing(false);
                  pushToast('Ошибка облачной синхронизации Firestore', { tone: 'neutral' });
                }
              }
            });
          return;
        }

        const d = snap.data();
        quotaStateRef.current = {
          quotaDay: typeof d.quotaDay === 'number' ? d.quotaDay : 0,
          quotaCount: typeof d.quotaCount === 'number' ? d.quotaCount : 0,
          lastWriteAtMs:
            d.lastWriteAt && typeof d.lastWriteAt.toMillis === 'function'
              ? d.lastWriteAt.toMillis()
              : quotaStateRef.current.lastWriteAtMs,
          updatedAtMs:
            d.updatedAt && typeof d.updatedAt.toMillis === 'function'
              ? d.updatedAt.toMillis()
              : quotaStateRef.current.updatedAtMs,
        };
        setSharedQuotaSnapshot(cloudUid!, quotaStateRef.current);
        cloudReadyRef.current = true;
        setProfileState({
          displayName:
            typeof d.displayName === 'string' && d.displayName.trim()
              ? d.displayName
              : fallbackProfile.displayName,
          username:
            typeof d.username === 'string' && d.username.trim()
              ? d.username
              : fallbackProfile.username,
          avatarUrl: typeof d.avatarUrl === 'string' ? sanitizeAvatarUrl(d.avatarUrl) : '',
          favoriteGenre: typeof d.favoriteGenre === 'string' ? d.favoriteGenre : '',
          bio: typeof d.bio === 'string' ? d.bio : '',
        });
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.GET, userPath);
        } catch (handled) {
          console.error('Cloud sync failed:', handled);
          if (active) {
            setCloudSyncing(false);
            pushToast('Ошибка облачной синхронизации Firestore', { tone: 'neutral' });
          }
        }
      }
    );
    unsubs.push(unsubProfile);

        // 2. Live online collection listener (bounded by limit(3000) and cached locally via IndexedDB)
        const colQuery = query(
          fsCollection(db, 'users', cloudUid!, 'collection'),
          where('uid', '==', cloudUid!),
          limit(3000)
        );
        const unsubCol = onSnapshot(
          colQuery,
          (snap) => {
            if (!active) return;
            const nextCol: Record<string, CollectionEntry> = {};
            const ids = new Set<string>();
            snap.forEach((docSnap) => {
              const d = docSnap.data();
              ids.add(docSnap.id);
              const updatedMs =
                d.updatedAt && typeof d.updatedAt.toMillis === 'function'
                  ? d.updatedAt.toMillis()
                  : Date.now();
              nextCol[docSnap.id] = {
                owned: Boolean(d.owned),
                read: Boolean(d.read),
                wishlist: Boolean(d.wishlist),
                rating: typeof d.rating === 'number' && d.rating > 0 ? d.rating : undefined,
                readAt: typeof d.readAt === 'number' && d.readAt > 0 ? d.readAt : undefined,
                ownedAt: typeof d.ownedAt === 'number' && d.ownedAt > 0 ? d.ownedAt : undefined,
                updatedAt: updatedMs,
              };
            });
            cloudCollectionDocIdsRef.current = ids;
            cloudCollectionMapRef.current = nextCol;
            syncDisplayedCollection();
            setCloudSyncing(false);
          },
          (err) => {
            try {
              handleFirestoreError(err, OperationType.LIST, collectionPath);
            } catch (handled) {
              console.error('Cloud sync failed:', handled);
              if (active) {
                setCloudSyncing(false);
                pushToast('Ошибка облачной синхронизации Firestore', { tone: 'neutral' });
              }
            }
          }
        );
        unsubs.push(unsubCol);

        // 3. Live online activities listener (bounded to 120 latest records)
        const actQuery = query(
          fsCollection(db, 'users', cloudUid!, 'activities'),
          where('uid', '==', cloudUid!),
          limit(120)
        );
        const unsubAct = onSnapshot(
          actQuery,
          (snap) => {
            if (!active) return;
            const list: ActivityItem[] = [];
            const ids = new Set<string>();
            snap.forEach((docSnap) => {
              const d = docSnap.data();
              ids.add(docSnap.id);
              list.push({
                id: docSnap.id,
                type: d.type as ActivityType,
                volumeId: typeof d.volumeId === 'string' ? d.volumeId : '',
                volumeTitle: typeof d.volumeTitle === 'string' ? d.volumeTitle : '',
                volumeNumber:
                  typeof d.volumeNumber === 'string' && d.volumeNumber ? d.volumeNumber : undefined,
                rating: typeof d.rating === 'number' && d.rating > 0 ? d.rating : undefined,
                createdAtMs: typeof d.createdAtMs === 'number' ? d.createdAtMs : Date.now(),
              });
            });
            list.sort((a, b) => b.createdAtMs - a.createdAtMs);
            cloudActivityDocIdsRef.current = ids;
            cloudActivitiesRef.current = list;
            syncDisplayedActivities();
          },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, activitiesPath);
        } catch (handled) {
          console.error('Cloud sync failed:', handled);
        }
      }
    );
    unsubs.push(unsubAct);

    return () => {
      active = false;
      clearPendingQueues();
      cloudReadyRef.current = false;
      for (const unsub of unsubs) unsub();
    };
  }, [
    authReady,
    cloudUid,
    authUser,
    clearPendingQueues,
    pushToast,
    syncDisplayedActivities,
    syncDisplayedCollection,
  ]);

  // Parallel catalog data loading (local /data/*.json primary source of truth, GitHub fallback)
  useEffect(() => {
    let active = true;

    async function fetchLocalWithRemoteFallback<T>(localUrl: string, remoteUrl: string): Promise<T> {
      try {
        const localRes = await fetch(localUrl, { cache: 'no-cache' });
        if (localRes.ok) return (await localRes.json()) as T;
      } catch {
        // Fallback to remote snapshot below
      }
      const remoteRes = await fetch(remoteUrl, { cache: 'no-cache' });
      if (!remoteRes.ok) throw new Error(`Не удалось загрузить ${localUrl}`);
      return (await remoteRes.json()) as T;
    }

    async function loadAll() {
      setLoading(true);
      setError(null);
      try {
        const [dbData, authData, pubData, seriesData] = await Promise.all([
          fetchLocalWithRemoteFallback<MangaVolume[]>(
            withBaseUrl('/data/database.json'),
            'https://yobatek.github.io/ramen/database.json'
          ),
          fetchLocalWithRemoteFallback<AuthorRecord[]>(
            withBaseUrl('/data/authors.json'),
            'https://yobatek.github.io/ramen/authors.json'
          ).catch(() => [] as AuthorRecord[]),
          fetchLocalWithRemoteFallback<PublisherRecord[]>(
            withBaseUrl('/data/publishers.json'),
            'https://yobatek.github.io/ramen/publishers.json'
          ).catch(() => [] as PublisherRecord[]),
          fetchLocalWithRemoteFallback<SeriesRecord[]>(
            withBaseUrl('/data/series.json'),
            'https://yobatek.github.io/ramen/series.json'
          ).catch(() => [] as SeriesRecord[]),
        ]);
        if (!active) return;

        setBaseVolumes(Array.isArray(dbData) ? dbData : []);
        setAuthors(Array.isArray(authData) ? authData : []);
        setPublishers(Array.isArray(pubData) ? pubData : []);
        setBaseSeriesDb(Array.isArray(seriesData) ? seriesData : []);
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Ошибка загрузки данных');
      } finally {
        if (active) setLoading(false);
      }
    }
    loadAll();
    return () => {
      active = false;
    };
  }, []);

  // Load live Firestore catalog additions/overrides & resolve admin role once verified
  const refreshCloudCatalog = useCallback(async () => {
    if (!authReady || !isCloudVerified || !authUser) return;
    try {
      const overlay = await fetchCloudCatalogOverlays();
      setCloudVolumes(overlay.volumes);
      setCloudSeries(overlay.series);
    } catch {
      // Structured Firestore error already logged by handleFirestoreError; keep base local catalog usable
    }
  }, [authReady, isCloudVerified, authUser]);

  useEffect(() => {
    if (!authReady) return;
    if (!isCloudVerified || !authUser) {
      setIsAdmin(false);
      clearCatalogAdminCache();
      setCloudVolumes([]);
      setCloudSeries([]);
      return;
    }

    let active = true;
    void checkIsCatalogAdmin(authUser).then((ok) => {
      if (active) setIsAdmin(ok);
    });
    void fetchCloudCatalogOverlays()
      .then((overlay) => {
        if (!active) return;
        setCloudVolumes(overlay.volumes);
        setCloudSeries(overlay.series);
      })
      .catch(() => {
        // Keep local catalog available even if overlay fetch fails
      });

    return () => {
      active = false;
    };
  }, [authReady, isCloudVerified, authUser]);

  const saveCatalogVolume = useCallback(
    async (volume: MangaVolume, options?: { deleted?: boolean }) => {
      if (!authUser || !isCloudVerified || !isAdmin) {
        throw new Error('Недостаточно прав для редактирования каталога');
      }
      const saved = await saveCloudCatalogVolume(volume, authUser.uid, options);
      setCloudVolumes((prev) => {
        const next = prev.filter((item) => item.id !== saved.id);
        return [saved, ...next];
      });
      return saved;
    },
    [authUser, isCloudVerified, isAdmin]
  );

  const deleteCatalogVolume = useCallback(
    async (volumeId: string) => {
      if (!authUser || !isCloudVerified || !isAdmin) {
        throw new Error('Недостаточно прав для редактирования каталога');
      }
      await deleteCloudCatalogVolume(volumeId);
      setCloudVolumes((prev) => prev.filter((item) => item.id !== volumeId));
    },
    [authUser, isCloudVerified, isAdmin]
  );

  const saveCatalogSeries = useCallback(
    async (series: SeriesRecord) => {
      if (!authUser || !isCloudVerified || !isAdmin) {
        throw new Error('Недостаточно прав для редактирования каталога');
      }
      const saved = await saveCloudCatalogSeries(series, authUser.uid);
      setCloudSeries((prev) => {
        const next = prev.filter((item) => item.id !== saved.id);
        return [saved, ...next];
      });
      return saved;
    },
    [authUser, isCloudVerified, isAdmin]
  );

  const deleteCatalogSeries = useCallback(
    async (seriesId: string) => {
      if (!authUser || !isCloudVerified || !isAdmin) {
        throw new Error('Недостаточно прав для редактирования каталога');
      }
      await deleteCloudCatalogSeries(seriesId);
      setCloudSeries((prev) => prev.filter((item) => item.id !== seriesId));
    },
    [authUser, isCloudVerified, isAdmin]
  );

  // Guard all personal profile/collection actions behind verified online account
  const ensureOnlineProfile = useCallback((): boolean => {
    if (!authUser) {
      onRequireAuth?.();
      pushToast('Войдите в аккаунт, чтобы вести коллекцию', { tone: 'info' });
      return false;
    }
    if (!isCloudVerified) {
      onRequireAuth?.();
      pushToast('Подтвердите почту, чтобы сохранять изменения', { tone: 'info' });
      return false;
    }
    if (!cloudUid || !cloudReadyRef.current) {
      pushToast('Загрузка профиля…', { tone: 'neutral' });
      return false;
    }
    return true;
  }, [authUser, isCloudVerified, cloudUid, onRequireAuth, pushToast]);

  // --- Queueing Helpers (Instant Optimistic UI + Debounced Coalesced Cloud Sync) ---

  const enqueueCollectionEntry = useCallback(
    (volId: string, entry: CollectionEntry | undefined) => {
      if (!cloudUid || !cloudReadyRef.current || !isValidFirestoreId(volId)) return;
      const normalized = isCollectionEntryEmpty(entry) ? undefined : entry;
      const cloudEntry = cloudCollectionMapRef.current[volId];

      if (areEntriesEqual(normalized, cloudEntry)) {
        // Reverted back to authoritative cloud state before debounce fired -> cancel pending write!
        pendingCollectionRef.current.delete(volId);
      } else {
        pendingCollectionRef.current.set(volId, normalized);
      }
      scheduleFlush(WRITE_DEBOUNCE_MS);
    },
    [cloudUid, scheduleFlush]
  );

  const enqueueCollectionBatch = useCallback(
    (updates: Array<{ volId: string; entry: CollectionEntry | undefined }>) => {
      if (!cloudUid || !cloudReadyRef.current) return;
      for (const { volId, entry } of updates) {
        if (!isValidFirestoreId(volId)) continue;
        const normalized = isCollectionEntryEmpty(entry) ? undefined : entry;
        const cloudEntry = cloudCollectionMapRef.current[volId];
        if (areEntriesEqual(normalized, cloudEntry)) {
          pendingCollectionRef.current.delete(volId);
        } else {
          pendingCollectionRef.current.set(volId, normalized);
        }
      }
      scheduleFlush(WRITE_DEBOUNCE_MS);
    },
    [cloudUid, scheduleFlush]
  );

  const enqueueActivity = useCallback(
    (
      coalesceKey: string,
      type: ActivityType,
      vol: MangaVolume,
      rating?: number,
      override?: { volumeTitle?: string; volumeNumber?: string }
    ): { key: string; item: ActivityItem } | null => {
      if (!cloudUid || !cloudReadyRef.current) return null;
      const parsedVolNum = parseVolumeNumber(vol);
      const item: ActivityItem = {
        id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        type,
        volumeId: vol.id,
        volumeTitle: override?.volumeTitle ?? vol.t,
        volumeNumber:
          override?.volumeNumber !== undefined
            ? override.volumeNumber
            : parsedVolNum !== null
              ? String(parsedVolNum)
              : '',
        rating,
        createdAtMs: Date.now(),
      };

      // If this single-volume mutation reverted back to cloud state, cancel any pending activity for this key
      if (coalesceKey.startsWith('vol:') && !pendingCollectionRef.current.has(vol.id)) {
        pendingActivityAddsRef.current.delete(coalesceKey);
        syncDisplayedActivities();
        return null;
      }

      if (isValidFirestoreId(item.id) && isValidFirestoreId(vol.id)) {
        pendingActivityAddsRef.current.set(coalesceKey, {
          item,
          volumeId: coalesceKey.startsWith('vol:') ? vol.id : undefined,
        });
        syncDisplayedActivities();
        scheduleFlush(WRITE_DEBOUNCE_MS);
      }
      return { key: coalesceKey, item };
    },
    [cloudUid, scheduleFlush, syncDisplayedActivities]
  );

  const cancelOrDeleteActivity = useCallback(
    (ref: { key: string; item: ActivityItem } | null) => {
      if (!ref || !cloudUid || !cloudReadyRef.current) return;
      const existingPending = pendingActivityAddsRef.current.get(ref.key);
      if (existingPending && existingPending.item.id === ref.item.id) {
        // Never left the browser -> cancel cleanly with 0 Firestore writes!
        pendingActivityAddsRef.current.delete(ref.key);
        syncDisplayedActivities();
        return;
      }
      if (isValidFirestoreId(ref.item.id) && cloudActivityDocIdsRef.current.has(ref.item.id)) {
        pendingActivityDeletesRef.current.add(ref.item.id);
        syncDisplayedActivities();
        scheduleFlush(WRITE_DEBOUNCE_MS);
      }
    },
    [cloudUid, scheduleFlush, syncDisplayedActivities]
  );

  const setProfile = useCallback(
    (next: UserProfile) => {
      if (!ensureOnlineProfile() || !cloudUid) return;

      const now = Date.now();
      const lastProfileMs = Math.max(quotaStateRef.current.updatedAtMs, lastProfileSaveAtRef.current);
      if (lastProfileMs > 0 && now - lastProfileMs < PROFILE_SAVE_COOLDOWN_MS) {
        pushToast('Подождите пару секунд перед следующим сохранением профиля', { tone: 'neutral' });
        return;
      }

      const today = getUtcDayInt();
      const usedToday = getEffectiveDailyCount(today);
      if (usedToday + 1 > DAILY_WRITE_LIMIT) {
        pushToast(
          `Достигнут дневной лимит сохранений (${DAILY_WRITE_LIMIT} в сутки). Попробуйте завтра.`,
          { tone: 'neutral' }
        );
        return;
      }

      setProfileState(next);
      const clean = sanitizeProfileForFirestore(next, cloudUid);

      const commitProfile = async () => {
        const lastWriteMs = Math.max(
          quotaStateRef.current.lastWriteAtMs,
          lastLocalCommitAtRef.current
        );
        const gap = Date.now() - lastWriteMs;
        if (lastWriteMs > 0 && gap < MIN_COMMIT_GAP_MS) {
          await sleep(MIN_COMMIT_GAP_MS - gap + 50);
        }

        const commitToday = getUtcDayInt();
        const commitUsed = getEffectiveDailyCount(commitToday);
        const nextCount = commitUsed + 1;
        if (nextCount > DAILY_WRITE_LIMIT) {
          pushToast(
            `Достигнут дневной лимит сохранений (${DAILY_WRITE_LIMIT} в сутки). Попробуйте завтра.`,
            { tone: 'neutral' }
          );
          return;
        }

        try {
          await updateDoc(doc(db, 'users', cloudUid), {
            displayName: clean.displayName,
            username: clean.username,
            avatarUrl: clean.avatarUrl,
            favoriteGenre: clean.favoriteGenre,
            bio: clean.bio,
            updatedAt: serverTimestamp(),
            quotaDay: commitToday,
            quotaCount: nextCount,
            lastWriteAt: serverTimestamp(),
          });
          const committedAt = Date.now();
          lastProfileSaveAtRef.current = committedAt;
          lastLocalCommitAtRef.current = committedAt;
          quotaStateRef.current = {
            quotaDay: commitToday,
            quotaCount: nextCount,
            lastWriteAtMs: committedAt,
            updatedAtMs: committedAt,
          };
          setSharedQuotaSnapshot(cloudUid, quotaStateRef.current);
        } catch (err) {
          if (isQuotaOrPermissionError(err)) {
            console.warn('Profile save blocked by cooldown or daily quota:', err);
            pushToast('Подождите пару секунд или проверьте дневной лимит сохранений', {
              tone: 'neutral',
            });
            return;
          }
          console.error('Profile save failed:', err);
          pushToast('Не удалось сохранить профиль в облаке', { tone: 'neutral' });
        }
      };

      void commitProfile();
    },
    [cloudUid, ensureOnlineProfile, getEffectiveDailyCount, pushToast]
  );

  const toggleOwned = useCallback(
    (vol: MangaVolume) => {
      if (!ensureOnlineProfile()) return;
      const prevEntry = collectionRef.current[vol.id];
      const cloudEntry = cloudCollectionMapRef.current[vol.id];
      const nextOwned = !(prevEntry?.owned === true);
      const now = Date.now();

      const cur = prevEntry || {
        owned: false,
        read: false,
        wishlist: false,
        updatedAt: now,
      };
      const updated: CollectionEntry = {
        ...cur,
        owned: nextOwned,
        wishlist: nextOwned ? false : cur.wishlist,
        ownedAt: nextOwned ? cur.ownedAt || cloudEntry?.ownedAt || now : undefined,
        updatedAt: now,
      };
      const isEmpty = isCollectionEntryEmpty(updated);

      setCollection((prev) => {
        if (isEmpty) {
          const copy = { ...prev };
          delete copy[vol.id];
          return copy;
        }
        return { ...prev, [vol.id]: updated };
      });
      enqueueCollectionEntry(vol.id, isEmpty ? undefined : updated);

      const createdAct = enqueueActivity(
        `vol:${vol.id}:owned`,
        nextOwned ? 'owned_add' : 'owned_remove',
        vol
      );

      const label = formatVolumeFullTitle(vol);
      pushToast(
        nextOwned ? `Добавлено в коллекцию: ${label}` : `Удалено из коллекции: ${label}`,
        {
          tone: nextOwned ? 'success' : 'neutral',
          undo: () => {
            setCollection((prev) => {
              const copy = { ...prev };
              if (prevEntry) copy[vol.id] = prevEntry;
              else delete copy[vol.id];
              return copy;
            });
            enqueueCollectionEntry(vol.id, prevEntry);
            cancelOrDeleteActivity(createdAct);
          },
        }
      );
    },
    [
      ensureOnlineProfile,
      enqueueCollectionEntry,
      enqueueActivity,
      cancelOrDeleteActivity,
      pushToast,
    ]
  );

  const toggleRead = useCallback(
    (vol: MangaVolume) => {
      if (!ensureOnlineProfile()) return;
      const prevEntry = collectionRef.current[vol.id];
      const cloudEntry = cloudCollectionMapRef.current[vol.id];
      const nextRead = !(prevEntry?.read === true);
      const now = Date.now();

      const cur = prevEntry || {
        owned: false,
        read: false,
        wishlist: false,
        updatedAt: now,
      };
      const updated: CollectionEntry = {
        ...cur,
        read: nextRead,
        readAt: nextRead ? cur.readAt || cloudEntry?.readAt || now : undefined,
        rating: nextRead ? cur.rating : undefined,
        updatedAt: now,
      };
      const isEmpty = isCollectionEntryEmpty(updated);

      setCollection((prev) => {
        if (isEmpty) {
          const copy = { ...prev };
          delete copy[vol.id];
          return copy;
        }
        return { ...prev, [vol.id]: updated };
      });
      enqueueCollectionEntry(vol.id, isEmpty ? undefined : updated);

      const createdAct = nextRead
        ? enqueueActivity(`vol:${vol.id}:read`, 'read_add', vol)
        : null;

      const label = formatVolumeFullTitle(vol);
      pushToast(
        nextRead ? `Отмечено прочитанным: ${label}` : `Убрано из прочитанного: ${label}`,
        {
          tone: nextRead ? 'info' : 'neutral',
          undo: () => {
            setCollection((prev) => {
              const copy = { ...prev };
              if (prevEntry) copy[vol.id] = prevEntry;
              else delete copy[vol.id];
              return copy;
            });
            enqueueCollectionEntry(vol.id, prevEntry);
            cancelOrDeleteActivity(createdAct);
          },
        }
      );
    },
    [
      ensureOnlineProfile,
      enqueueCollectionEntry,
      enqueueActivity,
      cancelOrDeleteActivity,
      pushToast,
    ]
  );

  const toggleWishlist = useCallback(
    (vol: MangaVolume) => {
      if (!ensureOnlineProfile()) return;
      const prevEntry = collectionRef.current[vol.id];
      const nextWishlist = !(prevEntry?.wishlist === true);
      const now = Date.now();

      const cur = prevEntry || {
        owned: false,
        read: false,
        wishlist: false,
        updatedAt: now,
      };
      const updated: CollectionEntry = {
        ...cur,
        wishlist: nextWishlist,
        updatedAt: now,
      };
      const isEmpty = isCollectionEntryEmpty(updated);

      setCollection((prev) => {
        if (isEmpty) {
          const copy = { ...prev };
          delete copy[vol.id];
          return copy;
        }
        return { ...prev, [vol.id]: updated };
      });
      enqueueCollectionEntry(vol.id, isEmpty ? undefined : updated);

      const createdAct = enqueueActivity(
        `vol:${vol.id}:wishlist`,
        nextWishlist ? 'wishlist_add' : 'wishlist_remove',
        vol
      );

      const label = formatVolumeFullTitle(vol);
      pushToast(
        nextWishlist ? `Добавлено в желаемое: ${label}` : `Убрано из желаемого: ${label}`,
        {
          tone: 'neutral',
          undo: () => {
            setCollection((prev) => {
              const copy = { ...prev };
              if (prevEntry) copy[vol.id] = prevEntry;
              else delete copy[vol.id];
              return copy;
            });
            enqueueCollectionEntry(vol.id, prevEntry);
            cancelOrDeleteActivity(createdAct);
          },
        }
      );
    },
    [
      ensureOnlineProfile,
      enqueueCollectionEntry,
      enqueueActivity,
      cancelOrDeleteActivity,
      pushToast,
    ]
  );

  const setVolumeRating = useCallback(
    (vol: MangaVolume, nextRating: number) => {
      if (!ensureOnlineProfile()) return;
      const clamped = Math.max(0, Math.min(10, Math.round(nextRating)));
      const now = Date.now();
      const cloudEntry = cloudCollectionMapRef.current[vol.id];

      const cur = collectionRef.current[vol.id] || {
        owned: false,
        read: false,
        wishlist: false,
        updatedAt: now,
      };
      const updated: CollectionEntry = {
        ...cur,
        read: clamped > 0 ? true : cur.read,
        readAt: clamped > 0 ? cur.readAt || cloudEntry?.readAt || now : cur.readAt,
        rating: clamped > 0 ? clamped : undefined,
        updatedAt: now,
      };
      const isEmpty = isCollectionEntryEmpty(updated);

      setCollection((prev) => {
        if (isEmpty) {
          const copy = { ...prev };
          delete copy[vol.id];
          return copy;
        }
        return { ...prev, [vol.id]: updated };
      });
      enqueueCollectionEntry(vol.id, isEmpty ? undefined : updated);

      if (clamped > 0) {
        enqueueActivity(`vol:${vol.id}:rate`, 'rate_set', vol, clamped);
        pushToast(`Оценка ${clamped}/10 — ${formatVolumeFullTitle(vol)}`, { tone: 'success' });
      } else {
        pendingActivityAddsRef.current.delete(`vol:${vol.id}:rate`);
        syncDisplayedActivities();
        pushToast(`Оценка снята — ${formatVolumeFullTitle(vol)}`);
      }
    },
    [
      ensureOnlineProfile,
      enqueueCollectionEntry,
      enqueueActivity,
      syncDisplayedActivities,
      pushToast,
    ]
  );

  const updateReadDate = useCallback(
    (vol: MangaVolume, readAtMs: number) => {
      if (!ensureOnlineProfile()) return;
      const clampedMs = Math.min(readAtMs, Date.now());
      const cur = collectionRef.current[vol.id];
      if (!cur) return;
      const updated: CollectionEntry = {
        ...cur,
        read: true,
        readAt: clampedMs,
        updatedAt: Date.now(),
      };
      setCollection((prev) => ({
        ...prev,
        [vol.id]: updated,
      }));
      enqueueCollectionEntry(vol.id, updated);
      pushToast('Дата прочтения обновлена', { tone: 'info' });
    },
    [ensureOnlineProfile, pushToast, enqueueCollectionEntry]
  );

  const batchUpdateSeries = useCallback(
    (seriesVols: MangaVolume[], field: 'owned' | 'read' | 'wishlist', targetValue: boolean) => {
      if (!ensureOnlineProfile() || seriesVols.length === 0) return;

      const leadVol = seriesVols[0];
      const seriesTitle = leadVol?.series || leadVol?.t || 'Серия';
      const throttleKey = `${seriesTitle.toLowerCase()}::${field}`;
      const now = Date.now();
      const lastActionMs = lastBatchSeriesAtRef.current[throttleKey] || 0;
      if (now - lastActionMs < BATCH_SERIES_COOLDOWN_MS) {
        pushToast('Подождите пару секунд перед повторным массовым действием', { tone: 'neutral' });
        return;
      }

      const currentCol = collectionRef.current;
      const prevEntriesById = new Map<string, CollectionEntry | undefined>();
      const nextEntriesById = new Map<string, CollectionEntry | undefined>();
      const cloudUpdates: Array<{ volId: string; entry: CollectionEntry | undefined }> = [];
      let changedCount = 0;

      for (const vol of seriesVols) {
        const prevEntry = currentCol[vol.id];
        const cloudEntry = cloudCollectionMapRef.current[vol.id];
        prevEntriesById.set(vol.id, prevEntry);

        const cur = prevEntry || {
          owned: false,
          read: false,
          wishlist: false,
          updatedAt: now,
        };
        if (cur[field] !== targetValue) {
          changedCount++;
        }
        const updated: CollectionEntry = {
          ...cur,
          [field]: targetValue,
          ...(field === 'owned' && targetValue ? { wishlist: false } : {}),
          ownedAt:
            field === 'owned'
              ? targetValue
                ? cur.ownedAt || cloudEntry?.ownedAt || now
                : undefined
              : cur.ownedAt,
          readAt:
            field === 'read'
              ? targetValue
                ? cur.readAt || cloudEntry?.readAt || now
                : undefined
              : cur.readAt,
          rating: field === 'read' && !targetValue ? undefined : cur.rating,
          updatedAt: now,
        };
        if (isCollectionEntryEmpty(updated)) {
          nextEntriesById.set(vol.id, undefined);
          cloudUpdates.push({ volId: vol.id, entry: undefined });
        } else {
          nextEntriesById.set(vol.id, updated);
          cloudUpdates.push({ volId: vol.id, entry: updated });
        }
      }

      if (changedCount === 0) return;

      // Early client-side quota check so oversized series operations fail cleanly before mutating UI
      const remainingToday = DAILY_WRITE_LIMIT - getEffectiveDailyCount();
      if (changedCount + 1 > remainingToday) {
        pushToast(
          remainingToday <= 0
            ? `Достигнут дневной лимит сохранений (${DAILY_WRITE_LIMIT} в сутки). Попробуйте завтра.`
            : `Недостаточно дневного лимита: нужно ${changedCount + 1}, осталось ${remainingToday} из ${DAILY_WRITE_LIMIT}.`,
          { tone: 'neutral' }
        );
        return;
      }

      lastBatchSeriesAtRef.current[throttleKey] = now;

      setCollection((prev) => {
        const copy = { ...prev };
        nextEntriesById.forEach((entry, volId) => {
          if (entry) copy[volId] = entry;
          else delete copy[volId];
        });
        return copy;
      });
      enqueueCollectionBatch(cloudUpdates);

      const activityType: ActivityType | null =
        field === 'owned'
          ? targetValue
            ? 'owned_add'
            : 'owned_remove'
          : field === 'read'
            ? targetValue
              ? 'read_add'
              : null
            : targetValue
              ? 'wishlist_add'
              : 'wishlist_remove';
      const createdAct =
        leadVol && activityType
          ? enqueueActivity(`series:${leadVol.id}:${field}`, activityType, leadVol, undefined, {
              volumeTitle: `${seriesTitle} (${changedCount} ${pluralRu(changedCount, 'том', 'тома', 'томов')})`,
              volumeNumber: '',
            })
          : null;

      const toastMsg =
        field === 'owned'
          ? targetValue
            ? `Вся серия добавлена в коллекцию: ${seriesTitle}`
            : `Серия убрана из коллекции: ${seriesTitle}`
          : field === 'read'
            ? targetValue
              ? `Вся серия отмечена прочитанной: ${seriesTitle}`
              : `Снята отметка прочтения: ${seriesTitle}`
            : targetValue
              ? `Вся серия добавлена в желаемое: ${seriesTitle}`
              : `Серия убрана из желаемого: ${seriesTitle}`;
      pushToast(toastMsg, {
        tone: targetValue ? 'success' : 'neutral',
        undo: () => {
          setCollection((prev) => {
            const copy = { ...prev };
            prevEntriesById.forEach((entry, volId) => {
              if (entry) copy[volId] = entry;
              else delete copy[volId];
            });
            return copy;
          });
          const restoreUpdates = seriesVols.map((vol) => ({
            volId: vol.id,
            entry: prevEntriesById.get(vol.id),
          }));
          enqueueCollectionBatch(restoreUpdates);
          cancelOrDeleteActivity(createdAct);
        },
      });
    },
    [
      ensureOnlineProfile,
      getEffectiveDailyCount,
      enqueueCollectionBatch,
      enqueueActivity,
      cancelOrDeleteActivity,
      pushToast,
    ]
  );

  const clearLibrary = useCallback(() => {
    if (!ensureOnlineProfile() || !cloudUid) return;

    const today = getUtcDayInt();
    const usedToday = getEffectiveDailyCount(today);
    if (usedToday >= DAILY_WRITE_LIMIT) {
      pushToast(
        `Достигнут дневной лимит сохранений (${DAILY_WRITE_LIMIT} в сутки). Попробуйте завтра.`,
        { tone: 'neutral' }
      );
      return;
    }

    // Cancel any buffered debounced writes before clearing
    clearPendingQueues();

    const prevCol = { ...collectionRef.current };
    const prevAct = [...activitiesRef.current];
    setCollection({});
    setActivities([]);

    const knownColIds = new Set(cloudCollectionDocIdsRef.current);
    const knownActIds = new Set(cloudActivityDocIdsRef.current);
    let undoRequested = false;

    const clearPromise = (async () => {
      try {
        const [colSnap, actSnap] = await Promise.all([
          getDocs(
            query(
              fsCollection(db, 'users', cloudUid, 'collection'),
              where('uid', '==', cloudUid),
              limit(3000)
            )
          ),
          getDocs(
            query(
              fsCollection(db, 'users', cloudUid, 'activities'),
              where('uid', '==', cloudUid),
              limit(3000)
            )
          ),
        ]);
        colSnap.forEach((d) => knownColIds.add(d.id));
        actSnap.forEach((d) => knownActIds.add(d.id));
      } catch (err) {
        console.error('Failed to list library docs for clear:', err);
        syncDisplayedCollection();
        syncDisplayedActivities();
        pushToast('Не удалось очистить коллекцию в облаке', { tone: 'neutral' });
        return;
      }

      if (undoRequested) return;

      const deleteOps: Array<{ kind: 'col' | 'act'; id: string }> = [
        ...Array.from(knownColIds).map((id) => ({ kind: 'col' as const, id })),
        ...Array.from(knownActIds).map((id) => ({ kind: 'act' as const, id })),
      ];

      const userRef = doc(db, 'users', cloudUid);
      let runningCount = getEffectiveDailyCount(today);

      for (let i = 0; i < deleteOps.length; i += MAX_OPS_PER_BATCH) {
        if (undoRequested) return;

        const lastWriteMs = Math.max(
          quotaStateRef.current.lastWriteAtMs,
          lastLocalCommitAtRef.current
        );
        const gap = Date.now() - lastWriteMs;
        if (lastWriteMs > 0 && gap < MIN_COMMIT_GAP_MS) {
          await sleep(MIN_COMMIT_GAP_MS - gap + 50);
        }
        if (undoRequested) return;

        const slice = deleteOps.slice(i, i + MAX_OPS_PER_BATCH);
        const nextCount = Math.min(DAILY_WRITE_LIMIT, runningCount + Math.max(1, slice.length));
        if (nextCount <= runningCount) {
          pushToast(
            `Достигнут дневной лимит сохранений (${DAILY_WRITE_LIMIT} в сутки). Часть записей можно удалить завтра.`,
            { tone: 'neutral' }
          );
          syncDisplayedCollection();
          syncDisplayedActivities();
          return;
        }

        const batch = writeBatch(db);
        for (const op of slice) {
          if (op.kind === 'col') {
            batch.delete(doc(db, 'users', cloudUid, 'collection', op.id));
          } else {
            batch.delete(doc(db, 'users', cloudUid, 'activities', op.id));
          }
        }
        batch.update(userRef, {
          quotaDay: today,
          quotaCount: nextCount,
          lastWriteAt: serverTimestamp(),
        });

        try {
          await batch.commit();
          const committedAt = Date.now();
          runningCount = nextCount;
          lastLocalCommitAtRef.current = committedAt;
          quotaStateRef.current = {
            ...quotaStateRef.current,
            quotaDay: today,
            quotaCount: nextCount,
            lastWriteAtMs: committedAt,
          };
          setSharedQuotaSnapshot(cloudUid, quotaStateRef.current);
          for (const op of slice) {
            if (op.kind === 'col') {
              cloudCollectionDocIdsRef.current.delete(op.id);
              delete cloudCollectionMapRef.current[op.id];
            } else {
              cloudActivityDocIdsRef.current.delete(op.id);
              cloudActivitiesRef.current = cloudActivitiesRef.current.filter((a) => a.id !== op.id);
            }
          }
        } catch (err) {
          if (isQuotaOrPermissionError(err)) {
            console.warn('Clear library blocked by quota/cooldown:', err);
            pushToast('Ограничение частоты сохранений. Попробуйте повторить через секунду.', {
              tone: 'neutral',
            });
          } else {
            console.error('Clear library failed:', err);
            pushToast('Не удалось очистить коллекцию в облаке', { tone: 'neutral' });
          }
          syncDisplayedCollection();
          syncDisplayedActivities();
          return;
        }
      }
    })();

    pushToast('Личная коллекция очищена', {
      undo: () => {
        undoRequested = true;
        setCollection(prevCol);
        setActivities(prevAct);
        void clearPromise.then(() => {
          const restore = Object.entries(prevCol).map(([volId, entry]) => ({ volId, entry }));
          enqueueCollectionBatch(restore);
          for (const item of prevAct) {
            if (isValidFirestoreId(item.id) && isValidFirestoreId(item.volumeId)) {
              pendingActivityAddsRef.current.set(`restore:${item.id}`, { item });
            }
          }
          syncDisplayedActivities();
          scheduleFlush(MIN_COMMIT_GAP_MS);
        });
      },
    });
  }, [
    ensureOnlineProfile,
    cloudUid,
    getEffectiveDailyCount,
    clearPendingQueues,
    pushToast,
    syncDisplayedCollection,
    syncDisplayedActivities,
    enqueueCollectionBatch,
    scheduleFlush,
  ]);

  const counts = useMemo(() => {
    let owned = 0;
    let read = 0;
    let wishlist = 0;
    let rated = 0;
    let ratingSum = 0;
    Object.values(collection).forEach((entry) => {
      if (entry.owned) owned++;
      if (entry.read) read++;
      if (entry.wishlist) wishlist++;
      if (entry.rating && entry.rating > 0) {
        rated++;
        ratingSum += entry.rating;
      }
    });
    return {
      owned,
      read,
      wishlist,
      rated,
      avgRating: rated > 0 ? (ratingSum / rated).toFixed(1) : '—',
    };
  }, [collection]);

  const toggleTheme = useCallback(() => {
    setTheme((t) => (t === 'dark' ? 'light' : 'dark'));
  }, []);

  return {
    volumes,
    authors,
    publishers,
    seriesDb,
    baseVolumeIds,
    cloudVolumes,
    cloudSeries,
    isAdmin,
    saveCatalogVolume,
    deleteCatalogVolume,
    saveCatalogSeries,
    deleteCatalogSeries,
    refreshCloudCatalog,
    loading,
    error,
    cloudSyncing,
    collection,
    activities,
    profile,
    setProfile,
    theme,
    toggleTheme,
    counts,
    toasts,
    pushToast,
    dismissToast,
    toggleOwned,
    toggleRead,
    toggleWishlist,
    setVolumeRating,
    updateReadDate,
    batchUpdateSeries,
    clearLibrary,
  };
}
