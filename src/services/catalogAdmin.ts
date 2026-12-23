import type { User } from 'firebase/auth';
import {
  collection as fsCollection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  db,
  handleFirestoreError,
  isValidFirestoreId,
  OperationType,
} from '../firebase';
import type { MangaVolume, SeriesRecord } from '../types';

const adminCache = new Map<string, boolean>();
const adminInFlight = new Map<string, Promise<boolean>>();

export async function checkIsCatalogAdmin(user: User | null | undefined): Promise<boolean> {
  if (!user || !user.emailVerified) return false;

  const uid = user.uid;
  if (adminCache.has(uid)) {
    return Boolean(adminCache.get(uid));
  }
  const pending = adminInFlight.get(uid);
  if (pending) return pending;

  const task = getDoc(doc(db, 'admins', uid))
    .then((snap) => {
      const result = snap.exists();
      adminCache.set(uid, result);
      return result;
    })
    .catch(() => {
      adminCache.set(uid, false);
      return false;
    })
    .finally(() => {
      adminInFlight.delete(uid);
    });

  adminInFlight.set(uid, task);
  return task;
}

export function clearCatalogAdminCache(): void {
  adminCache.clear();
  adminInFlight.clear();
}

const CYRILLIC_MAP: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z',
  и: 'i', й: 'j', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r',
  с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'c', ч: 'ch', ш: 'sh', щ: 'shch',
  ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya',
};

export function slugifyCatalogId(raw: string, fallbackPrefix = 'vol'): string {
  const lower = String(raw || '').trim().toLowerCase();
  let out = '';
  for (const ch of lower) {
    if (ch in CYRILLIC_MAP) {
      out += CYRILLIC_MAP[ch];
    } else if (/[a-z0-9]/.test(ch)) {
      out += ch;
    } else if (/[\s_.-]/.test(ch)) {
      out += '-';
    }
  }
  const cleaned = out
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 100);
  if (cleaned && isValidFirestoreId(cleaned)) return cleaned;
  return `${fallbackPrefix}-${Date.now().toString(36)}`;
}

export function buildSeriesDocId(seriesName: string): string {
  const slug = slugifyCatalogId(seriesName, 'series');
  return `series_${slug}`.slice(0, 128);
}

const CONTROL_CHARS_RE = /[\u0000-\u001F\u007F]/;

function sanitizeOptionalHttpUrl(raw?: string | null, maxLen = 500): string {
  const trimmed = String(raw || '').trim().slice(0, maxLen);
  if (!trimmed || CONTROL_CHARS_RE.test(trimmed)) return '';
  try {
    const parsed = new URL(trimmed);
    if ((parsed.protocol === 'https:' || parsed.protocol === 'http:') && parsed.hostname) {
      return parsed.toString().slice(0, maxLen);
    }
    return '';
  } catch {
    return '';
  }
}

export function sanitizeCoverRef(raw?: string | null): string {
  const trimmed = String(raw || '').trim().slice(0, 600);
  if (!trimmed || CONTROL_CHARS_RE.test(trimmed) || trimmed.includes('..') || trimmed.includes('\\')) {
    return '';
  }
  if (/^https?:\/\//i.test(trimmed)) {
    return sanitizeOptionalHttpUrl(trimmed, 600);
  }
  if (/^\/[a-zA-Z0-9_./-]+$/.test(trimmed) || /^covers\/[a-zA-Z0-9_./-]+$/.test(trimmed)) {
    return trimmed;
  }
  return '';
}

function sanitizeMedalRef(raw?: string | null): string {
  const trimmed = String(raw || '').trim().slice(0, 500);
  if (!trimmed || CONTROL_CHARS_RE.test(trimmed) || trimmed.includes('..') || trimmed.includes('\\')) {
    return '';
  }
  if (/^https?:\/\//i.test(trimmed)) {
    return sanitizeOptionalHttpUrl(trimmed, 500);
  }
  if (/^\/[a-zA-Z0-9_./-]+$/.test(trimmed) || /^medals\/[a-zA-Z0-9_./-]+$/.test(trimmed)) {
    return trimmed;
  }
  return '';
}

export interface CloudCatalogVolumeRecord extends MangaVolume {
  deleted: boolean;
  isPublished: boolean;
  updatedBy: string;
  updatedAtMs?: number;
}

export interface CloudCatalogSeriesRecord extends SeriesRecord {
  isPublished: boolean;
  updatedBy: string;
  updatedAtMs?: number;
}

