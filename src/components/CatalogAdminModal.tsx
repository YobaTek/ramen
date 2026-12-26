import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { DocumentData, QueryDocumentSnapshot } from 'firebase/firestore';
import {
  BookPlus,
  Check,
  Cloud,
  Download,
  Edit3,
  Layers,
  Loader2,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Sparkles,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import type {
  MangaVolume,
  PublisherRecord,
  SeriesGroup,
  SeriesRecord,
  ToastItem,
} from '../types';
import {
  fetchAdminUsersPage,
  fetchAdminUsersStats,
  generateCatalogId,
  sanitizeCoverRef,
  type AdminUserRecord,
  type AdminUsersStats,
  type CloudCatalogSeriesRecord,
  type CloudCatalogVolumeRecord,
} from '../services/catalogAdmin';
import { parseVolumeNumber, pluralRu, resolveAssetUrl } from '../utils/manga';
import { AvatarImage } from './CoverImage';

export type CatalogAdminInitialMode =
  | { tab: 'volume'; volume?: MangaVolume | null; presetSeriesName?: string }
  | { tab: 'series'; seriesName?: string }
  | { tab: 'cloud' }
  | { tab: 'users' };

interface CatalogAdminModalProps {
  open: boolean;
  initialMode: CatalogAdminInitialMode;
  volumes: MangaVolume[];
  seriesGroups: SeriesGroup[];
  seriesDb: SeriesRecord[];
  publishersDb: PublisherRecord[];
  baseVolumeIds: Set<string>;
  cloudVolumes: CloudCatalogVolumeRecord[];
  cloudSeries: CloudCatalogSeriesRecord[];
  onClose: () => void;
  onSaveVolume: (
    volume: MangaVolume,
    options?: { deleted?: boolean }
  ) => Promise<CloudCatalogVolumeRecord>;
  onDeleteVolume: (volumeId: string) => Promise<void>;
  onSaveSeries: (series: SeriesRecord) => Promise<CloudCatalogSeriesRecord>;
  onDeleteSeries: (seriesId: string) => Promise<void>;
  pushToast: (message: string, options?: { tone?: ToastItem['tone'] }) => void;
}

const VOLUME_TYPES = ['Манга', 'Манхва', 'Маньхуа', 'Ранобэ', 'Комикс', 'Артбук', 'Энциклопедия'];
const AGE_RATINGS = ['0+', '6+', '12+', '16+', '18+'];
const BINDING_OPTIONS = [
  'Твёрдый переплёт',
  'Мягкий переплёт',
  'Мягкий переплёт + суперобложка',
  'Твёрдый переплёт + суперобложка',
];
const SERIES_STATUSES = ['Выпускается', 'Завершена', 'Приостановлена', 'Закрыта'];

interface VolumeFormState {
  id: string;
  idTouched: boolean;
  isEditingExisting: boolean;
  t: string;
  series: string;
  oneshot: boolean;
  v: string;
  a: string;
  g: string;
  pub: string;
  y: string;
  p: string;
  isbn: string;
  type: string;
  ageRating: string;
  binding: string;
  status: string;
  c: string;
  desc: string;
  ozonUrl: string;
  wbUrl: string;
  chitaiUrl: string;
}

function createEmptyVolumeForm(initialId = ''): VolumeFormState {
  return {
    id: initialId,
    idTouched: false,
    isEditingExisting: false,
    t: '',
    series: '',
    oneshot: false,
    v: '1',
    a: '',
    g: '',
    pub: '',
    y: String(new Date().getFullYear()),
    p: '',
    isbn: '',
    type: 'Манга',
    ageRating: '16+',
    binding: 'Твёрдый переплёт',
    status: 'Выпускается',
    c: '',
    desc: '',
    ozonUrl: '',
    wbUrl: '',
    chitaiUrl: '',
  };
}

function volumeToForm(vol: MangaVolume): VolumeFormState {
  return {
    id: vol.id,
    idTouched: true,
    isEditingExisting: true,
    t: vol.t || '',
    series: vol.series || '',
    oneshot: Boolean(vol.oneshot),
    v: vol.v !== undefined && vol.v !== null ? String(vol.v) : '',
    a: Array.isArray(vol.a) ? vol.a.join(', ') : '',
    g: Array.isArray(vol.g) ? vol.g.join(', ') : '',
    pub: vol.pub || '',
    y: vol.y !== undefined && vol.y !== null ? String(vol.y) : '',
    p: vol.p ? String(vol.p) : '',
    isbn: vol.isbn || '',
    type: vol.type || 'Манга',
    ageRating: vol.ageRating || '16+',
    binding: vol.binding || '',
    status: vol.status || '',
    c: vol.c || '',
    desc: vol.desc || '',
    ozonUrl: vol.ozonUrl || '',
    wbUrl: vol.wbUrl || '',
    chitaiUrl: vol.chitaiUrl || '',
  };
}

function downloadJsonFile(filename: string, data: unknown) {
  const blob = new Blob([JSON.stringify(data, null, 2) + '\n'], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

const ADMIN_USERS_LAST_SEEN_KEY = 'ramen_admin_users_last_seen_ms';

function readStoredUsersLastSeenMs(): number {
  try {
    const raw = window.localStorage.getItem(ADMIN_USERS_LAST_SEEN_KEY);
    if (!raw) return 0;
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

function writeStoredUsersLastSeenMs(ms: number): void {
  try {
    window.localStorage.setItem(ADMIN_USERS_LAST_SEEN_KEY, String(Math.floor(ms)));
  } catch {
    // ignore storage quota errors
  }
}

function formatAdminDateTime(ms: number): string {
  if (!ms || !Number.isFinite(ms)) return '—';
  const date = new Date(ms);
  const now = new Date();
  const timeStr = date.toLocaleTimeString('ru-RU', {
    hour: '2-digit',
    minute: '2-digit',
  });

  const isSameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();
  if (isSameDay) return `Сегодня, ${timeStr}`;

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const isYesterday =
    date.getFullYear() === yesterday.getFullYear() &&
    date.getMonth() === yesterday.getMonth() &&
    date.getDate() === yesterday.getDate();
  if (isYesterday) return `Вчера, ${timeStr}`;

  const sameYear = date.getFullYear() === now.getFullYear();
  const dateStr = date.toLocaleDateString('ru-RU', {
    day: 'numeric',
    month: 'short',
    ...(sameYear ? {} : { year: 'numeric' }),
  });
  return `${dateStr}, ${timeStr}`;
}

export const CatalogAdminModal: React.FC<CatalogAdminModalProps> = ({
  open,
  initialMode,
  volumes,
  seriesGroups,
  seriesDb,
  publishersDb,
  baseVolumeIds,
  cloudVolumes,
  cloudSeries,
  onClose,
  onSaveVolume,
  onDeleteVolume,
  onSaveSeries,
  onDeleteSeries,
  pushToast,
}) => {
  const [tab, setTab] = useState<'volume' | 'series' | 'cloud' | 'users'>('volume');
  const [volForm, setVolForm] = useState<VolumeFormState>(createEmptyVolumeForm);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Series editor form state
  const [seriesNameInput, setSeriesNameInput] = useState('');
  const [seriesStatusInput, setSeriesStatusInput] = useState('Выпускается');
  const [seriesDescInput, setSeriesDescInput] = useState('');
  const [seriesMedalInput, setSeriesMedalInput] = useState('');
  const [seriesIdInput, setSeriesIdInput] = useState('');

  // Admin Users tab state (loaded lazily on demand)
  const [usersList, setUsersList] = useState<AdminUserRecord[]>([]);
  const [usersStats, setUsersStats] = useState<AdminUsersStats | null>(null);
  const [usersCursor, setUsersCursor] = useState<QueryDocumentSnapshot<DocumentData> | null>(null);
  const [usersHasMore, setUsersHasMore] = useState(false);
  const [usersLoading, setUsersLoading] = useState(false);
  const [usersLoadingMore, setUsersLoadingMore] = useState(false);
  const [usersError, setUsersError] = useState<string | null>(null);
  const [usersQuery, setUsersQuery] = useState('');
  const [previousVisitMs, setPreviousVisitMs] = useState<number>(0);
  const usersLoadedOnceRef = useRef(false);

  const seriesNamesSorted = useMemo(
    () =>
      [...seriesGroups]
        .map((s) => s.name)
        .sort((a, b) => a.localeCompare(b, 'ru')),
    [seriesGroups]
  );

  const publisherNamesSorted = useMemo(() => {
    const set = new Set<string>();
    for (const p of publishersDb) {
      if (p.name) set.add(p.name);
    }
    for (const v of volumes) {
      if (v.pub) set.add(v.pub);
    }
    return [...set].sort((a, b) => a.localeCompare(b, 'ru'));
  }, [publishersDb, volumes]);

  const allExistingVolumeIds = useMemo(() => {
    const set = new Set<string>();
    for (const v of volumes) set.add(v.id);
    for (const cv of cloudVolumes) set.add(cv.id);
    return set;
  }, [volumes, cloudVolumes]);

  const allExistingSeriesIds = useMemo(() => {
    const set = new Set<string>();
    for (const s of seriesDb) {
      if (s.id) set.add(s.id);
    }
    for (const cs of cloudSeries) {
      if (cs.id) set.add(cs.id);
    }
    return set;
  }, [seriesDb, cloudSeries]);

  const applySeriesPresetToVolume = (seriesName: string) => {
    const normalized = seriesName.trim().toLowerCase();
    const matchedGroup = seriesGroups.find(
      (g) => g.name.trim().toLowerCase() === normalized
    );
    if (!matchedGroup) return;

    let maxNum = 0;
    for (const v of matchedGroup.volumes) {
      const n = parseVolumeNumber(v);
      if (n !== null && n > maxNum) maxNum = Math.floor(n);
    }
    const nextVol = maxNum > 0 ? String(maxNum + 1) : '1';
    const sample = matchedGroup.volumes[matchedGroup.volumes.length - 1] || matchedGroup.leadVolume;

    setVolForm((prev) => {
      const nextId = prev.id || generateCatalogId(allExistingVolumeIds);
      return {
        ...prev,
        id: nextId,
        t: matchedGroup.name,
        series: matchedGroup.name,
        oneshot: false,
        v: nextVol,
        a: matchedGroup.authors.join(', '),
        g: matchedGroup.genres.join(', '),
        pub: matchedGroup.publisher || sample?.pub || prev.pub,
        type: matchedGroup.type || sample?.type || 'Манга',
        ageRating: matchedGroup.ageRating || sample?.ageRating || '16+',
        binding: sample?.binding || prev.binding,
        status: matchedGroup.status || 'Выпускается',
        p: sample?.p ? String(sample.p) : prev.p,
        desc: prev.desc || matchedGroup.desc || '',
      };
    });
  };

  const loadSeriesIntoEditor = (name: string) => {
    setSeriesNameInput(name);
    const normalized = name.trim().toLowerCase();
    const fromDb = seriesDb.find((s) => (s.name || '').trim().toLowerCase() === normalized);
    const fromGroup = seriesGroups.find((g) => g.name.trim().toLowerCase() === normalized);
    const existingId = fromDb?.id || fromGroup?.id;
    setSeriesIdInput((prev) => {
      if (existingId) return existingId;
      if (!name.trim()) return '';
      // Keep an already generated 8-char ID while typing a new series name
      if (/^[a-z0-9]{8}$/.test(prev) && !allExistingSeriesIds.has(prev)) {
        return prev;
      }
      return generateCatalogId(allExistingSeriesIds);
    });
    setSeriesStatusInput(fromDb?.status || fromGroup?.status || 'Выпускается');
    setSeriesDescInput(fromDb?.desc || fromGroup?.desc || '');
    setSeriesMedalInput(fromDb?.medal || fromGroup?.medal || '');
  };

  const loadAdminUsers = useCallback(async (options?: { resetBaseline?: boolean }) => {
    setUsersLoading(true);
    setUsersError(null);
    const baselineMs = options?.resetBaseline
      ? readStoredUsersLastSeenMs()
      : previousVisitMs || readStoredUsersLastSeenMs();
    if (options?.resetBaseline) {
      setPreviousVisitMs(baselineMs);
    }

    try {
      const [stats, page] = await Promise.all([
        fetchAdminUsersStats(baselineMs > 0 ? baselineMs : undefined),
        fetchAdminUsersPage({ pageSize: 25, cursor: null }),
      ]);
      setUsersStats(stats);
      setUsersList(page.users);
      setUsersCursor(page.nextCursor);
      setUsersHasMore(page.hasMore);
      usersLoadedOnceRef.current = true;

      const newestCreatedMs = page.users.reduce(
        (max, u) => (u.createdAtMs > max ? u.createdAtMs : max),
        0
      );
      writeStoredUsersLastSeenMs(Math.max(Date.now(), newestCreatedMs));
    } catch (err) {
      setUsersError(
        err instanceof Error ? err.message : 'Не удалось загрузить список пользователей'
      );
    } finally {
      setUsersLoading(false);
    }
  }, [previousVisitMs]);

  const handleLoadMoreUsers = useCallback(async () => {
    if (!usersHasMore || usersLoadingMore || !usersCursor) return;
    setUsersLoadingMore(true);
    setUsersError(null);
    try {
      const page = await fetchAdminUsersPage({ pageSize: 25, cursor: usersCursor });
      setUsersList((prev) => {
        const seen = new Set(prev.map((u) => u.uid));
        const next = [...prev];
        for (const u of page.users) {
          if (!seen.has(u.uid)) next.push(u);
        }
        return next;
      });
      setUsersCursor(page.nextCursor);
      setUsersHasMore(page.hasMore);
    } catch (err) {
      setUsersError(
        err instanceof Error ? err.message : 'Не удалось догрузить пользователей'
      );
    } finally {
      setUsersLoadingMore(false);
    }
  }, [usersHasMore, usersLoadingMore, usersCursor]);

  const filteredUsers = useMemo(() => {
    const q = usersQuery.trim().toLowerCase();
    if (!q) return usersList;
    return usersList.filter(
      (u) =>
        u.displayName.toLowerCase().includes(q) ||
        u.username.toLowerCase().includes(q) ||
        u.favoriteGenre.toLowerCase().includes(q) ||
        u.uid.toLowerCase().includes(q)
    );
  }, [usersList, usersQuery]);

  // Sync modal state whenever opened
  useEffect(() => {
    if (!open) {
      usersLoadedOnceRef.current = false;
      return;
    }
    setFormError(null);
    setSaving(false);

    if (initialMode.tab === 'volume') {
      setTab('volume');
      if (initialMode.volume) {
        setVolForm(volumeToForm(initialMode.volume));
      } else {
        setVolForm(createEmptyVolumeForm(generateCatalogId(allExistingVolumeIds)));
        if (initialMode.presetSeriesName) {
          applySeriesPresetToVolume(initialMode.presetSeriesName);
        }
      }
    } else if (initialMode.tab === 'series') {
      setTab('series');
      if (initialMode.seriesName) {
        loadSeriesIntoEditor(initialMode.seriesName);
      } else {
        setSeriesNameInput('');
        setSeriesIdInput('');
        setSeriesStatusInput('Выпускается');
        setSeriesDescInput('');
        setSeriesMedalInput('');
      }
    } else if (initialMode.tab === 'users') {
      setTab('users');
    } else {
      setTab('cloud');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialMode]);

  useEffect(() => {
    if (!open || tab !== 'users') return;
    if (usersLoadedOnceRef.current) return;
    void loadAdminUsers({ resetBaseline: true });
  }, [open, tab, loadAdminUsers]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const previewCoverUrl = resolveAssetUrl(sanitizeCoverRef(volForm.c));

  const handleTitleOrSeriesChange = (patch: Partial<VolumeFormState>) => {
    setVolForm((prev) => {
      const next = { ...prev, ...patch };
      if (!next.id && !next.idTouched && !next.isEditingExisting) {
        next.id = generateCatalogId(allExistingVolumeIds);
      }
      return next;
    });
  };

  const handleSubmitVolume = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const title = volForm.t.trim();
    if (!title) {
      setFormError('Введите название тома.');
      return;
    }

    const generatedId =
      volForm.id.trim() || generateCatalogId(allExistingVolumeIds);

    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(generatedId)) {
      setFormError('ID может содержать только латинские буквы, цифры, «-» и «_».');
      return;
    }

    const rawCover = volForm.c.trim();
    if (rawCover && !sanitizeCoverRef(rawCover)) {
      setFormError('Обложка должна быть ссылкой https://... или путём /covers/...');
      return;
    }

    const authorsArr = volForm.a
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const genresArr = volForm.g
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const parsedPages = volForm.p.trim() ? parseInt(volForm.p.trim(), 10) : 0;

    const volPayload: MangaVolume = {
      id: generatedId,
      t: title,
      series: volForm.oneshot ? undefined : volForm.series.trim() || title,
      a: authorsArr,
      g: genresArr,
      v: volForm.oneshot ? undefined : volForm.v.trim() || undefined,
      p: Number.isFinite(parsedPages) && parsedPages > 0 ? parsedPages : undefined,
      y: volForm.y.trim() || undefined,
      isbn: volForm.isbn.trim() || undefined,
      pub: volForm.pub.trim() || undefined,
      c: rawCover || undefined,
      desc: volForm.desc.trim() || undefined,
      type: volForm.type.trim() || 'Манга',
      ageRating: volForm.ageRating.trim() || undefined,
      status: volForm.oneshot ? undefined : volForm.status.trim() || undefined,
      oneshot: volForm.oneshot,
      binding: volForm.binding.trim() || undefined,
      ozonUrl: volForm.ozonUrl.trim() || undefined,
      wbUrl: volForm.wbUrl.trim() || undefined,
      chitaiUrl: volForm.chitaiUrl.trim() || undefined,
    };

    setSaving(true);
    try {
      await onSaveVolume(volPayload);
      pushToast(
        volForm.isEditingExisting
          ? `Том «${title}» обновлён в каталоге`
          : `Том «${title}» добавлен в каталог`,
        { tone: 'success' }
      );
      onClose();
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Не удалось сохранить том в Firestore'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleSubmitSeries = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const name = seriesNameInput.trim();
    if (!name) {
      setFormError('Выберите или введите название серии.');
      return;
    }

    const id =
      seriesIdInput.trim() && /^[a-zA-Z0-9_-]{1,128}$/.test(seriesIdInput.trim())
        ? seriesIdInput.trim()
        : generateCatalogId(allExistingSeriesIds);

    setSaving(true);
    try {
      await onSaveSeries({
        id,
        name,
        status: seriesStatusInput.trim() || undefined,
        desc: seriesDescInput.trim() || undefined,
        medal: seriesMedalInput.trim() || undefined,
      });
      pushToast(`Серия «${name}» обновлена`, { tone: 'success' });
      onClose();
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Не удалось сохранить серию'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteCloudVol = async (cv: CloudCatalogVolumeRecord) => {
    setSaving(true);
    try {
      await onDeleteVolume(cv.id);
      const isOverride = baseVolumeIds.has(cv.id);
      pushToast(
        isOverride
          ? `Правка для «${cv.t}» сброшена к базовой версии`
          : `Том «${cv.t}» удалён из облачного слоя`,
        { tone: 'neutral' }
      );
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Ошибка удаления');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteCloudSeries = async (cs: CloudCatalogSeriesRecord) => {
    setSaving(true);
    try {
      await onDeleteSeries(cs.id);
      pushToast(`Облачная правка для серии «${cs.name}» удалена`, { tone: 'neutral' });
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Ошибка удаления серии');
    } finally {
      setSaving(false);
    }
  };

  const inputCls =
    'w-full rounded-lg border border-[#D8DCE3] bg-white px-3 py-2 text-sm text-[#111318] placeholder:text-[#8A92A0] focus:border-[#D93829] focus:outline-none dark:border-[#2A303C] dark:bg-[#0F1217] dark:text-[#F3F5F8] dark:focus:border-[#F05243]';
  const labelCls = 'mb-1 block text-xs font-medium text-[#525866] dark:text-[#949BA8]';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="Управление каталогом"
    >
      <div
        className="animate-overlay-fade fixed inset-0 bg-black/55 backdrop-blur-xs"
        onClick={onClose}
      />

      <div className="relative z-10 flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-[#E4E7EC] bg-white shadow-2xl dark:border-[#232832] dark:bg-[#15181E]">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-[#E4E7EC] px-5 py-4 dark:border-[#232832]">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#D93829]/10 text-[#D93829] dark:bg-[#F05243]/15 dark:text-[#F05243]">
              <BookPlus className="h-4.5 w-4.5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-[#111318] dark:text-[#F3F5F8]">
                Управление каталогом
              </h2>
              <p className="text-xs text-[#646B7A] dark:text-[#8B93A3]">
                Изменения сохраняются в облаке и сразу видны всем пользователям
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-[#646B7A] transition-colors hover:bg-[#F2F4F7] hover:text-[#111318] dark:hover:bg-[#1E222B] dark:hover:text-[#F3F5F8]"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex flex-wrap items-center gap-1 border-b border-[#E4E7EC] bg-[#F8F9FA] px-5 py-2 dark:border-[#232832] dark:bg-[#111419]">
          <button
            type="button"
            onClick={() => {
              setTab('volume');
              setFormError(null);
            }}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
              tab === 'volume'
                ? 'bg-[#111318] text-white dark:bg-[#F3F5F8] dark:text-[#111318]'
                : 'text-[#525866] hover:bg-[#ECEEF2] dark:text-[#949BA8] dark:hover:bg-[#1B1F27]'
            }`}
          >
            <BookPlus className="h-3.5 w-3.5" />
            <span>{volForm.isEditingExisting ? 'Редактировать том' : 'Добавить том'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setTab('series');
              setFormError(null);
            }}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
              tab === 'series'
                ? 'bg-[#111318] text-white dark:bg-[#F3F5F8] dark:text-[#111318]'
                : 'text-[#525866] hover:bg-[#ECEEF2] dark:text-[#949BA8] dark:hover:bg-[#1B1F27]'
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            <span>Серия и статус</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setTab('cloud');
              setFormError(null);
            }}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
              tab === 'cloud'
                ? 'bg-[#111318] text-white dark:bg-[#F3F5F8] dark:text-[#111318]'
                : 'text-[#525866] hover:bg-[#ECEEF2] dark:text-[#949BA8] dark:hover:bg-[#1B1F27]'
            }`}
          >
            <Cloud className="h-3.5 w-3.5" />
            <span>Облачные правки</span>
            <span className="ml-0.5 rounded bg-black/10 px-1.5 py-0.5 font-mono text-[10px] tabular-nums dark:bg-white/15">
              {cloudVolumes.length + cloudSeries.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setTab('users');
              setFormError(null);
            }}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
              tab === 'users'
                ? 'bg-[#111318] text-white dark:bg-[#F3F5F8] dark:text-[#111318]'
                : 'text-[#525866] hover:bg-[#ECEEF2] dark:text-[#949BA8] dark:hover:bg-[#1B1F27]'
            }`}
          >
            <Users className="h-3.5 w-3.5" />
            <span>Пользователи</span>
            {usersStats !== null && (
              <span className="ml-0.5 rounded bg-black/10 px-1.5 py-0.5 font-mono text-[10px] tabular-nums dark:bg-white/15">
                {usersStats.totalCount}
              </span>
            )}
          </button>
        </div>

        {/* Body */}
        <div className="thin-scrollbar flex-1 overflow-y-auto p-5">
          {formError && (
            <div className="mb-4 rounded-xl border border-[#D93829]/30 bg-[#D93829]/8 px-3.5 py-2.5 text-xs font-medium text-[#B91C1C] dark:border-[#F05243]/35 dark:bg-[#F05243]/10 dark:text-[#FCA5A5]">
              {formError}
            </div>
          )}

          {tab === 'volume' && (
            <form id="catalog-volume-form" onSubmit={handleSubmitVolume} className="space-y-5">
              <div className="grid gap-5 md:grid-cols-[1fr_180px]">
                {/* Left Main Fields */}
                <div className="space-y-4">
                  {/* Quick Series Prefill Bar */}
                  {!volForm.isEditingExisting && (
                    <div className="rounded-xl border border-[#E4E7EC] bg-[#F8F9FA] p-3 dark:border-[#232832] dark:bg-[#111419]">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#111318] dark:text-[#F3F5F8]">
                          <Sparkles className="h-3.5 w-3.5 text-[#D93829] dark:text-[#F05243]" />
                          Быстрое автозаполнение из существующей серии
                        </span>
                        <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-[#525866] dark:text-[#949BA8]">
                          <input
                            type="checkbox"
                            checked={volForm.oneshot}
                            onChange={(e) =>
                              handleTitleOrSeriesChange({
                                oneshot: e.target.checked,
                                v: e.target.checked ? '' : volForm.v || '1',
                              })
                            }
                            className="h-3.5 w-3.5 accent-[#D93829]"
                          />
                          <span>Сингл / ваншот</span>
                        </label>
                      </div>
                      {!volForm.oneshot && (
                        <div className="mt-2 flex gap-2">
                          <input
                            type="text"
                            list="ramen-series-datalist"
                            value={volForm.series}
                            onChange={(e) =>
                              handleTitleOrSeriesChange({
                                series: e.target.value,
                                t: volForm.t ? volForm.t : e.target.value,
                              })
                            }
                            placeholder="Начните вводить название серии..."
                            className={inputCls}
                          />
                          <button
                            type="button"
                            onClick={() => applySeriesPresetToVolume(volForm.series)}
                            className="shrink-0 rounded-lg border border-[#D8DCE3] bg-white px-3 py-2 text-xs font-semibold text-[#111318] transition-colors hover:bg-[#ECEEF2] dark:border-[#2A303C] dark:bg-[#181C23] dark:text-[#F3F5F8] dark:hover:bg-[#232832]"
                          >
                            Подставить
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  <datalist id="ramen-series-datalist">
                    {seriesNamesSorted.map((name) => (
                      <option key={name} value={name} />
                    ))}
                  </datalist>
                  <datalist id="ramen-publishers-datalist">
                    {publisherNamesSorted.map((name) => (
                      <option key={name} value={name} />
                    ))}
                  </datalist>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className={labelCls}>Название тома *</label>
                      <input
                        type="text"
                        required
                        maxLength={200}
                        value={volForm.t}
                        onChange={(e) => handleTitleOrSeriesChange({ t: e.target.value })}
                        placeholder="Например: Человек-бензопила"
                        className={inputCls}
                      />
                    </div>
                    {!volForm.oneshot ? (
                      <div>
                        <label className={labelCls}>Серия</label>
                        <input
                          type="text"
                          list="ramen-series-datalist"
                          maxLength={200}
                          value={volForm.series}
                          onChange={(e) => handleTitleOrSeriesChange({ series: e.target.value })}
                          placeholder="Название серии"
                          className={inputCls}
                        />
                      </div>
                    ) : (
                      <div className="flex items-end pb-2">
                        <span className="text-xs font-medium text-[#646B7A] dark:text-[#8B93A3]">
                          Отмечено как однотомное издание (сингл)
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    {!volForm.oneshot && (
                      <div>
                        <label className={labelCls}>Номер тома</label>
                        <input
                          type="text"
                          maxLength={32}
                          value={volForm.v}
                          onChange={(e) => handleTitleOrSeriesChange({ v: e.target.value })}
                          placeholder="1"
                          className={inputCls}
                        />
                      </div>
                    )}
                    <div>
                      <label className={labelCls}>Год</label>
                      <input
                        type="text"
                        maxLength={16}
                        value={volForm.y}
                        onChange={(e) => setVolForm((p) => ({ ...p, y: e.target.value }))}
                        placeholder="2026"
                        className={inputCls}
                      />
                    </div>
                    <div>
                      <label className={labelCls}>Страниц</label>
                      <input
                        type="number"
                        min={0}
                        max={10000}
                        value={volForm.p}
                        onChange={(e) => setVolForm((p) => ({ ...p, p: e.target.value }))}
                        placeholder="192"
                        className={inputCls}
                      />
                    </div>
                    <div>
                      <label className={labelCls}>Возраст</label>
                      <select
                        value={volForm.ageRating}
                        onChange={(e) => setVolForm((p) => ({ ...p, ageRating: e.target.value }))}
                        className={inputCls}
                      >
                        <option value="">Не указан</option>
                        {AGE_RATINGS.map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className={labelCls}>Авторы (через запятую)</label>
                      <input
                        type="text"
                        value={volForm.a}
                        onChange={(e) => setVolForm((p) => ({ ...p, a: e.target.value }))}
                        placeholder="Тацуки Фудзимото"
                        className={inputCls}
                      />
                    </div>
                    <div>
                      <label className={labelCls}>Издательство</label>
                      <input
                        type="text"
                        list="ramen-publishers-datalist"
                        maxLength={120}
                        value={volForm.pub}
                        onChange={(e) => setVolForm((p) => ({ ...p, pub: e.target.value }))}
                        placeholder="Азбука"
                        className={inputCls}
                      />
                    </div>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-3">
                    <div>
                      <label className={labelCls}>Тип издания</label>
                      <select
                        value={volForm.type}
                        onChange={(e) => setVolForm((p) => ({ ...p, type: e.target.value }))}
                        className={inputCls}
                      >
                        {VOLUME_TYPES.map((t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className={labelCls}>Переплёт</label>
                      <input
                        type="text"
                        list="ramen-binding-datalist"
                        maxLength={80}
                        value={volForm.binding}
                        onChange={(e) => setVolForm((p) => ({ ...p, binding: e.target.value }))}
                        placeholder="Твёрдый переплёт"
                        className={inputCls}
                      />
                      <datalist id="ramen-binding-datalist">
                        {BINDING_OPTIONS.map((b) => (
                          <option key={b} value={b} />
                        ))}
                      </datalist>
                    </div>
                    <div>
                      <label className={labelCls}>ISBN</label>
                      <input
                        type="text"
                        maxLength={40}
                        value={volForm.isbn}
                        onChange={(e) => setVolForm((p) => ({ ...p, isbn: e.target.value }))}
                        placeholder="978-5-389-..."
                        className={inputCls}
                      />
                    </div>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className={labelCls}>Жанры (через запятую)</label>
                      <input
                        type="text"
                        value={volForm.g}
                        onChange={(e) => setVolForm((p) => ({ ...p, g: e.target.value }))}
                        placeholder="Сёнэн, Экшен, Тёмное фэнтези"
                        className={inputCls}
                      />
                    </div>
                    {!volForm.oneshot && (
                      <div>
                        <label className={labelCls}>Статус серии</label>
                        <select
                          value={volForm.status}
                          onChange={(e) => setVolForm((p) => ({ ...p, status: e.target.value }))}
                          className={inputCls}
                        >
                          <option value="">По умолчанию</option>
                          {SERIES_STATUSES.map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>

                  <div>
                    <label className={labelCls}>Ссылка на обложку (https://... или /covers/...)</label>
                    <input
                      type="text"
                      maxLength={600}
                      value={volForm.c}
                      onChange={(e) => setVolForm((p) => ({ ...p, c: e.target.value }))}
                      placeholder="https://... или covers/..."
                      className={inputCls}
                    />
                  </div>

                  <div>
                    <label className={labelCls}>Описание</label>
                    <textarea
                      rows={3}
                      maxLength={4000}
                      value={volForm.desc}
                      onChange={(e) => setVolForm((p) => ({ ...p, desc: e.target.value }))}
                      placeholder="Аннотация тома..."
                      className={inputCls}
                    />
                  </div>

                  <div className="grid gap-3 sm:grid-cols-3">
                    <div>
                      <label className={labelCls}>Ссылка Ozon</label>
                      <input
                        type="url"
                        maxLength={500}
                        value={volForm.ozonUrl}
                        onChange={(e) => setVolForm((p) => ({ ...p, ozonUrl: e.target.value }))}
                        placeholder="https://ozon.ru/..."
                        className={inputCls}
                      />
                    </div>
                    <div>
                      <label className={labelCls}>Ссылка Wildberries</label>
                      <input
                        type="url"
                        maxLength={500}
                        value={volForm.wbUrl}
                        onChange={(e) => setVolForm((p) => ({ ...p, wbUrl: e.target.value }))}
                        placeholder="https://wildberries.ru/..."
                        className={inputCls}
                      />
                    </div>
                    <div>
                      <label className={labelCls}>Ссылка Читай-город</label>
                      <input
                        type="url"
                        maxLength={500}
                        value={volForm.chitaiUrl}
                        onChange={(e) => setVolForm((p) => ({ ...p, chitaiUrl: e.target.value }))}
                        placeholder="https://chitai-gorod.ru/..."
                        className={inputCls}
                      />
                    </div>
                  </div>
                </div>

                {/* Right Sticky Preview & ID Column */}
                <div className="space-y-3">
                  <div>
                    <span className={labelCls}>Предпросмотр обложки</span>
                    <div className="relative aspect-[2/3] w-full overflow-hidden rounded-xl border border-[#E4E7EC] bg-[#F2F4F7] dark:border-[#232832] dark:bg-[#0F1217]">
                      {previewCoverUrl ? (
                        <img
                          src={previewCoverUrl}
                          alt="Предпросмотр обложки"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full flex-col items-center justify-center p-4 text-center text-xs text-[#646B7A] dark:text-[#8B93A3]">
                          Вставьте ссылку на обложку для предпросмотра
                        </div>
                      )}
                    </div>
                  </div>

                  <div>
                    <label className={labelCls}>ID тома (8 символов)</label>
                    <input
                      type="text"
                      maxLength={128}
                      disabled={volForm.isEditingExisting}
                      value={volForm.id}
                      onChange={(e) =>
                        setVolForm((p) => ({
                          ...p,
                          id: e.target.value,
                          idTouched: true,
                        }))
                      }
                      placeholder="1910krth"
                      className={`${inputCls} font-mono text-xs disabled:opacity-60`}
                    />
                  </div>

                  {volForm.isEditingExisting && (
                    <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[#525866] dark:text-[#949BA8]">
                      <input
                        type="checkbox"
                        checked={volForm.oneshot}
                        onChange={(e) =>
                          setVolForm((p) => ({ ...p, oneshot: e.target.checked }))
                        }
                        className="h-3.5 w-3.5 accent-[#D93829]"
                      />
                      <span>Однотомник (сингл)</span>
                    </label>
                  )}
                </div>
              </div>
            </form>
          )}

          {tab === 'series' && (
            <form id="catalog-series-form" onSubmit={handleSubmitSeries} className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className={labelCls}>Серия *</label>
                  <input
                    type="text"
                    required
                    list="ramen-series-datalist"
                    maxLength={200}
                    value={seriesNameInput}
                    onChange={(e) => loadSeriesIntoEditor(e.target.value)}
                    placeholder="Выберите серию из списка или введите новую"
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>Статус серии</label>
                  <select
                    value={seriesStatusInput}
                    onChange={(e) => setSeriesStatusInput(e.target.value)}
                    className={inputCls}
                  >
                    {SERIES_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className={labelCls}>Описание серии</label>
                <textarea
                  rows={5}
                  maxLength={4000}
                  value={seriesDescInput}
                  onChange={(e) => setSeriesDescInput(e.target.value)}
                  placeholder="Общее описание серии для страницы серии..."
                  className={inputCls}
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className={labelCls}>ID документа серии (8 символов)</label>
                  <input
                    type="text"
                    maxLength={128}
                    value={seriesIdInput}
                    onChange={(e) => setSeriesIdInput(e.target.value)}
                    placeholder="181fg9sk"
                    className={`${inputCls} font-mono text-xs`}
                  />
                </div>
                <div>
                  <label className={labelCls}>Медаль (путь /medals/... или URL, опционально)</label>
                  <input
                    type="text"
                    maxLength={500}
                    value={seriesMedalInput}
                    onChange={(e) => setSeriesMedalInput(e.target.value)}
                    placeholder="/medals/..."
                    className={inputCls}
                  />
                </div>
              </div>
            </form>
          )}

          {tab === 'cloud' && (
            <div className="space-y-5">
              {/* Export Backup Row */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E4E7EC] bg-[#F8F9FA] p-3.5 dark:border-[#232832] dark:bg-[#111419]">
                <div>
                  <p className="text-xs font-semibold text-[#111318] dark:text-[#F3F5F8]">
                    Резервная копия объединённой базы
                  </p>
                  <p className="mt-0.5 text-xs text-[#646B7A] dark:text-[#8B93A3]">
                    Скачайте актуальные JSON-файлы ({volumes.length} т., {seriesDb.length} серий) с учётом всех облачных правок
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => downloadJsonFile('database.json', volumes)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#D8DCE3] bg-white px-3 py-1.5 text-xs font-semibold text-[#111318] transition-colors hover:bg-[#ECEEF2] dark:border-[#2A303C] dark:bg-[#181C23] dark:text-[#F3F5F8] dark:hover:bg-[#232832]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>database.json</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => downloadJsonFile('series.json', seriesDb)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#D8DCE3] bg-white px-3 py-1.5 text-xs font-semibold text-[#111318] transition-colors hover:bg-[#ECEEF2] dark:border-[#2A303C] dark:bg-[#181C23] dark:text-[#F3F5F8] dark:hover:bg-[#232832]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>series.json</span>
                  </button>
                </div>
              </div>

              {/* Cloud Volumes List */}
              <div className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-[#646B7A] dark:text-[#8B93A3]">
                  Тома в облаке ({cloudVolumes.length})
                </h3>
                {cloudVolumes.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-[#D8DCE3] px-4 py-6 text-center text-xs text-[#646B7A] dark:border-[#2A303C] dark:text-[#8B93A3]">
                    Пока нет добавленных или изменённых томов в облачном слое.
                  </p>
                ) : (
                  <div className="divide-y divide-[#E4E7EC] overflow-hidden rounded-xl border border-[#E4E7EC] dark:divide-[#232832] dark:border-[#232832]">
                    {cloudVolumes.map((cv) => {
                      const isOverride = baseVolumeIds.has(cv.id);
                      return (
                        <div
                          key={cv.id}
                          className="flex items-center justify-between gap-3 bg-white px-3.5 py-2.5 dark:bg-[#15181E]"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <p className="truncate text-sm font-semibold text-[#111318] dark:text-[#F3F5F8]">
                                {cv.t}
                                {cv.v !== undefined && cv.v !== '' ? ` · Том ${cv.v}` : ''}
                              </p>
                              <span
                                className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                                  isOverride
                                    ? 'bg-amber-500/12 text-amber-700 dark:text-amber-300'
                                    : 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                                }`}
                              >
                                {isOverride ? 'Правка' : 'Новый'}
                              </span>
                            </div>
                            <p className="truncate font-mono text-[11px] text-[#646B7A] dark:text-[#8B93A3]">
                              {cv.id}
                              {cv.pub ? ` · ${cv.pub}` : ''}
                            </p>
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setVolForm(volumeToForm(cv));
                                setTab('volume');
                              }}
                              title="Редактировать"
                              className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#D8DCE3] text-[#525866] transition-colors hover:bg-[#F2F4F7] hover:text-[#111318] dark:border-[#2A303C] dark:text-[#949BA8] dark:hover:bg-[#1E222B] dark:hover:text-[#F3F5F8]"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => handleDeleteCloudVol(cv)}
                              title={isOverride ? 'Сбросить к базовой версии' : 'Удалить том'}
                              className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#D93829]/25 text-[#D93829] transition-colors hover:bg-[#D93829]/10 disabled:opacity-50 dark:border-[#F05243]/30 dark:text-[#F05243]"
                            >
                              {isOverride ? (
                                <RotateCcw className="h-3.5 w-3.5" />
                              ) : (
                                <Trash2 className="h-3.5 w-3.5" />
                              )}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Cloud Series List */}
              <div className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-[#646B7A] dark:text-[#8B93A3]">
                  Серии в облаке ({cloudSeries.length})
                </h3>
                {cloudSeries.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-[#D8DCE3] px-4 py-6 text-center text-xs text-[#646B7A] dark:border-[#2A303C] dark:text-[#8B93A3]">
                    Пока нет облачных правок для серий.
                  </p>
                ) : (
                  <div className="divide-y divide-[#E4E7EC] overflow-hidden rounded-xl border border-[#E4E7EC] dark:divide-[#232832] dark:border-[#232832]">
                    {cloudSeries.map((cs) => (
                      <div
                        key={cs.id}
                        className="flex items-center justify-between gap-3 bg-white px-3.5 py-2.5 dark:bg-[#15181E]"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold text-[#111318] dark:text-[#F3F5F8]">
                            {cs.name}
                          </p>
                          <p className="truncate text-xs text-[#646B7A] dark:text-[#8B93A3]">
                            {cs.status || 'Статус не задан'}
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              loadSeriesIntoEditor(cs.name);
                              setTab('series');
                            }}
                            title="Редактировать"
                            className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#D8DCE3] text-[#525866] transition-colors hover:bg-[#F2F4F7] hover:text-[#111318] dark:border-[#2A303C] dark:text-[#949BA8] dark:hover:bg-[#1E222B] dark:hover:text-[#F3F5F8]"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => handleDeleteCloudSeries(cs)}
                            title="Сбросить правку серии"
                            className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#D93829]/25 text-[#D93829] transition-colors hover:bg-[#D93829]/10 disabled:opacity-50 dark:border-[#F05243]/30 dark:text-[#F05243]"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'users' && (
            <div className="space-y-4">
              {/* Summary Metrics */}
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                <div className="rounded-xl border border-[#E4E7EC] bg-[#F8F9FA] px-4 py-3 dark:border-[#232832] dark:bg-[#111419]">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-[#646B7A] dark:text-[#8B93A3]">
                    Всего пользователей
                  </p>
                  <p className="mt-1 font-mono text-2xl font-bold text-[#111318] tabular-nums dark:text-[#F3F5F8]">
                    {usersStats ? usersStats.totalCount : '—'}
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#646B7A] dark:text-[#8B93A3]">
                    аккаунтов в базе
                  </p>
                </div>

                <div className="rounded-xl border border-[#E4E7EC] bg-[#F8F9FA] px-4 py-3 dark:border-[#232832] dark:bg-[#111419]">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-[#646B7A] dark:text-[#8B93A3]">
                    Новые за 7 дней
                  </p>
                  <p className="mt-1 font-mono text-2xl font-bold text-emerald-700 tabular-nums dark:text-emerald-400">
                    {usersStats
                      ? `${usersStats.last7DaysCount > 0 ? '+' : ''}${usersStats.last7DaysCount}`
                      : '—'}
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#646B7A] dark:text-[#8B93A3]">
                    регистраций за неделю
                  </p>
                </div>

                <div className="rounded-xl border border-[#E4E7EC] bg-[#F8F9FA] px-4 py-3 dark:border-[#232832] dark:bg-[#111419]">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-[#646B7A] dark:text-[#8B93A3]">
                    С прошлого визита
                  </p>
                  <p
                    className={`mt-1 font-mono text-2xl font-bold tabular-nums ${
                      usersStats && (usersStats.sinceLastSeenCount ?? 0) > 0
                        ? 'text-[#D93829] dark:text-[#F05243]'
                        : 'text-[#111318] dark:text-[#F3F5F8]'
                    }`}
                  >
                    {usersStats
                      ? usersStats.sinceLastSeenCount !== null
                        ? `${usersStats.sinceLastSeenCount > 0 ? '+' : ''}${usersStats.sinceLastSeenCount}`
                        : '—'
                      : '—'}
                  </p>
                  <p className="mt-0.5 truncate text-[11px] text-[#646B7A] dark:text-[#8B93A3]">
                    {previousVisitMs > 0
                      ? `с ${formatAdminDateTime(previousVisitMs)}`
                      : 'отсчёт начнётся со следующего визита'}
                  </p>
                </div>
              </div>

              {/* Search & Refresh Toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="relative min-w-[220px] flex-1">
                  <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#8A92A0]" />
                  <input
                    type="text"
                    value={usersQuery}
                    onChange={(e) => setUsersQuery(e.target.value)}
                    placeholder="Фильтр по имени, @нику или жанру..."
                    className={`${inputCls} pl-8.5`}
                  />
                </div>
                <button
                  type="button"
                  disabled={usersLoading}
                  onClick={() => void loadAdminUsers({ resetBaseline: false })}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#D8DCE3] bg-white px-3 py-2 text-xs font-semibold text-[#111318] transition-colors hover:bg-[#ECEEF2] disabled:opacity-60 dark:border-[#2A303C] dark:bg-[#181C23] dark:text-[#F3F5F8] dark:hover:bg-[#232832]"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${usersLoading ? 'animate-spin' : ''}`} />
                  <span>Обновить</span>
                </button>
              </div>

              {/* Error Banner */}
              {usersError && (
                <div className="flex items-center justify-between gap-3 rounded-xl border border-[#D93829]/30 bg-[#D93829]/8 px-3.5 py-2.5 text-xs text-[#B91C1C] dark:border-[#F05243]/35 dark:bg-[#F05243]/10 dark:text-[#FCA5A5]">
                  <span>{usersError}</span>
                  <button
                    type="button"
                    onClick={() => void loadAdminUsers({ resetBaseline: false })}
                    className="shrink-0 font-semibold underline underline-offset-2"
                  >
                    Повторить
                  </button>
                </div>
              )}

              {/* Users List */}
              {usersLoading && usersList.length === 0 ? (
                <div className="divide-y divide-[#E4E7EC] overflow-hidden rounded-xl border border-[#E4E7EC] dark:divide-[#232832] dark:border-[#232832]">
                  {[0, 1, 2, 3].map((idx) => (
                    <div
                      key={idx}
                      className="flex items-center justify-between gap-3 bg-white px-4 py-3 dark:bg-[#15181E]"
                    >
                      <div className="flex items-center gap-3">
                        <div className="h-9 w-9 animate-pulse rounded-full bg-[#ECEEF2] dark:bg-[#1E222B]" />
                        <div className="space-y-1.5">
                          <div className="h-3.5 w-36 animate-pulse rounded bg-[#ECEEF2] dark:bg-[#1E222B]" />
                          <div className="h-3 w-24 animate-pulse rounded bg-[#F2F4F7] dark:bg-[#1A1E26]" />
                        </div>
                      </div>
                      <div className="h-3.5 w-28 animate-pulse rounded bg-[#F2F4F7] dark:bg-[#1A1E26]" />
                    </div>
                  ))}
                </div>
              ) : filteredUsers.length === 0 ? (
                <p className="rounded-xl border border-dashed border-[#D8DCE3] px-4 py-8 text-center text-xs text-[#646B7A] dark:border-[#2A303C] dark:text-[#8B93A3]">
                  {usersQuery.trim()
                    ? 'Среди загруженных пользователей ничего не найдено.'
                    : 'Зарегистрированных пользователей пока нет.'}
                </p>
              ) : (
                <div className="divide-y divide-[#E4E7EC] overflow-hidden rounded-xl border border-[#E4E7EC] dark:divide-[#232832] dark:border-[#232832]">
                  {filteredUsers.map((u) => {
                    const isNewSinceLastVisit =
                      previousVisitMs > 0 && u.createdAtMs > previousVisitMs;
                    const showLastActive =
                      u.lastWriteAtMs > 0 && Math.abs(u.lastWriteAtMs - u.createdAtMs) > 60_000;

                    return (
                      <div
                        key={u.uid}
                        className="flex flex-wrap items-center justify-between gap-3 bg-white px-3.5 py-2.5 sm:flex-nowrap dark:bg-[#15181E]"
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-3">
                          <AvatarImage
                            src={u.avatarUrl}
                            name={u.displayName}
                            className="h-9 w-9"
                            initialsClassName="text-xs"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                              <p className="truncate text-sm font-semibold text-[#111318] dark:text-[#F3F5F8]">
                                {u.displayName}
                              </p>
                              {u.username && (
                                <span className="truncate font-mono text-[11px] text-[#646B7A] dark:text-[#8B93A3]">
                                  @{u.username}
                                </span>
                              )}
                              {isNewSinceLastVisit && (
                                <span className="shrink-0 rounded bg-emerald-500/12 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                                  Новый
                                </span>
                              )}
                            </div>
                            <p className="truncate text-xs text-[#646B7A] dark:text-[#8B93A3]">
                              {u.favoriteGenre
                                ? `Любимый жанр: ${u.favoriteGenre}`
                                : u.bio || `ID: ${u.uid.slice(0, 12)}…`}
                            </p>
                          </div>
                        </div>

                        <div className="shrink-0 text-right">
                          <p className="font-mono text-xs font-medium text-[#111318] tabular-nums dark:text-[#F3F5F8]">
                            {formatAdminDateTime(u.createdAtMs)}
                          </p>
                          <p className="text-[11px] text-[#646B7A] tabular-nums dark:text-[#8B93A3]">
                            {showLastActive
                              ? `активен ${formatAdminDateTime(u.lastWriteAtMs)}`
                              : 'регистрация'}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Pagination Footer */}
              {usersList.length > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <p className="text-xs text-[#646B7A] tabular-nums dark:text-[#8B93A3]">
                    Показано {filteredUsers.length}
                    {usersQuery.trim() ? ` из ${usersList.length} загруженных` : ''}
                    {usersStats && !usersQuery.trim()
                      ? ` из ${usersStats.totalCount} ${pluralRu(
                          usersStats.totalCount,
                          'пользователя',
                          'пользователей',
                          'пользователей'
                        )}`
                      : ''}
                  </p>
                  {usersHasMore && (
                    <button
                      type="button"
                      disabled={usersLoadingMore}
                      onClick={() => void handleLoadMoreUsers()}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#D8DCE3] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#111318] transition-colors hover:bg-[#ECEEF2] disabled:opacity-60 dark:border-[#2A303C] dark:bg-[#181C23] dark:text-[#F3F5F8] dark:hover:bg-[#232832]"
                    >
                      {usersLoadingMore && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      <span>{usersLoadingMore ? 'Загрузка…' : 'Загрузить ещё'}</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-3 border-t border-[#E4E7EC] bg-[#F8F9FA] px-5 py-3.5 dark:border-[#232832] dark:bg-[#111419]">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[#D8DCE3] bg-white px-4 py-2 text-xs font-semibold text-[#525866] transition-colors hover:bg-[#ECEEF2] hover:text-[#111318] dark:border-[#2A303C] dark:bg-[#181C23] dark:text-[#949BA8] dark:hover:text-[#F3F5F8]"
          >
            Закрыть
          </button>

          {tab === 'volume' && (
            <div className="flex items-center gap-2">
              {volForm.isEditingExisting && (
                <button
                  type="button"
                  onClick={() => setVolForm(createEmptyVolumeForm())}
                  className="rounded-lg border border-[#D8DCE3] bg-white px-3 py-2 text-xs font-semibold text-[#525866] transition-colors hover:bg-[#ECEEF2] dark:border-[#2A303C] dark:bg-[#181C23] dark:text-[#949BA8]"
                >
                  Новый том
                </button>
              )}
              <button
                type="submit"
                form="catalog-volume-form"
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#D93829] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#BD2B1D] disabled:opacity-60 dark:bg-[#F05243] dark:hover:bg-[#DC3D2E]"
              >
                <Save className="h-3.5 w-3.5" />
                <span>{saving ? 'Сохранение…' : 'Сохранить том'}</span>
              </button>
            </div>
          )}

          {tab === 'series' && (
            <button
              type="submit"
              form="catalog-series-form"
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#D93829] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#BD2B1D] disabled:opacity-60 dark:bg-[#F05243] dark:hover:bg-[#DC3D2E]"
            >
              <Check className="h-3.5 w-3.5" />
              <span>{saving ? 'Сохранение…' : 'Сохранить серию'}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
