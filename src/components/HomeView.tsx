import React, { useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  ArrowRight,
  Bookmark,
  BookMarked,
  BookOpen,
  Building2,
  Check,
  Heart,
  Layers,
  Users,
} from 'lucide-react';
import type {
  CatalogMode,
  CollectionEntry,
  MangaVolume,
  NavTab,
  SeriesGroup,
  ShelfTab,
} from '../types';
import {
  cleanDescription,
  formatBindingShort,
  formatIsbn,
  formatVolumeBadge,
  isOneshotVolume,
} from '../utils/manga';
import { MangaCover } from './CoverImage';
import { RecentCommentsSection } from './RecentCommentsSection';
import { TelegramNewsSection } from './TelegramNewsSection';
import { VolumeCard } from './VolumeCard';

function getLocalDayKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

interface HomeViewProps {
  volumes: MangaVolume[];
  seriesGroups: SeriesGroup[];
  totalAuthors: number;
  totalPublishers: number;
  collection: Record<string, CollectionEntry>;
  authUser: User | null;
  isCloudVerified: boolean;
  onRequireAuth: () => void;
  onNavigateTab: (tab: NavTab) => void;
  onOpenCatalogMode: (mode: CatalogMode) => void;
  onNavigateShelf: (tab: ShelfTab) => void;
  onOpenVolume: (vol: MangaVolume) => void;
  onOpenSeries: (seriesName: string) => void;
  onToggleOwned: (vol: MangaVolume) => void;
  onToggleRead: (vol: MangaVolume) => void;
  onToggleWishlist: (vol: MangaVolume) => void;
  onContextMenu: (e: React.MouseEvent, vol: MangaVolume) => void;
}