export interface SanitizedCatalogVolumePayload {
  id: string;
  t: string;
  series: string;
  a: string[];
  g: string[];
  v: string;
  p: number;
  y: string;
  isbn: string;
  pub: string;
  c: string;
  desc: string;
  type: string;
  ageRating: string;
  status: string;
  oneshot: boolean;
  binding: string;
  ozonUrl: string;
  wbUrl: string;
  chitaiUrl: string;
  deleted: boolean;
  isPublished: boolean;
  updatedBy: string;
}

export function sanitizeCatalogVolumeForFirestore(
  volume: MangaVolume,
  uid: string,
  options?: { deleted?: boolean }
): SanitizedCatalogVolumePayload {
  const rawId = String(volume.id || '').trim();
  const id = isValidFirestoreId(rawId)
    ? rawId
    : slugifyCatalogId(`${volume.series || volume.t}-${volume.v ?? ''}`, 'vol');

  const title = String(volume.t || '').trim().slice(0, 200);
  if (!title) {
    throw new Error('Укажите название тома');
  }

  const oneshot = Boolean(volume.oneshot);
  const series = oneshot ? '' : String(volume.series || '').trim().slice(0, 200);
  const v = oneshot
    ? ''
    : volume.v !== undefined && volume.v !== null
      ? String(volume.v).trim().slice(0, 32)
      : '';

  const authors = Array.isArray(volume.a)
    ? volume.a
        .map((s) => String(s || '').trim().slice(0, 120))
        .filter(Boolean)
        .slice(0, 20)
    : [];

  const genres = Array.isArray(volume.g)
    ? volume.g
        .map((s) => String(s || '').trim().slice(0, 80))
        .filter(Boolean)
        .slice(0, 25)
    : [];

  const pagesNum = Number(volume.p);
  const p =
    Number.isFinite(pagesNum) && pagesNum > 0
      ? Math.min(10000, Math.round(pagesNum))
      : 0;

  return {
    id,
    t: title,
    series,
    a: authors,
    g: genres,
    v,
    p,
    y: volume.y !== undefined && volume.y !== null ? String(volume.y).trim().slice(0, 16) : '',
    isbn: String(volume.isbn || '').trim().slice(0, 40),
    pub: String(volume.pub || '').trim().slice(0, 120),
    c: sanitizeCoverRef(volume.c),
    desc: String(volume.desc || '').replace(/\r\n/g, '\n').trim().slice(0, 4000),
    type: String(volume.type || 'Манга').trim().slice(0, 60),
    ageRating: String(volume.ageRating || '').trim().slice(0, 16),
    status: oneshot ? '' : String(volume.status || '').trim().slice(0, 60),
    oneshot,
    binding: String(volume.binding || '').trim().slice(0, 80),
    ozonUrl: sanitizeOptionalHttpUrl(volume.ozonUrl, 500),
    wbUrl: sanitizeOptionalHttpUrl(volume.wbUrl, 500),
    chitaiUrl: sanitizeOptionalHttpUrl(volume.chitaiUrl, 500),
    deleted: Boolean(options?.deleted),
    isPublished: true,
    updatedBy: uid,
  };
}

export interface SanitizedCatalogSeriesPayload {
  id: string;
  name: string;
  status: string;
  desc: string;
  medal: string;
  isPublished: boolean;
  updatedBy: string;
}

export function sanitizeCatalogSeriesForFirestore(
  series: SeriesRecord,
  uid: string
): SanitizedCatalogSeriesPayload {
  const name = String(series.name || '').trim().slice(0, 200);
  if (!name) {
    throw new Error('Укажите название серии');
  }
  const rawId = String(series.id || '').trim();
  const id = isValidFirestoreId(rawId) ? rawId : buildSeriesDocId(name);

  return {
    id,
    name,
    status: String(series.status || '').trim().slice(0, 60),
    desc: String(series.desc || '').replace(/\r\n/g, '\n').trim().slice(0, 4000),
    medal: sanitizeMedalRef(series.medal),
    isPublished: true,
    updatedBy: uid,
  };
}

function readTimestampMs(raw: unknown): number {
  if (raw && typeof raw === 'object' && 'toMillis' in raw && typeof (raw as { toMillis: () => number }).toMillis === 'function') {
    return (raw as { toMillis: () => number }).toMillis();
  }
  return 0;
}

