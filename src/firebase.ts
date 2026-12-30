import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import {
  getFirestore,
  initializeFirestore,
  memoryLocalCache,
  type Firestore,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import type { ActivityItem, CollectionEntry, UserProfile } from './types';

const app = initializeApp(firebaseConfig);

function createFirestoreDb(): Firestore {
  try {
    return initializeFirestore(
      app,
      {
        localCache: memoryLocalCache(),
        experimentalForceLongPolling: true,
      },
      firebaseConfig.firestoreDatabaseId
    );
  } catch {
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
}

export const db = createFirestoreDb();
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const DAILY_WRITE_LIMIT = 300;
export const COMMENT_MIN_LENGTH = 10;
export const COMMENT_MAX_LENGTH = 1000;

export interface SharedQuotaSnapshot {
  quotaDay: number;
  quotaCount: number;
  lastWriteAtMs: number;
  updatedAtMs: number;
}

const sharedQuotaByUid = new Map<string, SharedQuotaSnapshot>();

export function getSharedQuotaSnapshot(uid: string): SharedQuotaSnapshot {
  return (
    sharedQuotaByUid.get(uid) || {
      quotaDay: 0,
      quotaCount: 0,
      lastWriteAtMs: 0,
      updatedAtMs: 0,
    }
  );
}

export function setSharedQuotaSnapshot(uid: string, next: SharedQuotaSnapshot): void {
  sharedQuotaByUid.set(uid, next);
}

export function clearSharedQuotaSnapshot(uid?: string | null): void {
  if (uid) {
    sharedQuotaByUid.delete(uid);
  } else {
    sharedQuotaByUid.clear();
  }
}

export function buildInvertedCommentId(): string {
  const inverted = Math.max(0, 9999999999999 - Date.now())
    .toString()
    .padStart(13, '0');
  const suffix = Math.random().toString(36).slice(2, 8);
  return `c_${inverted}_${suffix}`;
}

export function getUtcDayInt(date: Date = new Date()): number {
  return (
    date.getUTCFullYear() * 10000 +
    (date.getUTCMonth() + 1) * 100 +
    date.getUTCDate()
  );
}

export function isQuotaOrPermissionError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const code = 'code' in error ? String((error as { code?: unknown }).code) : '';
  const msg = 'message' in error ? String((error as { message?: unknown }).message) : '';
  return (
    code === 'permission-denied' ||
    code === 'resource-exhausted' ||
    msg.includes('Missing or insufficient permissions') ||
    msg.includes('PERMISSION_DENIED')
  );
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// --- Strict Payload Sanitizers (Synchronized with firebase-blueprint.json & firestore.rules) ---

const VALID_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;

export function isValidFirestoreId(id: string): boolean {
  return VALID_ID_RE.test(id);
}

export function sanitizeUsername(raw: string, fallbackUid?: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-zA-Z0-9_.-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);
  if (cleaned.length >= 1) return cleaned;
  if (fallbackUid) return `user_${fallbackUid.slice(0, 8)}`;
  return 'manga_collector';
}

export interface PresetAvatarOption {
  id: string;
  label: string;
  src: string;
}

export const PRESET_AVATARS: readonly PresetAvatarOption[] = [
  { id: 'ramen', label: 'Рамен', src: '/avatars/ramen.webp' },
  { id: 'cat', label: 'Кот-читатель', src: '/avatars/cat.webp' },
  { id: 'kitsune', label: 'Кицунэ', src: '/avatars/kitsune.webp' },
  { id: 'shiba', label: 'Сиба', src: '/avatars/shiba.webp' },
  { id: 'daruma', label: 'Дарума', src: '/avatars/daruma.webp' },
  { id: 'sakura', label: 'Сакура', src: '/avatars/sakura.webp' },
] as const;

const PRESET_AVATAR_SET = new Set<string>(PRESET_AVATARS.map((a) => a.src));
const GOOGLE_AVATAR_HOST_RE = /^[a-z0-9-]+\.googleusercontent\.com$/i;

export function sanitizeAvatarUrl(raw: string): string {
  const trimmed = String(raw || '').trim().slice(0, 500);
  if (!trimmed || /[\u0000-\u001F\u007F\s]/.test(trimmed) || trimmed.includes('..')) return '';

  if (PRESET_AVATAR_SET.has(trimmed)) {
    return trimmed;
  }

  try {
    const parsed = new URL(trimmed);
    if (
      parsed.protocol === 'https:' &&
      !parsed.username &&
      !parsed.password &&
      !parsed.port &&
      GOOGLE_AVATAR_HOST_RE.test(parsed.hostname)
    ) {
      return parsed.toString().slice(0, 500);
    }
    return '';
  } catch {
    return '';
  }
}

export function sanitizeProfileForFirestore(
  profile: UserProfile,
  uid: string
): {
  uid: string;
  displayName: string;
  username: string;
  avatarUrl: string;
  favoriteGenre: string;
  bio: string;
} {
  const displayName = (profile.displayName || '').trim().slice(0, 80) || 'Коллекционер';
  const username = sanitizeUsername(profile.username || '', uid);
  const avatarUrl = sanitizeAvatarUrl(profile.avatarUrl || '');
  const favoriteGenre = (profile.favoriteGenre || '').trim().slice(0, 100);
  const bio = (profile.bio || '').trim().slice(0, 400);

  return {
    uid,
    displayName,
    username,
    avatarUrl,
    favoriteGenre,
    bio,
  };
}

export function sanitizeCollectionEntryForFirestore(
  entry: CollectionEntry,
  uid: string,
  volumeId: string
): {
  uid: string;
  volumeId: string;
  owned: boolean;
  read: boolean;
  wishlist: boolean;
  rating: number;
  readAt: number;
  ownedAt: number;
} {
  const ratingRaw = typeof entry.rating === 'number' && Number.isFinite(entry.rating) ? entry.rating : 0;
  const rating = Math.max(0, Math.min(10, Math.round(ratingRaw)));
  const readAt =
    typeof entry.readAt === 'number' && Number.isFinite(entry.readAt) && entry.readAt > 0
      ? Math.round(entry.readAt)
      : 0;
  const ownedAt =
    typeof entry.ownedAt === 'number' && Number.isFinite(entry.ownedAt) && entry.ownedAt > 0
      ? Math.round(entry.ownedAt)
      : 0;

  return {
    uid,
    volumeId,
    owned: Boolean(entry.owned),
    read: Boolean(entry.read),
    wishlist: Boolean(entry.wishlist),
    rating,
    readAt,
    ownedAt,
  };
}

export function sanitizeActivityForFirestore(
  act: ActivityItem,
  uid: string
): {
  uid: string;
  type: ActivityItem['type'];
  volumeId: string;
  volumeTitle: string;
  volumeNumber: string;
  rating: number;
  createdAtMs: number;
} {
  const ratingRaw = typeof act.rating === 'number' && Number.isFinite(act.rating) ? act.rating : 0;
  return {
    uid,
    type: act.type,
    volumeId: String(act.volumeId || '').slice(0, 128),
    volumeTitle: String(act.volumeTitle || 'Том').trim().slice(0, 200) || 'Том',
    volumeNumber:
      act.volumeNumber !== undefined && act.volumeNumber !== null
        ? String(act.volumeNumber).trim().slice(0, 32)
        : '',
    rating: Math.max(0, Math.min(10, Math.round(ratingRaw))),
    createdAtMs:
      typeof act.createdAtMs === 'number' && Number.isFinite(act.createdAtMs) && act.createdAtMs >= 0
        ? Math.round(act.createdAtMs)
        : Date.now(),
  };
}

export function sanitizeCommentForFirestore(input: {
  threadId: string;
  uid: string;
  profile: UserProfile | null;
  volumeId?: string;
  volumeLabel?: string;
  text: string;
  hasSpoiler: boolean;
  createdAtMs?: number;
}): {
  threadId: string;
  uid: string;
  authorName: string;
  authorUsername: string;
  authorAvatarUrl: string;
  volumeId: string;
  volumeLabel: string;
  text: string;
  hasSpoiler: boolean;
  edited: boolean;
  createdAtMs: number;
} {
  const cleanText = String(input.text || '')
    .replace(/\r\n/g, '\n')
    .trim()
    .slice(0, COMMENT_MAX_LENGTH);
  const rawVolId = String(input.volumeId || '').trim();
  const volumeId = rawVolId && isValidFirestoreId(rawVolId) ? rawVolId : '';
  const volumeLabel = volumeId ? String(input.volumeLabel || '').trim().slice(0, 32) : '';

  return {
    threadId: input.threadId,
    uid: input.uid,
    authorName: (input.profile?.displayName || '').trim().slice(0, 80) || 'Коллекционер',
    authorUsername: sanitizeUsername(input.profile?.username || '', input.uid),
    authorAvatarUrl: sanitizeAvatarUrl(input.profile?.avatarUrl || ''),
    volumeId,
    volumeLabel,
    text: cleanText,
    hasSpoiler: Boolean(input.hasSpoiler),
    edited: false,
    createdAtMs:
      typeof input.createdAtMs === 'number' && Number.isFinite(input.createdAtMs) && input.createdAtMs >= 0
        ? Math.round(input.createdAtMs)
        : Date.now(),
  };
}
