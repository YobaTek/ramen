import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Heart,
  Link2,
  Pencil,
  Star,
  X,
} from 'lucide-react';
import type {
  AuthorRecord,
  CatalogFilters,
  CollectionEntry,
  MangaVolume,
  PublisherRecord,
  SeriesGroup,
  ToastItem,
  UserProfile,
} from '../types';
import {
  buildAppShareUrl,
  buildStoreLinks,
  buildVolumeCommentThreadId,
  cleanDescription,
  formatBindingShort,
  formatDateRu,
  formatIsbn,
  formatVolumeBadge,
  getAuthorRecord,
  getCanonicalAuthorName,
  getPublisherRecord,
  getSeriesStatusDotClass,
  getSimilarRecommendations,
  getVolumeNumberValue,
  isOneshotVolume,
  isSeriesFullyCollected,
  parseVolumeNumber,
  pluralRu,
  toDatetimeLocalValue,
} from '../utils/manga';
import { CommentsSection } from './CommentsSection';
import { AvatarImage, MangaCover, SeriesCoverStack } from './CoverImage';

interface VolumeDetailViewProps {
  volume: MangaVolume;
  allVolumes: MangaVolume[];
  seriesGroups: SeriesGroup[];
  authorsDb: AuthorRecord[];
  publishersDb: PublisherRecord[];
  collection: Record<string, CollectionEntry>;
  onBack: () => void;
  onOpenVolume: (vol: MangaVolume) => void;
  onOpenSeries: (seriesName: string) => void;
  onOpenAuthor: (authorName: string) => void;
  onOpenPublisher: (publisherName: string) => void;
  onFilterByFacet: (patch: Partial<CatalogFilters>) => void;
  onToggleOwned: (vol: MangaVolume) => void;
  onToggleRead: (vol: MangaVolume) => void;
  onToggleWishlist: (vol: MangaVolume) => void;
  onSetRating: (vol: MangaVolume, rating: number) => void;
  onUpdateReadDate: (vol: MangaVolume, readAtMs: number) => void;
  onCopyText: (text: string, label: string) => void;
  authUser: User | null;
  isCloudVerified: boolean;
  profile: UserProfile | null;
  onRequireAuth: () => void;
  pushToast: (message: string, options?: { tone?: ToastItem['tone']; undo?: () => void }) => void;
  onEditVolume?: (vol: MangaVolume) => void;
}