export async function fetchCloudCatalogOverlays(): Promise<{
  volumes: CloudCatalogVolumeRecord[];
  series: CloudCatalogSeriesRecord[];
}> {
  const volQuery = query(
    fsCollection(db, 'catalogVolumes'),
    where('isPublished', '==', true),
    limit(300)
  );
  const seriesQuery = query(
    fsCollection(db, 'catalogSeries'),
    where('isPublished', '==', true),
    limit(300)
  );

  let volSnap;
  let seriesSnap;
  try {
    [volSnap, seriesSnap] = await Promise.all([getDocs(volQuery), getDocs(seriesQuery)]);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'catalogVolumes|catalogSeries');
  }

  const volumes: CloudCatalogVolumeRecord[] = volSnap.docs.map((d) => {
    const data = d.data();
    const rawV = String(data.v || '').trim();
    const numericV = /^\d+(\.\d+)?$/.test(rawV) ? Number(rawV) : rawV;
    return {
      id: String(data.id || d.id),
      t: String(data.t || ''),
      series: String(data.series || '') || undefined,
      a: Array.isArray(data.a) ? data.a.map(String) : [],
      g: Array.isArray(data.g) ? data.g.map(String) : [],
      v: rawV ? numericV : undefined,
      p: typeof data.p === 'number' && data.p > 0 ? data.p : undefined,
      y: String(data.y || '') || undefined,
      isbn: String(data.isbn || '') || undefined,
      pub: String(data.pub || '') || undefined,
      c: String(data.c || '') || undefined,
      desc: String(data.desc || '') || undefined,
      type: String(data.type || '') || undefined,
      ageRating: String(data.ageRating || '') || undefined,
      status: String(data.status || '') || undefined,
      oneshot: Boolean(data.oneshot),
      binding: String(data.binding || '') || undefined,
      ozonUrl: String(data.ozonUrl || '') || undefined,
      wbUrl: String(data.wbUrl || '') || undefined,
      chitaiUrl: String(data.chitaiUrl || '') || undefined,
      deleted: Boolean(data.deleted),
      isPublished: Boolean(data.isPublished),
      updatedBy: String(data.updatedBy || ''),
      updatedAtMs: readTimestampMs(data.updatedAt),
    };
  });

  const series: CloudCatalogSeriesRecord[] = seriesSnap.docs.map((d) => {
    const data = d.data();
    return {
      id: String(data.id || d.id),
      name: String(data.name || ''),
      status: String(data.status || '') || undefined,
      desc: String(data.desc || '') || undefined,
      medal: String(data.medal || '') || undefined,
      isPublished: Boolean(data.isPublished),
      updatedBy: String(data.updatedBy || ''),
      updatedAtMs: readTimestampMs(data.updatedAt),
    };
  });

  return { volumes, series };
}

