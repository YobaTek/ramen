import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownUp,
  BookOpen,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  LayoutGrid,
  List,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import type {
  AuthorRecord,
  CatalogFilters,
  CatalogMode,
  CollectionEntry,
  MangaVolume,
  NavTab,
  SeriesGroup,
  SeriesRecord,
  SortOption,
  ViewStyle,
} from '../types';
import {
  getSeriesStatusDotClass,
  getVolumeNumberValue,
  groupVolumesIntoSeries,
  isOneshotVolume,
  pluralRu,
} from '../utils/manga';
import { CustomSelect } from './CustomSelect';
import { SeriesCard } from './SeriesCard';
import { VolumeCard } from './VolumeCard';

interface CatalogViewProps {
  scope: 'catalog' | 'owned' | 'read' | 'wishlist';
  volumes: MangaVolume[];
  seriesDb: SeriesRecord[];
  authorsDb: AuthorRecord[];
  collection: Record<string, CollectionEntry>;
  mode: CatalogMode;
  viewStyle: ViewStyle;
  sortBy: SortOption;
  filters: CatalogFilters;
  onModeChange: (mode: CatalogMode) => void;
  onViewStyleChange: (view: ViewStyle) => void;
  onSortChange: (sort: SortOption) => void;
  onFiltersChange: (next: CatalogFilters) => void;
  onClearFilters: () => void;
  onNavigateTab: (tab: NavTab) => void;
  onOpenVolume: (vol: MangaVolume) => void;
  onOpenSeries: (seriesName: string) => void;
  onToggleOwned: (vol: MangaVolume) => void;
  onToggleRead: (vol: MangaVolume) => void;
  onToggleWishlist: (vol: MangaVolume) => void;
  onContextMenu: (e: React.MouseEvent, vol: MangaVolume) => void;
}

const PAGE_SIZE = 48;

type CatalogDisplayItem =
  | {
      kind: 'series';
      key: string;
      series: SeriesGroup;
      sortTitle: string;
      yearMax: number;
      yearMin: number;
      pages: number;
      volCount: number;
    }
  | {
      kind: 'volume';
      key: string;
      volume: MangaVolume;
      sortTitle: string;
      yearMax: number;
      yearMin: number;
      pages: number;
      volCount: number;
    };

const SCOPE_META: Record<
  CatalogViewProps['scope'],
  { title: string; emptyTitle: string; emptyHint: string }
> = {
  catalog: {
    title: 'Произведения',
    emptyTitle: 'Ничего не найдено по фильтрам',
    emptyHint: 'Попробуйте ослабить или сбросить выбранные параметры фильтрации.',
  },
  owned: {
    title: 'Коллекция',
    emptyTitle: 'Коллекция пока пуста',
    emptyHint: 'Отмечайте купленные издания в каталоге — здесь появится учёт полок и прогресс по сериям.',
  },
  read: {
    title: 'Прочитанное',
    emptyTitle: 'Нет прочитанных томов',
    emptyHint: 'Отмечайте прочитанные издания и ставьте им оценки от 1 до 10.',
  },
  wishlist: {
    title: 'Желаемое',
    emptyTitle: 'Список желаемого пуст',
    emptyHint: 'Сохраняйте интересующие тома, чтобы не потерять их при заказе.',
  },
};

