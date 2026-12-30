import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Library } from 'lucide-react';
import type { CollectionEntry, MangaVolume, NavTab, SeriesGroup } from '../types';
import {
  formatVolumeBadge,
  isSeriesFullyCollected,
  isSeriesOngoing,
  pluralRu,
} from '../utils/manga';
import { SeriesCoverStack } from './CoverImage';
import {
  getSeriesMedal,
  isSeriesEligibleForMedal,
  MedalInspectModal,
  type MedalPreviewState,
  ShelfMedalDisplay,
} from './SeriesMedals';

interface SeriesMapViewProps {
  seriesGroups: SeriesGroup[];
  collection: Record<string, CollectionEntry>;
  onNavigateTab: (tab: NavTab) => void;
  onOpenVolume: (vol: MangaVolume) => void;
  onOpenSeries: (seriesName: string) => void;
}

interface SeriesTilePalette {
  swatch: string;
  owned: string;
}

const MISSING_SPINE_CLASS =
  'bg-[#DFCEB5]/75 text-[#7A5B39] ring-1 ring-inset ring-[#C4A882]/85 dark:bg-[#17110C]/75 dark:text-[#9D8368] dark:ring-[#443324]/85';

const SERIES_MAP_PALETTE: SeriesTilePalette[] = [
  { swatch: 'bg-[#D93829] dark:bg-[#EF4444]', owned: 'bg-[#D93829] text-white dark:bg-[#E13B2D] dark:text-white' },
  { swatch: 'bg-[#2563EB] dark:bg-[#3B82F6]', owned: 'bg-[#2563EB] text-white dark:bg-[#3B82F6] dark:text-white' },
  { swatch: 'bg-[#15803D] dark:bg-[#16A34A]', owned: 'bg-[#15803D] text-white dark:bg-[#16A34A] dark:text-white' },
  { swatch: 'bg-[#D97706] dark:bg-[#D97706]', owned: 'bg-[#D97706] text-white dark:bg-[#D97706] dark:text-white' },
  { swatch: 'bg-[#7C3AED] dark:bg-[#8B5CF6]', owned: 'bg-[#7C3AED] text-white dark:bg-[#8B5CF6] dark:text-white' },
  { swatch: 'bg-[#0D9488] dark:bg-[#0D9488]', owned: 'bg-[#0D9488] text-white dark:bg-[#0D9488] dark:text-white' },
  { swatch: 'bg-[#E11D48] dark:bg-[#F43F5E]', owned: 'bg-[#E11D48] text-white dark:bg-[#E11D48] dark:text-white' },
  { swatch: 'bg-[#4F46E5] dark:bg-[#6366F1]', owned: 'bg-[#4F46E5] text-white dark:bg-[#6366F1] dark:text-white' },
  { swatch: 'bg-[#EA580C] dark:bg-[#EA580C]', owned: 'bg-[#EA580C] text-white dark:bg-[#EA580C] dark:text-white' },
  { swatch: 'bg-[#0284C7] dark:bg-[#0284C7]', owned: 'bg-[#0284C7] text-white dark:bg-[#0284C7] dark:text-white' },
  { swatch: 'bg-[#C026D3] dark:bg-[#C026D3]', owned: 'bg-[#C026D3] text-white dark:bg-[#C026D3] dark:text-white' },
  { swatch: 'bg-[#65A30D] dark:bg-[#65A30D]', owned: 'bg-[#65A30D] text-white dark:bg-[#65A30D] dark:text-white' },
  { swatch: 'bg-[#0891B2] dark:bg-[#0891B2]', owned: 'bg-[#0891B2] text-white dark:bg-[#0891B2] dark:text-white' },
  { swatch: 'bg-[#DB2777] dark:bg-[#DB2777]', owned: 'bg-[#DB2777] text-white dark:bg-[#DB2777] dark:text-white' },
];

interface SeriesShelfRowProps {
  series: SeriesGroup;
  palette: SeriesTilePalette;
  collection: Record<string, CollectionEntry>;
  onOpenSeries: (seriesName: string) => void;
  onOpenVolume: (vol: MangaVolume) => void;
  onInspectMedal: (preview: MedalPreviewState) => void;
}