export async function saveCloudCatalogVolume(
  volume: MangaVolume,
  uid: string,
  options?: { deleted?: boolean }
): Promise<CloudCatalogVolumeRecord> {
  const payload = sanitizeCatalogVolumeForFirestore(volume, uid, options);
  const path = `catalogVolumes/${payload.id}`;
  const ref = doc(db, 'catalogVolumes', payload.id);

  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      const { id: _immutableId, ...updatable } = payload;
      await updateDoc(ref, {
        ...updatable,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }

  const rawV = payload.v;
  const numericV = /^\d+(\.\d+)?$/.test(rawV) ? Number(rawV) : rawV;
  return {
    id: payload.id,
    t: payload.t,
    series: payload.series || undefined,
    a: payload.a,
    g: payload.g,
    v: rawV ? numericV : undefined,
    p: payload.p > 0 ? payload.p : undefined,
    y: payload.y || undefined,
    isbn: payload.isbn || undefined,
    pub: payload.pub || undefined,
    c: payload.c || undefined,
    desc: payload.desc || undefined,
    type: payload.type || undefined,
    ageRating: payload.ageRating || undefined,
    status: payload.status || undefined,
    oneshot: payload.oneshot,
    binding: payload.binding || undefined,
    ozonUrl: payload.ozonUrl || undefined,
    wbUrl: payload.wbUrl || undefined,
    chitaiUrl: payload.chitaiUrl || undefined,
    deleted: payload.deleted,
    isPublished: payload.isPublished,
    updatedBy: payload.updatedBy,
    updatedAtMs: Date.now(),
  };
}

export async function deleteCloudCatalogVolume(volumeId: string): Promise<void> {
  if (!isValidFirestoreId(volumeId)) {
    throw new Error('Некорректный ID тома');
  }
  const path = `catalogVolumes/${volumeId}`;
  try {
    await deleteDoc(doc(db, 'catalogVolumes', volumeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveCloudCatalogSeries(
  series: SeriesRecord,
  uid: string
): Promise<CloudCatalogSeriesRecord> {
  const payload = sanitizeCatalogSeriesForFirestore(series, uid);
  const path = `catalogSeries/${payload.id}`;
  const ref = doc(db, 'catalogSeries', payload.id);

  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      const { id: _immutableId, ...updatable } = payload;
      await updateDoc(ref, {
        ...updatable,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }

  return {
    id: payload.id,
    name: payload.name,
    status: payload.status || undefined,
    desc: payload.desc || undefined,
    medal: payload.medal || undefined,
    isPublished: payload.isPublished,
    updatedBy: payload.updatedBy,
    updatedAtMs: Date.now(),
  };
}

export async function deleteCloudCatalogSeries(seriesId: string): Promise<void> {
  if (!isValidFirestoreId(seriesId)) {
    throw new Error('Некорректный ID серии');
  }
  const path = `catalogSeries/${seriesId}`;
  try {
    await deleteDoc(doc(db, 'catalogSeries', seriesId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function mergeHybridCatalog(
  baseVolumes: MangaVolume[],
  baseSeries: SeriesRecord[],
  cloudVolumes: CloudCatalogVolumeRecord[],
  cloudSeries: CloudCatalogSeriesRecord[]
): { volumes: MangaVolume[]; seriesDb: SeriesRecord[] } {
  // 1. Merge series records (local base + Firestore overrides by id or normalized name)
  const seriesByName = new Map<string, SeriesRecord>();
  const mergedSeries: SeriesRecord[] = [];

  for (const s of baseSeries) {
    const copy = { ...s };
    mergedSeries.push(copy);
    const key = (copy.name || '').trim().toLowerCase();
    if (key) seriesByName.set(key, copy);
  }

  for (const cs of cloudSeries) {
    const key = (cs.name || '').trim().toLowerCase();
    const existingById = mergedSeries.find((s) => s.id === cs.id);
    const target = existingById || (key ? seriesByName.get(key) : undefined);
    if (target) {
      target.name = cs.name || target.name;
      if (cs.status !== undefined) target.status = cs.status || undefined;
      if (cs.desc !== undefined && cs.desc !== '') target.desc = cs.desc;
      if (cs.medal !== undefined && cs.medal !== '') target.medal = cs.medal;
    } else {
      const added: SeriesRecord = {
        id: cs.id,
        name: cs.name,
        status: cs.status,
        desc: cs.desc,
        medal: cs.medal,
      };
      mergedSeries.push(added);
      if (key) seriesByName.set(key, added);
    }
  }

  // 2. Merge volumes (local base + Firestore additions / updates / soft-deletes)
  const cloudById = new Map<string, CloudCatalogVolumeRecord>();
  for (const cv of cloudVolumes) {
    cloudById.set(cv.id, cv);
  }

  const mergedVolumes: MangaVolume[] = [];
  const seenIds = new Set<string>();

  for (const baseVol of baseVolumes) {
    const override = cloudById.get(baseVol.id);
    seenIds.add(baseVol.id);
    if (override) {
      if (override.deleted) continue;
      mergedVolumes.push(stripCloudVolumeMeta(override));
    } else {
      mergedVolumes.push(baseVol);
    }
  }

  // Add brand-new cloud-only volumes (newest first so they stand out in recent lists)
  const newCloudVols = cloudVolumes
    .filter((cv) => !seenIds.has(cv.id) && !cv.deleted)
    .sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0));

  for (const cv of newCloudVols) {
    mergedVolumes.push(stripCloudVolumeMeta(cv));
  }

  // 3. Propagate authoritative series status onto member volumes
  const seriesStatusMap = new Map<string, string>();
  for (const s of mergedSeries) {
    const k = (s.name || '').trim().toLowerCase();
    if (k && s.status) {
      seriesStatusMap.set(k, s.status.trim());
    }
  }

  const enrichedVolumes = mergedVolumes.map((v) => {
    if (v.oneshot) return v;
    const key = (v.series || v.t || '').trim().toLowerCase();
    const seriesStatus = seriesStatusMap.get(key);
    return seriesStatus ? { ...v, status: seriesStatus } : v;
  });

  return {
    volumes: enrichedVolumes,
    seriesDb: mergedSeries,
  };
}

function stripCloudVolumeMeta(cv: CloudCatalogVolumeRecord): MangaVolume {
  const { deleted: _d, isPublished: _p, updatedBy: _u, updatedAtMs: _t, ...clean } = cv;
  return clean;
}
