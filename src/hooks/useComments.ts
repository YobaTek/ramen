import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  collection as fsCollection,
  collectionGroup,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  startAfter,
  where,
  writeBatch,
  type QueryDocumentSnapshot,
} from 'firebase/firestore';
import {
  buildInvertedCommentId,
  COMMENT_MAX_LENGTH,
  COMMENT_MIN_LENGTH,
  DAILY_WRITE_LIMIT,
  db,
  getSharedQuotaSnapshot,
  getUtcDayInt,
  isQuotaOrPermissionError,
  isValidFirestoreId,
  sanitizeAvatarUrl,
  sanitizeCommentForFirestore,
  setSharedQuotaSnapshot,
} from '../firebase';
import { checkIsCatalogAdmin } from '../services/catalogAdmin';
import type { CommentItem, ToastItem, UserProfile } from '../types';

const COMMENTS_PAGE_SIZE = 30;
const COMMENT_POST_COOLDOWN_MS = 10_000;
const COMMENT_EDIT_COOLDOWN_MS = 3_200;
export const COMMENT_EDIT_WINDOW_MS = 10 * 60 * 1000;
const MIN_COMMIT_GAP_MS = 1_150;
const EMPTY_COMMENTS: CommentItem[] = [];

export function canEditComment(createdAtMs: number, nowMs = Date.now()): boolean {
  if (!Number.isFinite(createdAtMs) || createdAtMs <= 0) return false;
  return nowMs - createdAtMs <= COMMENT_EDIT_WINDOW_MS;
}

export function formatEditWindowRemaining(createdAtMs: number, nowMs = Date.now()): string {
  const remainingMs = Math.max(0, COMMENT_EDIT_WINDOW_MS - (nowMs - createdAtMs));
  const mins = Math.ceil(remainingMs / 60_000);
  if (mins <= 1) return 'менее минуты';
  return `${mins} мин.`;
}

interface ThreadCacheEntry {
  items: CommentItem[];
  lastDoc: QueryDocumentSnapshot | null;
  hasMore: boolean;
  loaded: boolean;
  fetchedAt: number;
}

interface RecentCommentsCacheEntry {
  items: CommentItem[];
  loaded: boolean;
  fetchedAt: number;
}

interface UserCommentsCacheEntry {
  items: CommentItem[];
  lastDoc: QueryDocumentSnapshot | null;
  hasMore: boolean;
  loaded: boolean;
  fetchedAt: number;
}

const USER_COMMENTS_PAGE_SIZE = 50;

const threadCache = new Map<string, ThreadCacheEntry>();
const threadSubscribers = new Map<string, Set<() => void>>();
const adminStatusCache = new Map<string, boolean>();
let recentCommentsCache: RecentCommentsCacheEntry | null = null;
const recentSubscribers = new Set<() => void>();
const userCommentsCache = new Map<string, UserCommentsCacheEntry>();
const userCommentsSubscribers = new Map<string, Set<() => void>>();
let lastCommentPostAtMs = 0;

function notifyRecentComments(): void {
  recentSubscribers.forEach((cb) => cb());
}

function notifyUserComments(uid: string): void {
  const subs = userCommentsSubscribers.get(uid);
  if (!subs) return;
  subs.forEach((cb) => cb());
}

function subscribeUserComments(uid: string, cb: () => void): () => void {
  let subs = userCommentsSubscribers.get(uid);
  if (!subs) {
    subs = new Set();
    userCommentsSubscribers.set(uid, subs);
  }
  subs.add(cb);
  return () => {
    subs?.delete(cb);
    if (subs && subs.size === 0) {
      userCommentsSubscribers.delete(uid);
    }
  };
}

export function isCommentThreadCached(threadId: string): boolean {
  return Boolean(threadCache.get(threadId)?.loaded);
}

export function clearCommentsCache(): void {
  threadCache.clear();
  adminStatusCache.clear();
  recentCommentsCache = null;
  userCommentsCache.clear();
  threadSubscribers.forEach((subs) => subs.forEach((cb) => cb()));
  notifyRecentComments();
  userCommentsSubscribers.forEach((subs) => subs.forEach((cb) => cb()));
}

function notifyThread(threadId: string): void {
  const subs = threadSubscribers.get(threadId);
  if (!subs) return;
  subs.forEach((cb) => cb());
}

function subscribeThread(threadId: string, cb: () => void): () => void {
  let subs = threadSubscribers.get(threadId);
  if (!subs) {
    subs = new Set();
    threadSubscribers.set(threadId, subs);
  }
  subs.add(cb);
  return () => {
    subs?.delete(cb);
    if (subs && subs.size === 0) {
      threadSubscribers.delete(threadId);
    }
  };
}

