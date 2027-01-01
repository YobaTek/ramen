import type {
  AuthorRecord,
  CollectionEntry,
  MangaVolume,
  PublisherRecord,
  SeriesGroup,
  SeriesRecord,
} from '../types';

export const ASSET_BASE_URL = 'https://yobatek.github.io/ramen/';
export const COVER_CACHE_VERSION = '20261231-5';

export function getSeriesStatusBadgeClass(status?: string | null): string {
  const normalized = (status || '').trim().toLowerCase();
  if (
    normalized.includes('выпуск') ||
    normalized.includes('онгоинг') ||
    normalized.includes('ongoing')
  ) {
    return 'text-[#15803D] dark:text-[#4ADE80]';
  }
  if (
    normalized.includes('закрыт') ||
    normalized.includes('отмен') ||
    normalized.includes('приостан') ||
    normalized.includes('cancel')
  ) {
    return 'text-[#D93829] dark:text-[#F87171]';
  }
  return 'text-[#646B7A] dark:text-[#8B93A3]';
}

export function getSeriesStatusDotClass(status?: string | null): string {
  const normalized = (status || '').trim().toLowerCase();
  if (
    normalized.includes('выпуск') ||
    normalized.includes('онгоинг') ||
    normalized.includes('ongoing')
  ) {
    return 'bg-[#22C55E]';
  }
  if (
    normalized.includes('закрыт') ||
    normalized.includes('отмен') ||
    normalized.includes('приостан') ||
    normalized.includes('cancel')
  ) {
    return 'bg-[#F05243]';
  }
  return 'bg-[#9CA3AF]';
}

const CONTROL_CHARS_RE = /[\u0000-\u001F\u007F]/;
const URI_SCHEME_RE = /^[a-zA-Z][a-zA-Z0-9+.-]*:/;

