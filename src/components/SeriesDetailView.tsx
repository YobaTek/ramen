import React, { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { ArrowLeft, Bookmark, Check, ChevronRight, Heart, LayoutGrid, List, Pencil, Plus } from 'lucide-react';
import type {
  CollectionEntry,
  MangaVolume,
  SeriesGroup,
  ToastItem,
  UserProfile,
  ViewStyle,
} from '../types';
import {
  buildSeriesCommentThreadId,
  cleanDescription,
  getSeriesProgressBarPct,
  getSeriesStatusBadgeClass,
  isSeriesFullyCollected,
  isSeriesOngoing,
  pluralRu,
  resolveAssetUrl,
} from '../utils/manga';
import { CommentsSection } from './CommentsSection';
import { SeriesCoverStack } from './CoverImage';
import { getSeriesMedal, isSeriesEligibleForMedal, MedalInspectModal } from './SeriesMedals';
import { VolumeCard } from './VolumeCard';

interface SeriesDetailViewProps {
  series: SeriesGroup;
  collection: Record<string, CollectionEntry>;
  viewStyle: ViewStyle;
  onViewStyleChange: (v: ViewStyle) => void;
  onBack: () => void;
  onOpenVolume: (vol: MangaVolume) => void;
  onOpenAuthor: (authorName: string) => void;
  onOpenPublisher: (publisherName: string) => void;
  onToggleOwned: (vol: MangaVolume) => void;
  onToggleRead: (vol: MangaVolume) => void;
  onToggleWishlist: (vol: MangaVolume) => void;
  onBatchUpdate: (vols: MangaVolume[], field: 'owned' | 'read' | 'wishlist', val: boolean) => void;
  onContextMenu: (e: React.MouseEvent, vol: MangaVolume) => void;
  authUser: User | null;
  isCloudVerified: boolean;
  profile: UserProfile | null;
  onRequireAuth: () => void;
  pushToast: (message: string, options?: { tone?: ToastItem['tone']; undo?: () => void }) => void;
  onEditSeries?: (seriesName: string) => void;
  onAddVolumeToSeries?: (seriesName: string) => void;
}

export const SeriesDetailView: React.FC<SeriesDetailViewProps> = ({
  series,
  collection,
  viewStyle,
  onViewStyleChange,
  onBack,
  onOpenVolume,
  onOpenAuthor,
  onOpenPublisher,
  onToggleOwned,
  onToggleRead,
  onToggleWishlist,
  onBatchUpdate,
  onContextMenu,
  authUser,
  isCloudVerified,
  profile,
  onRequireAuth,
  pushToast,
  onEditSeries,
  onAddVolumeToSeries,
}) => {
  const [descExpanded, setDescExpanded] = useState(false);
  const [medalPreviewOpen, setMedalPreviewOpen] = useState(false);

  useEffect(() => {
    setDescExpanded(false);
    setMedalPreviewOpen(false);
  }, [series.key]);

  const seriesThreadId = buildSeriesCommentThreadId(series.name);
  const cleanedDesc = series.desc ? cleanDescription(series.desc) : '';
  const isLongDesc = cleanedDesc.length > 260;
  const allOwned = series.totalCount > 0 && series.ownedCount === series.totalCount;
  const isOngoing = isSeriesOngoing(series.status);
  const isFullyOwned = isSeriesFullyCollected(series);
  const allRead = series.totalCount > 0 && series.readCount === series.totalCount;
  const allWishlist = series.totalCount > 0 && series.wishlistCount === series.totalCount;
  const ownedPct =
    series.totalCount > 0 ? Math.round((series.ownedCount / series.totalCount) * 100) : 0;
  const readPct =
    series.totalCount > 0 ? Math.round((series.readCount / series.totalCount) * 100) : 0;
  const ownedBarPct = getSeriesProgressBarPct(series.ownedCount, series.totalCount, series.status);
  const readBarPct = getSeriesProgressBarPct(series.readCount, series.totalCount, series.status);
  const seriesMedal = getSeriesMedal(series);
  const medalUnlocked = seriesMedal ? isSeriesEligibleForMedal(series) : false;
  const isSeriesFinished = (series.status || '').trim().toLowerCase() === 'завершена';

  return (
    <div className="space-y-6 pb-14 sm:space-y-8">
      <div className="flex items-center justify-between gap-3 border-b border-[#E4E7EC] pb-3 sm:pb-3.5 dark:border-[#232832]">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 rounded-md px-2 py-2 text-[13px] font-medium text-[#111318] transition-colors hover:bg-[#ECEEF2] sm:py-1 dark:text-[#F3F5F8] dark:hover:bg-[#1E222B]"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Назад</span>
        </button>
        <div className="flex items-center gap-2">
          {onAddVolumeToSeries && (
            <button
              type="button"
              onClick={() => onAddVolumeToSeries(series.name)}
              title="Добавить том в эту серию"
              className="inline-flex h-8 items-center gap-1 rounded-md border border-[#D8DCE3] bg-white px-2 text-xs font-medium text-[#525866] transition-colors hover:border-[#D93829]/40 hover:text-[#D93829] dark:border-[#2A303C] dark:bg-[#15181E] dark:text-[#949BA8] dark:hover:border-[#F05243]/40 dark:hover:text-[#F05243]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Том</span>
            </button>
          )}
          {onEditSeries && (
            <button
              type="button"
              onClick={() => onEditSeries(series.name)}
              title="Редактировать статус и описание серии"
              className="inline-flex h-8 items-center gap-1 rounded-md border border-[#D8DCE3] bg-white px-2 text-xs font-medium text-[#525866] transition-colors hover:border-[#D93829]/40 hover:text-[#D93829] dark:border-[#2A303C] dark:bg-[#15181E] dark:text-[#949BA8] dark:hover:border-[#F05243]/40 dark:hover:text-[#F05243]"
            >
              <Pencil className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Серия</span>
            </button>
          )}
          <span className="font-mono text-[13px] text-[#646B7A] dark:text-[#8B93A3] tabular-nums">
            {series.totalCount} {pluralRu(series.totalCount, 'том', 'тома', 'томов')} ·{' '}
            {series.totalPages} стр.
          </span>
        </div>
      </div>

      {/* MOBILE Series Header (< sm only) */}
      <div className="space-y-4 rounded-2xl border border-[#E4E7EC] bg-white p-4 sm:hidden dark:border-[#232832] dark:bg-[#15181E]">
        <div className="flex items-start gap-3.5">
          <div className="w-[104px] shrink-0 pt-2">
            <SeriesCoverStack
              leadVolume={series.leadVolume}
              volumes={series.volumes}
              size="strip"
              priority
              highlighted={isFullyOwned}
            >
              {(isFullyOwned || allRead || allWishlist) && (
                <>
                  <div className="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-black/75 via-black/30 to-transparent" />
                  <div className="pointer-events-none absolute bottom-1.5 left-1.5 flex items-center gap-1">
                    {isFullyOwned && (
                      <span className="inline-flex h-4.5 w-4.5 items-center justify-center rounded bg-[#15803D] text-white shadow-sm">
                        <Check className="h-2.5 w-2.5" strokeWidth={2.8} />
                      </span>
                    )}
                    {allRead && (
                      <span className="inline-flex h-4.5 w-4.5 items-center justify-center rounded bg-[#2563EB] text-white shadow-sm">
                        <Bookmark className="h-2.5 w-2.5 fill-current" />
                      </span>
                    )}
                    {allWishlist && (
                      <span className="inline-flex h-4.5 w-4.5 items-center justify-center rounded bg-[#D93829] text-white shadow-sm">
                        <Heart className="h-2.5 w-2.5 fill-current" />
                      </span>
                    )}
                  </div>
                </>
              )}
            </SeriesCoverStack>
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-[#525866] dark:text-[#949BA8]">
              <span>{series.type}</span>
              {series.ageRating && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">{series.ageRating}</span>
                </>
              )}
              {series.status && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className={`font-medium ${getSeriesStatusBadgeClass(series.status)}`}>
                    {series.status}
                  </span>
                </>
              )}
            </div>

            <h1 className="mt-1 text-lg leading-snug font-bold tracking-tight text-[#111318] [text-wrap:balance] dark:text-[#F3F5F8]">
              {series.name}
            </h1>

            <div className="mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-[#525866] dark:text-[#949BA8]">
              {series.authors.length > 0 && (
                <span className="inline-flex flex-wrap items-center gap-x-1">
                  {series.authors.map((au, i) => (
                    <span key={au} className="inline-flex items-baseline">
                      <button
                        type="button"
                        onClick={() => onOpenAuthor(au)}
                        className="font-semibold text-[#111318] active:text-[#D93829] dark:text-[#E5E8EE]"
                      >
                        {au}
                      </button>
                      {i < series.authors.length - 1 && <span aria-hidden="true">,</span>}
                    </span>
                  ))}
                </span>
              )}
              {series.publisher && (
                <>
                  {series.authors.length > 0 && <span aria-hidden="true">·</span>}
                  <button
                    type="button"
                    onClick={() => onOpenPublisher(series.publisher)}
                    className="active:text-[#D93829]"
                  >
                    {series.publisher}
                  </button>
                </>
              )}
              {series.yearMin && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    {series.yearMin === series.yearMax
                      ? series.yearMin
                      : `${series.yearMin}–${series.yearMax}`}
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        {cleanedDesc && (
          <div>
            <p
              className={`text-[13px] leading-relaxed text-[#525866] dark:text-[#949BA8] ${
                !descExpanded && isLongDesc ? 'line-clamp-3' : ''
              }`}
            >
              {cleanedDesc}
            </p>
            {isLongDesc && (
              <button
                type="button"
                onClick={() => setDescExpanded((v) => !v)}
                className="mt-1 inline-flex h-8 items-center text-xs font-semibold text-[#D93829] dark:text-[#F05243]"
              >
                {descExpanded ? 'Свернуть' : 'Показать полностью'}
              </button>
            )}
          </div>
        )}

        {/* Compact Progress Bars */}
        <div className="grid grid-cols-2 gap-3 border-t border-[#ECEEF2] pt-3.5 dark:border-[#232832]">
          <div>
            <div className="mb-1 flex items-center justify-between text-xs">
              <span className="font-medium text-[#525866] dark:text-[#949BA8]">Собрано</span>
              <span className="font-mono font-semibold text-[#111318] dark:text-[#F3F5F8] tabular-nums">
                {series.ownedCount}/{series.totalCount}
              </span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#ECEEF2] dark:bg-[#232832]">
              <div
                className={`h-full rounded-full transition-all duration-200 ${
                  isFullyOwned
                    ? 'bg-[#15803D] dark:bg-[#22C55E]'
                    : 'bg-[#D93829] dark:bg-[#F05243]'
                }`}
                style={{ width: `${ownedBarPct}%` }}
              />
            </div>
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between text-xs">
              <span className="font-medium text-[#525866] dark:text-[#949BA8]">Прочитано</span>
              <span className="font-mono font-semibold text-[#111318] dark:text-[#F3F5F8] tabular-nums">
                {series.readCount}/{series.totalCount}
              </span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#ECEEF2] dark:bg-[#232832]">
              <div
                className="h-full rounded-full bg-[#2563EB] transition-all duration-200 dark:bg-[#60A5FA]"
                style={{ width: `${readBarPct}%` }}
              />
            </div>
          </div>
        </div>

        {/* Compact Mobile Series Medal Row */}
        {seriesMedal && (
          <button
            type="button"
            onClick={() => setMedalPreviewOpen(true)}
            className="flex w-full items-center gap-3 rounded-xl border border-[#ECEEF2] bg-[#FAFBFD] px-3 py-2 text-left transition-colors active:bg-[#F2F4F7] dark:border-[#232832] dark:bg-[#101318] dark:active:bg-[#1B1F27]"
          >
            <img
              src={resolveAssetUrl(seriesMedal.src)}
              alt={seriesMedal.alt}
              draggable={false}
              referrerPolicy="no-referrer"
              className={`h-12 w-12 shrink-0 object-contain ${
                medalUnlocked
                  ? 'drop-shadow-[0_2px_5px_rgba(17,19,24,0.16)] dark:drop-shadow-[0_3px_6px_rgba(0,0,0,0.5)]'
                  : 'opacity-45 grayscale'
              }`}
            />
            <div className="min-w-0 flex-1">
              <div className="truncate text-xs font-semibold text-[#111318] dark:text-[#F3F5F8]">
                {seriesMedal.title}
              </div>
              <div
                className={`mt-0.5 text-[11px] ${
                  medalUnlocked
                    ? 'font-medium text-[#15803D] dark:text-[#4ADE80]'
                    : 'text-[#646B7A] dark:text-[#8B93A3]'
                }`}
              >
                {medalUnlocked
                  ? 'Медаль получена · все тома собраны'
                  : isSeriesFinished
                    ? 'За полное собрание серии'
                    : 'Откроется после завершения и сбора'}
              </div>
            </div>
            <ChevronRight className="h-4 w-4 shrink-0 text-[#8B93A3]" aria-hidden="true" />
          </button>
        )}

        {/* Thumb-friendly Batch Actions */}
        <div className="space-y-2">
          <button
            type="button"
            onClick={() => onBatchUpdate(series.volumes, 'owned', !allOwned)}
            className={`inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold transition-colors ${
              isFullyOwned
                ? 'border border-[#15803D]/40 bg-[#15803D]/10 text-[#15803D] dark:border-[#22C55E]/40 dark:bg-[#22C55E]/12 dark:text-[#4ADE80]'
                : allOwned
                  ? 'border border-[#D8DCE3] bg-white text-[#111318] active:bg-[#F2F4F7] dark:border-[#2A303C] dark:bg-[#1B1F27] dark:text-[#F3F5F8]'
                  : 'bg-[#111318] text-white active:bg-[#2A2F3B] dark:bg-[#F3F5F8] dark:text-[#111318]'
            }`}
          >
            {(!allOwned || isFullyOwned) && <Check className="h-4 w-4 shrink-0" />}
            <span>{allOwned ? 'Убрать всю серию' : 'Всю серию в коллекцию'}</span>
          </button>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => onBatchUpdate(series.volumes, 'read', !allRead)}
              className={`inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-xl border px-2.5 text-[13px] font-semibold transition-colors ${
                allRead
                  ? 'border-[#2563EB]/40 bg-[#2563EB]/10 text-[#1D4ED8] dark:border-[#60A5FA]/40 dark:bg-[#60A5FA]/15 dark:text-[#93C5FD]'
                  : 'border-[#D8DCE3] bg-white text-[#111318] active:bg-[#F2F4F7] dark:border-[#2A303C] dark:bg-[#1B1F27] dark:text-[#F3F5F8]'
              }`}
            >
              <Bookmark className={`h-3.5 w-3.5 shrink-0 ${allRead ? 'fill-current' : ''}`} />
              <span className="truncate">{allRead ? 'Прочитана' : 'Прочитать всё'}</span>
            </button>
            <button
              type="button"
              onClick={() => onBatchUpdate(series.volumes, 'wishlist', !allWishlist)}
              className={`inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-xl border px-2.5 text-[13px] font-semibold transition-colors ${
                allWishlist
                  ? 'border-[#D93829]/40 bg-[#D93829]/10 text-[#D93829] dark:border-[#F05243]/40 dark:bg-[#F05243]/15 dark:text-[#FCA5A5]'
                  : 'border-[#D8DCE3] bg-white text-[#111318] active:bg-[#F2F4F7] dark:border-[#2A303C] dark:bg-[#1B1F27] dark:text-[#F3F5F8]'
              }`}
            >
              <Heart className={`h-3.5 w-3.5 shrink-0 ${allWishlist ? 'fill-current' : ''}`} />
              <span className="truncate">{allWishlist ? 'В желаемом' : 'В желаемое'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* TABLET & DESKTOP Series Header (>= sm): 100% preserved */}
      <div className="hidden grid-cols-1 gap-6 rounded-2xl border border-[#E4E7EC] bg-white p-6 sm:grid sm:p-8 lg:grid-cols-12 dark:border-[#232832] dark:bg-[#15181E]">
        <div className="mx-auto w-40 sm:w-44 lg:col-span-3 lg:w-full lg:max-w-[200px]">
          <SeriesCoverStack
            leadVolume={series.leadVolume}
            volumes={series.volumes}
            size="detail"
            priority
            highlighted={isFullyOwned}
          >
            {(isFullyOwned || allRead || allWishlist) && (
              <>
                <div className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-black/75 via-black/30 to-transparent" />
                <div className="pointer-events-none absolute bottom-2 left-2 flex items-center gap-1.5">
                  {isFullyOwned && (
                    <span
                      className="inline-flex h-5 w-5 items-center justify-center rounded bg-[#15803D] text-white shadow-sm"
                      title="Серия полностью в коллекции"
                    >
                      <Check className="h-3 w-3" strokeWidth={2.8} />
                    </span>
                  )}
                  {allRead && (
                    <span
                      className="inline-flex h-5 w-5 items-center justify-center rounded bg-[#2563EB] text-white shadow-sm"
                      title="Серия полностью прочитана"
                    >
                      <Bookmark className="h-3 w-3 fill-current" />
                    </span>
                  )}
                  {allWishlist && (
                    <span
                      className="inline-flex h-5 w-5 items-center justify-center rounded bg-[#D93829] text-white shadow-sm"
                      title="Серия полностью в желаемом"
                    >
                      <Heart className="h-3 w-3 fill-current" />
                    </span>
                  )}
                </div>
              </>
            )}
          </SeriesCoverStack>
        </div>

        <div className="flex flex-col justify-between space-y-5 lg:col-span-9">
          <div className="flex items-start justify-between gap-5">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2 text-[13px] text-[#525866] dark:text-[#949BA8]">
                <span>{series.type}</span>
                {series.ageRating && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{series.ageRating}</span>
                  </>
                )}
                {series.status && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className={`font-medium ${getSeriesStatusBadgeClass(series.status)}`}>
                      {series.status}
                    </span>
                  </>
                )}
                {series.yearMin && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {series.yearMin === series.yearMax
                        ? series.yearMin
                        : `${series.yearMin}–${series.yearMax}`}
                    </span>
                  </>
                )}
              </div>

              <h1 className="mt-2 text-2xl font-bold tracking-tight text-[#111318] [text-wrap:balance] sm:text-3xl dark:text-[#F3F5F8]">
                {series.name}
              </h1>

              <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-[#525866] dark:text-[#949BA8]">
                {series.authors.length > 0 && (
                  <span className="inline-flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                    {series.authors.map((au, i) => (
                      <span key={au} className="inline-flex items-baseline">
                        <button
                          type="button"
                          onClick={() => onOpenAuthor(au)}
                          className="font-medium text-[#111318] hover:text-[#D93829] hover:underline dark:text-[#E5E8EE] dark:hover:text-[#F05243]"
                        >
                          {au}
                        </button>
                        {i < series.authors.length - 1 && <span aria-hidden="true">,</span>}
                      </span>
                    ))}
                  </span>
                )}
                {series.publisher && (
                  <>
                    {series.authors.length > 0 && <span aria-hidden="true">·</span>}
                    <button
                      type="button"
                      onClick={() => onOpenPublisher(series.publisher)}
                      className="hover:text-[#D93829] hover:underline dark:hover:text-[#F05243]"
                    >
                      {series.publisher}
                    </button>
                  </>
                )}
              </div>

              {series.desc && (
                <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[#525866] dark:text-[#949BA8]">
                  {cleanDescription(series.desc)}
                </p>
              )}
            </div>

            {seriesMedal && (
              <button
                type="button"
                onClick={() => setMedalPreviewOpen(true)}
                title={
                  medalUnlocked
                    ? `${seriesMedal.title} — получена`
                    : isSeriesFinished
                      ? `${seriesMedal.title} — за полное собрание серии`
                      : `${seriesMedal.title} — откроется после завершения и полного сбора серии`
                }
                aria-label={seriesMedal.title}
                className="group flex shrink-0 flex-col items-center text-center focus:outline-none"
              >
                <span className="flex h-[88px] w-[88px] items-center justify-center overflow-visible lg:h-[96px] lg:w-[96px]">
                  <img
                    src={resolveAssetUrl(seriesMedal.src)}
                    alt={seriesMedal.alt}
                    draggable={false}
                    referrerPolicy="no-referrer"
                    className={`block h-[94px] w-[94px] max-w-none shrink-0 scale-[0.936] transform-gpu will-change-transform [backface-visibility:hidden] object-contain transition-[scale,transform,opacity] duration-[280ms] ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-100 lg:h-[102px] lg:w-[102px] ${
                      medalUnlocked
                        ? 'drop-shadow-[0_3px_8px_rgba(17,19,24,0.14)] dark:drop-shadow-[0_4px_10px_rgba(0,0,0,0.45)]'
                        : 'opacity-45 grayscale group-hover:opacity-75'
                    }`}
                  />
                </span>
                <span
                  className={`mt-1.5 text-[11px] leading-tight ${
                    medalUnlocked
                      ? 'font-semibold text-[#15803D] dark:text-[#4ADE80]'
                      : 'font-medium text-[#646B7A] group-hover:text-[#111318] dark:text-[#8B93A3] dark:group-hover:text-[#F3F5F8]'
                  }`}
                >
                  {medalUnlocked
                    ? 'Медаль получена'
                    : isSeriesFinished
                      ? 'Награда серии'
                      : 'После завершения'}
                </span>
              </button>
            )}
          </div>

          {/* Progress Bars with WCAG AA legibility */}
          <div className="grid grid-cols-1 gap-4 border-t border-[#ECEEF2] pt-4 sm:grid-cols-2 dark:border-[#232832]">
            <div>
              <div className="mb-1.5 flex items-center justify-between text-[13px]">
                <span className="font-medium text-[#525866] dark:text-[#949BA8]">
                  Собрано в коллекции
                </span>
                <span className="font-mono font-semibold text-[#111318] dark:text-[#F3F5F8] tabular-nums">
                  {series.ownedCount} / {series.totalCount}
                  {isOngoing && allOwned ? '' : ` (${ownedPct}%)`}
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-[#ECEEF2] dark:bg-[#232832]">
                <div
                  className={`h-full rounded-full transition-all duration-200 ${
                    isFullyOwned
                      ? 'bg-[#15803D] dark:bg-[#22C55E]'
                      : 'bg-[#D93829] dark:bg-[#F05243]'
                  }`}
                  style={{ width: `${ownedBarPct}%` }}
                />
              </div>
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between text-[13px]">
                <span className="font-medium text-[#525866] dark:text-[#949BA8]">Прочитано</span>
                <span className="font-mono font-semibold text-[#111318] dark:text-[#F3F5F8] tabular-nums">
                  {series.readCount} / {series.totalCount}
                  {isOngoing && allRead ? '' : ` (${readPct}%)`}
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-[#ECEEF2] dark:bg-[#232832]">
                <div
                  className="h-full rounded-full bg-[#2563EB] transition-all duration-200 dark:bg-[#60A5FA]"
                  style={{ width: `${readBarPct}%` }}
                />
              </div>
            </div>
          </div>

          {/* Batch actions */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <button
              type="button"
              onClick={() => onBatchUpdate(series.volumes, 'owned', !allOwned)}
              className={`inline-flex w-full items-center justify-center gap-2 rounded-lg px-3 py-2 text-center text-[13px] font-semibold transition-colors ${
                isFullyOwned
                  ? 'border border-[#15803D]/40 bg-[#15803D]/10 text-[#15803D] hover:bg-[#15803D]/15 dark:border-[#22C55E]/40 dark:bg-[#22C55E]/12 dark:text-[#4ADE80] dark:hover:bg-[#22C55E]/20'
                  : allOwned
                    ? 'border border-[#D8DCE3] bg-white text-[#111318] hover:bg-[#F2F4F7] dark:border-[#2A303C] dark:bg-[#1B1F27] dark:text-[#F3F5F8] dark:hover:bg-[#232832]'
                    : 'bg-[#111318] text-white hover:bg-[#2A2F3B] dark:bg-[#F3F5F8] dark:text-[#111318] dark:hover:bg-white'
              }`}
            >
              {(!allOwned || isFullyOwned) && <Check className="h-4 w-4 shrink-0" />}
              <span className="truncate">
                {allOwned ? 'Убрать всю серию' : 'Всю серию в коллекцию'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => onBatchUpdate(series.volumes, 'read', !allRead)}
              className={`inline-flex w-full items-center justify-center gap-2 rounded-lg border px-3 py-2 text-center text-[13px] font-semibold transition-colors ${
                allRead
                  ? 'border-[#2563EB]/40 bg-[#2563EB]/10 text-[#1D4ED8] hover:bg-[#2563EB]/15 dark:border-[#60A5FA]/40 dark:bg-[#60A5FA]/15 dark:text-[#93C5FD] dark:hover:bg-[#60A5FA]/20'
                  : 'border-[#D8DCE3] bg-white text-[#111318] hover:bg-[#F2F4F7] dark:border-[#2A303C] dark:bg-[#1B1F27] dark:text-[#F3F5F8] dark:hover:bg-[#232832]'
              }`}
            >
              <Bookmark className={`h-4 w-4 shrink-0 ${allRead ? 'fill-current' : ''}`} />
              <span className="truncate">
                {allRead ? 'Снять прочтение' : 'Отметить прочитанной'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => onBatchUpdate(series.volumes, 'wishlist', !allWishlist)}
              className={`inline-flex w-full items-center justify-center gap-2 rounded-lg border px-3 py-2 text-center text-[13px] font-semibold transition-colors ${
                allWishlist
                  ? 'border-[#D93829]/40 bg-[#D93829]/10 text-[#D93829] hover:bg-[#D93829]/15 dark:border-[#F05243]/40 dark:bg-[#F05243]/15 dark:text-[#FCA5A5] dark:hover:bg-[#F05243]/20'
                  : 'border-[#D8DCE3] bg-white text-[#111318] hover:bg-[#F2F4F7] dark:border-[#2A303C] dark:bg-[#1B1F27] dark:text-[#F3F5F8] dark:hover:bg-[#232832]'
              }`}
            >
              <Heart className={`h-4 w-4 shrink-0 ${allWishlist ? 'fill-current' : ''}`} />
              <span className="truncate">
                {allWishlist ? 'Убрать из желаемого' : 'Всю серию в желаемое'}
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Series Volumes Grid / List */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-4 border-b border-[#E4E7EC] pb-3 dark:border-[#232832]">
          <h2 className="text-lg font-bold tracking-tight text-[#111318] dark:text-[#F3F5F8]">
            Все тома серии
          </h2>
          <div className="inline-flex items-center rounded-lg border border-[#D8DCE3] bg-white p-0.5 dark:border-[#2A303C] dark:bg-[#15181E]">
            <button
              type="button"
              onClick={() => onViewStyleChange('cards')}
              title="Карточки"
              aria-label="Сетка"
              className={`flex h-8 w-8 items-center justify-center rounded-md transition-colors duration-150 ${
                viewStyle !== 'list'
                  ? 'bg-[#111318] text-white dark:bg-[#F3F5F8] dark:text-[#111318]'
                  : 'text-[#646B7A] hover:text-[#111318] dark:text-[#8B93A3] dark:hover:text-[#F3F5F8]'
              }`}
            >
              <LayoutGrid className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => onViewStyleChange('list')}
              title="Список"
              aria-label="Список"
              className={`flex h-8 w-8 items-center justify-center rounded-md transition-colors duration-150 ${
                viewStyle === 'list'
                  ? 'bg-[#111318] text-white dark:bg-[#F3F5F8] dark:text-[#111318]'
                  : 'text-[#646B7A] hover:text-[#111318] dark:text-[#8B93A3] dark:hover:text-[#F3F5F8]'
              }`}
            >
              <List className="h-4 w-4" />
            </button>
          </div>
        </div>

        {viewStyle === 'list' ? (
          <div className="overflow-hidden rounded-xl border border-[#E4E7EC] bg-white dark:border-[#232832] dark:bg-[#15181E]">
            {series.volumes.map((vol) => (
              <VolumeCard
                key={vol.id}
                volume={vol}
                entry={collection[vol.id]}
                viewStyle="list"
                onOpen={onOpenVolume}
                onToggleOwned={onToggleOwned}
                onToggleRead={onToggleRead}
                onToggleWishlist={onToggleWishlist}
                onContextMenu={onContextMenu}
              />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-x-3 gap-y-5 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-7">
            {series.volumes.map((vol) => (
              <VolumeCard
                key={vol.id}
                volume={vol}
                entry={collection[vol.id]}
                viewStyle="cards"
                onOpen={onOpenVolume}
                onToggleOwned={onToggleOwned}
                onToggleRead={onToggleRead}
                onToggleWishlist={onToggleWishlist}
                onContextMenu={onContextMenu}
              />
            ))}
          </div>
        )}
      </section>

      {/* Series Comments Thread (General + Per-Volume Tagged) */}
      <CommentsSection
        mode="series"
        threadId={seriesThreadId}
        seriesVolumes={series.volumes}
        authUser={authUser}
        isCloudVerified={isCloudVerified}
        profile={profile}
        onRequireAuth={onRequireAuth}
        onOpenVolume={onOpenVolume}
        pushToast={pushToast}
      />

      {medalPreviewOpen && seriesMedal && (
        <MedalInspectModal
          preview={{
            kind: 'series',
            asset: seriesMedal,
            seriesName: series.name,
            totalCount: series.totalCount,
            ownedCount: series.ownedCount,
            unlocked: medalUnlocked,
            seriesStatus: series.status,
          }}
          onClose={() => setMedalPreviewOpen(false)}
        />
      )}
    </div>
  );
};