const SeriesShelfRow: React.FC<SeriesShelfRowProps> = ({
  series,
  palette,
  collection,
  onOpenSeries,
  onOpenVolume,
  onInspectMedal,
}) => {
  const stripRef = useRef<HTMLDivElement>(null);
  const [bounds, setBounds] = useState({ left: false, right: false });

  const updateBounds = useCallback(() => {
    const el = stripRef.current;
    if (!el) return;
    const left = el.scrollLeft > 2;
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 2;
    setBounds((prev) => (prev.left === left && prev.right === right ? prev : { left, right }));
  }, []);

  const isOngoing = isSeriesOngoing(series.status);
  const pct = Math.round((series.ownedCount / Math.max(1, series.totalCount)) * 100);
  const isComplete = isSeriesFullyCollected(series);
  const medal = isSeriesEligibleForMedal(series) ? getSeriesMedal(series) : undefined;
  const hasOverflow = bounds.left || bounds.right;

  useEffect(() => {
    updateBounds();
    window.addEventListener('resize', updateBounds, { passive: true });
    return () => window.removeEventListener('resize', updateBounds);
  }, [updateBounds, series.volumes.length, Boolean(medal)]);

  const scrollStrip = (dir: -1 | 1) => {
    const el = stripRef.current;
    if (!el) return;
    el.scrollBy({ left: dir * Math.max(el.clientWidth * 0.72, 220), behavior: 'smooth' });
  };

  return (
    <div>
      <div className="shelf-cabinet-back relative flex items-stretch gap-3.5 px-4 pt-3.5 sm:gap-4 sm:px-5 sm:pt-4">
        {/* Horizontal oak shelf top surface (gives physical depth for books & medal stands) */}
        <div
          aria-hidden="true"
          className="shelf-surface-wood pointer-events-none absolute inset-x-0 bottom-0 h-[20px]"
        />

        {/* Series Cover Stack: w-[72px], steady on hover */}
        <button
          type="button"
          onClick={() => onOpenSeries(series.name)}
          title={`Открыть серию «${series.name}»`}
          className="relative z-10 mb-[6px] w-[72px] shrink-0 self-end text-left"
        >
          <SeriesCoverStack
            leadVolume={series.leadVolume}
            volumes={series.volumes}
            size="strip"
            highlighted={isComplete}
          />
        </button>

        {/* Right: stretches to match cover stack height — Title flush with stack top, 84px spines flush with stack bottom */}
        <div className="relative z-10 flex min-w-0 flex-1 flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => onOpenSeries(series.name)}
              className="min-w-0 truncate text-left text-[15px] leading-tight font-bold text-[#2B1C0E] transition-colors hover:text-[#B92B1E] sm:text-base dark:text-[#F8EFE2] dark:hover:text-[#F46B5E]"
            >
              {series.name}
            </button>

            <div className="flex shrink-0 items-center gap-1.5">
              <span
                className={`font-mono text-xs font-semibold tabular-nums sm:text-[13px] ${
                  isComplete
                    ? 'text-[#146C34] dark:text-[#4ADE80]'
                    : 'text-[#6B4A2B] dark:text-[#C9B39A]'
                }`}
              >
                {isOngoing && series.ownedCount >= series.totalCount
                  ? `${series.ownedCount} / ${series.totalCount}`
                  : `${series.ownedCount} / ${series.totalCount} · ${pct}%`}
              </span>
              {hasOverflow && (
                <div className="hidden items-center gap-0.5 sm:flex">
                  <button
                    type="button"
                    disabled={!bounds.left}
                    onClick={() => scrollStrip(-1)}
                    aria-label="Прокрутить полку влево"
                    className="inline-flex h-5 w-5 items-center justify-center rounded border border-[#CFAF85] bg-[#FAF2E5]/90 text-[#6B4A2B] transition-colors hover:text-[#2B1C0E] disabled:cursor-not-allowed disabled:opacity-30 dark:border-[#4A3828] dark:bg-[#2F241B] dark:text-[#C9B39A] dark:hover:text-[#F8EFE2]"
                  >
                    <ChevronLeft className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    disabled={!bounds.right}
                    onClick={() => scrollStrip(1)}
                    aria-label="Прокрутить полку вправо"
                    className="inline-flex h-5 w-5 items-center justify-center rounded border border-[#CFAF85] bg-[#FAF2E5]/90 text-[#6B4A2B] transition-colors hover:text-[#2B1C0E] disabled:cursor-not-allowed disabled:opacity-30 dark:border-[#4A3828] dark:bg-[#2F241B] dark:text-[#C9B39A] dark:hover:text-[#F8EFE2]"
                  >
                    <ChevronRight className="h-3 w-3" />
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="mt-1 flex min-w-0 items-end gap-3">
            <div className="relative min-w-0 flex-1">
              <div
                ref={stripRef}
                onScroll={updateBounds}
                className="no-scrollbar -mt-3 flex flex-nowrap items-end gap-[3px] overflow-x-auto pt-3"
              >
                {series.volumes.map((v, volIdx) => {
                  const ent = collection[v.id];
                  const isOwned = ent?.owned === true;
                  const isRead = ent?.read === true;
                  const rawLabel =
                    v.v !== undefined &&
                    v.v !== null &&
                    String(v.v).trim() !== '' &&
                    String(v.v) !== '0'
                      ? String(v.v).trim()
                      : String(volIdx + 1);
                  const slotLabel = /^\d+$/.test(rawLabel)
                    ? rawLabel.padStart(2, '0')
                    : rawLabel;
                  const badge = formatVolumeBadge(v);

                  return (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => onOpenVolume(v)}
                      title={`${series.name} · ${badge} — ${
                        isOwned
                          ? isRead
                            ? 'в коллекции и прочитан'
                            : 'в коллекции'
                          : 'нет на полке'
                      }`}
                      className={`relative mb-[6px] flex h-[84px] min-w-[26px] shrink-0 flex-col items-center justify-between overflow-hidden rounded-t-[3px] rounded-b-[1px] px-0.5 py-2 font-mono text-[11px] leading-none font-bold will-change-transform transition-transform duration-150 ease-out hover:z-10 hover:-translate-y-1.5 sm:min-w-[28px] tabular-nums ${
                        isOwned
                          ? `${palette.owned} shadow-[inset_2px_0_0_rgba(255,255,255,0.22),inset_-2px_0_0_rgba(0,0,0,0.18),0_2px_3px_rgba(45,25,8,0.28)]`
                          : MISSING_SPINE_CLASS
                      }`}
                    >
                      <span
                        className={`h-[2px] w-full rounded-full ${
                          isOwned ? 'bg-white/30' : 'bg-current opacity-20'
                        }`}
                        aria-hidden="true"
                      />
                      <span className="tracking-tighter">{slotLabel}</span>
                      <span
                        className={`h-[2px] w-full rounded-full ${
                          isOwned ? 'bg-white/30' : 'bg-current opacity-20'
                        }`}
                        aria-hidden="true"
                      />
                    </button>
                  );
                })}
              </div>

              {bounds.left && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute top-0 bottom-[6px] left-0 w-6 bg-gradient-to-r from-[#ECDEC8] to-transparent dark:from-[#231B14]"
                />
              )}
              {bounds.right && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute top-0 right-0 bottom-[6px] w-7 bg-gradient-to-l from-[#ECDEC8] to-transparent dark:from-[#231B14]"
                />
              )}
            </div>

            {medal && (
              <button
                type="button"
                onClick={() =>
                  onInspectMedal({
                    asset: medal,
                    seriesName: series.name,
                    totalCount: series.totalCount,
                  })
                }
                title={medal.title}
                aria-label={medal.title}
                className="group mb-[3px] flex shrink-0 self-end items-end focus:outline-none"
              >
                <ShelfMedalDisplay asset={medal} onImageLoad={updateBounds} />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Wooden Shelf Plank */}
      <div aria-hidden="true" className="shelf-plank-wood h-[10px] w-full" />
    </div>
  );
};

export const SeriesMapView: React.FC<SeriesMapViewProps> = ({
  seriesGroups,
  collection,
  onNavigateTab,
  onOpenVolume,
  onOpenSeries,
}) => {
  const [activeMedal, setActiveMedal] = useState<MedalPreviewState | null>(null);

  const {
    startedSeries,
    indexedSeries,
    startedOwnedTotal,
    startedCatalogTotal,
    completionPct,
  } = useMemo(() => {
    const started = seriesGroups
      .filter((s) => s.ownedCount > 0)
      .sort(
        (a, b) =>
          b.ownedCount / b.totalCount - a.ownedCount / a.totalCount ||
          b.ownedCount - a.ownedCount
      );
    const indexed = started.map((series, idx) => ({ series, paletteIndex: idx }));
    const ownedTotal = started.reduce((acc, s) => acc + s.ownedCount, 0);
    const catalogTotal = started.reduce((acc, s) => acc + s.totalCount, 0);
    const pct = catalogTotal > 0 ? Math.round((ownedTotal / catalogTotal) * 100) : 0;

    return {
      startedSeries: started,
      indexedSeries: indexed,
      startedOwnedTotal: ownedTotal,
      startedCatalogTotal: catalogTotal,
      completionPct: pct,
    };
  }, [seriesGroups]);

  return (
    <div className="space-y-4 pb-12 lg:space-y-6">
      <div className="border-b border-[#E4E7EC] pb-3 lg:pb-4 dark:border-[#232832]">
        <div className="flex min-h-9 flex-wrap items-center justify-between gap-4">
          <div className="flex items-baseline gap-3">
            <h1 className="text-xl leading-7 font-bold tracking-tight text-[#111318] lg:text-2xl lg:leading-8 dark:text-[#F3F5F8]">
              Карта серий
            </h1>
            <span className="font-mono text-sm font-medium text-[#646B7A] dark:text-[#8B93A3] tabular-nums">
              {startedSeries.length}
            </span>
          </div>

          {startedSeries.length > 0 && (
            <p className="text-[13px] text-[#646B7A] dark:text-[#8B93A3]">
              На полке{' '}
              <span className="font-mono font-semibold text-[#111318] dark:text-[#F3F5F8] tabular-nums">
                {startedOwnedTotal}
              </span>{' '}
              из{' '}
              <span className="font-mono font-semibold text-[#111318] dark:text-[#F3F5F8] tabular-nums">
                {startedCatalogTotal}
              </span>{' '}
              {pluralRu(startedCatalogTotal, 'тома', 'томов', 'томов')} (
              <span className="font-mono font-semibold text-[#111318] dark:text-[#F3F5F8] tabular-nums">
                {completionPct}%
              </span>
              )
            </p>
          )}
        </div>
      </div>

      {startedSeries.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-[#E4E7EC] bg-white px-6 py-16 text-center dark:border-[#232832] dark:bg-[#15181E]">
          <Library className="h-9 w-9 text-[#646B7A] dark:text-[#8B93A3]" strokeWidth={1.6} />
          <h2 className="mt-4 text-base font-semibold text-[#111318] dark:text-[#F3F5F8]">
            Пока нет начатых многотомных серий
          </h2>
          <p className="mt-1.5 max-w-md text-sm leading-relaxed text-[#525866] dark:text-[#949BA8]">
            Добавьте первый том любой серии в коллекцию — здесь появится визуальная полка с
            собранными и недостающими корешками.
          </p>
          <button
            type="button"
            onClick={() => onNavigateTab('catalog')}
            className="mt-5 rounded-lg bg-[#D93829] px-5 py-2 text-[13px] font-semibold text-white transition-colors hover:bg-[#BD2B1D]"
          >
            Открыть каталог
          </button>
        </div>
      ) : (
        <section className="shelf-bookcase-frame overflow-hidden rounded-[8px] px-[10px]">
          {/* Top wooden cornice plank */}
          <div aria-hidden="true" className="shelf-plank-wood -mx-[10px] h-[10px]" />

          <div className="overflow-hidden">
            {indexedSeries.map(({ series, paletteIndex }) => (
              <SeriesShelfRow
                key={series.key}
                series={series}
                palette={SERIES_MAP_PALETTE[paletteIndex % SERIES_MAP_PALETTE.length]}
                collection={collection}
                onOpenSeries={onOpenSeries}
                onOpenVolume={onOpenVolume}
                onInspectMedal={setActiveMedal}
              />
            ))}
          </div>
        </section>
      )}

      {activeMedal && (
        <MedalInspectModal
          preview={activeMedal}
          onClose={() => setActiveMedal(null)}
          onOpenSeries={onOpenSeries}
        />
      )}
    </div>
  );
};