export function isSafeHttpUrl(raw?: string | null): string {
  if (!raw) return '';
  const trimmed = String(raw).trim();
  if (!trimmed || CONTROL_CHARS_RE.test(trimmed)) return '';
  try {
    const parsed = new URL(trimmed);
    if ((parsed.protocol === 'https:' || parsed.protocol === 'http:') && parsed.hostname) {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

export function withBaseUrl(rootRelativePath: string): string {
  const clean = String(rootRelativePath || '').replace(/^\/+/, '');
  const base = import.meta.env.BASE_URL || '/';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  return `${normalizedBase}${clean}`;
}

export function buildAppShareUrl(queryString: string): string {
  const base = import.meta.env.BASE_URL || '/';
  const normalizedBase = base.startsWith('/') ? base : `/${base}`;
  const cleanBase = normalizedBase.endsWith('/') ? normalizedBase : `${normalizedBase}/`;
  const cleanQuery = queryString.replace(/^\?/, '');
  return `${window.location.origin}${cleanBase}${cleanQuery ? `?${cleanQuery}` : ''}`;
}

export function resolveAssetUrl(raw?: string | null): string {
  if (!raw) return '';
  const trimmed = String(raw).trim();
  if (!trimmed || CONTROL_CHARS_RE.test(trimmed) || trimmed.includes('\\')) return '';

  // Block protocol-relative URLs (e.g. //evil.com/img.png)
  if (trimmed.startsWith('//')) {
    return '';
  }

  // Strictly allow http/https absolute URLs parsed with URL()
  if (/^https?:\/\//i.test(trimmed)) {
    return isSafeHttpUrl(trimmed);
  }

  // Block any other URI scheme (javascript:, data:, vbscript:, file:, blob:, etc.)
  if (URI_SCHEME_RE.test(trimmed)) {
    return '';
  }

  // Allow root-relative local static assets without traversal
  if (trimmed.startsWith('/')) {
    if (trimmed.includes('..')) return '';
    return withBaseUrl(trimmed);
  }

  // Relative catalog assets (no traversal)
  const cleanRel = trimmed.replace(/^\.?\//, '');
  if (!cleanRel || cleanRel.includes('..') || cleanRel.startsWith('/')) {
    return '';
  }

  // Authors, publishers, and medals are bundled inside public/ and served locally
  if (/^(authors|publishers|medals)\//i.test(cleanRel)) {
    return withBaseUrl(cleanRel);
  }

  // Serve covers locally once all covers are present inside public/covers/ (GitHub Pages build)
  if (/^covers\//i.test(cleanRel)) {
    if (import.meta.env.VITE_LOCAL_COVERS === 'true') {
      return `${withBaseUrl(cleanRel)}?v=${COVER_CACHE_VERSION}`;
    }
    const webpRel = cleanRel.replace(/\.(?:webp|jpe?g|png)$/i, '.webp');
    return `${ASSET_BASE_URL}thumbs/384/${webpRel}?v=${COVER_CACHE_VERSION}`;
  }

  return `${ASSET_BASE_URL}${cleanRel}`;
}

export function pluralRu(n: number, one: string, few: string, many: string): string {
  const abs = Math.abs(Math.floor(n)) % 100;
  const last = abs % 10;
  if (abs > 10 && abs < 20) return many;
  if (last > 1 && last < 5) return few;
  if (last === 1) return one;
  return many;
}

export function isOneshotVolume(vol: MangaVolume): boolean {
  return vol.oneshot === true;
}

export function parseVolumeNumber(vol: MangaVolume): number | null {
  if (isOneshotVolume(vol)) return null;
  if (vol.v === undefined || vol.v === null) return null;
  const raw = String(vol.v).trim();
  if (!raw) return null;
  const num = Number(raw);
  return Number.isFinite(num) && num >= 0 ? num : null;
}

export function getVolumeNumberValue(vol: MangaVolume): number {
  const num = parseVolumeNumber(vol);
  return num !== null ? num : 0;
}

export function formatVolumeBadge(vol: MangaVolume): string {
  if (isOneshotVolume(vol)) return 'Ваншот';
  const num = parseVolumeNumber(vol);
  if (num !== null) {
    return `Том ${String(num).padStart(2, '0')}`;
  }
  return 'Издание';
}

export function formatVolumeFullTitle(vol: MangaVolume): string {
  if (isOneshotVolume(vol)) return vol.t;
  const num = parseVolumeNumber(vol);
  if (num !== null) {
    return `${vol.t} — Том ${num}`;
  }
  return vol.t;
}

function fnv1aDualHex(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= ch + i;
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
}

export function buildSeriesCommentThreadId(seriesName: string): string {
  const normalized = seriesName.trim().toLowerCase();
  return `series_${fnv1aDualHex(normalized)}`;
}

export function buildVolumeCommentThreadId(vol: MangaVolume): string {
  if (isOneshotVolume(vol)) {
    const safeId = String(vol.id || '')
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 100);
    return `oneshot_${safeId || fnv1aDualHex(vol.t.trim().toLowerCase())}`;
  }
  return buildSeriesCommentThreadId((vol.series || vol.t).trim());
}

export function formatIsbn(isbn?: string): string {
  if (!isbn) return '—';
  const clean = String(isbn).replace(/^isbn\s*:?\s*/i, '').replace(/[^0-9Xx]/g, '');
  if (clean.length === 13) {
    return `${clean.slice(0, 3)}-${clean.slice(3, 4)}-${clean.slice(4, 7)}-${clean.slice(7, 12)}-${clean.slice(12)}`;
  }
  return clean || isbn;
}

export function formatBindingShort(binding?: string): string {
  if (!binding) return '—';
  const b = binding.trim();
  if (/тверд|твёрд/i.test(b)) return 'Твёрдый';
  if (/мягк/i.test(b)) return 'Мягкий';
  if (/интеграль/i.test(b)) return 'Интегральный';
  return b.replace(/\s+перепл[её]т$/i, '').trim() || b;
}

export function cleanDescription(desc?: string): string {
  if (!desc) return '';
  return String(desc)
    .replace(/^[•·\-–]\s*/gm, '')
    .trim();
}

export function normalizeAuthorKey(name: string): string {
  const trimmed = name.trim().toLowerCase();
  if (trimmed === 'кинтецу ямада') return 'кинтэцу ямада';
  return trimmed;
}

export function getCanonicalAuthorName(name: string, authorsDb: AuthorRecord[]): string {
  const key = normalizeAuthorKey(name);
  const found = authorsDb.find(
    (a) =>
      normalizeAuthorKey(a.name) === key ||
      (a.aliases || []).some((al) => normalizeAuthorKey(al) === key)
  );
  if (found) return found.name;
  if (key === 'кинтэцу ямада') return 'Кинтэцу Ямада';
  return name.trim();
}

export function getAuthorRecord(name: string, authorsDb: AuthorRecord[]): AuthorRecord | undefined {
  const key = normalizeAuthorKey(name);
  return authorsDb.find(
    (a) =>
      normalizeAuthorKey(a.name) === key ||
      (a.aliases || []).some((al) => normalizeAuthorKey(al) === key)
  );
}

export function getPublisherRecord(
  name: string,
  publishersDb: PublisherRecord[]
): PublisherRecord | undefined {
  const key = name.trim().toLowerCase();
  return publishersDb.find(
    (p) =>
      p.name.trim().toLowerCase() === key ||
      (p.aliases || []).some((al) => al.trim().toLowerCase() === key)
  );
}

export function getSeriesRecord(
  name: string,
  seriesDb: SeriesRecord[]
): SeriesRecord | undefined {
  const key = name.trim().toLowerCase();
  if (!key) return undefined;
  return seriesDb.find((s) => s.name.trim().toLowerCase() === key);
}

export function groupVolumesIntoSeries(
  volumes: MangaVolume[],
  collection: Record<string, CollectionEntry>,
  seriesDb: SeriesRecord[] = [],
  authorsDb: AuthorRecord[] = []
): SeriesGroup[] {
  const maxYear = new Date().getFullYear() + 1;
  const seriesMetaMap = new Map<string, SeriesRecord>();
  for (const rec of seriesDb) {
    const k = (rec.name || '').trim().toLowerCase();
    if (k) seriesMetaMap.set(k, rec);
  }

  const map = new Map<string, MangaVolume[]>();

  for (const vol of volumes) {
    if (isOneshotVolume(vol)) continue;
    const rawName = (vol.series || vol.t || '').trim();
    if (!rawName) continue;
    const key = rawName.toLowerCase();
    const list = map.get(key);
    if (list) {
      list.push(vol);
    } else {
      map.set(key, [vol]);
    }
  }

  const groups: SeriesGroup[] = [];

  map.forEach((vols, key) => {
    const sorted = [...vols].sort((a, b) => {
      const va = getVolumeNumberValue(a);
      const vb = getVolumeNumberValue(b);
      if (va !== vb) return va - vb;
      return a.t.localeCompare(b.t, 'ru');
    });

    const lead = sorted[0];
    const seriesMeta = seriesMetaMap.get(key);
    let ownedCount = 0;
    let readCount = 0;
    let wishlistCount = 0;
    let totalPages = 0;
    let yearMin: number | null = null;
    let yearMax: number | null = null;
    const authorsMap = new Map<string, string>();
    const genresSet = new Set<string>();
    let status = '';

    for (const v of sorted) {
      const entry = collection[v.id];
      if (entry?.owned) ownedCount++;
      if (entry?.read) readCount++;
      if (entry?.wishlist) wishlistCount++;
      totalPages += Number(v.p) || 0;

      const yr = Number(v.y);
      if (Number.isFinite(yr) && yr >= 1950 && yr <= maxYear) {
        yearMin = yearMin === null ? yr : Math.min(yearMin, yr);
        yearMax = yearMax === null ? yr : Math.max(yearMax, yr);
      }

      (v.a || []).forEach((a) => {
        const canonical = getCanonicalAuthorName(a, authorsDb);
        const authorKey = normalizeAuthorKey(canonical);
        if (canonical && !authorsMap.has(authorKey)) {
          authorsMap.set(authorKey, canonical);
        }
      });
      (v.g || []).forEach((g) => {
        const t = g.trim();
        if (t) genresSet.add(t);
      });
      if (!status && v.status) {
        status = v.status.trim();
      }
    }

    const resolvedStatus = seriesMeta?.status?.trim() || status || 'Выпускается';
    const resolvedDesc = seriesMeta?.desc?.trim() || lead.desc || '';

    groups.push({
      id: seriesMeta?.id,
      key,
      name: (lead.series || lead.t || '').trim(),
      desc: resolvedDesc,
      volumes: sorted,
      leadVolume: lead,
      totalCount: sorted.length,
      ownedCount,
      readCount,
      wishlistCount,
      totalPages,
      yearMin,
      yearMax,
      authors: Array.from(authorsMap.values()),
      publisher: lead.pub || '',
      genres: Array.from(genresSet),
      ageRating: lead.ageRating || '',
      type: lead.type || 'Манга',
      status: resolvedStatus,
      medal: seriesMeta?.medal?.trim() || undefined,
    });
  });

  return groups;
}

export function isSeriesOngoing(status?: string): boolean {
  return (status || '').trim().toLowerCase() === 'выпускается';
}

export function isSeriesFullyCollected(
  series: Pick<SeriesGroup, 'status' | 'ownedCount' | 'totalCount'>
): boolean {
  return (
    !isSeriesOngoing(series.status) &&
    series.totalCount > 0 &&
    series.ownedCount >= series.totalCount
  );
}

export function getSeriesProgressBarPct(
  count: number,
  totalCount: number,
  status?: string
): number {
  if (totalCount <= 0 || count <= 0) return 0;
  if (isSeriesOngoing(status)) {
    const cap = 90;
    return Math.max(1, Math.min(cap, Math.round((count / totalCount) * cap)));
  }
  return Math.min(100, Math.round((count / totalCount) * 100));
}

export function buildStoreLinks(vol: MangaVolume): {
  ozon: string;
  wildberries: string;
  chitai: string;
} {
  const title = formatVolumeFullTitle(vol);
  const query = encodeURIComponent(title);
  return {
    ozon:
      isSafeHttpUrl(vol.ozonUrl) ||
      `https://www.ozon.ru/search/?text=${query}&from_global=true`,
    wildberries:
      isSafeHttpUrl(vol.wbUrl) ||
      `https://www.wildberries.ru/catalog/0/search.aspx?search=${query}`,
    chitai:
      isSafeHttpUrl(vol.chitaiUrl) ||
      `https://www.chitai-gorod.ru/search?phrase=${query}`,
  };
}

export type SimilarRecommendation =
  | { kind: 'series'; key: string; series: SeriesGroup }
  | { kind: 'oneshot'; key: string; volume: MangaVolume };

export function getSimilarRecommendations(
  target: MangaVolume,
  allVolumes: MangaVolume[],
  seriesGroups: SeriesGroup[],
  limit = 10
): SimilarRecommendation[] {
  const targetSeriesKey = (target.series || target.t).trim().toLowerCase();
  const targetGenres = new Set((target.g || []).map((g) => g.toLowerCase()));
  const targetAuthors = new Set((target.a || []).map(normalizeAuthorKey));

  const scored: Array<{ item: SimilarRecommendation; score: number }> = [];

  for (const series of seriesGroups) {
    if (series.key === targetSeriesKey) continue;

    let score = 0;
    series.authors.forEach((a) => {
      if (targetAuthors.has(normalizeAuthorKey(a))) score += 5;
    });
    series.genres.forEach((g) => {
      if (targetGenres.has(g.toLowerCase())) score += 2.5;
    });
    if (target.type && series.type === target.type) score += 1;
    if (target.ageRating && series.ageRating === target.ageRating) score += 0.5;

    if (score > 0) {
      scored.push({
        item: { kind: 'series', key: `series:${series.key}`, series },
        score,
      });
    }
  }

  for (const vol of allVolumes) {
    if (!isOneshotVolume(vol)) continue;
    if (vol.id === target.id) continue;

    let score = 0;
    (vol.a || []).forEach((a) => {
      if (targetAuthors.has(normalizeAuthorKey(a))) score += 5;
    });
    (vol.g || []).forEach((g) => {
      if (targetGenres.has(g.toLowerCase())) score += 2.5;
    });
    if (target.type && vol.type === target.type) score += 1;
    if (target.ageRating && vol.ageRating === target.ageRating) score += 0.5;

    if (score > 0) {
      scored.push({
        item: { kind: 'oneshot', key: `oneshot:${vol.id}`, volume: vol },
        score,
      });
    }
  }

  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((s) => s.item);
}

export function formatTimeRu(ms: number): string {
  const d = new Date(ms);
  return d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
}

export function formatDateRu(ms: number): string {
  const d = new Date(ms);
  return d.toLocaleDateString('ru-RU', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatDayGroupLabel(ms: number): string {
  const d = new Date(ms);
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfTarget = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diffDays = Math.round((startOfToday - startOfTarget) / 86400000);
  if (diffDays === 0) return 'Сегодня';
  if (diffDays === 1) return 'Вчера';
  return d.toLocaleDateString('ru-RU', {
    day: 'numeric',
    month: 'long',
    year: d.getFullYear() === now.getFullYear() ? undefined : 'numeric',
  });
}

export function toDatetimeLocalValue(ms: number): string {
  const d = new Date(ms);
  const pad = (v: number) => String(v).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}