export const CatalogView: React.FC<CatalogViewProps> = ({
  scope,
  volumes,
  seriesDb,
  authorsDb,
  collection,
  mode,
  viewStyle,
  sortBy,
  filters,
  onModeChange,
  onViewStyleChange,
  onSortChange,
  onFiltersChange,
  onClearFilters,
  onNavigateTab,
  onOpenVolume,
  onOpenSeries,
  onToggleOwned,
  onToggleRead,
  onToggleWishlist,
  onContextMenu,
}) => {
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [mobileSortOpen, setMobileSortOpen] = useState(false);
  const [mobileFilterSubpage, setMobileFilterSubpage] = useState<'publisher' | 'genre' | null>(null);
  const [mobileSubpageQuery, setMobileSubpageQuery] = useState('');
  const [visibleLimit, setVisibleLimit] = useState(PAGE_SIZE);
  const loadMoreSentinelRef = useRef<HTMLDivElement | null>(null);

  // Reset pagination whenever scope, mode, sort, or filters change
  useEffect(() => {
    setVisibleLimit(PAGE_SIZE);
  }, [scope, mode, sortBy, filters]);

  // Reset mobile filter subpage when closing filter sheet
  useEffect(() => {
    if (!filtersOpen) {
      setMobileFilterSubpage(null);
      setMobileSubpageQuery('');
    }
  }, [filtersOpen]);

  // Lock background scroll & handle Escape when a mobile Bottom Sheet is open (< lg)
  useEffect(() => {
    const isMobileViewport = typeof window !== 'undefined' && window.innerWidth < 1024;
    if (!isMobileViewport || (!filtersOpen && !mobileSortOpen)) return;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (mobileSortOpen) {
        setMobileSortOpen(false);
      } else if (mobileFilterSubpage) {
        setMobileFilterSubpage(null);
        setMobileSubpageQuery('');
      } else if (filtersOpen) {
        setFiltersOpen(false);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [filtersOpen, mobileSortOpen, mobileFilterSubpage]);

  // Facet options derived from full database
  const facetOptions = useMemo(() => {
    const types = new Set<string>();
    const publishers = new Set<string>();
    const genres = new Set<string>();
    const ages = new Set<string>();
    const bindings = new Set<string>();
    const statuses = new Set<string>();

    for (const v of volumes) {
      if (v.type) types.add(v.type);
      if (v.pub) publishers.add(v.pub);
      (v.g || []).forEach((g) => genres.add(g));
      if (v.ageRating) ages.add(v.ageRating);
      if (v.binding) bindings.add(v.binding);
      if (v.status) statuses.add(v.status);
    }

    return {
      types: Array.from(types).sort((a, b) => a.localeCompare(b, 'ru')),
      publishers: Array.from(publishers).sort((a, b) => a.localeCompare(b, 'ru')),
      genres: Array.from(genres).sort((a, b) => a.localeCompare(b, 'ru')),
      ages: Array.from(ages).sort((a, b) => parseInt(a, 10) - parseInt(b, 10)),
      bindings: Array.from(bindings).sort((a, b) => a.localeCompare(b, 'ru')),
      statuses: Array.from(statuses).sort((a, b) => a.localeCompare(b, 'ru')),
    };
  }, [volumes]);

  const activeFilterEntries = useMemo(() => {
    const labels: Array<{ key: keyof CatalogFilters; label: string; value: string }> = [];
    if (filters.type) labels.push({ key: 'type', label: 'Тип', value: filters.type });
    if (filters.publisher)
      labels.push({ key: 'publisher', label: 'Издательство', value: filters.publisher });
    if (filters.genre) labels.push({ key: 'genre', label: 'Жанр', value: filters.genre });
    if (filters.ageRating)
      labels.push({ key: 'ageRating', label: 'Возраст', value: filters.ageRating });
    if (filters.binding)
      labels.push({ key: 'binding', label: 'Переплёт', value: filters.binding });
    if (filters.status && mode === 'series')
      labels.push({ key: 'status', label: 'Статус', value: filters.status });
    return labels;
  }, [filters, mode]);

  // Base scope filter (catalog / owned / read / wishlist) + combinable facet filters
  const filteredVolumes = useMemo(() => {
    return volumes.filter((v) => {
      const entry = collection[v.id];
      if (scope === 'owned' && !entry?.owned) return false;
      if (scope === 'read' && !entry?.read) return false;
      if (scope === 'wishlist' && !entry?.wishlist) return false;

      if (mode === 'oneshots' && !isOneshotVolume(v)) return false;

      if (filters.type && v.type !== filters.type) return false;
      if (filters.publisher && v.pub !== filters.publisher) return false;
      if (filters.genre && !(v.g || []).includes(filters.genre)) return false;
      if (filters.ageRating && v.ageRating !== filters.ageRating) return false;
      if (filters.binding && v.binding !== filters.binding) return false;
      if (mode === 'series' && filters.status && v.status !== filters.status) return false;
      return true;
    });
  }, [volumes, collection, scope, mode, filters]);

  // Unified display items for 'all' (series + oneshots), 'volumes', 'series', or 'oneshots'
  const displayItems = useMemo<CatalogDisplayItem[]>(() => {
    if (mode === 'volumes' || mode === 'oneshots') {
      const copy = [...filteredVolumes];
      copy.sort((a, b) => {
        if (sortBy === 'year_desc') {
          const ya = Number(a.y) || 0;
          const yb = Number(b.y) || 0;
          if (yb !== ya) return yb - ya;
        } else if (sortBy === 'year_asc') {
          const ya = Number(a.y) || 9999;
          const yb = Number(b.y) || 9999;
          if (ya !== yb) return ya - yb;
        } else if (sortBy === 'pages_desc') {
          const pa = Number(a.p) || 0;
          const pb = Number(b.p) || 0;
          if (pb !== pa) return pb - pa;
        } else if (sortBy === 'volume') {
          const va = getVolumeNumberValue(a);
          const vb = getVolumeNumberValue(b);
          if (va !== vb) return va - vb;
        }
        const titleCmp = a.t.localeCompare(b.t, 'ru');
        if (titleCmp !== 0) return titleCmp;
        return getVolumeNumberValue(a) - getVolumeNumberValue(b);
      });

      return copy.map((v) => ({
        kind: 'volume',
        key: `vol:${v.id}`,
        volume: v,
        sortTitle: v.t,
        yearMax: Number(v.y) || 0,
        yearMin: Number(v.y) || 9999,
        pages: Number(v.p) || 0,
        volCount: 1,
      }));
    }

    // Series items (compute totals from full catalog for accurate X/Y progress)
    const matchingSeriesKeys = new Set(
      filteredVolumes
        .filter((v) => !isOneshotVolume(v))
        .map((v) => (v.series || v.t).trim().toLowerCase())
    );
    const seriesList = groupVolumesIntoSeries(
      volumes.filter((v) => !isOneshotVolume(v)),
      collection,
      seriesDb,
      authorsDb
    ).filter((g) => matchingSeriesKeys.has(g.key));

    const items: CatalogDisplayItem[] = seriesList.map((s) => ({
      kind: 'series',
      key: `series:${s.key}`,
      series: s,
      sortTitle: s.name,
      yearMax: s.yearMax || 0,
      yearMin: s.yearMin || 9999,
      pages: s.totalPages,
      volCount: s.totalCount,
    }));

    items.sort((a, b) => {
      if (sortBy === 'year_desc') {
        if (b.yearMax !== a.yearMax) return b.yearMax - a.yearMax;
      } else if (sortBy === 'year_asc') {
        if (a.yearMin !== b.yearMin) return a.yearMin - b.yearMin;
      } else if (sortBy === 'pages_desc') {
        if (b.pages !== a.pages) return b.pages - a.pages;
      } else if (sortBy === 'volume') {
        if (b.volCount !== a.volCount) return b.volCount - a.volCount;
      }
      return a.sortTitle.localeCompare(b.sortTitle, 'ru');
    });

    return items;
  }, [filteredVolumes, volumes, collection, seriesDb, authorsDb, mode, sortBy]);

  const totalItems = displayItems.length;
  const shownCount = Math.min(visibleLimit, totalItems);
  const hasMore = shownCount < totalItems;

  // Automatically load the next batch as the user scrolls near the end
  useEffect(() => {
    if (!hasMore) return;
    const sentinel = loadMoreSentinelRef.current;
    if (!sentinel) return;

    if (typeof IntersectionObserver === 'undefined') {
      setVisibleLimit(totalItems);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisibleLimit((prev) => Math.min(totalItems, prev + PAGE_SIZE));
        }
      },
      { rootMargin: '420px 0px' }
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasMore, visibleLimit, totalItems]);

  const meta = SCOPE_META[scope];

  const sortOptions: Array<{ value: SortOption; label: string; shortLabel: string }> = [
    { value: 'title', label: 'По названию (А–Я)', shortLabel: 'По названию' },
    { value: 'year_desc', label: 'Сначала новые', shortLabel: 'Сначала новые' },
    { value: 'year_asc', label: 'Сначала ранние', shortLabel: 'Сначала ранние' },
    { value: 'pages_desc', label: 'По страницам', shortLabel: 'По страницам' },
    {
      value: 'volume',
      label:
        mode === 'volumes' || mode === 'oneshots'
          ? 'По номеру тома'
          : 'По количеству томов',
      shortLabel: mode === 'volumes' || mode === 'oneshots' ? 'По номеру' : 'По кол-ву томов',
    },
  ];

  const activeSortOption = sortOptions.find((o) => o.value === sortBy) || sortOptions[0];

  const mobileSubpageOptions = useMemo(() => {
    if (!mobileFilterSubpage) return [];
    const list =
      mobileFilterSubpage === 'publisher' ? facetOptions.publishers : facetOptions.genres;
    const q = mobileSubpageQuery.trim().toLowerCase();
    if (!q) return list;
    return list.filter((item) => item.toLowerCase().includes(q));
  }, [mobileFilterSubpage, facetOptions.publishers, facetOptions.genres, mobileSubpageQuery]);

  const resultsCountLabel =
    mode === 'series'
      ? pluralRu(totalItems, 'серию', 'серии', 'серий')
      : mode === 'volumes'
        ? pluralRu(totalItems, 'том', 'тома', 'томов')
        : pluralRu(totalItems, 'ваншот', 'ваншота', 'ваншотов');

  const gridClass =
    'grid grid-cols-3 gap-x-3 gap-y-5 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-7';

  return (
    <div className="space-y-4 pb-12 lg:space-y-6">
      {/* Header */}
      <div className="border-b border-[#E4E7EC] pb-3 lg:pb-4 dark:border-[#232832]">
        <div className="flex min-h-9 items-center justify-between gap-4">
          <div className="flex items-baseline gap-3">
            <h1 className="text-xl leading-7 font-bold tracking-tight text-[#111318] lg:text-2xl lg:leading-8 dark:text-[#F3F5F8]">
              {meta.title}
            </h1>
            <span className="font-mono text-sm font-medium text-[#646B7A] dark:text-[#8B93A3] tabular-nums">
              {totalItems}
            </span>
          </div>
        </div>
      </div>

      {/* MOBILE Controls Toolbar (< lg only; desktop toolbar below is 100% untouched) */}
      <div className="space-y-2.5 lg:hidden">
        {/* Row 1: Full-width 3-segment Mode Switcher */}
        <div className="grid grid-cols-3 rounded-xl border border-[#D8DCE3] bg-white p-1 dark:border-[#2A303C] dark:bg-[#15181E]">
          {(
            [
              { id: 'volumes', label: 'Тома' },
              { id: 'series', label: 'Серии' },
              { id: 'oneshots', label: 'Ваншоты' },
            ] as const
          ).map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => onModeChange(m.id)}
              className={`h-9 rounded-lg text-[13px] font-semibold transition-colors duration-150 ${
                mode === m.id
                  ? 'bg-[#111318] text-white dark:bg-[#F3F5F8] dark:text-[#111318]'
                  : 'text-[#525866] active:bg-[#F2F4F7] dark:text-[#949BA8] dark:active:bg-[#1E222B]'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        {/* Row 2: Filters button + Sort Sheet trigger + View switch */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setFiltersOpen(true)}
            className={`inline-flex h-10 shrink-0 items-center gap-2 rounded-xl border px-3.5 text-[13px] font-semibold transition-colors ${
              activeFilterEntries.length > 0
                ? 'border-[#111318] bg-[#111318] text-white dark:border-[#F3F5F8] dark:bg-[#F3F5F8] dark:text-[#111318]'
                : 'border-[#D8DCE3] bg-white text-[#111318] active:bg-[#F2F4F7] dark:border-[#2A303C] dark:bg-[#15181E] dark:text-[#F3F5F8] dark:active:bg-[#1E222B]'
            }`}
          >
            <SlidersHorizontal className="h-4 w-4" />
            <span>Фильтры</span>
            {activeFilterEntries.length > 0 && (
              <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-md bg-[#D93829] px-1 font-mono text-[11px] font-bold text-white tabular-nums dark:bg-[#D93829] dark:text-white">
                {activeFilterEntries.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setMobileSortOpen(true)}
            aria-label="Сортировка"
            className="flex h-10 min-w-0 flex-1 items-center justify-between gap-1.5 rounded-xl border border-[#D8DCE3] bg-white px-3 text-[13px] font-medium text-[#111318] transition-colors active:bg-[#F2F4F7] dark:border-[#2A303C] dark:bg-[#15181E] dark:text-[#F3F5F8] dark:active:bg-[#1E222B]"
          >
            <span className="flex min-w-0 items-center gap-1.5">
              <ArrowDownUp className="h-3.5 w-3.5 shrink-0 text-[#646B7A] dark:text-[#8B93A3]" />
              <span className="truncate">{activeSortOption.shortLabel}</span>
            </span>
            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[#646B7A] dark:text-[#8B93A3]" />
          </button>

          <div className="inline-flex h-10 shrink-0 items-center rounded-xl border border-[#D8DCE3] bg-white p-0.5 dark:border-[#2A303C] dark:bg-[#15181E]">
            {(
              [
                { id: 'cards', label: 'Карточки', icon: LayoutGrid },
                { id: 'list', label: 'Список', icon: List },
              ] as const
            ).map((v) => {
              const Icon = v.icon;
              return (
                <button
                  key={v.id}
                  type="button"
                  title={v.label}
                  aria-label={v.label}
                  onClick={() => onViewStyleChange(v.id)}
                  className={`flex h-9 w-9 items-center justify-center rounded-lg transition-colors duration-150 ${
                    viewStyle === v.id
                      ? 'bg-[#111318] text-white dark:bg-[#F3F5F8] dark:text-[#111318]'
                      : 'text-[#646B7A] dark:text-[#8B93A3]'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                </button>
              );
            })}
          </div>
        </div>

        {/* Row 3: Horizontal scrollable active filter chips */}
        {activeFilterEntries.length > 0 && (
          <div className="no-scrollbar -mx-1 flex items-center gap-1.5 overflow-x-auto px-1 pb-0.5">
            {activeFilterEntries.map((f) => (
              <button
                key={f.key}
                type="button"
                onClick={() => onFiltersChange({ ...filters, [f.key]: '' })}
                className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-[#D8DCE3] bg-white px-2.5 text-xs text-[#111318] active:border-[#D93829] dark:border-[#2A303C] dark:bg-[#15181E] dark:text-[#E5E8EE]"
              >
                <span className="text-[#646B7A] dark:text-[#8B93A3]">{f.label}:</span>
                <span className="font-semibold">{f.value}</span>
                <X className="h-3.5 w-3.5 text-[#646B7A] dark:text-[#8B93A3]" />
              </button>
            ))}
            <button
              type="button"
              onClick={onClearFilters}
              className="h-8 shrink-0 px-2 text-xs font-semibold text-[#D93829] dark:text-[#F05243]"
            >
              Сбросить
            </button>
          </div>
        )}
      </div>

      {/* DESKTOP Controls Toolbar (>= lg, 100% preserved) */}
      <div className="hidden flex-wrap items-center justify-between gap-3 lg:flex">
        <div className="flex flex-wrap items-center gap-2">
          {/* Mode Switcher: Тома / Серии / Ваншоты */}
          <div className="inline-flex items-center rounded-lg border border-[#D8DCE3] bg-white p-0.5 dark:border-[#2A303C] dark:bg-[#15181E]">
            {(
              [
                { id: 'volumes', label: 'Тома' },
                { id: 'series', label: 'Серии' },
                { id: 'oneshots', label: 'Ваншоты' },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => onModeChange(m.id)}
                className={`h-8 rounded-md px-3 text-[13px] font-semibold transition-colors duration-150 whitespace-nowrap ${
                  mode === m.id
                    ? 'bg-[#111318] text-white dark:bg-[#F3F5F8] dark:text-[#111318]'
                    : 'text-[#525866] hover:text-[#111318] dark:text-[#949BA8] dark:hover:text-[#F3F5F8]'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setFiltersOpen((o) => !o)}
            className={`inline-flex h-9 items-center gap-2 rounded-lg border px-3.5 text-[13px] font-semibold transition-colors duration-150 whitespace-nowrap shrink-0 ${
              filtersOpen || activeFilterEntries.length > 0
                ? 'border-[#111318] bg-[#111318] text-white dark:border-[#F3F5F8] dark:bg-[#F3F5F8] dark:text-[#111318]'
                : 'border-[#D8DCE3] bg-white text-[#111318] hover:bg-[#F2F4F7] dark:border-[#2A303C] dark:bg-[#15181E] dark:text-[#F3F5F8] dark:hover:bg-[#1E222B]'
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span>Фильтры</span>
            {activeFilterEntries.length > 0 && (
              <span className="font-mono text-xs tabular-nums">
                ({activeFilterEntries.length})
              </span>
            )}
          </button>

          {/* Active combinable filters with quick remove */}
          {activeFilterEntries.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {activeFilterEntries.map((f) => (
                <button
                  key={f.key}
                  type="button"
                  onClick={() => onFiltersChange({ ...filters, [f.key]: '' })}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#D8DCE3] bg-white px-2.5 py-1.5 text-[13px] text-[#111318] transition-colors hover:border-[#D93829] hover:text-[#D93829] dark:border-[#2A303C] dark:bg-[#15181E] dark:text-[#E5E8EE] dark:hover:border-[#F05243] dark:hover:text-[#F05243]"
                >
                  <span className="text-[#646B7A] dark:text-[#8B93A3]">{f.label}:</span>
                  <span className="font-medium">{f.value}</span>
                  <X className="h-3.5 w-3.5" />
                </button>
              ))}
              <button
                type="button"
                onClick={onClearFilters}
                className="px-2 py-1.5 text-[13px] font-medium text-[#D93829] hover:underline dark:text-[#F05243]"
              >
                Сбросить все
              </button>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2">
          {/* Sort select */}
          <CustomSelect
            ariaLabel="Сортировка"
            variant="toolbar"
            align="right"
            searchable={false}
            className="min-w-[196px]"
            leftIcon={<ArrowDownUp className="h-3.5 w-3.5" />}
            value={sortBy}
            onChange={(val) => onSortChange(val as SortOption)}
            options={sortOptions.map((o) => ({ value: o.value, label: o.label }))}
          />

          {/* View mode switch */}
          <div className="inline-flex items-center rounded-lg border border-[#D8DCE3] bg-white p-0.5 dark:border-[#2A303C] dark:bg-[#15181E]">
            {(
              [
                { id: 'cards', label: 'Карточки', icon: LayoutGrid },
                { id: 'list', label: 'Список', icon: List },
              ] as const
            ).map((v) => {
              const Icon = v.icon;
              return (
                <button
                  key={v.id}
                  type="button"
                  title={v.label}
                  aria-label={v.label}
                  onClick={() => onViewStyleChange(v.id)}
                  className={`flex h-8 w-8 items-center justify-center rounded-md transition-colors duration-150 ${
                    viewStyle === v.id
                      ? 'bg-[#111318] text-white dark:bg-[#F3F5F8] dark:text-[#111318]'
                      : 'text-[#646B7A] hover:text-[#111318] dark:text-[#8B93A3] dark:hover:text-[#F3F5F8]'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* DESKTOP Expandable Combinable Faceted Filters Panel (>= lg, 100% preserved) */}
      {filtersOpen && (
        <div className="hidden grid-cols-6 gap-2.5 rounded-xl border border-[#E4E7EC] bg-white p-3.5 lg:grid dark:border-[#232832] dark:bg-[#15181E]">
          {(
            [
              { key: 'type', label: 'Тип', options: facetOptions.types },
              { key: 'publisher', label: 'Издательство', options: facetOptions.publishers },
              { key: 'genre', label: 'Жанр', options: facetOptions.genres },
              { key: 'ageRating', label: 'Возраст', options: facetOptions.ages },
              { key: 'binding', label: 'Переплёт', options: facetOptions.bindings },
              { key: 'status', label: 'Статус', options: facetOptions.statuses },
            ] as const
          ).map((facet, idx) => {
            const disabledForNonSeries = facet.key === 'status' && mode !== 'series';
            const selectOptions = disabledForNonSeries
              ? [{ value: '', label: 'Только для серий' }]
              : [
                  { value: '', label: 'Все' },
                  ...facet.options.map((opt) => ({
                    value: opt,
                    label: opt,
                    dotClass: facet.key === 'status' ? getSeriesStatusDotClass(opt) : undefined,
                  })),
                ];

            return (
              <div key={facet.key} className="min-w-0">
                <label className="mb-1.5 block truncate text-xs font-medium text-[#646B7A] dark:text-[#8B93A3]">
                  {facet.label}
                </label>
                <CustomSelect
                  ariaLabel={facet.label}
                  variant="facet"
                  align={idx >= 4 ? 'right' : 'left'}
                  disabled={disabledForNonSeries}
                  value={disabledForNonSeries ? '' : filters[facet.key]}
                  placeholder={disabledForNonSeries ? 'Только для серий' : 'Все'}
                  onChange={(val) => onFiltersChange({ ...filters, [facet.key]: val })}
                  options={selectOptions}
                />
              </div>
            );
          })}
        </div>
      )}

      {/* MOBILE Filters Bottom Sheet (< lg only) */}
      {filtersOpen && (
        <div className="fixed inset-0 z-50 flex flex-col justify-end lg:hidden">
          <div
            className="animate-overlay-fade absolute inset-0 bg-black/45 backdrop-blur-[2px]"
            onClick={() => setFiltersOpen(false)}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Фильтры каталога"
            className="animate-sheet-in relative z-10 flex max-h-[85vh] flex-col rounded-t-3xl border-t border-[#E4E7EC] bg-white shadow-2xl dark:border-[#232832] dark:bg-[#15181E]"
          >
            {/* Drag handle */}
            <div className="flex justify-center pt-2.5 pb-1">
              <div className="h-1 w-10 rounded-full bg-[#D1D5DB] dark:bg-[#343B49]" />
            </div>

            {/* Sheet Header */}
            <div className="flex items-center justify-between gap-2 border-b border-[#ECEEF2] px-4 py-2.5 dark:border-[#232832]">
              {mobileFilterSubpage ? (
                <button
                  type="button"
                  onClick={() => {
                    setMobileFilterSubpage(null);
                    setMobileSubpageQuery('');
                  }}
                  className="-ml-2 inline-flex h-10 items-center gap-1 rounded-lg px-2 text-sm font-semibold text-[#111318] active:bg-[#F2F4F7] dark:text-[#F3F5F8] dark:active:bg-[#1E222B]"
                >
                  <ChevronLeft className="h-5 w-5" />
                  <span>{mobileFilterSubpage === 'publisher' ? 'Издательство' : 'Жанр'}</span>
                </button>
              ) : (
                <div className="flex items-baseline gap-2">
                  <h2 className="text-base font-bold text-[#111318] dark:text-[#F3F5F8]">
                    Фильтры
                  </h2>
                  {activeFilterEntries.length > 0 && (
                    <span className="font-mono text-xs font-semibold text-[#D93829] tabular-nums dark:text-[#F05243]">
                      ({activeFilterEntries.length})
                    </span>
                  )}
                </div>
              )}

              <div className="flex items-center gap-1">
                {!mobileFilterSubpage && activeFilterEntries.length > 0 && (
                  <button
                    type="button"
                    onClick={onClearFilters}
                    className="h-10 rounded-lg px-2.5 text-[13px] font-semibold text-[#D93829] active:bg-[#D93829]/10 dark:text-[#F05243]"
                  >
                    Сбросить
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setFiltersOpen(false)}
                  aria-label="Закрыть фильтры"
                  className="flex h-10 w-10 items-center justify-center rounded-xl text-[#525866] active:bg-[#F2F4F7] dark:text-[#949BA8] dark:active:bg-[#1E222B]"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            {/* Sheet Body */}
            {mobileFilterSubpage ? (
              <div className="flex min-h-0 flex-1 flex-col">
                {/* 16px search bar (prevents iOS Safari auto-zoom) */}
                <div className="border-b border-[#ECEEF2] px-4 py-2.5 dark:border-[#232832]">
                  <div className="relative flex items-center">
                    <Search className="pointer-events-none absolute left-3 h-4 w-4 text-[#646B7A] dark:text-[#8B93A3]" />
                    <input
                      type="search"
                      value={mobileSubpageQuery}
                      onChange={(e) => setMobileSubpageQuery(e.target.value)}
                      placeholder={
                        mobileFilterSubpage === 'publisher'
                          ? 'Поиск издательства...'
                          : 'Поиск жанра...'
                      }
                      className="h-10 w-full rounded-xl border border-[#D8DCE3] bg-[#F8F9FA] pr-9 pl-9 text-base text-[#111318] placeholder-[#646B7A] focus:border-[#D93829] focus:bg-white focus:outline-none dark:border-[#2A303C] dark:bg-[#0D0F12] dark:text-[#F3F5F8] dark:placeholder-[#8B93A3] dark:focus:border-[#F05243]"
                    />
                    {mobileSubpageQuery && (
                      <button
                        type="button"
                        onClick={() => setMobileSubpageQuery('')}
                        aria-label="Очистить"
                        className="absolute right-1 flex h-8 w-8 items-center justify-center rounded-lg text-[#646B7A] dark:text-[#8B93A3]"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto px-2 py-2 pb-[calc(env(safe-area-inset-bottom,0px)+16px)]">
                  {!mobileSubpageQuery.trim() && (
                    <button
                      type="button"
                      onClick={() => {
                        onFiltersChange({ ...filters, [mobileFilterSubpage]: '' });
                        setMobileFilterSubpage(null);
                        setMobileSubpageQuery('');
                      }}
                      className={`flex min-h-[46px] w-full items-center justify-between rounded-xl px-3.5 text-left text-sm transition-colors ${
                        filters[mobileFilterSubpage] === ''
                          ? 'bg-[#D93829]/10 font-semibold text-[#D93829] dark:bg-[#F05243]/15 dark:text-[#F87171]'
                          : 'text-[#111318] active:bg-[#F2F4F7] dark:text-[#E5E8EE] dark:active:bg-[#1E222B]'
                      }`}
                    >
                      <span>Все</span>
                      {filters[mobileFilterSubpage] === '' && (
                        <Check className="h-4 w-4 shrink-0" strokeWidth={2.4} />
                      )}
                    </button>
                  )}

                  {mobileSubpageOptions.length === 0 ? (
                    <p className="py-8 text-center text-sm text-[#646B7A] dark:text-[#8B93A3]">
                      Ничего не найдено
                    </p>
                  ) : (
                    mobileSubpageOptions.map((opt) => {
                      const active = filters[mobileFilterSubpage] === opt;
                      return (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => {
                            onFiltersChange({ ...filters, [mobileFilterSubpage]: opt });
                            setMobileFilterSubpage(null);
                            setMobileSubpageQuery('');
                          }}
                          className={`flex min-h-[46px] w-full items-center justify-between gap-2 rounded-xl px-3.5 text-left text-sm transition-colors ${
                            active
                              ? 'bg-[#D93829]/10 font-semibold text-[#D93829] dark:bg-[#F05243]/15 dark:text-[#F87171]'
                              : 'text-[#111318] active:bg-[#F2F4F7] dark:text-[#E5E8EE] dark:active:bg-[#1E222B]'
                          }`}
                        >
                          <span className="truncate">{opt}</span>
                          {active && <Check className="h-4 w-4 shrink-0" strokeWidth={2.4} />}
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            ) : (
              <>
                <div className="flex-1 space-y-5 overflow-y-auto px-4 py-4">
                  {/* Searchable long-list facets: Издательство & Жанр */}
                  <div className="overflow-hidden rounded-xl border border-[#E4E7EC] bg-[#F8F9FA] divide-y divide-[#E4E7EC] dark:border-[#232832] dark:bg-[#101318] dark:divide-[#232832]">
                    {(
                      [
                        { key: 'publisher', label: 'Издательство', value: filters.publisher },
                        { key: 'genre', label: 'Жанр', value: filters.genre },
                      ] as const
                    ).map((row) => (
                      <div key={row.key} className="flex items-center">
                        <button
                          type="button"
                          onClick={() => {
                            setMobileSubpageQuery('');
                            setMobileFilterSubpage(row.key);
                          }}
                          className="flex min-h-[50px] min-w-0 flex-1 items-center justify-between gap-3 px-3.5 text-left active:bg-[#ECEEF2] dark:active:bg-[#1B1F27]"
                        >
                          <span className="text-sm font-medium text-[#111318] dark:text-[#F3F5F8]">
                            {row.label}
                          </span>
                          <span className="flex min-w-0 items-center gap-1.5">
                            <span
                              className={`truncate text-sm ${
                                row.value
                                  ? 'font-semibold text-[#D93829] dark:text-[#F05243]'
                                  : 'text-[#646B7A] dark:text-[#8B93A3]'
                              }`}
                            >
                              {row.value || 'Все'}
                            </span>
                            <ChevronRight className="h-4 w-4 shrink-0 text-[#646B7A] dark:text-[#8B93A3]" />
                          </span>
                        </button>
                        {row.value && (
                          <button
                            type="button"
                            onClick={() => onFiltersChange({ ...filters, [row.key]: '' })}
                            aria-label={`Сбросить ${row.label.toLowerCase()}`}
                            className="mr-1.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#646B7A] active:bg-[#ECEEF2] dark:text-[#8B93A3] dark:active:bg-[#1B1F27]"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>

                  {/* Quick 1-tap option groups: Тип, Возраст, Переплёт, Статус (for series) */}
                  {(
                    [
                      { key: 'type', label: 'Тип издания', options: facetOptions.types },
                      { key: 'ageRating', label: 'Возрастное ограничение', options: facetOptions.ages },
                      { key: 'binding', label: 'Переплёт', options: facetOptions.bindings },
                      ...(mode === 'series'
                        ? [{ key: 'status' as const, label: 'Статус серии', options: facetOptions.statuses }]
                        : []),
                    ] as const
                  ).map((group) => (
                    <div key={group.key} className="space-y-2">
                      <p className="text-xs font-semibold uppercase tracking-wider text-[#646B7A] dark:text-[#8B93A3]">
                        {group.label}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => onFiltersChange({ ...filters, [group.key]: '' })}
                          className={`min-h-[38px] rounded-xl border px-3 text-[13px] font-medium transition-colors ${
                            filters[group.key] === ''
                              ? 'border-[#111318] bg-[#111318] text-white dark:border-[#F3F5F8] dark:bg-[#F3F5F8] dark:text-[#111318]'
                              : 'border-[#D8DCE3] bg-white text-[#111318] active:bg-[#F2F4F7] dark:border-[#2A303C] dark:bg-[#101318] dark:text-[#E5E8EE]'
                          }`}
                        >
                          Все
                        </button>
                        {group.options.map((opt) => {
                          const active = filters[group.key] === opt;
                          const dotClass =
                            group.key === 'status' ? getSeriesStatusDotClass(opt) : undefined;
                          return (
                            <button
                              key={opt}
                              type="button"
                              onClick={() =>
                                onFiltersChange({
                                  ...filters,
                                  [group.key]: active ? '' : opt,
                                })
                              }
                              className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3 text-[13px] font-medium transition-colors ${
                                active
                                  ? 'border-[#D93829] bg-[#D93829] text-white dark:border-[#F05243] dark:bg-[#F05243] dark:text-white'
                                  : 'border-[#D8DCE3] bg-white text-[#111318] active:bg-[#F2F4F7] dark:border-[#2A303C] dark:bg-[#101318] dark:text-[#E5E8EE]'
                              }`}
                            >
                              {dotClass && (
                                <span
                                  aria-hidden="true"
                                  className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                                    active ? 'bg-white' : dotClass
                                  }`}
                                />
                              )}
                              <span>{opt}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Sticky Bottom Apply CTA */}
                <div className="border-t border-[#ECEEF2] bg-white px-4 pt-3 pb-[calc(env(safe-area-inset-bottom,0px)+14px)] dark:border-[#232832] dark:bg-[#15181E]">
                  <button
                    type="button"
                    onClick={() => setFiltersOpen(false)}
                    className="flex h-12 w-full items-center justify-center rounded-xl bg-[#D93829] text-sm font-semibold text-white transition-colors active:bg-[#BD2B1D] dark:bg-[#D93829] dark:active:bg-[#BD2B1D]"
                  >
                    Показать {totalItems} {resultsCountLabel}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* MOBILE Sort Bottom Sheet (< lg only) */}
      {mobileSortOpen && (
        <div className="fixed inset-0 z-50 flex flex-col justify-end lg:hidden">
          <div
            className="animate-overlay-fade absolute inset-0 bg-black/45 backdrop-blur-[2px]"
            onClick={() => setMobileSortOpen(false)}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Сортировка"
            className="animate-sheet-in relative z-10 rounded-t-3xl border-t border-[#E4E7EC] bg-white pb-[calc(env(safe-area-inset-bottom,0px)+14px)] shadow-2xl dark:border-[#232832] dark:bg-[#15181E]"
          >
            <div className="flex justify-center pt-2.5 pb-1">
              <div className="h-1 w-10 rounded-full bg-[#D1D5DB] dark:bg-[#343B49]" />
            </div>
            <div className="flex items-center justify-between border-b border-[#ECEEF2] px-4 py-2.5 dark:border-[#232832]">
              <h2 className="text-base font-bold text-[#111318] dark:text-[#F3F5F8]">Сортировка</h2>
              <button
                type="button"
                onClick={() => setMobileSortOpen(false)}
                aria-label="Закрыть"
                className="flex h-10 w-10 items-center justify-center rounded-xl text-[#525866] active:bg-[#F2F4F7] dark:text-[#949BA8] dark:active:bg-[#1E222B]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="p-2">
              {sortOptions.map((opt) => {
                const active = opt.value === sortBy;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => {
                      onSortChange(opt.value);
                      setMobileSortOpen(false);
                    }}
                    className={`flex min-h-[48px] w-full items-center justify-between rounded-xl px-3.5 text-left text-sm transition-colors ${
                      active
                        ? 'bg-[#D93829]/10 font-semibold text-[#D93829] dark:bg-[#F05243]/15 dark:text-[#F87171]'
                        : 'text-[#111318] active:bg-[#F2F4F7] dark:text-[#E5E8EE] dark:active:bg-[#1E222B]'
                    }`}
                  >
                    <span>{opt.label}</span>
                    {active && <Check className="h-4 w-4 shrink-0" strokeWidth={2.4} />}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Content Grid / List / Empty State */}
      {totalItems === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-[#E4E7EC] bg-white px-6 py-16 text-center dark:border-[#232832] dark:bg-[#15181E]">
          <BookOpen className="h-9 w-9 text-[#646B7A] dark:text-[#8B93A3]" strokeWidth={1.6} />
          <h3 className="mt-4 text-base font-semibold text-[#111318] dark:text-[#F3F5F8]">
            {meta.emptyTitle}
          </h3>
          <p className="mt-1.5 max-w-md text-sm leading-relaxed text-[#525866] dark:text-[#949BA8]">
            {meta.emptyHint}
          </p>
          <div className="mt-5 flex items-center gap-2">
            {activeFilterEntries.length > 0 && (
              <button
                type="button"
                onClick={onClearFilters}
                className="rounded-lg bg-[#111318] px-4 py-2 text-[13px] font-semibold text-white transition-colors hover:bg-[#2A2F3B] dark:bg-[#F3F5F8] dark:text-[#111318]"
              >
                Сбросить фильтры
              </button>
            )}
            {scope !== 'catalog' && (
              <button
                type="button"
                onClick={() => onNavigateTab('catalog')}
                className="rounded-lg bg-[#D93829] px-4 py-2 text-[13px] font-semibold text-white transition-colors hover:bg-[#BD2B1D]"
              >
                Открыть каталог
              </button>
            )}
          </div>
        </div>
      ) : (
        <>
          {viewStyle === 'list' ? (
            <div className="overflow-hidden rounded-xl border border-[#E4E7EC] bg-white dark:border-[#232832] dark:bg-[#15181E]">
              {displayItems.slice(0, visibleLimit).map((item) =>
                item.kind === 'series' ? (
                  <SeriesCard
                    key={item.key}
                    series={item.series}
                    viewStyle="list"
                    showProgress={scope !== 'catalog'}
                    metricMode={
                      scope === 'read'
                        ? 'read'
                        : scope === 'wishlist'
                          ? 'wishlist'
                          : 'owned'
                    }
                    onOpenSeries={onOpenSeries}
                  />
                ) : (
                  <VolumeCard
                    key={item.key}
                    volume={item.volume}
                    entry={collection[item.volume.id]}
                    viewStyle="list"
                    onOpen={onOpenVolume}
                    onToggleOwned={onToggleOwned}
                    onToggleRead={onToggleRead}
                    onToggleWishlist={onToggleWishlist}
                    onContextMenu={onContextMenu}
                  />
                )
              )}
            </div>
          ) : (
            <div className={gridClass}>
              {displayItems.slice(0, visibleLimit).map((item) =>
                item.kind === 'series' ? (
                  <SeriesCard
                    key={item.key}
                    series={item.series}
                    viewStyle={viewStyle}
                    showProgress={scope !== 'catalog'}
                    metricMode={
                      scope === 'read'
                        ? 'read'
                        : scope === 'wishlist'
                          ? 'wishlist'
                          : 'owned'
                    }
                    onOpenSeries={onOpenSeries}
                  />
                ) : (
                  <VolumeCard
                    key={item.key}
                    volume={item.volume}
                    entry={collection[item.volume.id]}
                    viewStyle={viewStyle}
                    onOpen={onOpenVolume}
                    onToggleOwned={onToggleOwned}
                    onToggleRead={onToggleRead}
                    onToggleWishlist={onToggleWishlist}
                    onContextMenu={onContextMenu}
                  />
                )
              )}
            </div>
          )}

          {/* Infinite Scroll Sentinel */}
          {hasMore && (
            <div
              ref={loadMoreSentinelRef}
              className="flex flex-col items-center justify-center py-6"
            >
              <p className="font-mono text-[13px] text-[#646B7A] dark:text-[#8B93A3] tabular-nums">
                Показано {shownCount} из {totalItems}{' '}
                {mode === 'series'
                  ? pluralRu(totalItems, 'серии', 'серий', 'серий')
                  : mode === 'volumes'
                    ? pluralRu(totalItems, 'тома', 'томов', 'томов')
                    : pluralRu(totalItems, 'ваншота', 'ваншотов', 'ваншотов')}
              </p>
            </div>
          )}
        </>
      )}
    </div>
  );
};