export const HomeView: React.FC<HomeViewProps> = ({
  volumes,
  seriesGroups,
  totalAuthors,
  totalPublishers,
  collection,
  authUser,
  isCloudVerified,
  onRequireAuth,
  onNavigateTab,
  onOpenCatalogMode,
  onNavigateShelf,
  onOpenVolume,
  onOpenSeries,
  onToggleOwned,
  onToggleRead,
  onToggleWishlist,
  onContextMenu,
}) => {
  const [dayKey, setDayKey] = useState<string>(() => getLocalDayKey());

  // Automatically rotate at local midnight if the tab stays open
  useEffect(() => {
    const id = window.setInterval(() => {
      const next = getLocalDayKey();
      setDayKey((cur) => (cur === next ? cur : next));
    }, 60_000);
    return () => window.clearInterval(id);
  }, []);

  // Deterministic random volume that changes once per calendar day
  const dailyVolume = useMemo(() => {
    if (volumes.length === 0) return null;
    const withCoverAndDesc = volumes.filter((v) => Boolean(v.c) && Boolean(v.desc));
    const pool = withCoverAndDesc.length > 0 ? withCoverAndDesc : volumes;

    let best = pool[0];
    let bestScore = hashString(`${dayKey}|${best.id}`);
    for (let i = 1; i < pool.length; i++) {
      const score = hashString(`${dayKey}|${pool[i].id}`);
      if (score < bestScore) {
        bestScore = score;
        best = pool[i];
      }
    }
    return best;
  }, [volumes, dayKey]);

  // Latest catalog additions: iterate from the end of the append-only catalog, one latest volume per series
  const latestVolumes = useMemo(() => {
    const seenSeries = new Set<string>();
    const picked: MangaVolume[] = [];
    for (let i = volumes.length - 1; i >= 0; i--) {
      const v = volumes[i];
      const key = isOneshotVolume(v)
        ? `oneshot:${v.id}`
        : `series:${(v.series || v.t).trim().toLowerCase()}`;
      if (seenSeries.has(key)) continue;
      seenSeries.add(key);
      picked.push(v);
      if (picked.length >= 14) break;
    }
    return picked;
  }, [volumes]);

  // Smart shelf: next missing volumes from started series (sorted by recency & completion %), or daily curated starters
  const nextToCollect = useMemo(() => {
    const incompleteStarted = seriesGroups
      .filter((s) => s.ownedCount > 0 && s.ownedCount < s.totalCount)
      .map((s) => {
        let lastOwnedAt = 0;
        for (const v of s.volumes) {
          const entry = collection[v.id];
          if (entry?.owned) {
            const ts = entry.ownedAt || entry.updatedAt || 0;
            if (ts > lastOwnedAt) lastOwnedAt = ts;
          }
        }
        return {
          series: s,
          lastOwnedAt,
          completionRatio: s.ownedCount / s.totalCount,
          firstMissing: s.volumes.find((v) => !collection[v.id]?.owned) || null,
        };
      })
      .filter((x): x is typeof x & { firstMissing: MangaVolume } => x.firstMissing !== null)
      .sort(
        (a, b) =>
          b.completionRatio - a.completionRatio ||
          b.lastOwnedAt - a.lastOwnedAt ||
          a.series.name.localeCompare(b.series.name, 'ru')
      );

    if (incompleteStarted.length > 0) {
      return {
        hasStarted: true,
        title: 'Продолжить собирать',
        subtitle: '',
        items: incompleteStarted.slice(0, 7).map((x) => x.firstMissing),
      };
    }

    const starterPool = seriesGroups.filter(
      (s) => s.totalCount >= 4 && Boolean(s.leadVolume.c)
    );
    const pool = starterPool.length >= 7 ? starterPool : seriesGroups.filter((s) => s.totalCount >= 4);
    const starters = [...pool]
      .sort(
        (a, b) =>
          hashString(`starter|${dayKey}|${a.key}`) - hashString(`starter|${dayKey}|${b.key}`)
      )
      .slice(0, 7)
      .map((s) => s.leadVolume);

    return {
      hasStarted: false,
      title: 'С чего начать полку',
      subtitle: 'Первые тома популярных печатных серий каталога',
      items: starters,
    };
  }, [seriesGroups, collection, dayKey]);

  const oneshotCount = useMemo(
    () => volumes.filter((v) => isOneshotVolume(v)).length,
    [volumes]
  );

  const dailyEntry = dailyVolume ? collection[dailyVolume.id] : undefined;
  const dailyOwned = dailyEntry?.owned === true;
  const dailyRead = dailyEntry?.read === true;
  const dailyWishlist = dailyEntry?.wishlist === true;

  return (
    <div className="space-y-8 pb-12 lg:space-y-12">
      {/* Section 1: Daily Random Volume Spotlight + Catalog Stats */}
      {dailyVolume && (
        <section className="space-y-3.5 lg:space-y-4">
          <div className="overflow-hidden rounded-2xl border border-[#E4E7EC] bg-white dark:border-[#232832] dark:bg-[#15181E]">
            {/* MOBILE Spotlight (< lg only): compact cover-left editorial card */}
            <div className="p-4 sm:p-5 lg:hidden">
              <div className="flex items-start gap-3.5 sm:gap-4">
                <button
                  type="button"
                  onClick={() => onOpenVolume(dailyVolume)}
                  onContextMenu={(e) => onContextMenu(e, dailyVolume)}
                  className="relative w-[100px] shrink-0 overflow-hidden rounded-[8px] border border-[#D8DCE3] shadow-xs sm:w-[120px] dark:border-[#2A303C]"
                >
                  <MangaCover volume={dailyVolume} priority variant="detail" />
                  {(dailyOwned || dailyRead || dailyWishlist) && (
                    <>
                      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-black/75 via-black/30 to-transparent" />
                      <div className="pointer-events-none absolute bottom-1.5 left-1.5 flex items-center gap-1">
                        {dailyOwned && (
                          <span className="inline-flex h-4.5 w-4.5 items-center justify-center rounded bg-[#15803D] text-white shadow-sm">
                            <Check className="h-2.5 w-2.5" strokeWidth={2.8} />
                          </span>
                        )}
                        {dailyRead && (
                          <span className="inline-flex h-4.5 w-4.5 items-center justify-center rounded bg-[#2563EB] text-white shadow-sm">
                            <Bookmark className="h-2.5 w-2.5 fill-current" />
                          </span>
                        )}
                        {dailyWishlist && (
                          <span className="inline-flex h-4.5 w-4.5 items-center justify-center rounded bg-[#D93829] text-white shadow-sm">
                            <Heart className="h-2.5 w-2.5 fill-current" />
                          </span>
                        )}
                      </div>
                    </>
                  )}
                </button>

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs font-medium text-[#525866] dark:text-[#949BA8]">
                    <span className="font-semibold text-[#D93829] dark:text-[#F05243]">
                      Случайный том
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {formatVolumeBadge(dailyVolume)}
                    </span>
                    {dailyVolume.ageRating && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">{dailyVolume.ageRating}</span>
                      </>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => onOpenVolume(dailyVolume)}
                    className="mt-1 block text-left"
                  >
                    <h1 className="line-clamp-2 text-lg leading-snug font-bold tracking-tight text-[#111318] sm:text-xl dark:text-[#F3F5F8]">
                      {dailyVolume.t}
                    </h1>
                  </button>

                  <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#646B7A] dark:text-[#8B93A3]">
                    {dailyVolume.pub && <span className="truncate">{dailyVolume.pub}</span>}
                    {dailyVolume.y && (
                      <>
                        {dailyVolume.pub && <span aria-hidden="true">·</span>}
                        <span className="font-mono tabular-nums">{dailyVolume.y}</span>
                      </>
                    )}
                    {dailyVolume.p && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">{dailyVolume.p} стр.</span>
                      </>
                    )}
                  </div>

                  <p className="mt-2 line-clamp-3 text-[13px] leading-relaxed text-[#525866] dark:text-[#949BA8]">
                    {cleanDescription(dailyVolume.desc) ||
                      'Печатное издание из каталога с полными характеристиками, ISBN и информацией об авторе и издательстве.'}
                  </p>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-[1fr_auto] gap-2">
                <button
                  type="button"
                  onClick={() => onOpenVolume(dailyVolume)}
                  className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-[#D93829] px-4 text-[13px] font-semibold text-white transition-colors active:bg-[#BD2B1D] whitespace-nowrap dark:bg-[#E54537]"
                >
                  <span>{isOneshotVolume(dailyVolume) ? 'Открыть издание' : 'Открыть том'}</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onToggleOwned(dailyVolume)}
                  className={`inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border px-3.5 text-[13px] font-semibold transition-colors whitespace-nowrap ${
                    dailyOwned
                      ? 'border-[#15803D]/40 bg-[#15803D]/10 text-[#15803D] dark:border-[#22C55E]/40 dark:bg-[#22C55E]/12 dark:text-[#4ADE80]'
                      : 'border-[#D8DCE3] bg-white text-[#111318] active:bg-[#F2F4F7] dark:border-[#2A303C] dark:bg-[#1B1F27] dark:text-[#F3F5F8]'
                  }`}
                >
                  <Check className="h-4 w-4" />
                  <span>{dailyOwned ? 'В полке' : 'В полку'}</span>
                </button>
              </div>
            </div>

            {/* DESKTOP Spotlight (>= lg): 100% preserved original split layout */}
            <div className="hidden grid-cols-1 items-stretch lg:grid lg:grid-cols-12">
              {/* Left editorial column */}
              <div className="flex flex-col justify-between p-6 sm:p-8 lg:col-span-7 lg:p-10">
                <div>
                  <div className="flex flex-wrap items-center gap-2 text-[13px] font-medium text-[#525866] dark:text-[#949BA8]">
                    <span className="font-semibold text-[#D93829] dark:text-[#F05243]">
                      Случайный том
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {formatVolumeBadge(dailyVolume)}
                    </span>
                    {(dailyVolume.pub || dailyVolume.type) && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{dailyVolume.pub || dailyVolume.type}</span>
                      </>
                    )}
                    {dailyVolume.ageRating && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">{dailyVolume.ageRating}</span>
                      </>
                    )}
                  </div>

                  <h1 className="mt-3 max-w-xl text-3xl font-bold tracking-tight text-[#111318] [text-wrap:balance] sm:text-4xl dark:text-[#F3F5F8]">
                    {dailyVolume.t}
                  </h1>

                  <p className="mt-3 max-w-xl line-clamp-5 text-[15px] leading-relaxed text-[#525866] dark:text-[#949BA8]">
                    {cleanDescription(dailyVolume.desc) ||
                      'Печатное издание из каталога с полными характеристиками, ISBN и информацией об авторе и издательстве.'}
                  </p>

                  {/* Spec metadata in JetBrains Mono */}
                  <div className="mt-[19px] flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-[#ECEEF2] pt-4 text-[13px] text-[#525866] dark:border-[#232832] dark:text-[#949BA8]">
                    {dailyVolume.y && (
                      <div>
                        <span className="text-[#646B7A] dark:text-[#8B93A3]">Год: </span>
                        <span className="font-mono font-semibold text-[#111318] dark:text-[#F3F5F8] tabular-nums">
                          {dailyVolume.y}
                        </span>
                      </div>
                    )}
                    {dailyVolume.p && (
                      <div>
                        <span className="text-[#646B7A] dark:text-[#8B93A3]">Объём: </span>
                        <span className="font-mono font-semibold text-[#111318] dark:text-[#F3F5F8] tabular-nums">
                          {dailyVolume.p} стр.
                        </span>
                      </div>
                    )}
                    {dailyVolume.binding && (
                      <div>
                        <span className="text-[#646B7A] dark:text-[#8B93A3]">Переплёт: </span>
                        <span className="font-semibold text-[#111318] dark:text-[#F3F5F8]">
                          {formatBindingShort(dailyVolume.binding)}
                        </span>
                      </div>
                    )}
                    {dailyVolume.isbn && (
                      <div className="hidden sm:block">
                        <span className="text-[#646B7A] dark:text-[#8B93A3]">ISBN: </span>
                        <span className="font-mono text-[#111318] dark:text-[#E5E8EE] tabular-nums">
                          {formatIsbn(dailyVolume.isbn)}
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                <div className="mt-6 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => onOpenVolume(dailyVolume)}
                    className="inline-flex items-center gap-2 rounded-lg bg-[#D93829] px-5 py-2.5 text-sm font-semibold text-white transition-colors duration-150 hover:bg-[#BD2B1D] whitespace-nowrap shrink-0 dark:bg-[#E54537] dark:hover:bg-[#CF3527]"
                  >
                    <span>{isOneshotVolume(dailyVolume) ? 'Открыть издание' : 'Открыть том'}</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleOwned(dailyVolume)}
                    className={`inline-flex items-center gap-2 rounded-lg border px-4 py-2.5 text-sm font-medium transition-colors duration-150 whitespace-nowrap shrink-0 ${
                      dailyOwned
                        ? 'border-[#15803D]/40 bg-[#15803D]/10 text-[#15803D] dark:border-[#22C55E]/40 dark:bg-[#22C55E]/12 dark:text-[#4ADE80]'
                        : 'border-[#D8DCE3] bg-white text-[#111318] hover:bg-[#F2F4F7] dark:border-[#2A303C] dark:bg-[#1B1F27] dark:text-[#F3F5F8] dark:hover:bg-[#232832]'
                    }`}
                  >
                    <Check className="h-4 w-4" />
                    <span>{dailyOwned ? 'В коллекции' : 'Добавить в коллекцию'}</span>
                  </button>
                </div>
              </div>

              {/* Right single-volume showcase */}
              <div className="flex items-center justify-center border-t border-[#E4E7EC] bg-[#F3F5F8] p-6 sm:p-8 lg:col-span-5 lg:border-t-0 lg:border-l dark:border-[#232832] dark:bg-[#101318]">
                <button
                  type="button"
                  onClick={() => onOpenVolume(dailyVolume)}
                  onContextMenu={(e) => onContextMenu(e, dailyVolume)}
                  className="group w-44 text-center transition-transform duration-200 ease-out hover:-translate-y-1 sm:w-52 lg:w-[216px]"
                >
                  <div className="relative overflow-hidden rounded-[8px] border border-[#D8DCE3] shadow-sm dark:border-[#2A303C]">
                    <MangaCover volume={dailyVolume} priority variant="detail" />
                    {(dailyOwned || dailyRead || dailyWishlist) && (
                      <>
                        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-black/75 via-black/30 to-transparent" />
                        <div className="pointer-events-none absolute bottom-2 left-2 flex items-center gap-1.5">
                          {dailyOwned && (
                            <span
                              className="inline-flex h-5 w-5 items-center justify-center rounded bg-[#15803D] text-white shadow-sm"
                              title="В коллекции"
                            >
                              <Check className="h-3 w-3" strokeWidth={2.8} />
                            </span>
                          )}
                          {dailyRead && (
                            <span
                              className="inline-flex h-5 w-5 items-center justify-center rounded bg-[#2563EB] text-white shadow-sm"
                              title="Прочитано"
                            >
                              <Bookmark className="h-3 w-3 fill-current" />
                            </span>
                          )}
                          {dailyWishlist && (
                            <span
                              className="inline-flex h-5 w-5 items-center justify-center rounded bg-[#D93829] text-white shadow-sm"
                              title="В желаемом"
                            >
                              <Heart className="h-3 w-3 fill-current" />
                            </span>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                  <p className="mt-2 text-center font-mono text-[13px] font-medium text-[#525866] transition-colors duration-200 ease-out group-hover:text-[#D93829] dark:text-[#949BA8] dark:group-hover:text-[#F05243] tabular-nums">
                    {formatVolumeBadge(dailyVolume)}
                  </p>
                </button>
              </div>
            </div>
          </div>

          {/* Unified Catalog Statistics Panel directly below the hero split */}
          <div className="overflow-hidden rounded-2xl border border-[#E4E7EC] bg-white dark:border-[#232832] dark:bg-[#15181E]">
            <div className="flex items-center justify-between border-b border-[#ECEEF2] px-4 py-3 lg:px-5 lg:py-3.5 dark:border-[#232832]">
              <h2 className="text-sm font-bold tracking-tight text-[#111318] lg:text-[15px] dark:text-[#F3F5F8]">
                Статистика каталога
              </h2>
            </div>

            <div className="grid grid-cols-2 gap-px bg-[#ECEEF2] lg:grid-cols-5 dark:bg-[#232832]">
              <button
                type="button"
                onClick={() => onOpenCatalogMode('volumes')}
                className="group flex flex-col justify-between bg-white p-3.5 text-left transition-colors duration-150 hover:bg-[#F8F9FA] sm:p-5 dark:bg-[#15181E] dark:hover:bg-[#1A1E26]"
              >
                <div className="flex items-center justify-between text-[13px] font-medium text-[#525866] dark:text-[#949BA8]">
                  <span>Тома</span>
                  <BookOpen className="h-4 w-4 text-[#D93829] dark:text-[#F05243]" />
                </div>
                <div className="mt-1.5 sm:mt-2">
                  <span className="font-mono text-xl font-semibold text-[#111318] sm:text-2xl dark:text-[#F3F5F8] tabular-nums">
                    {volumes.length}
                  </span>
                </div>
              </button>

              <button
                type="button"
                onClick={() => onOpenCatalogMode('series')}
                className="group flex flex-col justify-between bg-white p-3.5 text-left transition-colors duration-150 hover:bg-[#F8F9FA] sm:p-5 dark:bg-[#15181E] dark:hover:bg-[#1A1E26]"
              >
                <div className="flex items-center justify-between text-[13px] font-medium text-[#525866] dark:text-[#949BA8]">
                  <span>Серии</span>
                  <Layers className="h-4 w-4 text-[#2563EB] dark:text-[#60A5FA]" />
                </div>
                <div className="mt-1.5 sm:mt-2">
                  <span className="font-mono text-xl font-semibold text-[#111318] sm:text-2xl dark:text-[#F3F5F8] tabular-nums">
                    {seriesGroups.length}
                  </span>
                </div>
              </button>

              <button
                type="button"
                onClick={() => onOpenCatalogMode('oneshots')}
                className="group flex flex-col justify-between bg-white p-3.5 text-left transition-colors duration-150 hover:bg-[#F8F9FA] sm:p-5 dark:bg-[#15181E] dark:hover:bg-[#1A1E26]"
              >
                <div className="flex items-center justify-between text-[13px] font-medium text-[#525866] dark:text-[#949BA8]">
                  <span>Ваншоты</span>
                  <BookMarked className="h-4 w-4 text-[#15803D] dark:text-[#4ADE80]" />
                </div>
                <div className="mt-1.5 sm:mt-2">
                  <span className="font-mono text-xl font-semibold text-[#111318] sm:text-2xl dark:text-[#F3F5F8] tabular-nums">
                    {oneshotCount}
                  </span>
                </div>
              </button>

              <button
                type="button"
                onClick={() => onNavigateTab('authors')}
                className="group flex flex-col justify-between bg-white p-3.5 text-left transition-colors duration-150 hover:bg-[#F8F9FA] sm:p-5 dark:bg-[#15181E] dark:hover:bg-[#1A1E26]"
              >
                <div className="flex items-center justify-between text-[13px] font-medium text-[#525866] dark:text-[#949BA8]">
                  <span>Авторы</span>
                  <Users className="h-4 w-4 text-[#D97706] dark:text-[#FBBF24]" />
                </div>
                <div className="mt-1.5 sm:mt-2">
                  <span className="font-mono text-xl font-semibold text-[#111318] sm:text-2xl dark:text-[#F3F5F8] tabular-nums">
                    {totalAuthors}
                  </span>
                </div>
              </button>

              <button
                type="button"
                onClick={() => onNavigateTab('publishers')}
                className="group col-span-2 flex flex-row items-center justify-between bg-white p-3.5 text-left transition-colors duration-150 hover:bg-[#F8F9FA] sm:p-5 lg:col-span-1 lg:flex-col lg:items-stretch dark:bg-[#15181E] dark:hover:bg-[#1A1E26]"
              >
                <div className="flex items-center gap-2 text-[13px] font-medium text-[#525866] lg:justify-between dark:text-[#949BA8]">
                  <span>Издательства</span>
                  <Building2 className="h-4 w-4 text-[#7C3AED] dark:text-[#A78BFA]" />
                </div>
                <div className="lg:mt-2">
                  <span className="font-mono text-xl font-semibold text-[#111318] sm:text-2xl dark:text-[#F3F5F8] tabular-nums">
                    {totalPublishers}
                  </span>
                </div>
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Section 2: Telegram News Feed (@ghostshelter) */}
      <TelegramNewsSection />

      {/* Section 3: Latest Catalog Releases */}
      <section>
        <div className="mb-4 flex items-center justify-between gap-4 border-b border-[#E4E7EC] pb-2.5 lg:mb-5 lg:pb-3 dark:border-[#232832]">
          <h2 className="text-lg font-bold tracking-tight text-[#111318] lg:text-xl dark:text-[#F3F5F8]">
            Новинки каталога
          </h2>
          <button
            type="button"
            onClick={() => onNavigateTab('catalog')}
            className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#D93829] transition-colors hover:text-[#BD2B1D] whitespace-nowrap shrink-0 dark:text-[#F05243] dark:hover:text-[#FF796D]"
          >
            <span>Весь каталог</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-3 gap-x-3 gap-y-5 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-7">
          {latestVolumes.map((vol) => (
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
      </section>

      {/* Section 4: Next volumes to collect */}
      {nextToCollect.items.length > 0 && (
        <section>
          <div className="mb-4 flex items-center justify-between gap-4 border-b border-[#E4E7EC] pb-2.5 lg:mb-5 lg:pb-3 dark:border-[#232832]">
            <div>
              <h2 className="text-lg font-bold tracking-tight text-[#111318] lg:text-xl dark:text-[#F3F5F8]">
                {nextToCollect.title}
              </h2>
              {nextToCollect.subtitle && (
                <p className="mt-0.5 text-[13px] text-[#525866] lg:text-sm dark:text-[#949BA8]">
                  {nextToCollect.subtitle}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() =>
                nextToCollect.hasStarted
                  ? onNavigateShelf('missing')
                  : onNavigateTab('catalog')
              }
              className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#525866] transition-colors hover:text-[#111318] whitespace-nowrap shrink-0 dark:text-[#949BA8] dark:hover:text-[#F3F5F8]"
            >
              <span>{nextToCollect.hasStarted ? 'Что докупить' : 'К каталогу'}</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-3 gap-x-3 gap-y-5 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-7">
            {nextToCollect.items.map((vol) => (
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
        </section>
      )}

      {/* Section 5: Recent Community Comments */}
      <RecentCommentsSection
        volumes={volumes}
        seriesGroups={seriesGroups}
        authUser={authUser}
        isCloudVerified={isCloudVerified}
        onRequireAuth={onRequireAuth}
        onOpenVolume={onOpenVolume}
        onOpenSeries={onOpenSeries}
        onNavigateCatalog={() => onNavigateTab('catalog')}
      />
    </div>
  );
};
