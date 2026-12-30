import React from 'react';
import { Bookmark, Check, Heart } from 'lucide-react';
import type { SeriesGroup, ViewStyle } from '../types';
import {
  getSeriesProgressBarPct,
  getSeriesStatusBadgeClass,
  getSeriesStatusDotClass,
  isSeriesFullyCollected,
  isSeriesOngoing,
  pluralRu,
} from '../utils/manga';
import { SeriesCoverStack } from './CoverImage';

interface SeriesCardProps {
  series: SeriesGroup;
  viewStyle: ViewStyle;
  metricMode?: 'owned' | 'read' | 'wishlist';
  showProgress?: boolean;
  onOpenSeries: (seriesName: string) => void;
}

export const SeriesCard: React.FC<SeriesCardProps> = ({
  series,
  viewStyle,
  metricMode = 'owned',
  showProgress = false,
  onOpenSeries,
}) => {
  const activeCount =
    metricMode === 'read'
      ? series.readCount
      : metricMode === 'wishlist'
        ? series.wishlistCount
        : series.ownedCount;

  const isOngoing = isSeriesOngoing(series.status);
  const progressPct = getSeriesProgressBarPct(activeCount, series.totalCount, series.status);

  const allOwned = isSeriesFullyCollected(series);
  const allRead = series.totalCount > 0 && series.readCount === series.totalCount;
  const allWishlist = series.totalCount > 0 && series.wishlistCount === series.totalCount;
  const isCompleteBar = !isOngoing && series.totalCount > 0 && activeCount >= series.totalCount;

  const activeFillClass = isCompleteBar
    ? 'bg-[#15803D] dark:bg-[#22C55E]'
    : metricMode === 'read'
      ? 'bg-[#2563EB] dark:bg-[#60A5FA]'
      : 'bg-[#D93829] dark:bg-[#F05243]';

  const renderProgressBar = (heightClass: string) => (
    <div
      aria-hidden="true"
      className={`${heightClass} w-full overflow-hidden rounded-full bg-[#E4E7EC] dark:bg-[#262B35]`}
    >
      <div
        className={`h-full rounded-full transition-[width] duration-200 ${activeFillClass}`}
        style={{ width: `${progressPct}%` }}
      />
    </div>
  );

  const yearLabel =
    series.yearMin && series.yearMax
      ? series.yearMin === series.yearMax
        ? String(series.yearMin)
        : `${series.yearMin}–${series.yearMax}`
      : '';

  if (viewStyle === 'list') {
    return (
      <button
        type="button"
        onClick={() => onOpenSeries(series.name)}
        className="group flex w-full items-center gap-3 border-b border-[#E4E7EC] px-3 py-3 text-left transition-colors duration-150 hover:bg-[#F2F4F7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D93829] sm:gap-4 dark:border-[#232832] dark:hover:bg-[#191D24]"
      >
        <div className="w-11 shrink-0">
          <SeriesCoverStack
            leadVolume={series.leadVolume}
            volumes={series.volumes}
            size="mini"
            highlighted={allOwned}
          />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline gap-2 sm:gap-2.5">
            <h3 className="truncate text-sm font-semibold text-[#111318] group-hover:text-[#D93829] dark:text-[#F3F5F8] dark:group-hover:text-[#F05243]">
              {series.name}
            </h3>
            <span className="shrink-0 font-mono text-xs text-[#525866] sm:text-[13px] dark:text-[#949BA8] tabular-nums">
              {series.totalCount} {pluralRu(series.totalCount, 'том', 'тома', 'томов')}
            </span>
          </div>
          {series.authors.length > 0 && (
            <p className="mt-0.5 truncate text-[13px] text-[#525866] dark:text-[#949BA8]">
              {series.authors.join(', ')}
            </p>
          )}
          {(series.publisher || yearLabel || series.status) && (
            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#646B7A] dark:text-[#8B93A3]">
              {series.publisher && <span className="truncate">{series.publisher}</span>}
              {yearLabel && (
                <>
                  {series.publisher && <span aria-hidden="true">·</span>}
                  <span className="font-mono tabular-nums">{yearLabel}</span>
                </>
              )}
              {series.status && (
                <>
                  {(series.publisher || yearLabel) && <span aria-hidden="true">·</span>}
                  <span className={`font-medium ${getSeriesStatusBadgeClass(series.status)}`}>
                    {series.status}
                  </span>
                </>
              )}
            </div>
          )}
          {showProgress && (
            <div className="mt-1.5 flex items-center gap-2 sm:hidden">
              <div className="max-w-[140px] flex-1">{renderProgressBar('h-1')}</div>
              <span className="shrink-0 font-mono text-[11px] font-medium text-[#525866] dark:text-[#949BA8] tabular-nums">
                {activeCount}/{series.totalCount}
              </span>
            </div>
          )}
        </div>
        {showProgress ? (
          <div className="hidden w-36 shrink-0 flex-col items-end gap-1 sm:flex">
            <span className="font-mono text-[13px] font-medium text-[#111318] dark:text-[#F3F5F8] tabular-nums">
              {activeCount} / {series.totalCount}
            </span>
            {renderProgressBar('h-1.5')}
          </div>
        ) : (
          (allOwned || allRead || allWishlist) && (
            <div className="flex shrink-0 items-center gap-1.5">
              {allOwned && (
                <span
                  className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-[#15803D]/12 text-[#15803D] dark:bg-[#22C55E]/15 dark:text-[#4ADE80]"
                  title="Серия полностью в коллекции"
                >
                  <Check className="h-3.5 w-3.5" strokeWidth={2.5} />
                </span>
              )}
              {allRead && (
                <span
                  className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-[#2563EB]/12 text-[#2563EB] dark:bg-[#60A5FA]/15 dark:text-[#60A5FA]"
                  title="Серия полностью прочитана"
                >
                  <Bookmark className="h-3.5 w-3.5 fill-current" />
                </span>
              )}
              {allWishlist && (
                <span
                  className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-[#D93829]/12 text-[#D93829] dark:bg-[#F05243]/15 dark:text-[#F87171]"
                  title="Серия полностью в желаемом"
                >
                  <Heart className="h-3.5 w-3.5 fill-current" />
                </span>
              )}
            </div>
          )
        )}
      </button>
    );
  }

  return (
    <article
      onClick={() => onOpenSeries(series.name)}
      className="group flex cursor-pointer flex-col transition-transform duration-200 ease-out hover:-translate-y-1"
    >
      {/* Uniform 3-book cover stack */}
      <SeriesCoverStack
        leadVolume={series.leadVolume}
        volumes={series.volumes}
        size="card"
        interactive
        highlighted={allOwned}
      >
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-black/80 via-black/35 to-transparent" />
        <div className="pointer-events-none absolute inset-x-1.5 bottom-1.5 flex items-end justify-between gap-1.5 text-white">
          <div className="flex items-center gap-1">
            {allOwned && (
              <span
                className="inline-flex h-4 w-4 items-center justify-center rounded bg-[#15803D] text-white shadow-sm"
                title="Серия полностью в коллекции"
              >
                <Check className="h-2.5 w-2.5" strokeWidth={2.8} />
              </span>
            )}
            {allRead && (
              <span
                className="inline-flex h-4 w-4 items-center justify-center rounded bg-[#2563EB] text-white shadow-sm"
                title="Серия полностью прочитана"
              >
                <Bookmark className="h-2.5 w-2.5 fill-current" />
              </span>
            )}
            {allWishlist && (
              <span
                className="inline-flex h-4 w-4 items-center justify-center rounded bg-[#D93829] text-white shadow-sm"
                title="Серия полностью в желаемом"
              >
                <Heart className="h-2.5 w-2.5 fill-current" />
              </span>
            )}
          </div>
          <span
            className="inline-flex items-center gap-1.5 font-mono text-[11px] font-medium text-white/95 tabular-nums"
            title={series.status || undefined}
          >
            {series.status && (
              <span
                aria-hidden="true"
                className={`h-1.5 w-1.5 shrink-0 rounded-full ${getSeriesStatusDotClass(series.status)}`}
              />
            )}
            <span>
              {showProgress && activeCount > 0
                ? `${activeCount}/${series.totalCount}`
                : `${series.totalCount} ${pluralRu(series.totalCount, 'том', 'тома', 'томов')}`}
            </span>
          </span>
        </div>
      </SeriesCoverStack>

      {showProgress && activeCount > 0 && (
        <div className="mt-1.5 w-full">{renderProgressBar('h-1')}</div>
      )}

      <div
        className={`flex flex-col items-center px-0.5 text-center ${
          showProgress && activeCount > 0 ? 'mt-1' : 'mt-1.5'
        }`}
      >
        <p
          className="w-full truncate text-[13px] leading-snug font-medium text-[#111318] transition-colors duration-200 ease-out group-hover:text-[#D93829] dark:text-[#E5E8EE] dark:group-hover:text-[#F05243]"
          title={series.name}
        >
          {series.name}
        </p>
        <span className="w-full truncate font-mono text-xs text-[#646B7A] dark:text-[#8B93A3] tabular-nums">
          Серия{yearLabel ? ` · ${yearLabel}` : ''}
        </span>
      </div>
    </article>
  );
};
