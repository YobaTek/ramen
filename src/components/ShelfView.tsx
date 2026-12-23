import React, { useMemo, useState } from 'react';
import { Check, Heart, Layers } from 'lucide-react';
import type {
  AuthorRecord,
  CatalogFilters,
  CatalogMode,
  CollectionEntry,
  MangaVolume,
  NavTab,
  SeriesGroup,
  SeriesRecord,
  ShelfTab,
  SortOption,
  ViewStyle,
} from '../types';
import { formatVolumeBadge, isOneshotVolume, pluralRu } from '../utils/manga';
import { CatalogView } from './CatalogView';
import { MangaCover } from './CoverImage';
import { SeriesMapView } from './SeriesMapView';

interface ShelfViewProps {
  shelfTab: ShelfTab;
  onShelfTabChange: (tab: ShelfTab) => void;
  volumes: MangaVolume[];
  seriesGroups: SeriesGroup[];
  seriesDb: SeriesRecord[];
  authorsDb: AuthorRecord[];
  collection: Record<string, CollectionEntry>;
  counts: {
    owned: number;
    read: number;
    wishlist: number;
  };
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

export const ShelfView: React.FC<ShelfViewProps> = ({
  shelfTab,
  onShelfTabChange,
  volumes,
  seriesGroups,
  seriesDb,
  authorsDb,
  collection,
  counts,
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
  const [expandedSeries, setExpandedSeries] = useState<Record<string, boolean>>({});
  // Missing volumes across started multi-volume series
  const missingBySeries = useMemo(() => {
    return seriesGroups
      .filter((s) => s.ownedCount > 0 && s.ownedCount < s.totalCount)
      .map((s) => ({
        series: s,
        missing: s.volumes.filter((v) => !isOneshotVolume(v) && !collection[v.id]?.owned),
      }))
      .filter((x) => x.missing.length > 0)
      .sort((a, b) => a.missing.length - b.missing.length || a.series.name.localeCompare(b.series.name, 'ru'));
  }, [seriesGroups, collection]);

  const totalMissingCount = useMemo(
    () => missingBySeries.reduce((sum, g) => sum + g.missing.length, 0),
    [missingBySeries]
  );

  return (
    <div>
      {/* Mobile-only Shelf Sub-Navigation Bar (on desktop these live directly in the left sidebar) */}
      <div className="no-scrollbar -mx-4 mb-4 flex items-center gap-1.5 overflow-x-auto border-b border-[#E4E7EC] px-4 pb-3 lg:hidden dark:border-[#232832]">
        {(
          [
            { id: 'owned', label: 'Коллекция', count: counts.owned },
            { id: 'read', label: 'Прочитанное', count: counts.read },
            { id: 'wishlist', label: 'Желаемое', count: counts.wishlist },
            { id: 'missing', label: 'Докупить', count: totalMissingCount },
          ] as const
        ).map((tab) => {
          const active = shelfTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onShelfTabChange(tab.id)}
              className={`inline-flex h-10 shrink-0 items-center gap-2 rounded-xl px-3.5 text-[13px] font-semibold transition-colors whitespace-nowrap ${
                active
                  ? 'bg-[#111318] text-white dark:bg-[#F3F5F8] dark:text-[#111318]'
                  : 'border border-[#E4E7EC] bg-white text-[#525866] active:bg-[#ECEEF2] dark:border-[#232832] dark:bg-[#15181E] dark:text-[#949BA8] dark:active:bg-[#1B1F27]'
              }`}
            >
              <span>{tab.label}</span>
              <span
                className={`font-mono text-xs tabular-nums ${
                  active
                    ? 'text-white/75 dark:text-[#111318]/70'
                    : 'text-[#646B7A] dark:text-[#8B93A3]'
                }`}
              >
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {shelfTab === 'series_map' ? (
        <SeriesMapView
          seriesGroups={seriesGroups}
          collection={collection}
          onNavigateTab={onNavigateTab}
          onOpenVolume={onOpenVolume}
          onOpenSeries={onOpenSeries}
        />
      ) : shelfTab !== 'missing' ? (
        <CatalogView
          scope={shelfTab}
          volumes={volumes}
          seriesDb={seriesDb}
          authorsDb={authorsDb}
          collection={collection}
          mode={mode}
          viewStyle={viewStyle}
          sortBy={sortBy}
          filters={filters}
          onModeChange={onModeChange}
          onViewStyleChange={onViewStyleChange}
          onSortChange={onSortChange}
          onFiltersChange={onFiltersChange}
          onClearFilters={onClearFilters}
          onNavigateTab={onNavigateTab}
          onOpenVolume={onOpenVolume}
          onOpenSeries={onOpenSeries}
          onToggleOwned={onToggleOwned}
          onToggleRead={onToggleRead}
          onToggleWishlist={onToggleWishlist}
          onContextMenu={onContextMenu}
        />
      ) : (
        <div className="space-y-4 pb-12 lg:space-y-6">
          <div className="border-b border-[#E4E7EC] pb-3 lg:pb-4 dark:border-[#232832]">
            <div className="flex min-h-9 items-center justify-between gap-4">
              <div className="flex items-baseline gap-3">
                <h1 className="text-xl leading-7 font-bold tracking-tight text-[#111318] lg:text-2xl lg:leading-8 dark:text-[#F3F5F8]">
                  Докупить к начатым сериям
                </h1>
                <span className="font-mono text-sm font-medium text-[#646B7A] dark:text-[#8B93A3] tabular-nums">
                  {totalMissingCount}
                </span>
              </div>
            </div>
          </div>

          {missingBySeries.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-[#E4E7EC] bg-white px-6 py-16 text-center dark:border-[#232832] dark:bg-[#15181E]">
              <Layers className="h-9 w-9 text-[#646B7A] dark:text-[#8B93A3]" strokeWidth={1.6} />
              <h2 className="mt-4 text-base font-semibold text-[#111318] dark:text-[#F3F5F8]">
                Все начатые серии полностью собраны
              </h2>
              <p className="mt-1.5 max-w-md text-sm leading-relaxed text-[#525866] dark:text-[#949BA8]">
                Как только вы добавите первый том новой серии, здесь автоматически появятся её
                недостающие продолжения.
              </p>
              <button
                type="button"
                onClick={() => onNavigateTab('catalog')}
                className="mt-5 rounded-lg bg-[#D93829] px-5 py-2 text-[13px] font-semibold text-white hover:bg-[#BD2B1D]"
              >
                Открыть каталог
              </button>
            </div>
          ) : (
            <div className="space-y-6">
              {missingBySeries.map(({ series, missing }) => {
                const isExpanded = Boolean(expandedSeries[series.key]);
                const visibleMissing = isExpanded ? missing : missing.slice(0, 14);
                const hiddenCount = missing.length - visibleMissing.length;
                return (
                <section
                  key={series.key}
                  className="rounded-2xl border border-[#E4E7EC] bg-white p-4 sm:p-5 dark:border-[#232832] dark:bg-[#15181E]"
                >
                  <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2 border-b border-[#ECEEF2] pb-3 dark:border-[#232832]">
                    <button
                      type="button"
                      onClick={() => onOpenSeries(series.name)}
                      className="text-base font-bold text-[#111318] transition-colors hover:text-[#D93829] dark:text-[#F3F5F8] dark:hover:text-[#F05243]"
                    >
                      {series.name}
                    </button>
                    <span className="font-mono text-[13px] text-[#525866] dark:text-[#949BA8] tabular-nums">
                      Собрано {series.ownedCount} / {series.totalCount} · осталось{' '}
                      {missing.length} {pluralRu(missing.length, 'том', 'тома', 'томов')}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-x-3 gap-y-5 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-7">
                    {visibleMissing.map((vol) => {
                      const inWish = collection[vol.id]?.wishlist === true;
                      return (
                        <div
                          key={vol.id}
                          className="group flex flex-col transition-transform duration-200 ease-out hover:-translate-y-1"
                        >
                          <button
                            type="button"
                            onClick={() => onOpenVolume(vol)}
                            onContextMenu={(e) => onContextMenu(e, vol)}
                            className="relative overflow-hidden rounded-[8px] border border-[#E4E7EC] text-left dark:border-[#232832]"
                          >
                            <MangaCover volume={vol} />
                          </button>
                          {/* Mobile (< sm): full-width label + spacious 2-column touch buttons */}
                          <div className="mt-1.5 sm:hidden">
                            <div className="truncate font-mono text-[11px] font-semibold text-[#111318] dark:text-[#F3F5F8] tabular-nums">
                              {formatVolumeBadge(vol)}
                            </div>
                            <div className="mt-1.5 grid grid-cols-2 gap-1">
                              <button
                                type="button"
                                onClick={() => onToggleOwned(vol)}
                                title="Добавить в коллекцию"
                                aria-label="Добавить в коллекцию"
                                className="flex h-8 items-center justify-center rounded-lg border border-[#D8DCE3] bg-white text-[#525866] transition-colors active:border-[#15803D] active:bg-[#15803D] active:text-white dark:border-[#2A303C] dark:bg-[#1B1F27] dark:text-[#949BA8]"
                              >
                                <Check className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onToggleWishlist(vol)}
                                title={inWish ? 'Убрать из желаемого' : 'Добавить в желаемое'}
                                aria-label={inWish ? 'Убрать из желаемого' : 'Добавить в желаемое'}
                                className={`flex h-8 items-center justify-center rounded-lg border transition-colors ${
                                  inWish
                                    ? 'border-[#D93829] bg-[#D93829] text-white dark:border-[#D93829] dark:bg-[#D93829] dark:text-white'
                                    : 'border-[#D8DCE3] bg-white text-[#525866] active:border-[#D93829] active:bg-[#D93829] active:text-white dark:border-[#2A303C] dark:bg-[#1B1F27] dark:text-[#949BA8]'
                                }`}
                              >
                                <Heart
                                  className={`h-3.5 w-3.5 ${inWish ? 'fill-white' : ''}`}
                                />
                              </button>
                            </div>
                          </div>

                          {/* Tablet & Desktop (>= sm): 100% preserved inline layout */}
                          <div className="mt-1.5 hidden items-center justify-between gap-1 sm:flex">
                            <span className="truncate font-mono text-xs font-semibold text-[#111318] dark:text-[#F3F5F8] tabular-nums">
                              {formatVolumeBadge(vol)}
                            </span>
                            <div className="flex shrink-0 items-center gap-1">
                              <button
                                type="button"
                                onClick={() => onToggleOwned(vol)}
                                title="Добавить в коллекцию"
                                aria-label="Добавить в коллекцию"
                                className="flex h-7 w-7 items-center justify-center rounded-md border border-[#D8DCE3] bg-white text-[#525866] transition-colors hover:border-[#15803D] hover:bg-[#15803D] hover:text-white dark:border-[#2A303C] dark:bg-[#1B1F27] dark:text-[#949BA8] dark:hover:border-[#22C55E] dark:hover:bg-[#16A34A] dark:hover:text-white"
                              >
                                <Check className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onToggleWishlist(vol)}
                                title={inWish ? 'Убрать из желаемого' : 'Добавить в желаемое'}
                                aria-label={inWish ? 'Убрать из желаемого' : 'Добавить в желаемое'}
                                className={`group/wish flex h-7 w-7 items-center justify-center rounded-md border transition-colors ${
                                  inWish
                                    ? 'border-[#D93829] bg-[#D93829] text-white hover:border-[#BF2F22] hover:bg-[#BF2F22] dark:border-[#D93829] dark:bg-[#D93829] dark:text-white dark:hover:border-[#E54536] dark:hover:bg-[#E54536]'
                                    : 'border-[#D8DCE3] bg-white text-[#525866] hover:border-[#D93829] hover:bg-[#D93829] hover:text-white dark:border-[#2A303C] dark:bg-[#1B1F27] dark:text-[#949BA8] dark:hover:border-[#D93829] dark:hover:bg-[#D93829] dark:hover:text-white'
                                }`}
                              >
                                <Heart
                                  className={`h-3.5 w-3.5 transition-[fill] duration-150 ${
                                    inWish
                                      ? 'fill-white'
                                      : 'fill-white/0 group-hover/wish:fill-white'
                                  }`}
                                />
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {missing.length > 14 && (
                    <div className="mt-4 flex justify-center border-t border-[#ECEEF2] pt-3 dark:border-[#232832]">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedSeries((prev) => ({
                            ...prev,
                            [series.key]: !prev[series.key],
                          }))
                        }
                        className="rounded-lg border border-[#D8DCE3] bg-white px-4 py-1.5 text-[13px] font-semibold text-[#111318] transition-colors hover:bg-[#F2F4F7] dark:border-[#2A303C] dark:bg-[#1B1F27] dark:text-[#F3F5F8] dark:hover:bg-[#232832]"
                      >
                        {isExpanded
                          ? 'Свернуть'
                          : `Показать ещё ${hiddenCount} ${pluralRu(hiddenCount, 'том', 'тома', 'томов')} (всего ${missing.length})`}
                      </button>
                    </div>
                  )}
                </section>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