function parseCommentDoc(docSnap: QueryDocumentSnapshot, fallbackThreadId: string): CommentItem {
  const d = docSnap.data();
  const createdMs =
    typeof d.createdAtMs === 'number' && Number.isFinite(d.createdAtMs)
      ? d.createdAtMs
      : d.createdAt && typeof d.createdAt.toMillis === 'function'
        ? d.createdAt.toMillis()
        : Date.now();
  const updatedMs =
    d.updatedAt && typeof d.updatedAt.toMillis === 'function'
      ? d.updatedAt.toMillis()
      : createdMs;

  return {
    id: docSnap.id,
    threadId: typeof d.threadId === 'string' ? d.threadId : fallbackThreadId,
    uid: typeof d.uid === 'string' ? d.uid : '',
    authorName: typeof d.authorName === 'string' && d.authorName.trim() ? d.authorName : 'Коллекционер',
    authorUsername: typeof d.authorUsername === 'string' ? d.authorUsername : 'user',
    authorAvatarUrl: typeof d.authorAvatarUrl === 'string' ? sanitizeAvatarUrl(d.authorAvatarUrl) : '',
    volumeId: typeof d.volumeId === 'string' ? d.volumeId : '',
    volumeLabel: typeof d.volumeLabel === 'string' ? d.volumeLabel : '',
    text: typeof d.text === 'string' ? d.text : '',
    hasSpoiler: Boolean(d.hasSpoiler),
    edited: Boolean(d.edited),
    createdAtMs: createdMs,
    updatedAtMs: updatedMs,
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

interface UseCommentsOptions {
  threadId: string;
  authUser: User | null;
  isCloudVerified: boolean;
  profile: UserProfile | null;
  autoLoad: boolean;
  onRequireAuth?: () => void;
  pushToast: (message: string, options?: { tone?: ToastItem['tone']; undo?: () => void }) => void;
}

export function useComments({
  threadId,
  authUser,
  isCloudVerified,
  profile,
  autoLoad,
  onRequireAuth,
  pushToast,
}: UseCommentsOptions) {
  const [, setVersion] = useState(0);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const lastEditAtByIdRef = useRef<Record<string, number>>({});

  const uid = isCloudVerified && authUser ? authUser.uid : null;
  const [canModerate, setCanModerate] = useState<boolean>(() =>
    uid ? Boolean(adminStatusCache.get(uid)) : false
  );

  useEffect(() => {
    if (!uid || !authUser) {
      setCanModerate(false);
      return;
    }
    if (adminStatusCache.has(uid)) {
      setCanModerate(Boolean(adminStatusCache.get(uid)));
      return;
    }
    if (!autoLoad) return;

    let active = true;
    void checkIsCatalogAdmin(authUser).then((isMod) => {
      adminStatusCache.set(uid, isMod);
      if (active) setCanModerate(isMod);
    });
    return () => {
      active = false;
    };
  }, [uid, authUser, autoLoad]);

  useEffect(() => {
    return subscribeThread(threadId, () => setVersion((v) => v + 1));
  }, [threadId]);

  const cached = threadCache.get(threadId);
  const comments = cached?.items ?? EMPTY_COMMENTS;
  const loaded = Boolean(cached?.loaded);
  const hasMore = Boolean(cached?.hasMore);

  const loadComments = useCallback(
    async (forceRefresh = false) => {
      if (!isValidFirestoreId(threadId)) return;
      if (!uid) {
        setLoadError('Подтвердите почту, чтобы просматривать комментарии');
        return;
      }
      if (!forceRefresh && threadCache.get(threadId)?.loaded) {
        return;
      }

      setLoading(true);
      setLoadError(null);
      try {
        const q = query(
          fsCollection(db, 'commentThreads', threadId, 'comments'),
          where('threadId', '==', threadId),
          limit(COMMENTS_PAGE_SIZE)
        );
        const snap = await getDocs(q);
        const items: CommentItem[] = [];
        snap.forEach((docSnap) => {
          items.push(parseCommentDoc(docSnap, threadId));
        });
        items.sort((a, b) => b.createdAtMs - a.createdAtMs);
        const lastDoc = snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null;
        threadCache.set(threadId, {
          items,
          lastDoc,
          hasMore: snap.docs.length === COMMENTS_PAGE_SIZE,
          loaded: true,
          fetchedAt: Date.now(),
        });
        notifyThread(threadId);
      } catch (err) {
        console.error('Failed to load comments:', err);
        setLoadError('Не удалось загрузить комментарии');
      } finally {
        setLoading(false);
      }
    },
    [threadId, uid]
  );

  useEffect(() => {
    if (autoLoad && uid) {
      void loadComments(false);
    }
  }, [autoLoad, uid, loadComments]);

  const loadMore = useCallback(async () => {
    const entry = threadCache.get(threadId);
    if (!uid || !entry || !entry.hasMore || !entry.lastDoc || loadingMore) return;

    setLoadingMore(true);
    try {
      const q = query(
        fsCollection(db, 'commentThreads', threadId, 'comments'),
        where('threadId', '==', threadId),
        startAfter(entry.lastDoc),
        limit(COMMENTS_PAGE_SIZE)
      );
      const snap = await getDocs(q);
      const nextItems: CommentItem[] = [];
      snap.forEach((docSnap) => {
        nextItems.push(parseCommentDoc(docSnap, threadId));
      });
      const existingIds = new Set(entry.items.map((c) => c.id));
      const merged = [
        ...entry.items,
        ...nextItems.filter((c) => !existingIds.has(c.id)),
      ].sort((a, b) => b.createdAtMs - a.createdAtMs);

      threadCache.set(threadId, {
        items: merged,
        lastDoc: snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : entry.lastDoc,
        hasMore: snap.docs.length === COMMENTS_PAGE_SIZE,
        loaded: true,
        fetchedAt: Date.now(),
      });
      notifyThread(threadId);
    } catch (err) {
      console.error('Failed to load more comments:', err);
      pushToast('Не удалось загрузить остальные комментарии', { tone: 'neutral' });
    } finally {
      setLoadingMore(false);
    }
  }, [threadId, uid, loadingMore, pushToast]);

  const ensureCanWrite = useCallback((): string | null => {
    if (!authUser) {
      onRequireAuth?.();
      pushToast('Войдите в аккаунт, чтобы оставлять комментарии', { tone: 'info' });
      return null;
    }
    if (!isCloudVerified || !uid) {
      onRequireAuth?.();
      pushToast('Подтвердите почту, чтобы оставлять комментарии', { tone: 'info' });
      return null;
    }
    return uid;
  }, [authUser, isCloudVerified, uid, onRequireAuth, pushToast]);

  const prepareQuotaTick = useCallback(
    async (userId: string): Promise<{ today: number; nextCount: number } | null> => {
      const snap = getSharedQuotaSnapshot(userId);
      const gap = Date.now() - snap.lastWriteAtMs;
      if (snap.lastWriteAtMs > 0 && gap < MIN_COMMIT_GAP_MS) {
        await sleep(MIN_COMMIT_GAP_MS - gap + 50);
      }

      const fresh = getSharedQuotaSnapshot(userId);
      const today = getUtcDayInt();
      const usedToday = fresh.quotaDay === today ? fresh.quotaCount : 0;
      if (usedToday + 1 > DAILY_WRITE_LIMIT) {
        pushToast(
          `Достигнут дневной лимит сохранений (${DAILY_WRITE_LIMIT} в сутки). Попробуйте завтра.`,
          { tone: 'neutral' }
        );
        return null;
      }
      return { today, nextCount: usedToday + 1 };
    },
    [pushToast]
  );

  const addComment = useCallback(
    async (params: {
      text: string;
      volumeId?: string;
      volumeLabel?: string;
      hasSpoiler: boolean;
    }): Promise<boolean> => {
      const userId = ensureCanWrite();
      if (!userId || !isValidFirestoreId(threadId)) return false;

      const trimmed = params.text.replace(/\r\n/g, '\n').trim();
      if (!trimmed) {
        pushToast('Введите текст комментария', { tone: 'neutral' });
        return false;
      }
      if (trimmed.length < COMMENT_MIN_LENGTH) {
        pushToast(`Минимум ${COMMENT_MIN_LENGTH} символов для комментария`, { tone: 'neutral' });
        return false;
      }
      if (trimmed.length > COMMENT_MAX_LENGTH) {
        pushToast(`Комментарий не должен превышать ${COMMENT_MAX_LENGTH} символов`, {
          tone: 'neutral',
        });
        return false;
      }

      const elapsedSincePost = Date.now() - lastCommentPostAtMs;
      if (lastCommentPostAtMs > 0 && elapsedSincePost < COMMENT_POST_COOLDOWN_MS) {
        const waitSec = Math.ceil((COMMENT_POST_COOLDOWN_MS - elapsedSincePost) / 1000);
        pushToast(`Подождите ${waitSec} сек. перед следующим комментарием`, { tone: 'neutral' });
        return false;
      }

      setSubmitting(true);
      try {
        const quota = await prepareQuotaTick(userId);
        if (!quota) return false;

        const commentId = buildInvertedCommentId();
        const createdAtMs = Date.now();
        const payload = sanitizeCommentForFirestore({
          threadId,
          uid: userId,
          profile,
          volumeId: params.volumeId,
          volumeLabel: params.volumeLabel,
          text: trimmed,
          hasSpoiler: params.hasSpoiler,
          createdAtMs,
        });

        const batch = writeBatch(db);
        batch.set(doc(db, 'commentThreads', threadId, 'comments', commentId), {
          ...payload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        batch.set(doc(db, 'recentComments', commentId), {
          ...payload,
          isPublic: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        batch.update(doc(db, 'users', userId), {
          quotaDay: quota.today,
          quotaCount: quota.nextCount,
          lastWriteAt: serverTimestamp(),
        });

        await batch.commit();
        const committedAt = Date.now();
        lastCommentPostAtMs = committedAt;

        const prevQuota = getSharedQuotaSnapshot(userId);
        setSharedQuotaSnapshot(userId, {
          ...prevQuota,
          quotaDay: quota.today,
          quotaCount: quota.nextCount,
          lastWriteAtMs: committedAt,
        });

        const newItem: CommentItem = {
          id: commentId,
          ...payload,
          updatedAtMs: committedAt,
        };
        const existing = threadCache.get(threadId);
        threadCache.set(threadId, {
          items: [newItem, ...(existing?.items ?? [])],
          lastDoc: existing?.lastDoc ?? null,
          hasMore: existing?.hasMore ?? false,
          loaded: true,
          fetchedAt: committedAt,
        });
        notifyThread(threadId);
        if (recentCommentsCache) {
          recentCommentsCache = {
            items: [newItem, ...recentCommentsCache.items.filter((c) => c.id !== commentId)],
            loaded: true,
            fetchedAt: committedAt,
          };
          notifyRecentComments();
        }
        const existingUserCache = userCommentsCache.get(userId);
        if (existingUserCache) {
          userCommentsCache.set(userId, {
            ...existingUserCache,
            items: [newItem, ...existingUserCache.items.filter((c) => c.id !== commentId)],
            loaded: true,
            fetchedAt: committedAt,
          });
          notifyUserComments(userId);
        }
        pushToast('Комментарий опубликован', { tone: 'success' });
        return true;
      } catch (err) {
        if (isQuotaOrPermissionError(err)) {
          console.warn('Comment post blocked by quota/cooldown rules:', err);
          pushToast('Превышен лимит или слишком частые отправки. Попробуйте чуть позже.', {
            tone: 'neutral',
          });
        } else {
          console.error('Failed to add comment:', err);
          pushToast('Не удалось отправить комментарий', { tone: 'neutral' });
        }
        return false;
      } finally {
        setSubmitting(false);
      }
    },
    [ensureCanWrite, threadId, prepareQuotaTick, profile, pushToast]
  );

  const editComment = useCallback(
    async (
      commentId: string,
      params: { text: string; hasSpoiler: boolean }
    ): Promise<boolean> => {
      const userId = ensureCanWrite();
      if (!userId || !isValidFirestoreId(threadId) || !isValidFirestoreId(commentId)) return false;

      const trimmed = params.text.replace(/\r\n/g, '\n').trim();
      if (!trimmed) {
        pushToast('Комментарий не может быть пустым', { tone: 'neutral' });
        return false;
      }
      if (trimmed.length < COMMENT_MIN_LENGTH) {
        pushToast(`Минимум ${COMMENT_MIN_LENGTH} символов для комментария`, { tone: 'neutral' });
        return false;
      }
      if (trimmed.length > COMMENT_MAX_LENGTH) {
        pushToast(`Комментарий не должен превышать ${COMMENT_MAX_LENGTH} символов`, {
          tone: 'neutral',
        });
        return false;
      }

      const prevEditMs = lastEditAtByIdRef.current[commentId] || 0;
      const existingItem = threadCache.get(threadId)?.items.find((c) => c.id === commentId);
      if (existingItem && !canEditComment(existingItem.createdAtMs)) {
        pushToast('Редактировать комментарий можно только в первые 10 минут после публикации', {
          tone: 'neutral',
        });
        return false;
      }
      const lastTouchMs = Math.max(prevEditMs, existingItem?.updatedAtMs ?? 0);
      if (lastTouchMs > 0 && Date.now() - lastTouchMs < COMMENT_EDIT_COOLDOWN_MS) {
        pushToast('Подождите пару секунд перед повторным редактированием', { tone: 'neutral' });
        return false;
      }

      setSubmitting(true);
      try {
        const quota = await prepareQuotaTick(userId);
        if (!quota) return false;

        const recentRef = doc(db, 'recentComments', commentId);
        let hasRecentMirror = false;
        try {
          const mirrorSnap = await getDoc(recentRef);
          hasRecentMirror = mirrorSnap.exists();
        } catch {
          hasRecentMirror = false;
        }

        const updatePayload = {
          text: trimmed,
          hasSpoiler: Boolean(params.hasSpoiler),
          edited: true,
          updatedAt: serverTimestamp(),
        };

        const batch = writeBatch(db);
        batch.update(doc(db, 'commentThreads', threadId, 'comments', commentId), updatePayload);
        if (hasRecentMirror) {
          batch.update(recentRef, updatePayload);
        }
        batch.update(doc(db, 'users', userId), {
          quotaDay: quota.today,
          quotaCount: quota.nextCount,
          lastWriteAt: serverTimestamp(),
        });

        await batch.commit();
        const committedAt = Date.now();
        lastEditAtByIdRef.current[commentId] = committedAt;

        const prevQuota = getSharedQuotaSnapshot(userId);
        setSharedQuotaSnapshot(userId, {
          ...prevQuota,
          quotaDay: quota.today,
          quotaCount: quota.nextCount,
          lastWriteAtMs: committedAt,
        });

        const cur = threadCache.get(threadId);
        if (cur) {
          threadCache.set(threadId, {
            ...cur,
            items: cur.items.map((c) =>
              c.id === commentId
                ? {
                    ...c,
                    text: trimmed,
                    hasSpoiler: Boolean(params.hasSpoiler),
                    edited: true,
                    updatedAtMs: committedAt,
                  }
                : c
            ),
          });
          notifyThread(threadId);
        }
        if (recentCommentsCache) {
          recentCommentsCache = {
            ...recentCommentsCache,
            items: recentCommentsCache.items.map((c) =>
              c.id === commentId
                ? {
                    ...c,
                    text: trimmed,
                    hasSpoiler: Boolean(params.hasSpoiler),
                    edited: true,
                    updatedAtMs: committedAt,
                  }
                : c
            ),
          };
          notifyRecentComments();
        }
        const curUserCache = userCommentsCache.get(userId);
        if (curUserCache) {
          userCommentsCache.set(userId, {
            ...curUserCache,
            items: curUserCache.items.map((c) =>
              c.id === commentId
                ? {
                    ...c,
                    text: trimmed,
                    hasSpoiler: Boolean(params.hasSpoiler),
                    edited: true,
                    updatedAtMs: committedAt,
                  }
                : c
            ),
          });
          notifyUserComments(userId);
        }
        pushToast('Комментарий обновлён', { tone: 'success' });
        return true;
      } catch (err) {
        if (isQuotaOrPermissionError(err)) {
          console.warn('Comment edit blocked by rules:', err);
          const expired = existingItem ? !canEditComment(existingItem.createdAtMs) : false;
          pushToast(
            expired
              ? 'Время редактирования (10 минут) истекло'
              : 'Редактировать можно только в первые 10 минут (пауза 3 сек. между правками)',
            { tone: 'neutral' }
          );
        } else {
          console.error('Failed to edit comment:', err);
          pushToast('Не удалось обновить комментарий', { tone: 'neutral' });
        }
        return false;
      } finally {
        setSubmitting(false);
      }
    },
    [ensureCanWrite, threadId, prepareQuotaTick, pushToast]
  );

  const deleteComment = useCallback(
    async (commentId: string): Promise<boolean> => {
      const userId = ensureCanWrite();
      if (!userId || !isValidFirestoreId(threadId) || !isValidFirestoreId(commentId)) return false;

      setSubmitting(true);
      try {
        const quota = await prepareQuotaTick(userId);
        if (!quota) return false;

        const recentRef = doc(db, 'recentComments', commentId);
        let hasRecentMirror = false;
        try {
          const mirrorSnap = await getDoc(recentRef);
          hasRecentMirror = mirrorSnap.exists();
        } catch {
          hasRecentMirror = false;
        }

        const batch = writeBatch(db);
        batch.delete(doc(db, 'commentThreads', threadId, 'comments', commentId));
        if (hasRecentMirror) {
          batch.delete(recentRef);
        }
        batch.update(doc(db, 'users', userId), {
          quotaDay: quota.today,
          quotaCount: quota.nextCount,
          lastWriteAt: serverTimestamp(),
        });

        await batch.commit();
        const committedAt = Date.now();

        const prevQuota = getSharedQuotaSnapshot(userId);
        setSharedQuotaSnapshot(userId, {
          ...prevQuota,
          quotaDay: quota.today,
          quotaCount: quota.nextCount,
          lastWriteAtMs: committedAt,
        });

        const cur = threadCache.get(threadId);
        if (cur) {
          threadCache.set(threadId, {
            ...cur,
            items: cur.items.filter((c) => c.id !== commentId),
          });
          notifyThread(threadId);
        }
        if (recentCommentsCache) {
          recentCommentsCache = {
            ...recentCommentsCache,
            items: recentCommentsCache.items.filter((c) => c.id !== commentId),
          };
          notifyRecentComments();
        }
        userCommentsCache.forEach((entry, cachedUid) => {
          if (entry.items.some((c) => c.id === commentId)) {
            userCommentsCache.set(cachedUid, {
              ...entry,
              items: entry.items.filter((c) => c.id !== commentId),
            });
            notifyUserComments(cachedUid);
          }
        });
        pushToast('Комментарий удалён', { tone: 'neutral' });
        return true;
      } catch (err) {
        if (isQuotaOrPermissionError(err)) {
          console.warn('Comment delete blocked by rules:', err);
          pushToast('Недостаточно прав или превышен лимит сохранений', { tone: 'neutral' });
        } else {
          console.error('Failed to delete comment:', err);
          pushToast('Не удалось удалить комментарий', { tone: 'neutral' });
        }
        return false;
      } finally {
        setSubmitting(false);
      }
    },
    [ensureCanWrite, threadId, prepareQuotaTick, pushToast]
  );

  return {
    comments,
    loading,
    loadingMore,
    submitting,
    loadError,
    loaded,
    hasMore,
    canModerate,
    loadComments,
    loadMore,
    addComment,
    editComment,
    deleteComment,
  };
}

interface UseRecentCommentsOptions {
  authUser: User | null;
  isCloudVerified: boolean;
  limitCount?: number;
}

export function useRecentComments({
  authUser,
  isCloudVerified,
  limitCount = 6,
}: UseRecentCommentsOptions) {
  const [, setVersion] = useState(0);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const uid = isCloudVerified && authUser ? authUser.uid : null;

  useEffect(() => {
    const cb = () => setVersion((v) => v + 1);
    recentSubscribers.add(cb);
    return () => {
      recentSubscribers.delete(cb);
    };
  }, []);

  const loadRecent = useCallback(
    async (forceRefresh = false) => {
      if (!uid) return;
      if (!forceRefresh && recentCommentsCache?.loaded) {
        return;
      }

      setLoading(true);
      setLoadError(null);
      try {
        const fetchLimit = Math.max(limitCount + 6, 12);
        const byId = new Map<string, CommentItem>();
        let mirrorSucceeded = false;

        // Primary zero-index newest-first mirror collection
        const recentQ = query(
          fsCollection(db, 'recentComments'),
          where('isPublic', '==', true),
          limit(fetchLimit)
        );
        const recentSnap = await getDocs(recentQ);
        mirrorSucceeded = true;
        recentSnap.forEach((docSnap) => {
          const parsed = parseCommentDoc(docSnap, '');
          if (parsed.threadId) {
            byId.set(parsed.id, parsed);
          }
        });

        // Best-effort historical fallback from thread subcollections when collection-group index is available
        if (byId.size < limitCount) {
          try {
            const legacyQ = query(
              collectionGroup(db, 'comments'),
              where('createdAtMs', '>=', 0),
              orderBy('createdAtMs', 'desc'),
              limit(fetchLimit)
            );
            const legacySnap = await getDocs(legacyQ);
            legacySnap.forEach((docSnap) => {
              if (byId.has(docSnap.id)) return;
              const parsed = parseCommentDoc(docSnap, '');
              if (parsed.threadId) {
                byId.set(parsed.id, parsed);
              }
            });
          } catch {
            // Silently ignore missing collection-group index; /recentComments handles all new comments
          }
        }

        if (mirrorSucceeded) {
          const merged = Array.from(byId.values()).sort((a, b) => b.createdAtMs - a.createdAtMs);
          recentCommentsCache = {
            items: merged,
            loaded: true,
            fetchedAt: Date.now(),
          };
          notifyRecentComments();
        }
      } catch (err) {
        console.error('Failed to load recent community comments:', err);
        setLoadError('Не удалось загрузить свежие комментарии');
      } finally {
        setLoading(false);
      }
    },
    [uid, limitCount]
  );

  useEffect(() => {
    if (uid) {
      void loadRecent(false);
    }
  }, [uid, loadRecent]);

  const cachedItems = recentCommentsCache?.items;
  const items = useMemo(
    () => (cachedItems && cachedItems.length > 0 ? cachedItems.slice(0, limitCount) : EMPTY_COMMENTS),
    [cachedItems, limitCount]
  );
  const loaded = Boolean(recentCommentsCache?.loaded);

  return {
    comments: items,
    loading,
    loaded,
    loadError,
    refresh: () => void loadRecent(true),
  };
}

interface UseUserCommentsOptions {
  authUser: User | null;
  isCloudVerified: boolean;
  pushToast?: (message: string, options?: { tone?: ToastItem['tone']; undo?: () => void }) => void;
}

export function useUserComments({
  authUser,
  isCloudVerified,
  pushToast,
}: UseUserCommentsOptions) {
  const [, setVersion] = useState(0);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const lastEditAtByIdRef = useRef<Record<string, number>>({});

  const uid = isCloudVerified && authUser ? authUser.uid : null;

  useEffect(() => {
    if (!uid) return;
    return subscribeUserComments(uid, () => setVersion((v) => v + 1));
  }, [uid]);

  const prepareQuotaTick = useCallback(
    async (userId: string): Promise<{ today: number; nextCount: number } | null> => {
      const snap = getSharedQuotaSnapshot(userId);
      const gap = Date.now() - snap.lastWriteAtMs;
      if (snap.lastWriteAtMs > 0 && gap < MIN_COMMIT_GAP_MS) {
        await sleep(MIN_COMMIT_GAP_MS - gap + 50);
      }

      const fresh = getSharedQuotaSnapshot(userId);
      const today = getUtcDayInt();
      const usedToday = fresh.quotaDay === today ? fresh.quotaCount : 0;
      if (usedToday + 1 > DAILY_WRITE_LIMIT) {
        pushToast?.(
          `Достигнут дневной лимит сохранений (${DAILY_WRITE_LIMIT} в сутки). Попробуйте завтра.`,
          { tone: 'neutral' }
        );
        return null;
      }
      return { today, nextCount: usedToday + 1 };
    },
    [pushToast]
  );

  const loadUserComments = useCallback(
    async (forceRefresh = false) => {
      if (!uid) return;
      if (!forceRefresh && userCommentsCache.get(uid)?.loaded) {
        return;
      }

      setLoading(true);
      setLoadError(null);
      try {
        const byId = new Map<string, CommentItem>();
        const recentQ = query(
          fsCollection(db, 'recentComments'),
          where('uid', '==', uid),
          limit(USER_COMMENTS_PAGE_SIZE)
        );
        const recentSnap = await getDocs(recentQ);
        recentSnap.forEach((docSnap) => {
          const parsed = parseCommentDoc(docSnap, '');
          if (parsed.threadId) {
            byId.set(parsed.id, parsed);
          }
        });

        // Best-effort historical fallback from thread subcollections when collection-group index exists
        try {
          const legacyQ = query(
            collectionGroup(db, 'comments'),
            where('uid', '==', uid),
            limit(100)
          );
          const legacySnap = await getDocs(legacyQ);
          legacySnap.forEach((docSnap) => {
            if (byId.has(docSnap.id)) return;
            const parsed = parseCommentDoc(docSnap, '');
            if (parsed.threadId) {
              byId.set(parsed.id, parsed);
            }
          });
        } catch {
          // Silently ignore missing collection-group index; /recentComments covers all synced comments
        }

        const merged = Array.from(byId.values()).sort((a, b) => b.createdAtMs - a.createdAtMs);
        const lastDoc =
          recentSnap.docs.length > 0 ? recentSnap.docs[recentSnap.docs.length - 1] : null;
        userCommentsCache.set(uid, {
          items: merged,
          lastDoc,
          hasMore: recentSnap.docs.length === USER_COMMENTS_PAGE_SIZE,
          loaded: true,
          fetchedAt: Date.now(),
        });
        notifyUserComments(uid);
      } catch (err) {
        console.error('Failed to load user comments:', err);
        setLoadError('Не удалось загрузить ваши комментарии');
      } finally {
        setLoading(false);
      }
    },
    [uid]
  );

  useEffect(() => {
    if (uid) {
      void loadUserComments(false);
    }
  }, [uid, loadUserComments]);

  const loadMore = useCallback(async () => {
    if (!uid || loadingMore) return;
    const entry = userCommentsCache.get(uid);
    if (!entry || !entry.hasMore || !entry.lastDoc) return;

    setLoadingMore(true);
    try {
      const nextQ = query(
        fsCollection(db, 'recentComments'),
        where('uid', '==', uid),
        startAfter(entry.lastDoc),
        limit(USER_COMMENTS_PAGE_SIZE)
      );
      const snap = await getDocs(nextQ);
      const existingIds = new Set(entry.items.map((c) => c.id));
      const added: CommentItem[] = [];
      snap.forEach((docSnap) => {
        if (existingIds.has(docSnap.id)) return;
        const parsed = parseCommentDoc(docSnap, '');
        if (parsed.threadId) {
          added.push(parsed);
        }
      });

      const merged = [...entry.items, ...added].sort((a, b) => b.createdAtMs - a.createdAtMs);
      userCommentsCache.set(uid, {
        items: merged,
        lastDoc: snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : entry.lastDoc,
        hasMore: snap.docs.length === USER_COMMENTS_PAGE_SIZE,
        loaded: true,
        fetchedAt: Date.now(),
      });
      notifyUserComments(uid);
    } catch (err) {
      console.error('Failed to load more user comments:', err);
    } finally {
      setLoadingMore(false);
    }
  }, [uid, loadingMore]);

  const editUserComment = useCallback(
    async (
      item: CommentItem,
      params: { text: string; hasSpoiler: boolean }
    ): Promise<boolean> => {
      if (!uid || item.uid !== uid) return false;
      if (!isValidFirestoreId(item.threadId) || !isValidFirestoreId(item.id)) return false;

      if (!canEditComment(item.createdAtMs)) {
        pushToast?.('Редактировать комментарий можно только в первые 10 минут после публикации', {
          tone: 'neutral',
        });
        return false;
      }

      const trimmed = params.text.replace(/\r\n/g, '\n').trim();
      if (!trimmed) {
        pushToast?.('Комментарий не может быть пустым', { tone: 'neutral' });
        return false;
      }
      if (trimmed.length < COMMENT_MIN_LENGTH) {
        pushToast?.(`Минимум ${COMMENT_MIN_LENGTH} символов для комментария`, { tone: 'neutral' });
        return false;
      }
      if (trimmed.length > COMMENT_MAX_LENGTH) {
        pushToast?.(`Комментарий не должен превышать ${COMMENT_MAX_LENGTH} символов`, {
          tone: 'neutral',
        });
        return false;
      }

      const prevEditMs = lastEditAtByIdRef.current[item.id] || 0;
      const lastTouchMs = Math.max(prevEditMs, item.updatedAtMs || 0);
      if (lastTouchMs > 0 && Date.now() - lastTouchMs < COMMENT_EDIT_COOLDOWN_MS) {
        pushToast?.('Подождите пару секунд перед повторным редактированием', { tone: 'neutral' });
        return false;
      }

      setSubmitting(true);
      try {
        const quota = await prepareQuotaTick(uid);
        if (!quota) return false;

        const recentRef = doc(db, 'recentComments', item.id);
        let hasRecentMirror = false;
        try {
          const mirrorSnap = await getDoc(recentRef);
          hasRecentMirror = mirrorSnap.exists();
        } catch {
          hasRecentMirror = false;
        }

        const updatePayload = {
          text: trimmed,
          hasSpoiler: Boolean(params.hasSpoiler),
          edited: true,
          updatedAt: serverTimestamp(),
        };

        const batch = writeBatch(db);
        batch.update(doc(db, 'commentThreads', item.threadId, 'comments', item.id), updatePayload);
        if (hasRecentMirror) {
          batch.update(recentRef, updatePayload);
        }
        batch.update(doc(db, 'users', uid), {
          quotaDay: quota.today,
          quotaCount: quota.nextCount,
          lastWriteAt: serverTimestamp(),
        });

        await batch.commit();
        const committedAt = Date.now();
        lastEditAtByIdRef.current[item.id] = committedAt;

        const prevQuota = getSharedQuotaSnapshot(uid);
        setSharedQuotaSnapshot(uid, {
          ...prevQuota,
          quotaDay: quota.today,
          quotaCount: quota.nextCount,
          lastWriteAtMs: committedAt,
        });

        const patchComment = (c: CommentItem): CommentItem =>
          c.id === item.id
            ? {
                ...c,
                text: trimmed,
                hasSpoiler: Boolean(params.hasSpoiler),
                edited: true,
                updatedAtMs: committedAt,
              }
            : c;

        const curThread = threadCache.get(item.threadId);
        if (curThread) {
          threadCache.set(item.threadId, {
            ...curThread,
            items: curThread.items.map(patchComment),
          });
          notifyThread(item.threadId);
        }
        if (recentCommentsCache) {
          recentCommentsCache = {
            ...recentCommentsCache,
            items: recentCommentsCache.items.map(patchComment),
          };
          notifyRecentComments();
        }
        const curUserCache = userCommentsCache.get(uid);
        if (curUserCache) {
          userCommentsCache.set(uid, {
            ...curUserCache,
            items: curUserCache.items.map(patchComment),
          });
          notifyUserComments(uid);
        }
        pushToast?.('Комментарий обновлён', { tone: 'success' });
        return true;
      } catch (err) {
        if (isQuotaOrPermissionError(err)) {
          console.warn('Profile comment edit blocked by rules:', err);
          const expired = !canEditComment(item.createdAtMs);
          pushToast?.(
            expired
              ? 'Время редактирования (10 минут) истекло'
              : 'Редактировать можно только в первые 10 минут (пауза 3 сек. между правками)',
            { tone: 'neutral' }
          );
        } else {
          console.error('Failed to edit user comment:', err);
          pushToast?.('Не удалось обновить комментарий', { tone: 'neutral' });
        }
        return false;
      } finally {
        setSubmitting(false);
      }
    },
    [uid, prepareQuotaTick, pushToast]
  );

  const deleteUserComment = useCallback(
    async (item: CommentItem): Promise<boolean> => {
      if (!uid || item.uid !== uid) return false;
      if (!isValidFirestoreId(item.threadId) || !isValidFirestoreId(item.id)) return false;

      setSubmitting(true);
      try {
        const quota = await prepareQuotaTick(uid);
        if (!quota) return false;

        const recentRef = doc(db, 'recentComments', item.id);
        let hasRecentMirror = false;
        try {
          const mirrorSnap = await getDoc(recentRef);
          hasRecentMirror = mirrorSnap.exists();
        } catch {
          hasRecentMirror = false;
        }

        const batch = writeBatch(db);
        batch.delete(doc(db, 'commentThreads', item.threadId, 'comments', item.id));
        if (hasRecentMirror) {
          batch.delete(recentRef);
        }
        batch.update(doc(db, 'users', uid), {
          quotaDay: quota.today,
          quotaCount: quota.nextCount,
          lastWriteAt: serverTimestamp(),
        });

        await batch.commit();
        const committedAt = Date.now();

        const prevQuota = getSharedQuotaSnapshot(uid);
        setSharedQuotaSnapshot(uid, {
          ...prevQuota,
          quotaDay: quota.today,
          quotaCount: quota.nextCount,
          lastWriteAtMs: committedAt,
        });

        const curThread = threadCache.get(item.threadId);
        if (curThread) {
          threadCache.set(item.threadId, {
            ...curThread,
            items: curThread.items.filter((c) => c.id !== item.id),
          });
          notifyThread(item.threadId);
        }
        if (recentCommentsCache) {
          recentCommentsCache = {
            ...recentCommentsCache,
            items: recentCommentsCache.items.filter((c) => c.id !== item.id),
          };
          notifyRecentComments();
        }
        const curUserCache = userCommentsCache.get(uid);
        if (curUserCache) {
          userCommentsCache.set(uid, {
            ...curUserCache,
            items: curUserCache.items.filter((c) => c.id !== item.id),
          });
          notifyUserComments(uid);
        }
        pushToast?.('Комментарий удалён', { tone: 'neutral' });
        return true;
      } catch (err) {
        if (isQuotaOrPermissionError(err)) {
          console.warn('Profile comment delete blocked by rules:', err);
          pushToast?.('Недостаточно прав или превышен лимит сохранений', { tone: 'neutral' });
        } else {
          console.error('Failed to delete user comment:', err);
          pushToast?.('Не удалось удалить комментарий', { tone: 'neutral' });
        }
        return false;
      } finally {
        setSubmitting(false);
      }
    },
    [uid, prepareQuotaTick, pushToast]
  );

  const cached = uid ? userCommentsCache.get(uid) : undefined;
  return {
    comments: cached?.items ?? EMPTY_COMMENTS,
    loading,
    loadingMore,
    submitting,
    loaded: Boolean(cached?.loaded),
    hasMore: Boolean(cached?.hasMore),
    loadError,
    loadMore,
    refresh: () => void loadUserComments(true),
    editUserComment,
    deleteUserComment,
  };
}