export const VolumeDetailView: React.FC<VolumeDetailViewProps> = ({
  volume,
  allVolumes,
  seriesGroups,
  authorsDb,
  publishersDb,
  collection,
  onBack,
  onOpenVolume,
  onOpenSeries,
  onOpenAuthor,
  onOpenPublisher,
  onFilterByFacet,
  onToggleOwned,
  onToggleRead,
  onToggleWishlist,
  onSetRating,
  onUpdateReadDate,
  onCopyText,
  authUser,
  isCloudVerified,
  profile,
  onRequireAuth,
  pushToast,
  onEditVolume,
}) => {
  const entry = collection[volume.id];
  const isOwned = entry?.owned === true;
  const isRead = entry?.read === true;
  const isWishlist = entry?.wishlist === true;
  const savedRating = entry?.rating || 0;

  const [hoverRating, setHoverRating] = useState<number>(0);
  const [dateEditorOpen, setDateEditorOpen] = useState(false);
  const [descExpanded, setDescExpanded] = useState(false);
  const [dateValue, setDateValue] = useState(() =>
    toDatetimeLocalValue(entry?.readAt || Date.now())
  );

  const seriesStripRef = useRef<HTMLDivElement>(null);
  const similarStripRef = useRef<HTMLDivElement>(null);

  const [seriesBounds, setSeriesBounds] = useState({ left: false, right: false });
  const [similarBounds, setSimilarBounds] = useState({ left: false, right: false });

  const updateStripBounds = useCallback(
    (
      el: HTMLDivElement | null,
      setter: React.Dispatch<React.SetStateAction<{ left: boolean; right: boolean }>>
    ) => {
      if (!el) {
        setter({ left: false, right: false });
        return;
      }
      const left = el.scrollLeft > 2;
      const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 2;
      setter((prev) => (prev.left === left && prev.right === right ? prev : { left, right }));
    },
    []
  );

  // Reset transient UI state & carousel horizontal offsets when switching volumes
  useEffect(() => {
    setHoverRating(0);
    setDateEditorOpen(false);
    setDescExpanded(false);
  }, [volume.id]);

  useLayoutEffect(() => {
    if (seriesStripRef.current) seriesStripRef.current.scrollLeft = 0;
    if (similarStripRef.current) similarStripRef.current.scrollLeft = 0;
    updateStripBounds(seriesStripRef.current, setSeriesBounds);
    updateStripBounds(similarStripRef.current, setSimilarBounds);

    const onResize = () => {
      updateStripBounds(seriesStripRef.current, setSeriesBounds);
      updateStripBounds(similarStripRef.current, setSimilarBounds);
    };
    window.addEventListener('resize', onResize, { passive: true });
    return () => window.removeEventListener('resize', onResize);
  }, [volume.id, updateStripBounds]);

  const isOneshot = isOneshotVolume(volume);
  const seriesName = (volume.series || volume.t).trim();

  const seriesVolumes = useMemo(() => {
    if (isOneshot) return [];
    const key = seriesName.toLowerCase();
    return allVolumes
      .filter((v) => !isOneshotVolume(v) && (v.series || v.t).trim().toLowerCase() === key)
      .sort((a, b) => getVolumeNumberValue(a) - getVolumeNumberValue(b));
  }, [allVolumes, isOneshot, seriesName]);

  const { prevVolume, nextVolume } = useMemo(() => {
    if (seriesVolumes.length <= 1) {
      return { prevVolume: null, nextVolume: null };
    }
    const idx = seriesVolumes.findIndex((sv) => sv.id === volume.id);
    return {
      prevVolume: idx > 0 ? seriesVolumes[idx - 1] : null,
      nextVolume: idx >= 0 && idx < seriesVolumes.length - 1 ? seriesVolumes[idx + 1] : null,
    };
  }, [seriesVolumes, volume.id]);

  const similarItems = useMemo(
    () => getSimilarRecommendations(volume, allVolumes, seriesGroups, 10),
    [volume, allVolumes, seriesGroups]
  );

  const storeLinks = useMemo(() => buildStoreLinks(volume), [volume]);

  const canonicalAuthors = useMemo(() => {
    const seen = new Set<string>();
    const out: Array<{ name: string; record?: AuthorRecord }> = [];
    (volume.a || []).forEach((raw) => {
      const canonical = getCanonicalAuthorName(raw, authorsDb);
      const key = canonical.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        out.push({ name: canonical, record: getAuthorRecord(canonical, authorsDb) });
      }
    });
    return out;
  }, [volume.a, authorsDb]);

  const publisherRecord = useMemo(
    () => (volume.pub ? getPublisherRecord(volume.pub, publishersDb) : undefined),
    [volume.pub, publishersDb]
  );

  const publisherVolumeCount = useMemo(() => {
    if (!volume.pub) return 0;
    const key = volume.pub.trim().toLowerCase();
    return allVolumes.filter((v) => (v.pub || '').trim().toLowerCase() === key).length;
  }, [volume.pub, allVolumes]);

  const scrollStrip = (ref: React.RefObject<HTMLDivElement | null>, dir: -1 | 1) => {
    const el = ref.current;
    if (!el) return;
    el.scrollBy({ left: dir * Math.max(el.clientWidth * 0.72, 240), behavior: 'smooth' });
  };

  const handleSaveReadDate = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = new Date(dateValue).getTime();
    if (!Number.isFinite(parsed) || parsed > Date.now()) return;
    onUpdateReadDate(volume, parsed);
    setDateEditorOpen(false);
  };

  const displayRating = hoverRating > 0 ? hoverRating : savedRating;
  const description = cleanDescription(volume.desc);
  const isLongDesc = description.length > 420;

  return (
    <div className="space-y-6 pb-10">
      {/* Compact Top Utility & Breadcrumb Row */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E4E7EC] pb-2.5 dark:border-[#232832]">
        <div className="flex min-w-0 items-center gap-1.5 text-[13px] text-[#525866] dark:text-[#949BA8]">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 rounded-md px-2 py-2 text-[13px] font-medium text-[#111318] transition-colors hover:bg-[#ECEEF2] whitespace-nowrap shrink-0 md:py-1 dark:text-[#F3F5F8] dark:hover:bg-[#1E222B]"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Назад</span>
          </button>
          {!isOneshot && (
            <>
              <span aria-hidden="true" className="text-[#C5CBD6] dark:text-[#343B49]">/</span>
              <button
                type="button"
                onClick={() => onOpenSeries(seriesName)}
                className="truncate font-medium transition-colors hover:text-[#D93829] dark:hover:text-[#F05243]"
              >
                {seriesName}
              </button>
            </>
          )}
          <span aria-hidden="true" className="text-[#C5CBD6] dark:text-[#343B49]">/</span>
          <span className="shrink-0 font-mono font-semibold text-[#111318] dark:text-[#F3F5F8] tabular-nums">
            {formatVolumeBadge(volume)}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {seriesVolumes.length > 1 && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={!prevVolume}
                onClick={() => prevVolume && onOpenVolume(prevVolume)}
                title={prevVolume ? formatVolumeBadge(prevVolume) : 'Первый том'}
                className="inline-flex h-9 items-center gap-0.5 rounded-lg border border-[#D8DCE3] bg-white px-2.5 font-mono text-xs font-medium text-[#525866] transition-colors hover:text-[#111318] disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap shrink-0 md:h-8 md:rounded-md md:px-2 dark:border-[#2A303C] dark:bg-[#15181E] dark:text-[#949BA8] dark:hover:text-[#F3F5F8]"
              >
                <ChevronLeft className="h-4 w-4 md:h-3.5 md:w-3.5" />
                {prevVolume && (
                  <span className="hidden sm:inline tabular-nums">
                    Т.{parseVolumeNumber(prevVolume) ?? 1}
                  </span>
                )}
              </button>
              <button
                type="button"
                disabled={!nextVolume}
                onClick={() => nextVolume && onOpenVolume(nextVolume)}
                title={nextVolume ? formatVolumeBadge(nextVolume) : 'Последний том'}
                className="inline-flex h-9 items-center gap-0.5 rounded-lg border border-[#D8DCE3] bg-white px-2.5 font-mono text-xs font-medium text-[#525866] transition-colors hover:text-[#111318] disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap shrink-0 md:h-8 md:rounded-md md:px-2 dark:border-[#2A303C] dark:bg-[#15181E] dark:text-[#949BA8] dark:hover:text-[#F3F5F8]"
              >
                {nextVolume && (
                  <span className="hidden sm:inline tabular-nums">
                    Т.{parseVolumeNumber(nextVolume) ?? 1}
                  </span>
                )}
                <ChevronRight className="h-4 w-4 md:h-3.5 md:w-3.5" />
              </button>
            </div>
          )}

          {onEditVolume && (
            <button
              type="button"
              onClick={() => onEditVolume(volume)}
              title="Редактировать карточку тома"
              aria-label="Редактировать карточку тома"
              className="inline-flex h-9 items-center gap-1 rounded-lg border border-[#D8DCE3] bg-white px-2.5 text-xs font-medium text-[#525866] transition-colors hover:border-[#D93829]/40 hover:text-[#D93829] whitespace-nowrap shrink-0 md:h-8 md:rounded-md md:px-2 dark:border-[#2A303C] dark:bg-[#15181E] dark:text-[#949BA8] dark:hover:border-[#F05243]/40 dark:hover:text-[#F05243]"
            >
              <Pencil className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Изменить</span>
            </button>
          )}

          <button
            type="button"
            onClick={() =>
              onCopyText(buildAppShareUrl(`volume=${volume.id}`), 'Ссылка скопирована')
            }
            aria-label="Поделиться ссылкой"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#D8DCE3] bg-white px-2.5 text-[13px] font-medium text-[#525866] transition-colors hover:text-[#111318] whitespace-nowrap shrink-0 md:h-8 md:rounded-md dark:border-[#2A303C] dark:bg-[#15181E] dark:text-[#949BA8] dark:hover:text-[#F3F5F8]"
          >
            <Link2 className="h-4 w-4 md:h-3.5 md:w-3.5" />
            <span className="hidden sm:inline">Поделиться</span>
          </button>
        </div>
      </div>

      {/* Unified Volume Info Card */}
      <article className="overflow-hidden rounded-2xl border border-[#E4E7EC] bg-white p-4 sm:p-6 lg:p-7 dark:border-[#232832] dark:bg-[#15181E]">
        {/* MOBILE Layout (< md only): compact cover-left hero + thumb-friendly controls */}
        <div className="divide-y divide-[#ECEEF2] md:hidden dark:divide-[#232832]">
          {/* 1. Compact Cover + Title + Authors + Actions */}
          <div className="pb-4">
            <div className="flex items-start gap-3.5">
              <div className="w-[110px] shrink-0 overflow-hidden rounded-[8px] border border-[#E4E7EC] bg-[#F8F9FA] shadow-xs dark:border-[#262B35] dark:bg-[#1B1F27]">
                <MangaCover volume={volume} variant="detail" priority />
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs font-medium text-[#525866] dark:text-[#949BA8]">
                  <span className="font-mono font-semibold text-[#D93829] dark:text-[#F05243] tabular-nums">
                    {formatVolumeBadge(volume)}
                  </span>
                  {volume.type && (
                    <>
                      <span aria-hidden="true">·</span>
                      <button
                        type="button"
                        onClick={() => onFilterByFacet({ type: volume.type })}
                        className="active:text-[#111318] dark:active:text-[#F3F5F8]"
                      >
                        {volume.type}
                      </button>
                    </>
                  )}
                  {volume.ageRating && (
                    <>
                      <span aria-hidden="true">·</span>
                      <button
                        type="button"
                        onClick={() => onFilterByFacet({ ageRating: volume.ageRating })}
                        className="font-mono tabular-nums"
                      >
                        {volume.ageRating}
                      </button>
                    </>
                  )}
                </div>

                <h1 className="mt-1 text-lg leading-snug font-bold tracking-tight text-[#111318] [text-wrap:balance] dark:text-[#F3F5F8]">
                  {volume.t}
                </h1>

                {volume.g && volume.g.length > 0 && (
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-[#525866] dark:text-[#949BA8]">
                    {volume.g.map((genre, i) => (
                      <React.Fragment key={genre}>
                        {i > 0 && <span aria-hidden="true">·</span>}
                        <button
                          type="button"
                          onClick={() => onFilterByFacet({ genre })}
                          className="active:text-[#D93829] dark:active:text-[#F05243]"
                        >
                          {genre}
                        </button>
                      </React.Fragment>
                    ))}
                  </div>
                )}

                {canonicalAuthors.length > 0 && (
                  <div className="mt-2.5 flex flex-wrap items-center gap-2">
                    {canonicalAuthors.map((au) => (
                      <button
                        key={au.name}
                        type="button"
                        onClick={() => onOpenAuthor(au.name)}
                        className="inline-flex min-w-0 items-center gap-2 rounded-lg bg-[#F4F6F8] py-1 pr-2.5 pl-1 text-left active:bg-[#E8ECF1] dark:bg-[#1B1F27] dark:active:bg-[#232832]"
                      >
                        <AvatarImage
                          src={au.record?.photo}
                          name={au.name}
                          className="h-7 w-7 shrink-0"
                        />
                        <span className="truncate text-xs font-semibold text-[#111318] dark:text-[#F3F5F8]">
                          {au.name}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Thumb-ready Action Stack */}
            <div className="mt-4 space-y-2">
              <button
                type="button"
                onClick={() => onToggleOwned(volume)}
                className={`flex h-11 w-full items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold transition-colors whitespace-nowrap ${
                  isOwned
                    ? 'bg-[#15803D] text-white active:bg-[#166534] dark:bg-[#16A34A]'
                    : 'bg-[#111318] text-white active:bg-[#2A2F3B] dark:bg-[#F3F5F8] dark:text-[#111318]'
                }`}
              >
                <Check className="h-4 w-4" strokeWidth={2.5} />
                <span>{isOwned ? 'В коллекции' : 'Добавить в коллекцию'}</span>
              </button>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => onToggleRead(volume)}
                  className={`flex h-10 items-center justify-center gap-1.5 rounded-xl border px-3 text-[13px] font-medium transition-colors whitespace-nowrap ${
                    isRead
                      ? 'border-[#2563EB]/40 bg-[#2563EB]/10 text-[#1D4ED8] dark:border-[#60A5FA]/40 dark:bg-[#60A5FA]/15 dark:text-[#93C5FD]'
                      : 'border-[#D8DCE3] bg-white text-[#111318] active:bg-[#F2F4F7] dark:border-[#2A303C] dark:bg-[#1B1F27] dark:text-[#F3F5F8]'
                  }`}
                >
                  <Bookmark className={`h-4 w-4 shrink-0 ${isRead ? 'fill-current' : ''}`} />
                  <span className="truncate">{isRead ? 'Прочитано' : 'Прочитать'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => onToggleWishlist(volume)}
                  className={`flex h-10 items-center justify-center gap-1.5 rounded-xl border px-3 text-[13px] font-medium transition-colors whitespace-nowrap ${
                    isWishlist
                      ? 'border-[#D93829]/40 bg-[#D93829]/10 text-[#D93829] dark:border-[#F05243]/40 dark:bg-[#F05243]/15 dark:text-[#FCA5A5]'
                      : 'border-[#D8DCE3] bg-white text-[#111318] active:bg-[#F2F4F7] dark:border-[#2A303C] dark:bg-[#1B1F27] dark:text-[#F3F5F8]'
                  }`}
                >
                  <Heart className={`h-4 w-4 shrink-0 ${isWishlist ? 'fill-current' : ''}`} />
                  <span className="truncate">{isWishlist ? 'Желаемое' : 'В желаемое'}</span>
                </button>
              </div>
            </div>

            {/* Compact Store Links */}
            <div className="mt-3.5 grid grid-cols-3 gap-2">
              <a
                href={storeLinks.ozon}
                target="_blank"
                rel="noopener noreferrer"
                title="Найти на Ozon"
                aria-label="Найти на Ozon"
                className="flex h-10 items-center justify-center rounded-xl border border-[#D8DCE3] bg-white px-2 text-[#005BFF] active:bg-[#F4F6F8] dark:border-[#2A303C] dark:bg-[#1B1F27] dark:text-[#4D8BFF]"
              >
                <svg viewBox="0 0 80 20" className="h-[13px] w-auto" fill="none" aria-hidden="true">
                  <circle cx="10" cy="10" r="7.2" stroke="currentColor" strokeWidth="3.6" />
                  <path
                    d="M23.5 3.4H36.5L23.5 16.6H36.5"
                    stroke="currentColor"
                    strokeWidth="3.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <circle cx="49" cy="10" r="7.2" stroke="currentColor" strokeWidth="3.6" />
                  <path
                    d="M62.5 16.8V3.5L74.5 16.5V3.2"
                    stroke="currentColor"
                    strokeWidth="3.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </a>
              <a
                href={storeLinks.wildberries}
                target="_blank"
                rel="noopener noreferrer"
                title="Найти на Wildberries"
                aria-label="Найти на Wildberries"
                className="flex h-10 items-center justify-center rounded-xl border border-[#D8DCE3] bg-white px-2 active:bg-[#F4F6F8] dark:border-[#2A303C] dark:bg-[#1B1F27]"
              >
                <span className="text-[9px] leading-none font-bold tracking-[0.015em] text-[#A81690] uppercase select-none whitespace-nowrap dark:text-[#E879F9]">
                  WILDBERRIES
                </span>
              </a>
              <a
                href={storeLinks.chitai}
                target="_blank"
                rel="noopener noreferrer"
                title="Найти в Читай-городе"
                aria-label="Найти в Читай-городе"
                className="flex h-10 items-center justify-center rounded-xl border border-[#D8DCE3] bg-white px-2 active:bg-[#F4F6F8] dark:border-[#2A303C] dark:bg-[#1B1F27]"
              >
                <span className="flex flex-col items-center text-[9px] leading-[1.02] font-black tracking-[0.04em] text-[#111318] uppercase select-none dark:text-[#F3F5F8]">
                  <span>
                    Ч<span className="text-[#199CE0] dark:text-[#38BDF8]">И</span>ТАЙ
                  </span>
                  <span>ГОРОД</span>
                </span>
              </a>
            </div>
          </div>

          {/* 2. Mistake-Free 5x2 Touch Rating Picker & Read Date */}
          <div className="space-y-3 py-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[13px] font-semibold text-[#111318] dark:text-[#F3F5F8]">
                Оценка тома
              </span>
              <div className="flex items-center gap-1.5">
                <span className="font-mono text-[13px] font-semibold text-[#111318] dark:text-[#F3F5F8] tabular-nums">
                  {savedRating > 0 ? `${savedRating}/10` : 'Не оценено'}
                </span>
                {savedRating > 0 && (
                  <button
                    type="button"
                    onClick={() => onSetRating(volume, 0)}
                    aria-label="Снять оценку"
                    className="flex h-7 w-7 items-center justify-center rounded-lg text-[#646B7A] active:bg-[#F2F4F7] dark:text-[#8B93A3]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>

            <div
              role="radiogroup"
              aria-label="Оценка тома от 1 до 10"
              className="grid grid-cols-5 gap-1.5"
            >
              {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((starVal) => {
                const isSelected = savedRating === starVal;
                const isFilled = savedRating >= starVal;
                return (
                  <button
                    key={starVal}
                    type="button"
                    onClick={() =>
                      onSetRating(volume, savedRating === starVal ? 0 : starVal)
                    }
                    aria-label={`Оценка ${starVal} из 10`}
                    className={`flex h-9 items-center justify-center gap-1 rounded-xl border font-mono text-xs font-semibold transition-colors tabular-nums ${
                      isSelected
                        ? 'border-[#D97706] bg-[#D97706] text-white dark:border-[#FBBF24] dark:bg-[#FBBF24] dark:text-[#111318]'
                        : isFilled
                          ? 'border-[#D97706]/35 bg-[#D97706]/10 text-[#B45309] dark:border-[#FBBF24]/35 dark:bg-[#FBBF24]/15 dark:text-[#FDE68A]'
                          : 'border-[#E4E7EC] bg-[#F8F9FA] text-[#525866] active:bg-[#ECEEF2] dark:border-[#262B35] dark:bg-[#101318] dark:text-[#949BA8]'
                    }`}
                  >
                    <Star
                      className={`h-3 w-3 ${
                        isSelected
                          ? 'fill-current'
                          : isFilled
                            ? 'fill-[#D97706] text-[#D97706] dark:fill-[#FBBF24] dark:text-[#FBBF24]'
                            : 'text-[#CBD0DA] dark:text-[#3E4656]'
                      }`}
                    />
                    <span>{starVal}</span>
                  </button>
                );
              })}
            </div>

            {isRead && (
              <div className="pt-0.5">
                {!dateEditorOpen ? (
                  <button
                    type="button"
                    onClick={() => {
                      setDateValue(toDatetimeLocalValue(entry?.readAt || Date.now()));
                      setDateEditorOpen(true);
                    }}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#F4F6F8] px-3 text-[13px] text-[#525866] active:bg-[#E8ECF1] dark:bg-[#1B1F27] dark:text-[#949BA8]"
                  >
                    <Calendar className="h-3.5 w-3.5" />
                    <span>Прочитано</span>
                    <span className="font-mono font-semibold text-[#111318] dark:text-[#F3F5F8] tabular-nums">
                      {formatDateRu(entry?.readAt || Date.now())}
                    </span>
                  </button>
                ) : (
                  <form onSubmit={handleSaveReadDate} className="flex flex-wrap items-center gap-2">
                    <input
                      type="datetime-local"
                      max={toDatetimeLocalValue(Date.now())}
                      value={dateValue}
                      onChange={(e) => setDateValue(e.target.value)}
                      className="h-10 min-w-0 flex-1 rounded-xl border border-[#D8DCE3] bg-[#F8F9FA] px-3 font-mono text-base text-[#111318] focus:border-[#D93829] focus:outline-none dark:border-[#2A303C] dark:bg-[#0D0F12] dark:text-[#F3F5F8]"
                    />
                    <button
                      type="submit"
                      className="h-10 rounded-xl bg-[#111318] px-4 text-sm font-semibold text-white dark:bg-[#F3F5F8] dark:text-[#111318]"
                    >
                      Ок
                    </button>
                    <button
                      type="button"
                      onClick={() => setDateEditorOpen(false)}
                      className="h-10 px-2 text-sm text-[#646B7A] dark:text-[#949BA8]"
                    >
                      Отмена
                    </button>
                  </form>
                )}
              </div>
            )}
          </div>

          {/* 3. Print Specs (2x2 Grid) */}
          <dl className="grid grid-cols-2 gap-y-3 py-3.5">
            <div className="flex flex-col items-center justify-center px-2 text-center">
              <dt className="text-xs text-[#646B7A] dark:text-[#8B93A3]">Год выпуска</dt>
              <dd className="mt-0.5 font-mono text-sm font-semibold text-[#111318] dark:text-[#F3F5F8] tabular-nums">
                {volume.y || '—'}
              </dd>
            </div>
            <div className="flex flex-col items-center justify-center border-l border-[#ECEEF2] px-2 text-center dark:border-[#232832]">
              <dt className="text-xs text-[#646B7A] dark:text-[#8B93A3]">Объём</dt>
              <dd className="mt-0.5 font-mono text-sm font-semibold text-[#111318] dark:text-[#F3F5F8] tabular-nums">
                {volume.p ? `${volume.p} стр.` : '—'}
              </dd>
            </div>
            <div className="flex flex-col items-center justify-center px-2 text-center">
              <dt className="text-xs text-[#646B7A] dark:text-[#8B93A3]">Переплёт</dt>
              <dd className="mt-0.5 text-sm font-semibold text-[#111318] dark:text-[#F3F5F8]">
                {formatBindingShort(volume.binding)}
              </dd>
            </div>
            <div className="flex min-w-0 flex-col items-center justify-center border-l border-[#ECEEF2] px-2 text-center dark:border-[#232832]">
              <dt className="text-xs text-[#646B7A] dark:text-[#8B93A3]">ISBN</dt>
              <dd className="mt-0.5 flex max-w-full items-center justify-center gap-1 font-mono text-xs font-semibold text-[#111318] dark:text-[#F3F5F8] tabular-nums">
                <span className="truncate">{formatIsbn(volume.isbn)}</span>
                {volume.isbn && (
                  <button
                    type="button"
                    onClick={() => onCopyText(String(volume.isbn), 'ISBN скопирован')}
                    title="Копировать ISBN"
                    aria-label="Копировать ISBN"
                    className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-[#646B7A] active:bg-[#ECEEF2] dark:active:bg-[#222731]"
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </button>
                )}
              </dd>
            </div>
          </dl>

          {/* 4. Annotation */}
          {description && (
            <div className="py-3.5">
              <p
                className={`text-sm leading-relaxed text-[#252A34] dark:text-[#C9CFD9] ${
                  !descExpanded && isLongDesc ? 'line-clamp-4' : ''
                }`}
              >
                {description}
              </p>
              {isLongDesc && (
                <button
                  type="button"
                  onClick={() => setDescExpanded((v) => !v)}
                  className="mt-2 inline-flex h-8 items-center text-[13px] font-semibold text-[#D93829] dark:text-[#F05243]"
                >
                  {descExpanded ? 'Свернуть' : 'Показать полностью'}
                </button>
              )}
            </div>
          )}

          {/* 5. Publisher Row */}
          {volume.pub && (
            <div className="pt-3">
              <button
                type="button"
                onClick={() => onOpenPublisher(volume.pub!)}
                className="flex min-h-[52px] w-full items-center justify-between gap-3 rounded-xl px-1.5 py-1 text-left active:bg-[#F4F6F8] dark:active:bg-[#1B1F27]"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <AvatarImage
                    src={publisherRecord?.photo}
                    name={volume.pub}
                    shape="rounded"
                    className="h-10 w-10 shrink-0"
                  />
                  <div className="min-w-0 leading-tight">
                    <span className="block text-xs text-[#646B7A] dark:text-[#8B93A3]">
                      Издательство
                    </span>
                    <span className="mt-0.5 block truncate text-sm font-semibold text-[#111318] dark:text-[#F3F5F8]">
                      {volume.pub}
                    </span>
                  </div>
                </div>
                <ArrowRight className="h-4 w-4 shrink-0 text-[#646B7A] dark:text-[#8B93A3]" />
              </button>
            </div>
          )}
        </div>

        {/* TABLET & DESKTOP Layout (>= md): 100% untouched original layout */}
        <div className="hidden grid-cols-1 items-start gap-6 md:grid md:grid-cols-[224px_1fr] lg:grid-cols-[240px_1fr] lg:gap-8">
          {/* Left Column: Cover + Primary Actions + Store Links */}
          <div className="flex flex-col gap-3.5">
            {/* Cover */}
            <div className="mx-auto w-[190px] overflow-hidden rounded-[8px] border border-[#E4E7EC] bg-[#F8F9FA] shadow-xs md:w-full dark:border-[#262B35] dark:bg-[#1B1F27]">
              <MangaCover volume={volume} variant="detail" priority />
            </div>

            {/* Tight Action Stack */}
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => onToggleOwned(volume)}
                className={`flex h-10 w-full items-center justify-center gap-2 rounded-lg px-3 text-[13px] font-semibold transition-colors duration-150 whitespace-nowrap ${
                  isOwned
                    ? 'bg-[#15803D] text-white hover:bg-[#166534] dark:bg-[#16A34A] dark:hover:bg-[#15803D]'
                    : 'bg-[#111318] text-white hover:bg-[#2A2F3B] dark:bg-[#F3F5F8] dark:text-[#111318] dark:hover:bg-white'
                }`}
              >
                <Check className="h-4 w-4" strokeWidth={2.5} />
                <span>{isOwned ? 'В коллекции' : 'В коллекцию'}</span>
              </button>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => onToggleRead(volume)}
                  className={`flex h-9 items-center justify-center gap-1.5 rounded-lg border px-2 text-[13px] font-medium transition-colors duration-150 whitespace-nowrap ${
                    isRead
                      ? 'border-[#2563EB]/40 bg-[#2563EB]/10 text-[#1D4ED8] hover:bg-[#2563EB]/15 dark:border-[#60A5FA]/40 dark:bg-[#60A5FA]/15 dark:text-[#93C5FD]'
                      : 'border-[#D8DCE3] bg-white text-[#111318] hover:bg-[#F2F4F7] dark:border-[#2A303C] dark:bg-[#1B1F27] dark:text-[#F3F5F8] dark:hover:bg-[#232832]'
                  }`}
                >
                  <Bookmark className={`h-3.5 w-3.5 shrink-0 ${isRead ? 'fill-current' : ''}`} />
                  <span className="truncate">{isRead ? 'Прочитано' : 'Прочитать'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => onToggleWishlist(volume)}
                  className={`flex h-9 items-center justify-center gap-1.5 rounded-lg border px-2 text-[13px] font-medium transition-colors duration-150 whitespace-nowrap ${
                    isWishlist
                      ? 'border-[#D93829]/40 bg-[#D93829]/10 text-[#D93829] hover:bg-[#D93829]/15 dark:border-[#F05243]/40 dark:bg-[#F05243]/15 dark:text-[#FCA5A5]'
                      : 'border-[#D8DCE3] bg-white text-[#111318] hover:bg-[#F2F4F7] dark:border-[#2A303C] dark:bg-[#1B1F27] dark:text-[#F3F5F8] dark:hover:bg-[#232832]'
                  }`}
                >
                  <Heart className={`h-3.5 w-3.5 shrink-0 ${isWishlist ? 'fill-current' : ''}`} />
                  <span className="truncate">{isWishlist ? 'Желаемое' : 'В желаемое'}</span>
                </button>
              </div>
            </div>

            {/* Compact Store Links */}
            <div className="border-t border-[#ECEEF2] pt-3 text-center dark:border-[#232832]">
              <div className="mb-2 text-xs font-medium text-[#646B7A] dark:text-[#8B93A3]">
                Найти в магазинах
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                <a
                  href={storeLinks.ozon}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="Найти на Ozon"
                  aria-label="Найти на Ozon"
                  className="flex h-9 items-center justify-center rounded-lg border border-[#D8DCE3] bg-white px-1 text-[#005BFF] transition-colors duration-150 hover:border-[#005BFF]/50 hover:bg-[#F4F6F8] dark:border-[#2A303C] dark:bg-[#1B1F27] dark:text-[#4D8BFF] dark:hover:border-[#4D8BFF]/50 dark:hover:bg-[#232832]"
                >
                  <svg
                    viewBox="0 0 80 20"
                    className="h-[12px] w-auto"
                    fill="none"
                    aria-hidden="true"
                  >
                    <circle cx="10" cy="10" r="7.2" stroke="currentColor" strokeWidth="3.6" />
                    <path
                      d="M23.5 3.4H36.5L23.5 16.6H36.5"
                      stroke="currentColor"
                      strokeWidth="3.4"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    <circle cx="49" cy="10" r="7.2" stroke="currentColor" strokeWidth="3.6" />
                    <path
                      d="M62.5 16.8V3.5L74.5 16.5V3.2"
                      stroke="currentColor"
                      strokeWidth="3.4"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </a>

                <a
                  href={storeLinks.wildberries}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="Найти на Wildberries"
                  aria-label="Найти на Wildberries"
                  className="flex h-9 items-center justify-center rounded-lg border border-[#D8DCE3] bg-white px-1 transition-colors duration-150 hover:border-[#B11891]/50 hover:bg-[#F4F6F8] dark:border-[#2A303C] dark:bg-[#1B1F27] dark:hover:border-[#E879F9]/50 dark:hover:bg-[#232832]"
                >
                  <span className="text-[8.5px] leading-none font-bold tracking-[0.015em] text-[#A81690] uppercase select-none whitespace-nowrap dark:text-[#E879F9]">
                    WILDBERRIES
                  </span>
                </a>

                <a
                  href={storeLinks.chitai}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="Найти в Читай-городе"
                  aria-label="Найти в Читай-городе"
                  className="flex h-9 items-center justify-center rounded-lg border border-[#D8DCE3] bg-white px-1 transition-colors duration-150 hover:border-[#199CE0]/60 hover:bg-[#F4F6F8] dark:border-[#2A303C] dark:bg-[#1B1F27] dark:hover:border-[#38BDF8]/50 dark:hover:bg-[#232832]"
                >
                  <span className="flex flex-col items-center text-[9px] leading-[1.02] font-black tracking-[0.04em] text-[#111318] uppercase select-none dark:text-[#F3F5F8]">
                    <span>
                      Ч<span className="text-[#199CE0] dark:text-[#38BDF8]">И</span>ТАЙ
                    </span>
                    <span>ГОРОД</span>
                  </span>
                </a>
              </div>
            </div>
          </div>

          {/* Right Column: Structured Tight Information Stack */}
          <div className="@container flex min-w-0 flex-col divide-y divide-[#ECEEF2] dark:divide-[#232832]">
            {/* 1. Header: Kicker, Title, Genres & Authors */}
            <div className="pb-4">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[13px] font-medium text-[#525866] dark:text-[#949BA8]">
                <span className="font-mono font-semibold text-[#D93829] dark:text-[#F05243] tabular-nums">
                  {formatVolumeBadge(volume)}
                </span>
                {volume.type && (
                  <>
                    <span aria-hidden="true">·</span>
                    <button
                      type="button"
                      onClick={() => onFilterByFacet({ type: volume.type })}
                      className="hover:text-[#111318] hover:underline dark:hover:text-[#F3F5F8]"
                    >
                      {volume.type}
                    </button>
                  </>
                )}
                {volume.ageRating && (
                  <>
                    <span aria-hidden="true">·</span>
                    <button
                      type="button"
                      onClick={() => onFilterByFacet({ ageRating: volume.ageRating })}
                      className="font-mono hover:text-[#111318] hover:underline dark:hover:text-[#F3F5F8] tabular-nums"
                    >
                      {volume.ageRating}
                    </button>
                  </>
                )}
              </div>

              <h1 className="mt-1.5 text-2xl leading-tight font-bold tracking-tight text-[#111318] [text-wrap:balance] sm:text-[28px] dark:text-[#F3F5F8]">
                {volume.t}
              </h1>

              {volume.g && volume.g.length > 0 && (
                <div className="mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[13px] text-[#525866] dark:text-[#949BA8]">
                  {volume.g.map((genre, i) => (
                    <React.Fragment key={genre}>
                      {i > 0 && <span aria-hidden="true">·</span>}
                      <button
                        type="button"
                        onClick={() => onFilterByFacet({ genre })}
                        className="transition-colors hover:text-[#D93829] hover:underline dark:hover:text-[#F05243]"
                      >
                        {genre}
                      </button>
                    </React.Fragment>
                  ))}
                </div>
              )}

              {/* Authors Row (prominent 40px photos) */}
              {canonicalAuthors.length > 0 && (
                <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2">
                  {canonicalAuthors.map((au) => (
                    <button
                      key={au.name}
                      type="button"
                      onClick={() => onOpenAuthor(au.name)}
                      className="group inline-flex items-center gap-2.5 rounded-lg py-0.5 pr-2 pl-0.5 text-left transition-colors hover:bg-[#F2F4F7] dark:hover:bg-[#1E222B]"
                    >
                      <AvatarImage
                        src={au.record?.photo}
                        name={au.name}
                        className="h-[42px] w-[42px]"
                      />
                      <span className="flex flex-col leading-tight">
                        <span className="text-xs text-[#646B7A] dark:text-[#8B93A3]">
                          Автор
                        </span>
                        <span className="mt-0.5 text-sm font-semibold text-[#111318] group-hover:text-[#D93829] dark:text-[#F3F5F8] dark:group-hover:text-[#F05243]">
                          {au.name}
                        </span>
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* 2. Compact Rating & Read Date Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="text-[13px] font-medium text-[#525866] dark:text-[#949BA8]">
                  Оценка
                </span>
                <div
                  role="radiogroup"
                  aria-label="Оценка тома от 1 до 10"
                  onMouseLeave={() => setHoverRating(0)}
                  className="flex flex-wrap items-center"
                >
                  {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((starVal) => {
                    const active = displayRating >= starVal;
                    return (
                      <button
                        key={starVal}
                        type="button"
                        onMouseEnter={() => setHoverRating(starVal)}
                        onClick={() =>
                          onSetRating(volume, savedRating === starVal ? 0 : starVal)
                        }
                        aria-label={`Оценка ${starVal} из 10`}
                        className="flex h-8 w-7 items-center justify-center rounded transition-transform duration-100 hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D93829] sm:h-7 sm:w-6"
                      >
                        <Star
                          className={`h-4 w-4 transition-colors sm:h-3.5 sm:w-3.5 ${
                            active
                              ? 'fill-[#D97706] text-[#D97706] dark:fill-[#FBBF24] dark:text-[#FBBF24]'
                              : 'text-[#CBD0DA] dark:text-[#343B49]'
                          }`}
                        />
                      </button>
                    );
                  })}
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="font-mono text-[13px] font-semibold text-[#111318] dark:text-[#F3F5F8] tabular-nums">
                    {displayRating > 0 ? `${displayRating}/10` : '—'}
                  </span>
                  {savedRating > 0 && (
                    <button
                      type="button"
                      onClick={() => onSetRating(volume, 0)}
                      title="Снять оценку"
                      aria-label="Снять оценку"
                      className="flex h-7 w-7 items-center justify-center rounded-md text-[#646B7A] hover:bg-[#F2F4F7] hover:text-[#111318] sm:h-6 sm:w-6 dark:text-[#8B93A3] dark:hover:bg-[#222731] dark:hover:text-[#F3F5F8]"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {isRead && (
                <div className="flex items-center gap-2">
                  {!dateEditorOpen ? (
                    <button
                      type="button"
                      onClick={() => {
                        setDateValue(toDatetimeLocalValue(entry?.readAt || Date.now()));
                        setDateEditorOpen(true);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[13px] text-[#525866] transition-colors hover:bg-[#F2F4F7] hover:text-[#111318] dark:text-[#949BA8] dark:hover:bg-[#222731] dark:hover:text-[#F3F5F8]"
                    >
                      <Calendar className="h-3.5 w-3.5" />
                      <span>Прочитано</span>
                      <span className="font-mono font-medium text-[#111318] dark:text-[#F3F5F8] tabular-nums">
                        {formatDateRu(entry?.readAt || Date.now())}
                      </span>
                    </button>
                  ) : (
                    <form onSubmit={handleSaveReadDate} className="flex flex-wrap items-center gap-1.5">
                      <input
                        type="datetime-local"
                        max={toDatetimeLocalValue(Date.now())}
                        value={dateValue}
                        onChange={(e) => setDateValue(e.target.value)}
                        className="rounded-md border border-[#D8DCE3] bg-[#F8F9FA] px-2 py-1 font-mono text-[13px] text-[#111318] focus:border-[#D93829] focus:outline-none dark:border-[#2A303C] dark:bg-[#0D0F12] dark:text-[#F3F5F8]"
                      />
                      <button
                        type="submit"
                        className="rounded-md bg-[#111318] px-2.5 py-1 text-[13px] font-semibold text-white dark:bg-[#F3F5F8] dark:text-[#111318]"
                      >
                        Ок
                      </button>
                      <button
                        type="button"
                        onClick={() => setDateEditorOpen(false)}
                        className="px-1.5 py-1 text-[13px] text-[#646B7A] hover:text-[#111318] dark:hover:text-[#F3F5F8]"
                      >
                        Отмена
                      </button>
                    </form>
                  )}
                </div>
              )}
            </div>

            {/* 3. Print Specifications Grid (4 Centered Technical Columns with Vertical Dividers) */}
            <dl className="grid grid-cols-2 items-center gap-y-3 py-3.5 @[480px]:grid-cols-[0.8fr_0.8fr_0.9fr_1.45fr]">
              <div className="flex flex-col items-center justify-center px-2.5 text-center">
                <dt className="text-xs text-[#646B7A] whitespace-nowrap dark:text-[#8B93A3]">
                  Год выпуска
                </dt>
                <dd className="mt-0.5 font-mono text-sm font-semibold text-[#111318] whitespace-nowrap dark:text-[#F3F5F8] tabular-nums">
                  {volume.y || '—'}
                </dd>
              </div>
              <div className="flex flex-col items-center justify-center border-l border-[#ECEEF2] px-2.5 text-center dark:border-[#232832]">
                <dt className="text-xs text-[#646B7A] whitespace-nowrap dark:text-[#8B93A3]">
                  Объём
                </dt>
                <dd className="mt-0.5 font-mono text-sm font-semibold text-[#111318] whitespace-nowrap dark:text-[#F3F5F8] tabular-nums">
                  {volume.p ? `${volume.p} стр.` : '—'}
                </dd>
              </div>
              <div className="flex flex-col items-center justify-center px-2.5 text-center @[480px]:border-l @[480px]:border-[#ECEEF2] dark:@[480px]:border-[#232832]">
                <dt className="text-xs text-[#646B7A] whitespace-nowrap dark:text-[#8B93A3]">
                  Переплёт
                </dt>
                <dd className="mt-0.5 text-sm font-semibold text-[#111318] whitespace-nowrap dark:text-[#F3F5F8]">
                  {formatBindingShort(volume.binding)}
                </dd>
              </div>
              <div className="flex min-w-0 flex-col items-center justify-center border-l border-[#ECEEF2] px-2.5 text-center dark:border-[#232832]">
                <dt className="text-xs text-[#646B7A] whitespace-nowrap dark:text-[#8B93A3]">
                  ISBN
                </dt>
                <dd className="mt-0.5 flex max-w-full items-center justify-center gap-1 font-mono text-sm font-semibold text-[#111318] whitespace-nowrap dark:text-[#F3F5F8] tabular-nums">
                  <span className="truncate">{formatIsbn(volume.isbn)}</span>
                  {volume.isbn && (
                    <button
                      type="button"
                      onClick={() => onCopyText(String(volume.isbn), 'ISBN скопирован')}
                      title="Копировать ISBN"
                      aria-label="Копировать ISBN"
                      className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded text-[#646B7A] transition-colors hover:bg-[#ECEEF2] hover:text-[#111318] dark:hover:bg-[#222731] dark:hover:text-[#F3F5F8]"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                  )}
                </dd>
              </div>
            </dl>

            {/* 4. Compact Annotation */}
            {description && (
              <div className="py-3.5">
                <p
                  className={`max-w-3xl text-sm leading-relaxed text-[#252A34] dark:text-[#C9CFD9] ${
                    !descExpanded && isLongDesc ? 'line-clamp-4' : ''
                  }`}
                >
                  {description}
                </p>
                {isLongDesc && (
                  <button
                    type="button"
                    onClick={() => setDescExpanded((v) => !v)}
                    className="mt-1.5 text-[13px] font-semibold text-[#D93829] hover:underline dark:text-[#F05243]"
                  >
                    {descExpanded ? 'Свернуть' : 'Показать полностью'}
                  </button>
                )}
              </div>
            )}

            {/* 5. Publisher Colophon Footer */}
            {volume.pub && (
              <div className="pt-3.5">
                <button
                  type="button"
                  onClick={() => onOpenPublisher(volume.pub!)}
                  className="group flex w-full items-center justify-between gap-4 rounded-xl px-2 py-1.5 text-left transition-colors hover:bg-[#F4F6F8] dark:hover:bg-[#1B1F27]"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <AvatarImage
                      src={publisherRecord?.photo}
                      name={volume.pub}
                      shape="rounded"
                      className="h-[42px] w-[42px]"
                    />
                    <div className="min-w-0 leading-tight">
                      <span className="block text-xs text-[#646B7A] dark:text-[#8B93A3]">
                        Издательство
                      </span>
                      <span className="mt-0.5 block truncate text-sm font-semibold text-[#111318] transition-colors group-hover:text-[#D93829] dark:text-[#F3F5F8] dark:group-hover:text-[#F05243]">
                        {volume.pub}
                      </span>
                    </div>
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-1.5 text-[13px] font-medium text-[#525866] transition-colors group-hover:text-[#D93829] whitespace-nowrap dark:text-[#949BA8] dark:group-hover:text-[#F05243]">
                    <span className="hidden sm:inline font-mono tabular-nums">
                      {publisherVolumeCount}{' '}
                      {pluralRu(publisherVolumeCount, 'издание', 'издания', 'изданий')}
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                  </span>
                </button>
              </div>
            )}
          </div>
        </div>
      </article>

      {/* Compact Series Volumes Strip */}
      {seriesVolumes.length > 1 && (
        <section key={`series-${volume.id}`} className="w-full min-w-0 space-y-3">
          <div className="flex items-center justify-between gap-4 border-b border-[#E4E7EC] pb-2 dark:border-[#232832]">
            <div className="flex items-baseline gap-2">
              <h2 className="text-base font-bold tracking-tight text-[#111318] dark:text-[#F3F5F8]">
                Тома серии
              </h2>
              <span className="font-mono text-[13px] text-[#646B7A] dark:text-[#8B93A3] tabular-nums">
                {seriesVolumes.length}{' '}
                {pluralRu(seriesVolumes.length, 'том', 'тома', 'томов')}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onOpenSeries(seriesName)}
                className="mr-1.5 text-[13px] font-semibold text-[#D93829] hover:underline whitespace-nowrap shrink-0 dark:text-[#F05243]"
              >
                Страница серии
              </button>
              <button
                type="button"
                disabled={!seriesBounds.left}
                onClick={() => scrollStrip(seriesStripRef, -1)}
                aria-label="Прокрутить влево"
                className="hidden h-7 w-7 items-center justify-center rounded-md border border-[#D8DCE3] bg-white text-[#525866] transition-colors hover:text-[#111318] disabled:cursor-not-allowed disabled:opacity-35 sm:inline-flex dark:border-[#2A303C] dark:bg-[#15181E] dark:text-[#949BA8] dark:hover:text-[#F3F5F8]"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                disabled={!seriesBounds.right}
                onClick={() => scrollStrip(seriesStripRef, 1)}
                aria-label="Прокрутить вправо"
                className="hidden h-7 w-7 items-center justify-center rounded-md border border-[#D8DCE3] bg-white text-[#525866] transition-colors hover:text-[#111318] disabled:cursor-not-allowed disabled:opacity-35 sm:inline-flex dark:border-[#2A303C] dark:bg-[#15181E] dark:text-[#949BA8] dark:hover:text-[#F3F5F8]"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div
            ref={seriesStripRef}
            onScroll={() => updateStripBounds(seriesStripRef.current, setSeriesBounds)}
            className="no-scrollbar flex w-full items-start justify-start gap-3 overflow-x-auto pt-2 pb-1.5"
          >
            {seriesVolumes.map((sv) => {
              const isCurrent = sv.id === volume.id;
              const svEntry = collection[sv.id];
              return (
                <button
                  key={sv.id}
                  type="button"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onOpenVolume(sv);
                  }}
                  className={`group block w-[108px] shrink-0 cursor-pointer text-center sm:w-[118px] ${
                    isCurrent
                      ? ''
                      : 'transition-transform duration-200 ease-out hover:-translate-y-1'
                  }`}
                >
                  <div
                    className={`relative overflow-hidden rounded-[8px] ${
                      isCurrent
                        ? 'border-2 border-[#D93829] dark:border-[#F05243]'
                        : 'border border-[#E4E7EC] dark:border-[#232832]'
                    }`}
                  >
                    <MangaCover volume={sv} variant="strip" />
                    {(svEntry?.owned || svEntry?.read || svEntry?.wishlist) && (
                      <div className="pointer-events-none absolute bottom-1 left-1 flex items-center gap-1">
                        {svEntry.owned && (
                          <span
                            className="flex h-4.5 w-4.5 items-center justify-center rounded bg-[#15803D] text-white shadow-sm"
                            title="В коллекции"
                          >
                            <Check className="h-3 w-3" strokeWidth={2.8} />
                          </span>
                        )}
                        {svEntry.read && (
                          <span
                            className="flex h-4.5 w-4.5 items-center justify-center rounded bg-[#2563EB] text-white shadow-sm"
                            title="Прочитано"
                          >
                            <Bookmark className="h-2.5 w-2.5 fill-current" />
                          </span>
                        )}
                        {svEntry.wishlist && (
                          <span
                            className="flex h-4.5 w-4.5 items-center justify-center rounded bg-[#D93829] text-white shadow-sm"
                            title="В желаемом"
                          >
                            <Heart className="h-2.5 w-2.5 fill-current" />
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                  <div className="mt-1.5 px-0.5 text-center">
                    <span
                      className={`block truncate font-mono text-xs font-semibold transition-colors tabular-nums ${
                        isCurrent
                          ? 'text-[#D93829] dark:text-[#F05243]'
                          : 'text-[#111318] group-hover:text-[#D93829] dark:text-[#E5E8EE] dark:group-hover:text-[#F05243]'
                      }`}
                    >
                      {formatVolumeBadge(sv)}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Compact Similar Series & Oneshots Strip */}
      {similarItems.length > 0 && (
        <section key={`similar-${volume.id}`} className="w-full min-w-0 space-y-1.5">
          <div className="flex items-center justify-between gap-4 border-b border-[#E4E7EC] pb-2 dark:border-[#232832]">
            <h2 className="text-base font-bold tracking-tight text-[#111318] dark:text-[#F3F5F8]">
              Похожие издания
            </h2>
            <div className="hidden items-center gap-1.5 sm:flex">
              <button
                type="button"
                disabled={!similarBounds.left}
                onClick={() => scrollStrip(similarStripRef, -1)}
                aria-label="Прокрутить влево"
                className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[#D8DCE3] bg-white text-[#525866] transition-colors hover:text-[#111318] disabled:cursor-not-allowed disabled:opacity-35 dark:border-[#2A303C] dark:bg-[#15181E] dark:text-[#949BA8] dark:hover:text-[#F3F5F8]"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                disabled={!similarBounds.right}
                onClick={() => scrollStrip(similarStripRef, 1)}
                aria-label="Прокрутить вправо"
                className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[#D8DCE3] bg-white text-[#525866] transition-colors hover:text-[#111318] disabled:cursor-not-allowed disabled:opacity-35 dark:border-[#2A303C] dark:bg-[#15181E] dark:text-[#949BA8] dark:hover:text-[#F3F5F8]"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div
            ref={similarStripRef}
            onScroll={() => updateStripBounds(similarStripRef.current, setSimilarBounds)}
            className="no-scrollbar flex w-full items-start justify-start gap-3 overflow-x-auto pt-3.5 pb-1.5"
          >
            {similarItems.map((item) => {
              if (item.kind === 'series') {
                const s = item.series;
                const allOwned = isSeriesFullyCollected(s);
                const allRead = s.totalCount > 0 && s.readCount === s.totalCount;
                const allWishlist = s.totalCount > 0 && s.wishlistCount === s.totalCount;
                const seriesYearLabel =
                  s.yearMin && s.yearMax
                    ? s.yearMin === s.yearMax
                      ? String(s.yearMin)
                      : `${s.yearMin}–${s.yearMax}`
                    : '';

                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onOpenSeries(s.name);
                    }}
                    className="group block w-[116px] shrink-0 cursor-pointer text-center transition-transform duration-200 ease-out hover:-translate-y-1 sm:w-[128px]"
                  >
                    <SeriesCoverStack
                      leadVolume={s.leadVolume}
                      volumes={s.volumes}
                      size="strip"
                      interactive
                      highlighted={allOwned}
                    >
                      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-black/80 via-black/35 to-transparent" />
                      <div className="pointer-events-none absolute inset-x-1.5 bottom-1.5 flex items-end justify-between gap-1 text-white">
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
                          title={s.status || undefined}
                        >
                          {s.status && (
                            <span
                              aria-hidden="true"
                              className={`h-1.5 w-1.5 shrink-0 rounded-full ${getSeriesStatusDotClass(s.status)}`}
                            />
                          )}
                          <span>
                            {s.totalCount} {pluralRu(s.totalCount, 'том', 'тома', 'томов')}
                          </span>
                        </span>
                      </div>
                    </SeriesCoverStack>
                    <p
                      title={s.name}
                      className="mt-1.5 truncate px-0.5 text-center text-[13px] leading-snug font-semibold text-[#111318] transition-colors group-hover:text-[#D93829] dark:text-[#F3F5F8] dark:group-hover:text-[#F05243]"
                    >
                      {s.name}
                    </p>
                    <span className="block truncate px-0.5 text-center font-mono text-xs text-[#646B7A] dark:text-[#8B93A3] tabular-nums">
                      Серия{seriesYearLabel ? ` · ${seriesYearLabel}` : ''}
                    </span>
                  </button>
                );
              }

              const sim = item.volume;
              const simEntry = collection[sim.id];
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onOpenVolume(sim);
                  }}
                  className="group block w-[116px] shrink-0 cursor-pointer text-center transition-transform duration-200 ease-out hover:-translate-y-1 sm:w-[128px]"
                >
                  <div className="@container w-full">
                    <div className="pt-[clamp(4px,5.2cqw,12px)]">
                      <div className="relative overflow-hidden rounded-[clamp(4px,4.6cqw,9px)] border border-[#E4E7EC] dark:border-[#232832]">
                        <MangaCover volume={sim} variant="strip" />
                        {(simEntry?.owned || simEntry?.read || simEntry?.wishlist) && (
                          <>
                            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-black/75 via-black/30 to-transparent" />
                            <div className="pointer-events-none absolute bottom-1.5 left-1.5 flex items-center gap-1">
                              {simEntry.owned && (
                                <span
                                  className="flex h-4.5 w-4.5 items-center justify-center rounded bg-[#15803D] text-white shadow-sm"
                                  title="В коллекции"
                                >
                                  <Check className="h-3 w-3" strokeWidth={2.8} />
                                </span>
                              )}
                              {simEntry.read && (
                                <span
                                  className="flex h-4.5 w-4.5 items-center justify-center rounded bg-[#2563EB] text-white shadow-sm"
                                  title="Прочитано"
                                >
                                  <Bookmark className="h-2.5 w-2.5 fill-current" />
                                </span>
                              )}
                              {simEntry.wishlist && (
                                <span
                                  className="flex h-4.5 w-4.5 items-center justify-center rounded bg-[#D93829] text-white shadow-sm"
                                  title="В желаемом"
                                >
                                  <Heart className="h-2.5 w-2.5 fill-current" />
                                </span>
                              )}
                            </div>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                  <p
                    title={sim.t}
                    className="mt-1.5 truncate px-0.5 text-center text-[13px] leading-snug font-semibold text-[#111318] transition-colors group-hover:text-[#D93829] dark:text-[#F3F5F8] dark:group-hover:text-[#F05243]"
                  >
                    {sim.t}
                  </p>
                  <span className="block truncate px-0.5 text-center font-mono text-xs text-[#646B7A] dark:text-[#8B93A3] tabular-nums">
                    Ваншот
                    {Number(sim.y) >= 1950 && Number(sim.y) <= 2100 ? ` · ${sim.y}` : ''}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Volume / Oneshot Comments (On-Demand unless Series Thread Already Cached) */}
      <CommentsSection
        mode="volume"
        threadId={buildVolumeCommentThreadId(volume)}
        seriesVolumes={seriesVolumes}
        currentVolume={volume}
        isOneshot={isOneshot}
        authUser={authUser}
        isCloudVerified={isCloudVerified}
        profile={profile}
        onRequireAuth={onRequireAuth}
        onOpenVolume={onOpenVolume}
        pushToast={pushToast}
      />
    </div>
  );
};
