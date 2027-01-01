import React, { useCallback, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Bookmark,
  Check,
  CheckCircle2,
  Heart,
  Layers,
  LogIn,
  LogOut,
  Mail,
  RefreshCw,
  Search,
  Settings,
  Star,
  X,
} from 'lucide-react';
import { formatFirebaseAuthError } from '../hooks/useAuth';
import { useUserComments } from '../hooks/useComments';
import type {
  ActivityItem,
  AuthorRecord,
  CatalogFilters,
  CatalogMode,
  CollectionEntry,
  MangaVolume,
  NavTab,
  PublisherRecord,
  SeriesGroup,
  ShelfTab,
  ToastItem,
  UserProfile,
} from '../types';
import {
  formatDayGroupLabel,
  formatTimeRu,
  formatVolumeBadge,
  getAuthorRecord,
  getCanonicalAuthorName,
  getPublisherRecord,
  getSeriesProgressBarPct,
  isOneshotVolume,
  isSeriesFullyCollected,
  isSeriesOngoing,
  pluralRu,
} from '../utils/manga';
import { AvatarImage, MangaCover, SeriesCoverStack } from './CoverImage';
import { SeriesCard } from './SeriesCard';
import {
  countCompletedFinishedSeries,
  getAllSeriesMedalStates,
  getRecentEarnedMedals,
  MedalInspectModal,
  type MedalPreviewState,
  MILESTONE_MEDALS,
  ProfileMedalsShowcase,
  ProfileRecentMedalsBar,
} from './SeriesMedals';
import { ProfileCommentsTab } from './ProfileCommentsTab';
import { VolumeCard } from './VolumeCard';

interface ProfileViewProps {
  profile: UserProfile | null;
  volumes: MangaVolume[];
  seriesGroups: SeriesGroup[];
  authorsDb: AuthorRecord[];
  publishersDb: PublisherRecord[];
  collection: Record<string, CollectionEntry>;
  activities: ActivityItem[];
  authReady: boolean;
  cloudSyncing: boolean;
  authUser: User | null;
  isCloudVerified: boolean;
  authBusy: boolean;
  onOpenAuth: () => void;
  onSignOut: () => Promise<void>;
  onResendVerification: () => Promise<void>;
  onRefreshVerification: () => Promise<boolean>;
  onEditProfile: () => void;
  onNavigateTab: (tab: NavTab) => void;
  onNavigateShelf: (tab: ShelfTab) => void;
  onOpenVolume: (vol: MangaVolume) => void;
  onOpenSeries: (seriesName: string) => void;
  onOpenAuthor: (name: string) => void;
  onOpenPublisher: (name: string) => void;
  onFilterByFacet: (patch: Partial<CatalogFilters>) => void;
  onToggleOwned: (vol: MangaVolume) => void;
  onToggleRead: (vol: MangaVolume) => void;
  onToggleWishlist: (vol: MangaVolume) => void;
  onContextMenu: (e: React.MouseEvent, vol: MangaVolume) => void;
  pushToast: (message: string, options?: { tone?: ToastItem['tone']; undo?: () => void }) => void;
}

type ProfileSectionTab = 'overview' | 'owned' | 'read' | 'wishlist' | 'medals' | 'comments';
type ProfileListSort = 'recent' | 'rating_desc' | 'title' | 'year_desc';

const GENRE_PALETTE = [
  '#D93829',
  '#2563EB',
  '#15803D',
  '#D97706',
  '#7C3AED',
  '#475569',
];

const PODIUM_RANK_STYLES = [
  {
    label: '№ 1 на полке',
    className: 'font-semibold text-[#A87900] dark:text-[#F5C542]',
  },
  {
    label: '№ 2 на полке',
    className: 'font-semibold text-[#64748B] dark:text-[#CBD5E1]',
  },
  {
    label: '№ 3 на полке',
    className: 'font-semibold text-[#9A4D28] dark:text-[#D9824C]',
  },
] as const;

const SHORT_MONTHS_RU = [
  'Янв',
  'Фев',
  'Мар',
  'Апр',
  'Май',
  'Июн',
  'Июл',
  'Авг',
  'Сен',
  'Окт',
  'Ноя',
  'Дек',
];

function toLocalDateKey(ms: number): string {
  const d = new Date(ms);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatShortDateRu(date: Date): string {
  return date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' });
}

interface LatestVolumeTileProps {
  label: string;
  actionLabel: string;
  headerMeta?: string;
  accentClass: string;
  icon: React.ReactNode;
  volume: MangaVolume | null;
  entry?: CollectionEntry;
  footerLeft?: string;
  footerRight?: string;
  progress?: {
    current: number;
    total: number;
    pct: number;
  };
  emptyTitle: string;
  emptySubtitle: string;
  onAction: () => void;
  onOpenVolume: (vol: MangaVolume) => void;
  onContextMenu: (e: React.MouseEvent, vol: MangaVolume) => void;
}

const LatestVolumeTile: React.FC<LatestVolumeTileProps> = ({
  label,
  actionLabel,
  headerMeta,
  accentClass,
  icon,
  volume,
  entry,
  footerLeft,
  footerRight,
  progress,
  emptyTitle,
  emptySubtitle,
  onAction,
  onOpenVolume,
  onContextMenu,
}) => {
  const yearNum = volume ? Number(volume.y) : 0;
  const hasYear = yearNum >= 1950 && yearNum <= 2100;
  const badge = volume ? formatVolumeBadge(volume) : '';
  const metaLine = volume
    ? [volume.a?.[0], volume.pub].filter(Boolean).join(' · ')
    : '';
  const resolvedRight = footerRight ?? '';

  return (
    <article className="relative flex min-h-[244px] flex-col justify-between overflow-hidden rounded-2xl border border-[#E4E7EC] bg-white p-5 transition-colors hover:border-[#C5CBD6] dark:border-[#232832] dark:bg-[#15181E] dark:hover:border-[#38404F]">
      {/* Subtle ambient cover wash */}
      {volume?.c && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-14 -right-12 h-48 w-48 scale-125 opacity-[0.13] blur-3xl dark:opacity-[0.22]"
        >
          <MangaCover volume={volume} variant="mini" />
        </div>
      )}

      {/* Top row: Category label + Corner footnote link */}
      <div className="relative z-10 flex items-center justify-between gap-2 border-b border-[#ECEEF2] pb-3 dark:border-[#232832]">
        <div className="flex min-w-0 items-center gap-2">
          <span className={`shrink-0 ${accentClass}`}>{icon}</span>
          <h2 className="truncate text-[13px] font-bold tracking-tight text-[#111318] dark:text-[#F3F5F8]">
            {label}
          </h2>
          {headerMeta && (
            <span className="shrink-0 font-mono text-xs text-[#646B7A] tabular-nums dark:text-[#8B93A3]">
              {headerMeta}
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={onAction}
          className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-[#D93829] hover:underline whitespace-nowrap dark:text-[#F05243]"
        >
          <span>{actionLabel}</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Body: Volume cover + rich editorial details */}
      {volume ? (
        <button
          type="button"
          onClick={() => onOpenVolume(volume)}
          onContextMenu={(e) => onContextMenu(e, volume)}
          className="group relative z-10 mt-4 flex flex-1 items-stretch gap-4 text-left focus:outline-none"
        >
          <div className="relative w-[112px] shrink-0 self-start overflow-hidden rounded-xl border border-[#E4E7EC] bg-[#ECEEF2] shadow-xs transition-transform duration-200 ease-out group-hover:-translate-y-1 dark:border-[#262B35] dark:bg-[#1B1F27]">
            <MangaCover volume={volume} variant="card" />
            {entry?.rating && entry.rating > 0 ? (
              <span className="absolute right-1.5 bottom-1.5 inline-flex items-center gap-0.5 rounded bg-black/75 px-1.5 py-0.5 font-mono text-[11px] font-bold text-[#FBBF24] backdrop-blur-xs tabular-nums">
                <Star className="h-2.5 w-2.5 fill-current" aria-hidden="true" />
                {entry.rating}
              </span>
            ) : null}
          </div>

          <div className="flex min-w-0 flex-1 flex-col justify-between py-0.5">
            <div>
              <p className="font-mono text-[11px] font-medium text-[#646B7A] tabular-nums dark:text-[#8B93A3]">
                {badge}
                {hasYear ? ` · ${volume.y}` : ''}
              </p>
              <h3
                title={volume.t}
                className="mt-1 line-clamp-2 text-[16px] leading-snug font-bold tracking-tight text-[#111318] transition-colors group-hover:text-[#D93829] dark:text-[#F3F5F8] dark:group-hover:text-[#F05243]"
              >
                {volume.t}
              </h3>
              {metaLine && (
                <p className="mt-1.5 truncate text-xs text-[#525866] dark:text-[#949BA8]">
                  {metaLine}
                </p>
              )}
              {progress ? (
                <div className="mt-2.5">
                  <div className="flex items-center justify-between font-mono text-[11px] text-[#646B7A] tabular-nums dark:text-[#8B93A3]">
                    <span>
                      Собрано {progress.current} из {progress.total}
                    </span>
                    <span className="font-semibold text-[#D93829] dark:text-[#F05243]">
                      {progress.pct}%
                    </span>
                  </div>
                  <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-[#E4E7EC] dark:bg-[#232832]">
                    <div
                      className="h-full rounded-full bg-[#D93829] transition-all dark:bg-[#F05243]"
                      style={{ width: `${progress.pct}%` }}
                    />
                  </div>
                </div>
              ) : volume.g && volume.g.length > 0 ? (
                <p className="mt-1 truncate text-[11px] text-[#646B7A] dark:text-[#8B93A3]">
                  {volume.g.slice(0, 2).join(' · ')}
                </p>
              ) : null}
            </div>

            <div className="mt-3 flex items-center justify-between gap-2 border-t border-[#ECEEF2] pt-2.5 text-[11px] dark:border-[#232832]">
              <span className="truncate text-[#646B7A] dark:text-[#8B93A3]">
                {footerLeft || ''}
              </span>
              {resolvedRight ? (
                <span className="shrink-0 font-mono text-[#646B7A] tabular-nums dark:text-[#8B93A3]">
                  {resolvedRight}
                </span>
              ) : null}
            </div>
          </div>
        </button>
      ) : (
        <div className="relative z-10 mt-4 flex flex-1 items-center gap-4">
          <div className="flex aspect-[2/3] w-[112px] shrink-0 items-center justify-center rounded-xl border border-dashed border-[#D8DCE3] bg-[#FAFBFD] text-[#949BA8] dark:border-[#2A303C] dark:bg-[#101318]">
            <BookOpen className="h-6 w-6 opacity-60" aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-[#111318] dark:text-[#F3F5F8]">
              {emptyTitle}
            </p>
            <p className="mt-1 text-xs leading-relaxed text-[#646B7A] dark:text-[#8B93A3]">
              {emptySubtitle}
            </p>
          </div>
        </div>
      )}
    </article>
  );
};

function describeActivity(act: ActivityItem): string {
  switch (act.type) {
    case 'owned_add':
      return 'Добавлено в коллекцию';
    case 'owned_remove':
      return 'Убрано из коллекции';
    case 'read_add':
      return 'Отмечено прочитанным';
    case 'read_remove':
      return 'Убрано из прочитанного';
    case 'wishlist_add':
      return 'Добавлено в желаемое';
    case 'wishlist_remove':
      return 'Убрано из желаемого';
    case 'rate_set':
      return `Оценка ${act.rating || 0}/10`;
    default:
      return 'Обновлено';
  }
}

function getActivityMeta(type: ActivityItem['type']): {
  badgeClass: string;
  dotClass: string;
  icon: React.ReactNode;
} {
  switch (type) {
    case 'owned_add':
      return {
        badgeClass: 'bg-[#15803D]/12 text-[#15803D] dark:bg-[#22C55E]/15 dark:text-[#4ADE80]',
        dotClass: 'bg-[#15803D] dark:bg-[#4ADE80]',
        icon: <Check className="h-3.5 w-3.5" strokeWidth={2.5} aria-hidden="true" />,
      };
    case 'owned_remove':
      return {
        badgeClass: 'bg-[#646B7A]/10 text-[#646B7A] dark:bg-[#8B93A3]/15 dark:text-[#8B93A3]',
        dotClass: 'bg-[#949BA8]',
        icon: <Check className="h-3.5 w-3.5" aria-hidden="true" />,
      };
    case 'read_add':
      return {
        badgeClass: 'bg-[#2563EB]/12 text-[#2563EB] dark:bg-[#60A5FA]/15 dark:text-[#60A5FA]',
        dotClass: 'bg-[#2563EB] dark:bg-[#60A5FA]',
        icon: <Bookmark className="h-3.5 w-3.5 fill-current" aria-hidden="true" />,
      };
    case 'read_remove':
      return {
        badgeClass: 'bg-[#646B7A]/10 text-[#646B7A] dark:bg-[#8B93A3]/15 dark:text-[#8B93A3]',
        dotClass: 'bg-[#949BA8]',
        icon: <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />,
      };
    case 'wishlist_add':
      return {
        badgeClass: 'bg-[#D93829]/12 text-[#D93829] dark:bg-[#F05243]/15 dark:text-[#F87171]',
        dotClass: 'bg-[#D93829] dark:bg-[#F05243]',
        icon: <Heart className="h-3.5 w-3.5 fill-current" aria-hidden="true" />,
      };
    case 'wishlist_remove':
      return {
        badgeClass: 'bg-[#646B7A]/10 text-[#646B7A] dark:bg-[#8B93A3]/15 dark:text-[#8B93A3]',
        dotClass: 'bg-[#949BA8]',
        icon: <Heart className="h-3.5 w-3.5" aria-hidden="true" />,
      };
    case 'rate_set':
      return {
        badgeClass: 'bg-[#D97706]/12 text-[#B45309] dark:bg-[#FBBF24]/15 dark:text-[#FBBF24]',
        dotClass: 'bg-[#D97706] dark:bg-[#FBBF24]',
        icon: <Star className="h-3.5 w-3.5 fill-current" aria-hidden="true" />,
      };
    default:
      return {
        badgeClass: 'bg-[#646B7A]/10 text-[#646B7A] dark:bg-[#8B93A3]/15 dark:text-[#8B93A3]',
        dotClass: 'bg-[#949BA8]',
        icon: <Activity className="h-3.5 w-3.5" aria-hidden="true" />,
      };
  }
}

export const ProfileView: React.FC<ProfileViewProps> = ({
  profile,
  volumes,
  seriesGroups,
  authorsDb,
  publishersDb,
  collection,
  activities,
  authReady,
  cloudSyncing,
  authUser,
  isCloudVerified,
  authBusy,
  onOpenAuth,
  onSignOut,
  onResendVerification,
  onRefreshVerification,
  onEditProfile,
  onNavigateTab,
  onNavigateShelf,
  onOpenVolume,
  onOpenSeries,
  onOpenAuthor,
  onOpenPublisher,
  onFilterByFacet,
  onToggleOwned,
  onToggleRead,
  onToggleWishlist,
  onContextMenu,
  pushToast,
}) => {
  const [verifyNotice, setVerifyNotice] = useState<string | null>(null);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [hoveredGenre, setHoveredGenre] = useState<string | null>(null);
  const [activeMedal, setActiveMedal] = useState<MedalPreviewState | null>(null);

  // Desktop self-contained Profile Tabs (keeps sidebar untouched as current user's workspace)
  const [profileTab, setProfileTab] = useState<ProfileSectionTab>('overview');
  const [tabMode, setTabMode] = useState<CatalogMode>('volumes');
  const [tabQuery, setTabQuery] = useState('');
  const [tabSort, setTabSort] = useState<ProfileListSort>('recent');
  const tabsBarRef = useRef<HTMLDivElement>(null);

  const {
    comments: userComments,
    loading: userCommentsLoading,
    loadingMore: userCommentsLoadingMore,
    submitting: userCommentsSubmitting,
    loaded: userCommentsLoaded,
    hasMore: userCommentsHasMore,
    loadError: userCommentsError,
    loadMore: loadMoreUserComments,
    refresh: refreshUserComments,
    editUserComment,
    deleteUserComment,
  } = useUserComments({
    authUser,
    isCloudVerified,
    pushToast,
  });

  const allSeriesMedalStates = useMemo(
    () => getAllSeriesMedalStates(seriesGroups, collection),
    [seriesGroups, collection]
  );
  const recentEarnedMedals = useMemo(
    () => getRecentEarnedMedals(seriesGroups, collection),
    [seriesGroups, collection]
  );
  const completedFinishedSeriesCount = useMemo(
    () => countCompletedFinishedSeries(seriesGroups),
    [seriesGroups]
  );
  const visibleSeriesMedalCount = useMemo(
    () => allSeriesMedalStates.filter((m) => m.unlocked || (m.ownedCount ?? 0) > 0).length,
    [allSeriesMedalStates]
  );
  const totalAvailableMedalsCount = MILESTONE_MEDALS.length + visibleSeriesMedalCount;

  const switchProfileTab = useCallback((nextTab: ProfileSectionTab, scrollToTabs = false) => {
    setProfileTab(nextTab);
    setTabMode('volumes');
    setTabQuery('');
    setTabSort('recent');
    if (scrollToTabs) {
      requestAnimationFrame(() => {
        tabsBarRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }
  }, []);

  const volumeById = useMemo(() => {
    const map = new Map<string, MangaVolume>();
    for (const v of volumes) map.set(v.id, v);
    return map;
  }, [volumes]);

  const stats = useMemo(() => {
    let ownedCount = 0;
    let ownedPages = 0;
    let ownedOneshots = 0;
    let readOfOwnedCount = 0;
    const ownedSeries = new Set<string>();

    let readCount = 0;
    let readPages = 0;
    let readOneshots = 0;

    let wishlistCount = 0;
    let ratedCount = 0;
    let ratingSum = 0;

    const ratingBuckets = Array.from({ length: 10 }, () => 0);

    for (const v of volumes) {
      const entry = collection[v.id];
      if (!entry) continue;
      if (entry.owned) {
        ownedCount++;
        ownedPages += Number(v.p) || 0;
        if (entry.read) readOfOwnedCount++;
        if (isOneshotVolume(v)) ownedOneshots++;
        else ownedSeries.add((v.series || v.t).toLowerCase());
      }
      if (entry.read) {
        readCount++;
        readPages += Number(v.p) || 0;
        if (isOneshotVolume(v)) readOneshots++;
      }
      if (entry.wishlist) wishlistCount++;
      if (entry.rating && entry.rating >= 1 && entry.rating <= 10) {
        ratedCount++;
        ratingSum += entry.rating;
        ratingBuckets[Math.round(entry.rating) - 1]++;
      }
    }

    let missingInStarted = 0;
    let totalInStarted = 0;
    let ownedInStarted = 0;
    let startedSeriesCount = 0;
    let completedSeriesCount = 0;

    for (const s of seriesGroups) {
      if (s.ownedCount > 0) {
        startedSeriesCount++;
        totalInStarted += s.totalCount;
        ownedInStarted += s.ownedCount;
        if (isSeriesFullyCollected(s)) {
          completedSeriesCount++;
        }
        if (s.ownedCount < s.totalCount) {
          missingInStarted += s.totalCount - s.ownedCount;
        }
      }
    }

    const readProgressPct = ownedCount > 0 ? Math.round((readOfOwnedCount / ownedCount) * 100) : 0;
    const seriesFillPct =
      totalInStarted > 0 ? Math.round((ownedInStarted / totalInStarted) * 100) : 0;
    const avgRatingNum = ratedCount > 0 ? ratingSum / ratedCount : 0;

    // Physical estimates: ~1.75 cm average tankobon spine width; ~120 manga pages/hour
    const shelfMeters = ownedCount * 0.0175;
    const readHours = Math.round(readPages / 120);

    return {
      ownedCount,
      ownedPages,
      ownedOneshots,
      ownedSeriesCount: ownedSeries.size,
      readOfOwnedCount,
      readProgressPct,
      readCount,
      readPages,
      readOneshots,
      wishlistCount,
      missingInStarted,
      totalInStarted,
      ownedInStarted,
      startedSeriesCount,
      completedSeriesCount,
      seriesFillPct,
      ratedCount,
      avgRatingNum,
      avgRating: ratedCount > 0 ? avgRatingNum.toFixed(1) : '—',
      ratingBuckets,
      shelfMeters,
      readHours,
    };
  }, [volumes, seriesGroups, collection]);

  // Group activities by calendar day (up to 40 visible entries, excluding read_remove)
  const activityGroups = useMemo(() => {
    const groups: Array<{ label: string; items: ActivityItem[] }> = [];
    const index = new Map<string, number>();

    const visibleActivities = activities
      .filter((act) => act.type !== 'read_remove')
      .slice(0, 40);

    for (const act of visibleActivities) {
      const label = formatDayGroupLabel(act.createdAtMs);
      const idx = index.get(label);
      if (idx !== undefined) {
        groups[idx].items.push(act);
      } else {
        index.set(label, groups.length);
        groups.push({ label, items: [act] });
      }
    }
    return groups;
  }, [activities]);

  // Recent read, Top rated & Recent owned (full sorted arrays; mobile keeps 7, desktop strip shows up to 24)
  const allRecentRead = useMemo(() => {
    return volumes
      .filter((v) => collection[v.id]?.read)
      .sort((a, b) => (collection[b.id]?.readAt || 0) - (collection[a.id]?.readAt || 0));
  }, [volumes, collection]);

  const allTopRated = useMemo(() => {
    return volumes
      .filter((v) => (collection[v.id]?.rating || 0) > 0)
      .sort(
        (a, b) =>
          (collection[b.id]?.rating || 0) - (collection[a.id]?.rating || 0) ||
          (collection[b.id]?.updatedAt || 0) - (collection[a.id]?.updatedAt || 0)
      );
  }, [volumes, collection]);

  const allRecentOwned = useMemo(() => {
    return volumes
      .filter((v) => collection[v.id]?.owned)
      .sort((a, b) => (collection[b.id]?.ownedAt || 0) - (collection[a.id]?.ownedAt || 0));
  }, [volumes, collection]);

  const allWishlist = useMemo(() => {
    return volumes
      .filter((v) => collection[v.id]?.wishlist)
      .sort((a, b) => (collection[b.id]?.updatedAt || 0) - (collection[a.id]?.updatedAt || 0));
  }, [volumes, collection]);

  const recentRead = useMemo(() => allRecentRead.slice(0, 7), [allRecentRead]);
  const topRated = useMemo(() => allTopRated.slice(0, 7), [allTopRated]);
  const desktopRecentRead = useMemo(() => allRecentRead.slice(0, 24), [allRecentRead]);
  const desktopTopRated = useMemo(() => allTopRated.slice(0, 24), [allTopRated]);
  const desktopRecentOwned = useMemo(() => allRecentOwned.slice(0, 24), [allRecentOwned]);

  // Filtered & sorted items for active desktop Profile list tab
  const activeTabBaseVolumes = useMemo(() => {
    switch (profileTab) {
      case 'owned':
        return allRecentOwned;
      case 'read':
        return allRecentRead;
      case 'wishlist':
        return allWishlist;
      default:
        return [];
    }
  }, [profileTab, allRecentOwned, allRecentRead, allWishlist]);

  const filteredTabVolumes = useMemo(() => {
    if (
      profileTab === 'overview' ||
      profileTab === 'medals' ||
      profileTab === 'comments' ||
      tabMode === 'series'
    ) {
      return [];
    }
    const q = tabQuery.trim().toLowerCase();

    let list = activeTabBaseVolumes.filter((v) => {
      if (tabMode === 'oneshots' && !isOneshotVolume(v)) return false;
      if (!q) return true;
      const inTitle = v.t.toLowerCase().includes(q);
      const inSeries = (v.series || '').toLowerCase().includes(q);
      const inPub = (v.pub || '').toLowerCase().includes(q);
      const inAuthors = (v.a || []).some((a) => a.toLowerCase().includes(q));
      return inTitle || inSeries || inPub || inAuthors;
    });

    list = [...list];
    if (tabSort === 'title') {
      list.sort((a, b) => a.t.localeCompare(b.t, 'ru'));
    } else if (tabSort === 'year_desc') {
      list.sort((a, b) => (Number(b.y) || 0) - (Number(a.y) || 0) || a.t.localeCompare(b.t, 'ru'));
    } else if (tabSort === 'rating_desc') {
      list.sort(
        (a, b) =>
          (collection[b.id]?.rating || 0) - (collection[a.id]?.rating || 0) ||
          (collection[b.id]?.updatedAt || 0) - (collection[a.id]?.updatedAt || 0)
      );
    } else if (tabSort === 'recent') {
      if (profileTab === 'read') {
        list.sort((a, b) => (collection[b.id]?.readAt || 0) - (collection[a.id]?.readAt || 0));
      } else if (profileTab === 'owned') {
        list.sort((a, b) => (collection[b.id]?.ownedAt || 0) - (collection[a.id]?.ownedAt || 0));
      } else {
        list.sort((a, b) => (collection[b.id]?.updatedAt || 0) - (collection[a.id]?.updatedAt || 0));
      }
    }

    return list;
  }, [profileTab, tabMode, activeTabBaseVolumes, collection, tabQuery, tabSort]);

  const filteredTabSeries = useMemo(() => {
    if (
      profileTab === 'overview' ||
      profileTab === 'medals' ||
      profileTab === 'comments' ||
      tabMode !== 'series'
    ) {
      return [];
    }
    const q = tabQuery.trim().toLowerCase();

    const latestBySeriesKey = new Map<string, number>();
    const maxRatingBySeriesKey = new Map<string, number>();

    for (const v of activeTabBaseVolumes) {
      if (isOneshotVolume(v)) continue;
      const key = (v.series || v.t).trim().toLowerCase();
      const entry = collection[v.id];
      const ts =
        profileTab === 'read'
          ? entry?.readAt || entry?.updatedAt || 0
          : profileTab === 'owned'
            ? entry?.ownedAt || entry?.updatedAt || 0
            : entry?.updatedAt || 0;
      if (ts > (latestBySeriesKey.get(key) || 0)) {
        latestBySeriesKey.set(key, ts);
      }
      const r = entry?.rating || 0;
      if (r > (maxRatingBySeriesKey.get(key) || 0)) {
        maxRatingBySeriesKey.set(key, r);
      }
    }

    const list = seriesGroups.filter((s) => {
      if (!latestBySeriesKey.has(s.key)) return false;
      if (!q) return true;
      const inName = s.name.toLowerCase().includes(q);
      const inPub = (s.publisher || '').toLowerCase().includes(q);
      const inAuthors = (s.authors || []).some((a) => a.toLowerCase().includes(q));
      return inName || inPub || inAuthors;
    });

    const sorted = [...list];
    if (tabSort === 'title') {
      sorted.sort((a, b) => a.name.localeCompare(b.name, 'ru'));
    } else if (tabSort === 'year_desc') {
      sorted.sort((a, b) => (b.yearMax || 0) - (a.yearMax || 0) || a.name.localeCompare(b.name, 'ru'));
    } else if (tabSort === 'rating_desc') {
      sorted.sort(
        (a, b) =>
          (maxRatingBySeriesKey.get(b.key) || 0) - (maxRatingBySeriesKey.get(a.key) || 0) ||
          a.name.localeCompare(b.name, 'ru')
      );
    } else if (tabSort === 'recent') {
      sorted.sort(
        (a, b) =>
          (latestBySeriesKey.get(b.key) || 0) - (latestBySeriesKey.get(a.key) || 0) ||
          a.name.localeCompare(b.name, 'ru')
      );
    }

    return sorted;
  }, [profileTab, tabMode, activeTabBaseVolumes, seriesGroups, collection, tabQuery, tabSort]);

  // Hero Cover Mosaic: up to 10 covers from user's top rated / owned / read (or quiet catalog fallback)
  const heroMosaicCovers = useMemo(() => {
    const seen = new Set<string>();
    const picks: MangaVolume[] = [];

    const pushUnique = (list: MangaVolume[]) => {
      for (const v of list) {
        if (picks.length >= 10) break;
        if (!v.c || seen.has(v.id)) continue;
        seen.add(v.id);
        picks.push(v);
      }
    };

    pushUnique(desktopTopRated);
    pushUnique(desktopRecentOwned);
    pushUnique(desktopRecentRead);

    // Fill remaining slots with owned volumes from different series for rich variety
    if (picks.length < 10) {
      const seenSeries = new Set(picks.map((v) => (v.series || v.t).toLowerCase()));
      const ownedOthers = volumes.filter(
        (v) => collection[v.id]?.owned && v.c && !seen.has(v.id)
      );
      for (const v of ownedOthers) {
        if (picks.length >= 10) break;
        const sKey = (v.series || v.t).toLowerCase();
        if (!seenSeries.has(sKey)) {
          seenSeries.add(sKey);
          seen.add(v.id);
          picks.push(v);
        }
      }
      pushUnique(ownedOthers);
    }

    // Fallback for brand-new empty profiles: tasteful catalog covers
    if (picks.length < 10) {
      const fallback = volumes.filter((v) => Boolean(v.c) && !seen.has(v.id));
      const seenSeries = new Set(picks.map((v) => (v.series || v.t).toLowerCase()));
      for (const v of fallback) {
        if (picks.length >= 10) break;
        const sKey = (v.series || v.t).toLowerCase();
        if (!seenSeries.has(sKey)) {
          seenSeries.add(sKey);
          seen.add(v.id);
          picks.push(v);
        }
      }
    }

    return picks;
  }, [desktopTopRated, desktopRecentOwned, desktopRecentRead, volumes, collection]);

  // Top 6 Genres across owned/read collection for Taste Profile Donut
  const genreBreakdown = useMemo(() => {
    const counts = new Map<string, number>();
    let matchedVolumes = 0;

    for (const v of volumes) {
      const entry = collection[v.id];
      if (!entry?.owned && !entry?.read) continue;
      if (!v.g || v.g.length === 0) continue;
      matchedVolumes++;
      for (const rawGenre of v.g) {
        const g = rawGenre.trim();
        if (!g) continue;
        counts.set(g, (counts.get(g) || 0) + 1);
      }
    }

    const sorted = Array.from(counts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'ru'));

    const top = sorted.slice(0, 6);
    const totalTop = top.reduce((sum, item) => sum + item.count, 0);

    return {
      items: top.map((item, idx) => ({
        ...item,
        color: GENRE_PALETTE[idx % GENRE_PALETTE.length],
        pct: totalTop > 0 ? Math.round((item.count / totalTop) * 100) : 0,
      })),
      totalGenresCount: sorted.length,
      totalTopMentions: totalTop,
      matchedVolumes,
    };
  }, [volumes, collection]);

  // Publication Type breakdown (Манга, Манхва, Маньхуа, etc.) across owned/read collection
  const typeBreakdown = useMemo(() => {
    const TYPE_BAR_COLORS = [
      'bg-[#D93829] dark:bg-[#F05243]',
      'bg-[#2563EB] dark:bg-[#60A5FA]',
      'bg-[#15803D] dark:bg-[#4ADE80]',
      'bg-[#D97706] dark:bg-[#FBBF24]',
      'bg-[#7C3AED] dark:bg-[#A78BFA]',
      'bg-[#64748B] dark:bg-[#94A3B8]',
    ];
    const counts = new Map<string, number>();
    let total = 0;

    for (const v of volumes) {
      const entry = collection[v.id];
      if (!entry?.owned && !entry?.read) continue;
      const rawType = (v.type || '').trim();
      if (!rawType) continue;
      total++;
      counts.set(rawType, (counts.get(rawType) || 0) + 1);
    }

    const sorted = Array.from(counts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'ru'));

    return {
      total,
      items: sorted.map((item, idx) => ({
        ...item,
        colorClass: TYPE_BAR_COLORS[idx % TYPE_BAR_COLORS.length],
        pct: total > 0 ? Math.round((item.count / total) * 100) : 0,
      })),
    };
  }, [volumes, collection]);

  // Started Series Showcase (up to 6 series, prioritizing high progress & active collection)
  const startedSeriesShowcase = useMemo(() => {
    return seriesGroups
      .filter((s) => s.ownedCount > 0)
      .sort((a, b) => {
        const aComplete = isSeriesFullyCollected(a) ? 1 : 0;
        const bComplete = isSeriesFullyCollected(b) ? 1 : 0;
        if (b.ownedCount !== a.ownedCount) return b.ownedCount - a.ownedCount;
        if (bComplete !== aComplete) return bComplete - aComplete;
        return a.name.localeCompare(b.name, 'ru');
      })
      .slice(0, 6);
  }, [seriesGroups]);

  // Nearest Series Completion Goal: started incomplete series with fewest missing volumes
  const nearestSeriesGoal = useMemo(() => {
    const incomplete = seriesGroups
      .filter((s) => s.ownedCount > 0 && s.ownedCount < s.totalCount)
      .sort((a, b) => {
        const aMissing = a.totalCount - a.ownedCount;
        const bMissing = b.totalCount - b.ownedCount;
        if (aMissing !== bMissing) return aMissing - bMissing;
        const aRatio = a.ownedCount / a.totalCount;
        const bRatio = b.ownedCount / b.totalCount;
        if (bRatio !== aRatio) return bRatio - aRatio;
        return b.ownedCount - a.ownedCount;
      });

    const target = incomplete[0];
    if (!target) return null;

    const nextVolume =
      target.volumes.find((v) => !collection[v.id]?.owned) || target.leadVolume;
    const missingCount = Math.max(1, target.totalCount - target.ownedCount);
    const pct =
      target.totalCount > 0
        ? Math.min(99, Math.round((target.ownedCount / target.totalCount) * 100))
        : 0;

    return {
      series: target,
      nextVolume,
      missingCount,
      pct,
    };
  }, [seriesGroups, collection]);

  // 20-week (140-day) Activity Heatmap Grid (Mon..Sun rows, 20 week columns + month labels)
  const heatmapData = useMemo(() => {
    const dayCounts = new Map<string, number>();

    if (activities.length > 0) {
      for (const act of activities) {
        if (!act.createdAtMs || act.type === 'read_remove') continue;
        const key = toLocalDateKey(act.createdAtMs);
        dayCounts.set(key, (dayCounts.get(key) || 0) + 1);
      }
    } else {
      for (const entry of Object.values(collection)) {
        if (entry.ownedAt) {
          const key = toLocalDateKey(entry.ownedAt);
          dayCounts.set(key, (dayCounts.get(key) || 0) + 1);
        }
        if (entry.readAt) {
          const key = toLocalDateKey(entry.readAt);
          dayCounts.set(key, (dayCounts.get(key) || 0) + 1);
        }
      }
    }

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    // Monday = 0 ... Sunday = 6
    const todayWeekday = (today.getDay() + 6) % 7;
    const endOfWeek = new Date(today);
    endOfWeek.setDate(today.getDate() + (6 - todayWeekday));

    const totalWeeks = 52;
    const startDate = new Date(endOfWeek);
    startDate.setDate(endOfWeek.getDate() - (totalWeeks * 7 - 1));

    const weeks: Array<{
      monthLabel: string;
      cells: Array<{
        key: string;
        date: Date;
        count: number;
        isFuture: boolean;
      }>;
    }> = [];

    let totalActions = 0;
    let activeDays = 0;
    let maxDayCount = 0;
    let prevMonth = -1;

    for (let w = 0; w < totalWeeks; w++) {
      const cells: Array<{ key: string; date: Date; count: number; isFuture: boolean }> = [];
      let monthLabel = '';
      for (let d = 0; d < 7; d++) {
        const cellDate = new Date(startDate);
        cellDate.setDate(startDate.getDate() + w * 7 + d);
        const isFuture = cellDate.getTime() > today.getTime();
        const key = toLocalDateKey(cellDate.getTime());
        const count = isFuture ? 0 : dayCounts.get(key) || 0;
        if (count > 0) {
          totalActions += count;
          activeDays++;
          if (count > maxDayCount) maxDayCount = count;
        }
        if (d === 0) {
          const m = cellDate.getMonth();
          if (m !== prevMonth) {
            if (w === 0) {
              const twoWeeksLater = new Date(cellDate);
              twoWeeksLater.setDate(cellDate.getDate() + 14);
              if (twoWeeksLater.getMonth() === m) {
                monthLabel = SHORT_MONTHS_RU[m];
              }
            } else {
              monthLabel = SHORT_MONTHS_RU[m];
            }
            prevMonth = m;
          }
        }
        cells.push({ key, date: cellDate, count, isFuture });
      }
      weeks.push({ monthLabel, cells });
    }

    return { weeks, totalActions, activeDays, maxDayCount };
  }, [activities, collection]);

  // Favorite authors & publishers from owned collection (enriched for #1 spotlight + ranked runners-up)
  const { favoriteAuthors, totalOwnedAuthorsCount, favoritePublishers, totalOwnedPublishersCount } =
    useMemo(() => {
      type Accumulator = {
        name: string;
        count: number;
        readCount: number;
        ratedCount: number;
        ratingSum: number;
        seriesCounts: Map<string, number>;
        volumes: MangaVolume[];
        photo?: string;
      };

      const authorCatalogTotals = new Map<string, number>();
      const publisherCatalogTotals = new Map<string, number>();
      const authorMap = new Map<string, Accumulator>();
      const publisherMap = new Map<string, Accumulator>();

      for (const v of volumes) {
        const entry = collection[v.id];
        const isOwned = Boolean(entry?.owned);
        const isRead = Boolean(entry?.read);
        const rating = entry?.rating && entry.rating >= 1 && entry.rating <= 10 ? entry.rating : 0;
        const seriesLabel = (isOneshotVolume(v) ? v.t : v.series || v.t).trim();

        const seenAuthors = new Set<string>();
        for (const raw of v.a || []) {
          const canonical = getCanonicalAuthorName(raw, authorsDb);
          const key = canonical.toLowerCase();
          if (seenAuthors.has(key)) continue;
          seenAuthors.add(key);
          authorCatalogTotals.set(key, (authorCatalogTotals.get(key) || 0) + 1);

          if (!isOwned) continue;
          let cur = authorMap.get(key);
          if (!cur) {
            cur = {
              name: canonical,
              count: 0,
              readCount: 0,
              ratedCount: 0,
              ratingSum: 0,
              seriesCounts: new Map(),
              volumes: [],
              photo: getAuthorRecord(canonical, authorsDb)?.photo,
            };
            authorMap.set(key, cur);
          }
          cur.count++;
          if (isRead) cur.readCount++;
          if (rating > 0) {
            cur.ratedCount++;
            cur.ratingSum += rating;
          }
          if (seriesLabel) {
            cur.seriesCounts.set(seriesLabel, (cur.seriesCounts.get(seriesLabel) || 0) + 1);
          }
          cur.volumes.push(v);
        }

        if (v.pub) {
          const pKey = v.pub.toLowerCase();
          publisherCatalogTotals.set(pKey, (publisherCatalogTotals.get(pKey) || 0) + 1);

          if (isOwned) {
            let cur = publisherMap.get(pKey);
            if (!cur) {
              cur = {
                name: v.pub,
                count: 0,
                readCount: 0,
                ratedCount: 0,
                ratingSum: 0,
                seriesCounts: new Map(),
                volumes: [],
                photo: getPublisherRecord(v.pub, publishersDb)?.photo,
              };
              publisherMap.set(pKey, cur);
            }
            cur.count++;
            if (isRead) cur.readCount++;
            if (rating > 0) {
              cur.ratedCount++;
              cur.ratingSum += rating;
            }
            if (seriesLabel) {
              cur.seriesCounts.set(seriesLabel, (cur.seriesCounts.get(seriesLabel) || 0) + 1);
            }
            cur.volumes.push(v);
          }
        }
      }

      const pickSampleCovers = (vols: MangaVolume[]): MangaVolume[] => {
        const withCovers = vols
          .filter((v) => Boolean(v.c))
          .sort(
            (a, b) =>
              (collection[b.id]?.rating || 0) - (collection[a.id]?.rating || 0) ||
              (collection[b.id]?.ownedAt || 0) - (collection[a.id]?.ownedAt || 0)
          );
        const picks: MangaVolume[] = [];
        const seenSeries = new Set<string>();
        const seenIds = new Set<string>();
        for (const v of withCovers) {
          if (picks.length >= 3) break;
          const sKey = (v.series || v.t).toLowerCase();
          if (!seenSeries.has(sKey)) {
            seenSeries.add(sKey);
            seenIds.add(v.id);
            picks.push(v);
          }
        }
        for (const v of withCovers) {
          if (picks.length >= 3) break;
          if (!seenIds.has(v.id)) {
            seenIds.add(v.id);
            picks.push(v);
          }
        }
        return picks;
      };

      const finalize = (
        map: Map<string, Accumulator>,
        catalogTotals: Map<string, number>
      ) => {
        const sorted = Array.from(map.entries()).sort(
          ([, a], [, b]) =>
            b.count - a.count ||
            b.readCount - a.readCount ||
            a.name.localeCompare(b.name, 'ru')
        );

        return {
          totalUnique: sorted.length,
          items: sorted.slice(0, 3).map(([key, acc]) => {
            const catalogTotal = catalogTotals.get(key) || acc.count;
            const topSeries = Array.from(acc.seriesCounts.entries())
              .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ru'))
              .slice(0, 3)
              .map(([title]) => title);
            return {
              name: acc.name,
              count: acc.count,
              readCount: acc.readCount,
              catalogTotal,
              seriesCount: acc.seriesCounts.size,
              avgRating: acc.ratedCount > 0 ? (acc.ratingSum / acc.ratedCount).toFixed(1) : null,
              sharePct:
                stats.ownedCount > 0
                  ? Math.max(1, Math.round((acc.count / stats.ownedCount) * 100))
                  : 0,
              catalogPct:
                catalogTotal > 0 ? Math.min(100, Math.round((acc.count / catalogTotal) * 100)) : 0,
              readPct:
                acc.count > 0 ? Math.min(100, Math.round((acc.readCount / acc.count) * 100)) : 0,
              photo: acc.photo,
              topSeries,
              sampleVolumes: pickSampleCovers(acc.volumes),
            };
          }),
        };
      };

      const authorsResult = finalize(authorMap, authorCatalogTotals);
      const publishersResult = finalize(publisherMap, publisherCatalogTotals);

      return {
        favoriteAuthors: authorsResult.items,
        totalOwnedAuthorsCount: authorsResult.totalUnique,
        favoritePublishers: publishersResult.items,
        totalOwnedPublishersCount: publishersResult.totalUnique,
      };
    }, [volumes, collection, authorsDb, publishersDb, stats.ownedCount]);

  if (!authReady || (authUser && isCloudVerified && cloudSyncing && !profile)) {
    return (
      <div className="space-y-6 pb-14">
        <div className="h-52 animate-pulse rounded-2xl bg-[#ECEEF2] dark:bg-[#181C23]" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-12">
          <div className="h-72 animate-pulse rounded-2xl bg-[#ECEEF2] lg:col-span-7 dark:bg-[#181C23]" />
          <div className="h-72 animate-pulse rounded-2xl bg-[#ECEEF2] lg:col-span-5 dark:bg-[#181C23]" />
        </div>
      </div>
    );
  }

  if (!authUser || !profile) {
    return (
      <div className="py-8 sm:py-12">
        <section className="mx-auto max-w-md rounded-2xl border border-[#E4E7EC] bg-white p-6 text-center sm:p-8 dark:border-[#232832] dark:bg-[#15181E]">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#D93829]/10 text-[#D93829] dark:bg-[#F05243]/15 dark:text-[#F05243]">
            <LogIn className="h-5 w-5" />
          </div>
          <h1 className="mt-4 text-xl font-bold tracking-tight text-[#111318] dark:text-[#F3F5F8]">
            Войдите в свой профиль
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-[#525866] dark:text-[#949BA8]">
            Ваш профиль, полка манги, оценки, список желаемого и статистика хранятся онлайн и
            синхронизируются между всеми устройствами.
          </p>
          <button
            type="button"
            onClick={onOpenAuth}
            className="mt-6 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-[#D93829] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#C22F21] sm:min-h-0 sm:w-auto dark:bg-[#F05243] dark:hover:bg-[#D93829]"
          >
            <LogIn className="h-4 w-4" />
            <span>Войти или зарегистрироваться</span>
          </button>
        </section>
      </div>
    );
  }

  if (!isCloudVerified) {
    return (
      <div className="space-y-5 pb-10 sm:space-y-6 sm:pb-14">
        <section className="flex flex-col justify-between gap-4 rounded-2xl border border-[#E4E7EC] bg-white p-4 sm:flex-row sm:items-center sm:gap-6 sm:p-8 dark:border-[#232832] dark:bg-[#15181E]">
          <div className="flex items-center gap-4 sm:gap-5">
            <AvatarImage
              src={profile.avatarUrl}
              name={profile.displayName}
              className="h-14 w-14 sm:h-20 sm:w-20"
            />
            <div className="min-w-0">
              <h1 className="truncate text-lg font-bold tracking-tight text-[#111318] sm:text-xl dark:text-[#F3F5F8]">
                {profile.displayName}
              </h1>
              {profile.username && (
                <p className="mt-0.5 truncate font-mono text-[13px] text-[#646B7A] dark:text-[#8B93A3]">
                  @{profile.username}
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              void onSignOut();
            }}
            disabled={authBusy}
            className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-lg border border-[#D8DCE3] bg-white px-3.5 py-2 text-[13px] font-semibold text-[#525866] transition-colors hover:bg-[#F2F4F7] hover:text-[#111318] disabled:opacity-60 sm:min-h-0 sm:w-auto sm:self-center dark:border-[#2A303C] dark:bg-[#1B1F27] dark:text-[#949BA8] dark:hover:bg-[#232832] dark:hover:text-[#F3F5F8]"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Выйти</span>
          </button>
        </section>

        <section className="flex flex-col justify-between gap-4 rounded-xl border border-amber-500/35 bg-amber-500/10 p-4 sm:flex-row sm:items-center sm:p-5">
          <div className="flex items-start gap-3">
            <Mail className="mt-0.5 h-5 w-5 shrink-0 text-amber-700 dark:text-amber-300" />
            <div className="space-y-1 text-[13px]">
              <p className="font-semibold text-[#111318] dark:text-[#F3F5F8]">
                Подтвердите почту для активации онлайн-профиля
              </p>
              <p className="text-[#525866] dark:text-[#949BA8]">
                Перейдите по ссылке из письма, затем нажмите кнопку проверки.
              </p>
              {verifyNotice && (
                <p className="font-medium text-emerald-700 dark:text-emerald-300">
                  {verifyNotice}
                </p>
              )}
              {verifyError && (
                <p className="font-medium text-[#D93829] dark:text-[#F05243]">
                  {verifyError}
                </p>
              )}
            </div>
          </div>
          <div className="grid w-full shrink-0 grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:items-center">
            <button
              type="button"
              disabled={authBusy}
              onClick={async () => {
                setVerifyError(null);
                setVerifyNotice(null);
                try {
                  const ok = await onRefreshVerification();
                  if (!ok) {
                    setVerifyError('Почта ещё не подтверждена. Откройте письмо и попробуйте снова.');
                  }
                } catch (err) {
                  setVerifyError(formatFirebaseAuthError(err));
                }
              }}
              className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg bg-[#111318] px-3 py-2 text-[13px] font-semibold text-white transition-colors hover:bg-[#232832] disabled:opacity-60 sm:min-h-0 dark:bg-[#F3F5F8] dark:text-[#111318] dark:hover:bg-white"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Проверить</span>
            </button>
            <button
              type="button"
              disabled={authBusy}
              onClick={async () => {
                setVerifyError(null);
                setVerifyNotice(null);
                try {
                  await onResendVerification();
                  setVerifyNotice('Письмо отправлено повторно.');
                } catch (err) {
                  setVerifyError(formatFirebaseAuthError(err));
                }
              }}
              className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg border border-amber-500/40 bg-white/80 px-3 py-2 text-[13px] font-semibold text-[#111318] transition-colors hover:bg-white disabled:opacity-60 sm:min-h-0 dark:bg-[#15181E]/80 dark:text-[#F3F5F8] dark:hover:bg-[#15181E]"
            >
              <span>Отправить снова</span>
            </button>
          </div>
        </section>
      </div>
    );
  }

  // Donut chart geometry
  const donutRadius = 54;
  const donutCircumference = 2 * Math.PI * donutRadius;
  const hoveredGenreObj = hoveredGenre
    ? genreBreakdown.items.find((g) => g.name === hoveredGenre) || null
    : null;
  const donutCenterItem = hoveredGenreObj || genreBreakdown.items[0] || null;

  const maxRatingBucket = Math.max(1, ...stats.ratingBuckets);

  return (
    <>
      {/* ====================================================================
          MOBILE / TABLET PROFILE (< lg): Preserved untouched per user rule
         ==================================================================== */}
      <div className="space-y-7 pb-10 sm:space-y-10 sm:pb-14 lg:hidden">
        {/* Mobile Profile Header */}
        <section className="flex flex-col justify-between gap-4 rounded-2xl border border-[#E4E7EC] bg-white p-4 sm:flex-row sm:items-center sm:gap-6 sm:p-8 dark:border-[#232832] dark:bg-[#15181E]">
          <div className="flex items-start gap-4 sm:gap-5">
            <AvatarImage
              src={profile.avatarUrl}
              name={profile.displayName}
              className="h-16 w-16 sm:h-24 sm:w-24"
            />
            <div className="min-w-0">
              <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 sm:gap-x-3 sm:gap-y-1">
                <h1 className="text-xl font-bold tracking-tight text-[#111318] sm:text-2xl dark:text-[#F3F5F8]">
                  {profile.displayName}
                </h1>
                <span className="font-mono text-[13px] text-[#646B7A] dark:text-[#8B93A3]">
                  @{profile.username}
                </span>
              </div>
              {profile.bio && (
                <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-[#525866] sm:mt-2 dark:text-[#949BA8]">
                  {profile.bio}
                </p>
              )}
            </div>
          </div>

          <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:items-center sm:self-center">
            <button
              type="button"
              onClick={onEditProfile}
              className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg border border-[#D8DCE3] bg-white px-3.5 py-2 text-[13px] font-semibold text-[#111318] transition-colors hover:bg-[#F2F4F7] whitespace-nowrap shrink-0 sm:min-h-0 dark:border-[#2A303C] dark:bg-[#1B1F27] dark:text-[#F3F5F8] dark:hover:bg-[#232832]"
            >
              <Settings className="h-4 w-4" />
              <span>Настройки</span>
            </button>
            <button
              type="button"
              onClick={() => {
                void onSignOut();
              }}
              disabled={authBusy}
              className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg border border-[#D8DCE3] bg-white px-3.5 py-2 text-[13px] font-semibold text-[#525866] transition-colors hover:bg-[#F2F4F7] hover:text-[#111318] disabled:opacity-60 whitespace-nowrap shrink-0 sm:min-h-0 dark:border-[#2A303C] dark:bg-[#1B1F27] dark:text-[#949BA8] dark:hover:bg-[#232832] dark:hover:text-[#F3F5F8]"
            >
              <LogOut className="h-4 w-4" />
              <span>Выйти</span>
            </button>
          </div>
        </section>

        {/* Mobile Overview: Compact 2x2 KPI tiles + Activity Timeline */}
        <section className="space-y-4">
          <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={() => onNavigateShelf('owned')}
              className="flex flex-col justify-between rounded-2xl border border-[#E4E7EC] bg-white p-3.5 text-left transition-colors active:bg-[#F8F9FA] sm:p-4 dark:border-[#232832] dark:bg-[#15181E] dark:active:bg-[#1B1F27]"
            >
              <div className="flex items-center justify-between text-xs font-medium text-[#525866] dark:text-[#949BA8]">
                <span>Коллекция</span>
                <Check className="h-3.5 w-3.5 text-[#15803D] dark:text-[#4ADE80]" />
              </div>
              <div className="mt-2.5 flex items-baseline gap-1.5">
                <span className="font-mono text-2xl font-semibold text-[#111318] dark:text-[#F3F5F8] tabular-nums">
                  {stats.ownedCount}
                </span>
                <span className="text-xs text-[#646B7A]">
                  {pluralRu(stats.ownedCount, 'том', 'тома', 'томов')}
                </span>
              </div>
              <p className="mt-1 truncate font-mono text-[11px] text-[#646B7A] dark:text-[#8B93A3] tabular-nums">
                {stats.ownedSeriesCount} сер. · {stats.ownedOneshots} ванш.
              </p>
            </button>

            <button
              type="button"
              onClick={() => onNavigateShelf('read')}
              className="flex flex-col justify-between rounded-2xl border border-[#E4E7EC] bg-white p-3.5 text-left transition-colors active:bg-[#F8F9FA] sm:p-4 dark:border-[#232832] dark:bg-[#15181E] dark:active:bg-[#1B1F27]"
            >
              <div className="flex items-center justify-between text-xs font-medium text-[#525866] dark:text-[#949BA8]">
                <span>Прочитано</span>
                <Bookmark className="h-3.5 w-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
              </div>
              <div className="mt-2.5 flex items-baseline gap-1.5">
                <span className="font-mono text-2xl font-semibold text-[#111318] dark:text-[#F3F5F8] tabular-nums">
                  {stats.readCount}
                </span>
                <span className="text-xs text-[#646B7A]">
                  {pluralRu(stats.readCount, 'том', 'тома', 'томов')}
                </span>
              </div>
              <p className="mt-1 truncate font-mono text-[11px] text-[#646B7A] dark:text-[#8B93A3] tabular-nums">
                {stats.readPages} стр.
              </p>
            </button>

            <button
              type="button"
              onClick={() => onNavigateShelf('wishlist')}
              className="flex flex-col justify-between rounded-2xl border border-[#E4E7EC] bg-white p-3.5 text-left transition-colors active:bg-[#F8F9FA] sm:p-4 dark:border-[#232832] dark:bg-[#15181E] dark:active:bg-[#1B1F27]"
            >
              <div className="flex items-center justify-between text-xs font-medium text-[#525866] dark:text-[#949BA8]">
                <span>Желаемое</span>
                <Heart className="h-3.5 w-3.5 text-[#D93829] dark:text-[#F05243]" />
              </div>
              <div className="mt-2.5 flex items-baseline gap-1.5">
                <span className="font-mono text-2xl font-semibold text-[#111318] dark:text-[#F3F5F8] tabular-nums">
                  {stats.wishlistCount}
                </span>
                <span className="text-xs text-[#646B7A]">
                  {pluralRu(stats.wishlistCount, 'том', 'тома', 'томов')}
                </span>
              </div>
              <p className="mt-1 truncate text-[11px] text-[#646B7A] dark:text-[#8B93A3]">
                {stats.missingInStarted > 0
                  ? `${stats.missingInStarted} ${pluralRu(stats.missingInStarted, 'том', 'тома', 'томов')} докупить`
                  : 'Все серии собраны'}
              </p>
            </button>

            <div className="flex flex-col justify-between rounded-2xl border border-[#E4E7EC] bg-white p-3.5 text-left sm:p-4 dark:border-[#232832] dark:bg-[#15181E]">
              <div className="flex items-center justify-between text-xs font-medium text-[#525866] dark:text-[#949BA8]">
                <span>Средняя оценка</span>
                <Star className="h-3.5 w-3.5 text-[#D97706] dark:text-[#FBBF24]" />
              </div>
              <div className="mt-2.5 flex items-baseline gap-1.5">
                <span className="font-mono text-2xl font-semibold text-[#111318] dark:text-[#F3F5F8] tabular-nums">
                  {stats.avgRating}
                </span>
                <span className="font-mono text-xs text-[#646B7A]">/ 10</span>
              </div>
              <p className="mt-1 truncate font-mono text-[11px] text-[#646B7A] dark:text-[#8B93A3] tabular-nums">
                {stats.ratedCount > 0
                  ? `${stats.ratedCount} ${pluralRu(stats.ratedCount, 'оценка', 'оценки', 'оценок')}`
                  : 'Пока нет оценок'}
              </p>
            </div>
          </div>

          {/* Mobile Earned Series Medals Showcase */}
          <ProfileMedalsShowcase
            seriesMedals={allSeriesMedalStates}
            completedFinishedCount={completedFinishedSeriesCount}
            onInspectMedal={setActiveMedal}
            onOpenSeriesMap={() => onNavigateShelf('series_map')}
          />

          {/* Mobile Activity Timeline */}
          <div className="flex flex-col rounded-2xl border border-[#E4E7EC] bg-white dark:border-[#232832] dark:bg-[#15181E]">
            <div className="flex items-center justify-between border-b border-[#ECEEF2] px-4 py-3 dark:border-[#232832]">
              <h2 className="text-[15px] font-semibold text-[#111318] dark:text-[#F3F5F8]">
                Лента активности
              </h2>
              <Activity className="h-4 w-4 text-[#646B7A]" aria-hidden="true" />
            </div>

            {activityGroups.length === 0 ? (
              <div className="px-4 py-8 text-center">
                <p className="text-sm leading-relaxed text-[#525866] dark:text-[#949BA8]">
                  Пока нет действий — отмечайте тома в коллекцию, прочитанное или ставьте оценки.
                </p>
              </div>
            ) : (
              <div className="thin-scrollbar max-h-[260px] space-y-3 overflow-y-auto px-3.5 py-3">
                {activityGroups.map((group) => (
                  <div key={group.label} className="space-y-1.5">
                    <div className="px-1 text-xs font-semibold text-[#646B7A] dark:text-[#8B93A3]">
                      {group.label}
                    </div>
                    <ul className="space-y-1.5">
                      {group.items.map((act) => {
                        const targetVol = volumeById.get(act.volumeId);
                        const meta = getActivityMeta(act.type);
                        const hasVolNum =
                          act.volumeNumber !== undefined &&
                          act.volumeNumber !== null &&
                          String(act.volumeNumber).trim() !== '' &&
                          !(targetVol && targetVol.oneshot === true);
                        const titleLabel = `${act.volumeTitle}${hasVolNum ? ` #${act.volumeNumber}` : ''}`;

                        const innerContent = (
                          <>
                            <span
                              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${meta.badgeClass}`}
                            >
                              {meta.icon}
                            </span>
                            <div className="min-w-0 flex-1">
                              <p
                                title={titleLabel}
                                className="truncate text-[13px] font-semibold text-[#111318] dark:text-[#F3F5F8]"
                              >
                                {titleLabel}
                              </p>
                              <p className="truncate text-xs text-[#525866] dark:text-[#949BA8]">
                                {describeActivity(act)}
                              </p>
                            </div>
                            <time className="shrink-0 font-mono text-xs text-[#646B7A] dark:text-[#8B93A3] tabular-nums">
                              {formatTimeRu(act.createdAtMs)}
                            </time>
                          </>
                        );

                        return (
                          <li key={act.id}>
                            {targetVol ? (
                              <button
                                type="button"
                                onClick={() => onOpenVolume(targetVol)}
                                className="flex min-h-[48px] w-full items-center gap-3 rounded-xl border border-[#ECEEF2] bg-[#F8F9FA] px-3 py-2 text-left transition-colors active:bg-[#ECEEF2] dark:border-[#232832] dark:bg-[#101318] dark:active:bg-[#191D24]"
                              >
                                {innerContent}
                              </button>
                            ) : (
                              <div className="flex min-h-[48px] w-full items-center gap-3 rounded-xl border border-[#ECEEF2] bg-[#F8F9FA] px-3 py-2 dark:border-[#232832] dark:bg-[#101318]">
                                {innerContent}
                              </div>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Mobile Recently Read */}
        {recentRead.length > 0 && (
          <section className="space-y-4">
            <div className="flex items-center justify-between border-b border-[#E4E7EC] pb-3 dark:border-[#232832]">
              <h2 className="text-base font-bold tracking-tight text-[#111318] sm:text-lg dark:text-[#F3F5F8]">
                Недавно прочитано
              </h2>
              <button
                type="button"
                onClick={() => onNavigateShelf('read')}
                className="inline-flex items-center gap-1 text-[13px] font-semibold text-[#D93829] hover:underline whitespace-nowrap shrink-0 dark:text-[#F05243]"
              >
                <span>Всё прочитанное</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="no-scrollbar -mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-1 sm:hidden">
              {recentRead.map((vol) => (
                <div key={vol.id} className="w-[112px] shrink-0 snap-start">
                  <VolumeCard
                    volume={vol}
                    entry={collection[vol.id]}
                    viewStyle="cards"
                    onOpen={onOpenVolume}
                    onToggleOwned={onToggleOwned}
                    onToggleRead={onToggleRead}
                    onToggleWishlist={onToggleWishlist}
                    onContextMenu={onContextMenu}
                  />
                </div>
              ))}
            </div>
            <div className="hidden gap-x-3 gap-y-5 sm:grid sm:grid-cols-4 md:grid-cols-5">
              {recentRead.map((vol) => (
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

        {/* Mobile Top Rated */}
        {topRated.length > 0 && (
          <section className="space-y-4">
            <div className="border-b border-[#E4E7EC] pb-3 dark:border-[#232832]">
              <h2 className="text-base font-bold tracking-tight text-[#111318] sm:text-lg dark:text-[#F3F5F8]">
                Лучшие оценки
              </h2>
            </div>
            <div className="no-scrollbar -mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-1 sm:hidden">
              {topRated.map((vol) => (
                <div key={vol.id} className="w-[112px] shrink-0 snap-start">
                  <VolumeCard
                    volume={vol}
                    entry={collection[vol.id]}
                    viewStyle="cards"
                    onOpen={onOpenVolume}
                    onToggleOwned={onToggleOwned}
                    onToggleRead={onToggleRead}
                    onToggleWishlist={onToggleWishlist}
                    onContextMenu={onContextMenu}
                  />
                </div>
              ))}
            </div>
            <div className="hidden gap-x-3 gap-y-5 sm:grid sm:grid-cols-4 md:grid-cols-5">
              {topRated.map((vol) => (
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

        {/* Mobile Favorite Authors & Publishers */}
        {(favoriteAuthors.length > 0 || favoritePublishers.length > 0) && (
          <section className="grid grid-cols-1 gap-6 sm:gap-5">
            {favoriteAuthors.length > 0 && (
              <div className="space-y-3">
                <div className="flex items-baseline justify-between gap-2 border-b border-[#E4E7EC] pb-2.5 dark:border-[#232832]">
                  <h2 className="text-base font-bold text-[#111318] dark:text-[#F3F5F8]">
                    Любимые авторы
                  </h2>
                  <span className="font-mono text-xs text-[#646B7A] tabular-nums dark:text-[#8B93A3]">
                    {totalOwnedAuthorsCount}{' '}
                    {pluralRu(totalOwnedAuthorsCount, 'автор', 'автора', 'авторов')}
                  </span>
                </div>

                <div className="flex flex-col gap-2.5">
                  {favoriteAuthors.map((item, rankIdx) => {
                    const rankStyle =
                      PODIUM_RANK_STYLES[rankIdx] ?? PODIUM_RANK_STYLES[PODIUM_RANK_STYLES.length - 1];
                    return (
                      <button
                        key={item.name}
                        type="button"
                        onClick={() => onOpenAuthor(item.name)}
                        className="group relative w-full overflow-hidden rounded-2xl border border-[#E4E7EC] bg-white p-3.5 text-left transition-colors hover:border-[#C5CBD6] dark:border-[#232832] dark:bg-[#15181E] dark:hover:border-[#38404F]"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex min-w-0 flex-1 items-start gap-3">
                            <AvatarImage
                              src={item.photo}
                              name={item.name}
                              className="h-14 w-14"
                              initialsClassName="text-base"
                            />
                            <div className="min-w-0 flex-1">
                              <p className="flex flex-wrap items-center gap-x-1.5 font-mono text-[11px] tabular-nums">
                                <span className={rankStyle.className}>{rankStyle.label}</span>
                                <span aria-hidden="true" className="text-[#B5BCC8] dark:text-[#4B5363]">
                                  ·
                                </span>
                                <span className="text-[#646B7A] dark:text-[#8B93A3]">
                                  {item.sharePct}% полки
                                </span>
                                {item.avgRating && (
                                  <>
                                    <span
                                      aria-hidden="true"
                                      className="text-[#B5BCC8] dark:text-[#4B5363]"
                                    >
                                      ·
                                    </span>
                                    <span className="inline-flex items-center gap-0.5 font-semibold text-[#B45309] dark:text-[#FBBF24]">
                                      <Star className="h-2.5 w-2.5 fill-current" aria-hidden="true" />
                                      {item.avgRating}
                                    </span>
                                  </>
                                )}
                              </p>
                              <p className="mt-0.5 truncate text-[15px] font-bold text-[#111318] transition-colors group-hover:text-[#D93829] dark:text-[#F3F5F8] dark:group-hover:text-[#F05243]">
                                {item.name}
                              </p>
                              <p className="mt-0.5 truncate text-xs text-[#525866] tabular-nums dark:text-[#949BA8]">
                                <span className="font-mono font-semibold text-[#111318] dark:text-[#F3F5F8]">
                                  {item.count} {pluralRu(item.count, 'том', 'тома', 'томов')}
                                </span>
                                {' · '}
                                {item.seriesCount}{' '}
                                {pluralRu(item.seriesCount, 'тайтл', 'тайтла', 'тайтлов')}
                                {' · '}
                                прочитано {item.readCount}
                              </p>
                              {item.topSeries.length > 0 && (
                                <p className="mt-1 truncate text-[11px] text-[#646B7A] dark:text-[#8B93A3]">
                                  {item.topSeries.join(' · ')}
                                </p>
                              )}
                            </div>
                          </div>

                          {item.sampleVolumes.length > 0 && (
                            <div className="hidden shrink-0 items-center -space-x-3 pt-0.5 sm:flex">
                              {item.sampleVolumes.map((v, idx) => (
                                <div
                                  key={v.id}
                                  style={{ zIndex: item.sampleVolumes.length - idx }}
                                  className="w-[38px] overflow-hidden rounded-md border border-white bg-[#ECEEF2] shadow-xs dark:border-[#15181E] dark:bg-[#1B1F27]"
                                >
                                  <MangaCover volume={v} variant="mini" />
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {favoritePublishers.length > 0 && (
              <div className="space-y-3">
                <div className="flex items-baseline justify-between gap-2 border-b border-[#E4E7EC] pb-2.5 dark:border-[#232832]">
                  <h2 className="text-base font-bold text-[#111318] dark:text-[#F3F5F8]">
                    Любимые издательства
                  </h2>
                  <span className="font-mono text-xs text-[#646B7A] tabular-nums dark:text-[#8B93A3]">
                    {totalOwnedPublishersCount}{' '}
                    {pluralRu(
                      totalOwnedPublishersCount,
                      'издательство',
                      'издательства',
                      'издательств'
                    )}
                  </span>
                </div>

                <div className="flex flex-col gap-2.5">
                  {favoritePublishers.map((item, rankIdx) => {
                    const rankStyle =
                      PODIUM_RANK_STYLES[rankIdx] ?? PODIUM_RANK_STYLES[PODIUM_RANK_STYLES.length - 1];
                    return (
                      <button
                        key={item.name}
                        type="button"
                        onClick={() => onOpenPublisher(item.name)}
                        className="group relative w-full overflow-hidden rounded-2xl border border-[#E4E7EC] bg-white p-3.5 text-left transition-colors hover:border-[#C5CBD6] dark:border-[#232832] dark:bg-[#15181E] dark:hover:border-[#38404F]"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex min-w-0 flex-1 items-start gap-3">
                            <AvatarImage
                              src={item.photo}
                              name={item.name}
                              shape="rounded"
                              className="h-14 w-14"
                              initialsClassName="text-base"
                            />
                            <div className="min-w-0 flex-1">
                              <p className="flex flex-wrap items-center gap-x-1.5 font-mono text-[11px] tabular-nums">
                                <span className={rankStyle.className}>{rankStyle.label}</span>
                                <span aria-hidden="true" className="text-[#B5BCC8] dark:text-[#4B5363]">
                                  ·
                                </span>
                                <span className="text-[#646B7A] dark:text-[#8B93A3]">
                                  {item.sharePct}% полки
                                </span>
                                {item.avgRating && (
                                  <>
                                    <span
                                      aria-hidden="true"
                                      className="text-[#B5BCC8] dark:text-[#4B5363]"
                                    >
                                      ·
                                    </span>
                                    <span className="inline-flex items-center gap-0.5 font-semibold text-[#B45309] dark:text-[#FBBF24]">
                                      <Star className="h-2.5 w-2.5 fill-current" aria-hidden="true" />
                                      {item.avgRating}
                                    </span>
                                  </>
                                )}
                              </p>
                              <p className="mt-0.5 truncate text-[15px] font-bold text-[#111318] transition-colors group-hover:text-[#D93829] dark:text-[#F3F5F8] dark:group-hover:text-[#F05243]">
                                {item.name}
                              </p>
                              <p className="mt-0.5 truncate text-xs text-[#525866] tabular-nums dark:text-[#949BA8]">
                                <span className="font-mono font-semibold text-[#111318] dark:text-[#F3F5F8]">
                                  {item.count} {pluralRu(item.count, 'том', 'тома', 'томов')}
                                </span>
                                {' · '}
                                {item.seriesCount}{' '}
                                {pluralRu(item.seriesCount, 'тайтл', 'тайтла', 'тайтлов')}
                                {' · '}
                                прочитано {item.readCount}
                              </p>
                              {item.topSeries.length > 0 && (
                                <p className="mt-1 truncate text-[11px] text-[#646B7A] dark:text-[#8B93A3]">
                                  {item.topSeries.join(' · ')}
                                </p>
                              )}
                            </div>
                          </div>

                          {item.sampleVolumes.length > 0 && (
                            <div className="hidden shrink-0 items-center -space-x-3 pt-0.5 sm:flex">
                              {item.sampleVolumes.map((v, idx) => (
                                <div
                                  key={v.id}
                                  style={{ zIndex: item.sampleVolumes.length - idx }}
                                  className="w-[38px] overflow-hidden rounded-md border border-white bg-[#ECEEF2] shadow-xs dark:border-[#15181E] dark:bg-[#1B1F27]"
                                >
                                  <MangaCover volume={v} variant="mini" />
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </section>
        )}
      </div>

      {/* ====================================================================
          DESKTOP PROFILE (lg:): Rich Visual Collector's Dossier
         ==================================================================== */}
      <div className="hidden space-y-6 pb-14 lg:block">
        {/* 1. COVER-MOSAIC HERO CARD + INTEGRATED 5-METRIC BAR */}
        <section className="overflow-hidden rounded-2xl border border-[#E4E7EC] bg-white dark:border-[#232832] dark:bg-[#15181E]">
          {/* Original-height Hero Header + Right-side Actions & Borderless Text-only Activity Stream */}
          <div className="relative">
            {/* Visual Cover Mosaic Banner (original h-44 height) */}
            <div className="relative h-44 overflow-hidden bg-[#ECEEF2] dark:bg-[#101318]">
              {heroMosaicCovers.length > 0 && (
                <div
                  aria-hidden="true"
                  className="grid h-full w-full grid-cols-10 gap-0 opacity-90"
                >
                  {heroMosaicCovers.map((vol) => (
                    <div key={vol.id} className="h-full min-w-0 overflow-hidden">
                      <MangaCover
                        volume={vol}
                        variant="strip"
                        className="aspect-auto! h-full w-full scale-[1.01]"
                      />
                    </div>
                  ))}
                </div>
              )}

              {/* Editorial contrast gradient scrim blending mosaic into card surface */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-gradient-to-t from-white via-white/75 to-black/15 dark:from-[#15181E] dark:via-[#15181E]/75 dark:to-black/30"
              />
              {/* Soft right-side feather so bare activity text remains crisp over mosaic */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 right-0 w-[48%] bg-gradient-to-l from-white/92 via-white/65 to-transparent dark:from-[#15181E]/92 dark:via-[#15181E]/65 dark:to-transparent"
              />
            </div>

            {/* Identity Strip overlapping banner edge */}
            <div className="relative -mt-14 px-7 pb-5">
              <div className="w-full min-w-0 pr-[355px] xl:pr-[430px]">
                <div className="flex w-full min-w-0 items-start gap-5">
                  <div className="shrink-0 rounded-full ring-4 ring-white dark:ring-[#15181E]">
                    <AvatarImage
                      src={profile.avatarUrl}
                      name={profile.displayName}
                      className="h-28 w-28"
                      initialsClassName="text-3xl"
                    />
                  </div>
                  <div className="min-w-0 flex-1 pt-8">
                    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                      <h1 className="text-2xl font-bold tracking-tight text-[#111318] dark:text-[#F3F5F8]">
                        {profile.displayName}
                      </h1>
                      <span className="font-mono text-sm text-[#646B7A] dark:text-[#8B93A3]">
                        @{profile.username}
                      </span>
                    </div>
                    {profile.bio && (
                      <p className="mt-1.5 text-sm leading-relaxed text-[#525866] dark:text-[#949BA8]">
                        {profile.bio}
                      </p>
                    )}
                  </div>
                </div>

                {/* Recent earned medals spanning full width from left edge to activity feed */}
                <ProfileRecentMedalsBar
                  recentMedals={recentEarnedMedals}
                  totalMedalsCount={totalAvailableMedalsCount}
                  onInspectMedal={setActiveMedal}
                  onOpenAllMedals={() => switchProfileTab('medals', true)}
                />
              </div>
            </div>

            {/* Right column: Floating action buttons + Borderless text-only Activity Feed */}
            <div className="absolute top-4 right-5 bottom-4 z-10 flex w-[340px] flex-col xl:w-[410px]">
              <div className="flex shrink-0 items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={onEditProfile}
                  className="inline-flex items-center gap-2 rounded-lg border border-white/60 bg-white/85 px-3.5 py-2 text-[13px] font-semibold text-[#111318] backdrop-blur-md transition-colors hover:bg-white dark:border-white/10 dark:bg-[#15181E]/85 dark:text-[#F3F5F8] dark:hover:bg-[#1B1F27]"
                >
                  <Settings className="h-4 w-4" />
                  <span>Настройки</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void onSignOut();
                  }}
                  disabled={authBusy}
                  className="inline-flex items-center gap-2 rounded-lg border border-white/60 bg-white/85 px-3.5 py-2 text-[13px] font-semibold text-[#525866] backdrop-blur-md transition-colors hover:bg-white hover:text-[#111318] disabled:opacity-60 dark:border-white/10 dark:bg-[#15181E]/85 dark:text-[#949BA8] dark:hover:bg-[#1B1F27] dark:hover:text-[#F3F5F8]"
                >
                  <LogOut className="h-4 w-4" />
                  <span>Выйти</span>
                </button>
              </div>

              {/* Borderless text-only Activity Stream */}
              <div className="mt-3 flex min-h-0 flex-1 flex-col">
                <div className="flex shrink-0 items-center justify-between gap-2 pb-1">
                  <h2 className="text-[11px] font-semibold text-[#525866] dark:text-[#949BA8]">
                    Лента активности
                  </h2>
                  <Activity className="h-3.5 w-3.5 text-[#646B7A] dark:text-[#8B93A3]" aria-hidden="true" />
                </div>

                {activityGroups.length === 0 ? (
                  <p className="mt-1 text-xs leading-relaxed text-[#646B7A] dark:text-[#8B93A3]">
                    Пока нет событий — отмечайте тома в коллекцию, прочитанное или ставьте оценки.
                  </p>
                ) : (
                  <ul className="thin-scrollbar mt-0.5 min-h-0 flex-1 space-y-1 overflow-y-auto pr-1">
                    {activityGroups.flatMap((group) =>
                      group.items.map((act) => {
                        const targetVol = volumeById.get(act.volumeId);
                        const meta = getActivityMeta(act.type);
                        const hasVolNum =
                          act.volumeNumber !== undefined &&
                          act.volumeNumber !== null &&
                          String(act.volumeNumber).trim() !== '' &&
                          !(targetVol && targetVol.oneshot === true);
                        const titleLabel = `${act.volumeTitle}${hasVolNum ? ` #${act.volumeNumber}` : ''}`;
                        const timeLabel =
                          group.label === 'Сегодня'
                            ? formatTimeRu(act.createdAtMs)
                            : group.label;

                        const lineContent = (
                          <>
                            <span
                              aria-hidden="true"
                              className={`h-1.5 w-1.5 shrink-0 rounded-full ${meta.dotClass}`}
                            />
                            <span
                              title={`${titleLabel} — ${describeActivity(act)}`}
                              className="min-w-0 flex-1 truncate text-xs"
                            >
                              <span
                                className={`font-semibold text-[#111318] dark:text-[#F3F5F8] ${
                                  targetVol
                                    ? 'transition-colors group-hover:text-[#D93829] dark:group-hover:text-[#F05243]'
                                    : ''
                                }`}
                              >
                                {titleLabel}
                              </span>
                              <span className="mx-1 text-[#9AA2B1] dark:text-[#5B6373]">·</span>
                              <span className="text-[#525866] dark:text-[#949BA8]">
                                {describeActivity(act)}
                              </span>
                            </span>
                            <time className="shrink-0 font-mono text-[10px] text-[#646B7A] tabular-nums dark:text-[#8B93A3]">
                              {timeLabel}
                            </time>
                          </>
                        );

                        return (
                          <li key={act.id}>
                            {targetVol ? (
                              <button
                                type="button"
                                onClick={() => onOpenVolume(targetVol)}
                                className="group flex w-full items-center gap-2 py-0.5 text-left"
                              >
                                {lineContent}
                              </button>
                            ) : (
                              <div className="flex w-full items-center gap-2 py-0.5">
                                {lineContent}
                              </div>
                            )}
                          </li>
                        );
                      })
                    )}
                  </ul>
                )}
              </div>
            </div>
          </div>

          {/* Unique Living Collector Facts Strip (no duplication of Коллекция / Прочитано / Желаемое) */}
          <div className="grid grid-cols-4 divide-x divide-[#ECEEF2] border-t border-[#ECEEF2] bg-[#FAFBFD] dark:divide-[#232832] dark:border-[#232832] dark:bg-[#12151B]">
            <div className="px-6 py-3.5">
              <p className="text-[11px] font-medium text-[#646B7A] dark:text-[#8B93A3]">
                Длина полки
              </p>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="font-mono text-lg font-bold text-[#111318] tabular-nums dark:text-[#F3F5F8]">
                  ≈ {stats.shelfMeters.toFixed(2)} м
                </span>
                <span className="truncate font-mono text-[11px] text-[#646B7A] tabular-nums dark:text-[#8B93A3]">
                  {stats.ownedSeriesCount} сер. · {stats.ownedOneshots} ванш.
                </span>
              </div>
            </div>

            <div className="px-6 py-3.5">
              <p className="text-[11px] font-medium text-[#646B7A] dark:text-[#8B93A3]">
                Объём чтения
              </p>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="font-mono text-lg font-bold text-[#111318] tabular-nums dark:text-[#F3F5F8]">
                  {stats.readPages.toLocaleString('ru-RU')} стр.
                </span>
                <span className="truncate font-mono text-[11px] text-[#646B7A] tabular-nums dark:text-[#8B93A3]">
                  ≈ {stats.readHours} ч
                </span>
              </div>
            </div>

            <div className="px-6 py-3.5">
              <p className="text-[11px] font-medium text-[#646B7A] dark:text-[#8B93A3]">
                Серии собраны
              </p>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="font-mono text-lg font-bold text-[#111318] tabular-nums dark:text-[#F3F5F8]">
                  {stats.completedSeriesCount}
                  <span className="text-sm font-medium text-[#646B7A] dark:text-[#8B93A3]">
                    {' '}
                    / {stats.startedSeriesCount}
                  </span>
                </span>
                <span className="truncate font-mono text-[11px] text-[#646B7A] tabular-nums dark:text-[#8B93A3]">
                  {stats.seriesFillPct}% полноты
                </span>
              </div>
            </div>

            <div className="px-6 py-3.5">
              <p className="text-[11px] font-medium text-[#646B7A] dark:text-[#8B93A3]">
                Средняя оценка
              </p>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="font-mono text-lg font-bold text-[#111318] tabular-nums dark:text-[#F3F5F8]">
                  {stats.avgRating}
                  <span className="text-sm font-medium text-[#646B7A] dark:text-[#8B93A3]">
                    {' '}
                    / 10
                  </span>
                </span>
                <span className="truncate font-mono text-[11px] text-[#646B7A] tabular-nums dark:text-[#8B93A3]">
                  {stats.ratedCount > 0
                    ? `${stats.ratedCount} ${pluralRu(stats.ratedCount, 'оценка', 'оценки', 'оценок')}`
                    : 'нет оценок'}
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* PROFILE INTERNAL NAVIGATION TABS — single dedicated place for list navigation & counters */}
        <div
          ref={tabsBarRef}
          className="scroll-mt-20 flex items-center justify-between gap-4 border-b border-[#E4E7EC] dark:border-[#232832]"
        >
          <nav aria-label="Разделы профиля" className="-mb-px flex items-center gap-6">
            {(
              [
                { id: 'overview', label: 'Обзор', count: null },
                { id: 'owned', label: 'Коллекция', count: allRecentOwned.length },
                { id: 'read', label: 'Прочитанное', count: allRecentRead.length },
                { id: 'wishlist', label: 'Желаемое', count: allWishlist.length },
                { id: 'medals', label: 'Медали', count: recentEarnedMedals.length },
                {
                  id: 'comments',
                  label: 'Комментарии',
                  count: userCommentsLoaded ? userComments.length : null,
                },
              ] as const
            ).map((tab) => {
              const isActive = profileTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => switchProfileTab(tab.id)}
                  className={`relative inline-flex items-baseline gap-2 py-3 text-sm font-semibold whitespace-nowrap shrink-0 transition-colors ${
                    isActive
                      ? 'text-[#111318] dark:text-[#F3F5F8]'
                      : 'text-[#646B7A] hover:text-[#111318] dark:text-[#8B93A3] dark:hover:text-[#F3F5F8]'
                  }`}
                >
                  <span>{tab.label}</span>
                  {tab.count !== null && (
                    <span
                      className={`font-mono text-xs tabular-nums ${
                        isActive
                          ? 'text-[#D93829] dark:text-[#F05243]'
                          : 'text-[#8B93A3] dark:text-[#646B7A]'
                      }`}
                    >
                      {tab.count}
                    </span>
                  )}
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-[#D93829] dark:bg-[#F05243]"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          {profileTab !== 'overview' && (
            <button
              type="button"
              onClick={() => switchProfileTab('overview')}
              className="inline-flex items-center gap-1.5 pb-1 text-xs font-semibold text-[#525866] whitespace-nowrap shrink-0 transition-colors hover:text-[#111318] dark:text-[#949BA8] dark:hover:text-[#F3F5F8]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>К обзору профиля</span>
            </button>
          )}
        </div>

        {/* DEDICATED MEDALS / COMMENTS TAB OR FULL LIST VIEW FOR ACTIVE PROFILE TAB */}
        {profileTab === 'medals' ? (
          <ProfileMedalsShowcase
            seriesMedals={allSeriesMedalStates}
            completedFinishedCount={completedFinishedSeriesCount}
            onInspectMedal={setActiveMedal}
            onOpenSeriesMap={() => onNavigateShelf('series_map')}
          />
        ) : profileTab === 'comments' ? (
          <ProfileCommentsTab
            comments={userComments}
            loading={userCommentsLoading}
            loadingMore={userCommentsLoadingMore}
            submitting={userCommentsSubmitting}
            loaded={userCommentsLoaded}
            hasMore={userCommentsHasMore}
            loadError={userCommentsError}
            onLoadMore={() => void loadMoreUserComments()}
            onRefresh={refreshUserComments}
            onEditComment={editUserComment}
            onDeleteComment={deleteUserComment}
            volumes={volumes}
            seriesGroups={seriesGroups}
            onOpenVolume={onOpenVolume}
            onOpenSeries={onOpenSeries}
            onNavigateCatalog={() => onNavigateTab('catalog')}
          />
        ) : profileTab !== 'overview' ? (
          <section className="space-y-5">
            {/* Filter & Sort Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              {/* Mode Switcher: Тома / Серии / Ваншоты (identical to main catalog & shelf) */}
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
                    onClick={() => setTabMode(m.id)}
                    className={`h-8 rounded-md px-3 text-[13px] font-semibold transition-colors duration-150 whitespace-nowrap ${
                      tabMode === m.id
                        ? 'bg-[#111318] text-white dark:bg-[#F3F5F8] dark:text-[#111318]'
                        : 'text-[#525866] hover:text-[#111318] dark:text-[#949BA8] dark:hover:text-[#F3F5F8]'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2.5">
                {/* Inline Search */}
                <div className="relative w-64">
                  <Search
                    className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#646B7A] dark:text-[#8B93A3]"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    value={tabQuery}
                    onChange={(e) => setTabQuery(e.target.value)}
                    placeholder="Поиск в списке..."
                    className="h-9 w-full rounded-lg border border-[#D8DCE3] bg-white pr-8 pl-8 text-xs text-[#111318] placeholder-[#8B93A3] transition-colors focus:border-[#D93829] focus:outline-none dark:border-[#2A303C] dark:bg-[#15181E] dark:text-[#F3F5F8] dark:focus:border-[#F05243]"
                  />
                  {tabQuery && (
                    <button
                      type="button"
                      onClick={() => setTabQuery('')}
                      aria-label="Очистить поиск"
                      className="absolute top-1/2 right-2.5 -translate-y-1/2 text-[#646B7A] hover:text-[#111318] dark:text-[#8B93A3] dark:hover:text-[#F3F5F8]"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                {/* Sort Select */}
                <select
                  value={tabSort}
                  onChange={(e) => setTabSort(e.target.value as ProfileListSort)}
                  aria-label="Сортировка списка"
                  className="h-9 rounded-lg border border-[#D8DCE3] bg-white px-3 text-xs font-medium text-[#111318] transition-colors focus:border-[#D93829] focus:outline-none dark:border-[#2A303C] dark:bg-[#15181E] dark:text-[#F3F5F8] dark:focus:border-[#F05243]"
                >
                  <option value="recent">
                    {profileTab === 'read'
                      ? 'Недавно прочитанные'
                      : profileTab === 'owned'
                        ? 'Недавно добавленные'
                        : 'Сначала новые'}
                  </option>
                  <option value="rating_desc">Сначала с высокой оценкой</option>
                  <option value="title">По названию (А–Я)</option>
                  <option value="year_desc">По году издания</option>
                </select>
              </div>
            </div>

            {/* Full Volume / Series / Oneshot Grid */}
            {tabMode === 'series' ? (
              filteredTabSeries.length > 0 ? (
                <div className="grid grid-cols-6 gap-x-3 gap-y-5 xl:grid-cols-7">
                  {filteredTabSeries.map((series) => (
                    <SeriesCard
                      key={series.key}
                      series={series}
                      viewStyle="cards"
                      showProgress
                      metricMode={
                        profileTab === 'read'
                          ? 'read'
                          : profileTab === 'wishlist'
                            ? 'wishlist'
                            : 'owned'
                      }
                      onOpenSeries={onOpenSeries}
                    />
                  ))}
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#D8DCE3] bg-white px-6 py-14 text-center dark:border-[#262B35] dark:bg-[#15181E]">
                  <p className="text-sm font-semibold text-[#111318] dark:text-[#F3F5F8]">
                    {tabQuery.trim()
                      ? 'По вашему запросу ничего не найдено'
                      : 'Серий в этом разделе пока нет'}
                  </p>
                  <p className="mt-1 max-w-sm text-xs text-[#646B7A] dark:text-[#8B93A3]">
                    {tabQuery.trim()
                      ? 'Попробуйте изменить поисковый запрос.'
                      : 'Отмечайте тома многотомных серий в каталоге, и они появятся здесь.'}
                  </p>
                  {tabQuery.trim() && (
                    <button
                      type="button"
                      onClick={() => setTabQuery('')}
                      className="mt-4 rounded-lg border border-[#D8DCE3] bg-white px-3.5 py-2 text-xs font-semibold text-[#111318] transition-colors hover:bg-[#F2F4F7] dark:border-[#2A303C] dark:bg-[#1B1F27] dark:text-[#F3F5F8] dark:hover:bg-[#232832]"
                    >
                      Сбросить поиск
                    </button>
                  )}
                </div>
              )
            ) : filteredTabVolumes.length > 0 ? (
              <div className="grid grid-cols-6 gap-x-3 gap-y-5 xl:grid-cols-7">
                {filteredTabVolumes.map((vol) => (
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
            ) : (
              <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#D8DCE3] bg-white px-6 py-14 text-center dark:border-[#262B35] dark:bg-[#15181E]">
                <p className="text-sm font-semibold text-[#111318] dark:text-[#F3F5F8]">
                  {tabQuery.trim()
                    ? 'По вашему запросу ничего не найдено'
                    : tabMode === 'oneshots'
                      ? 'Ваншотов в этом разделе пока нет'
                      : profileTab === 'read'
                        ? 'В прочитанном пока пусто'
                        : profileTab === 'owned'
                          ? 'В коллекции пока нет томов'
                          : 'Список желаемого пуст'}
                </p>
                <p className="mt-1 max-w-sm text-xs text-[#646B7A] dark:text-[#8B93A3]">
                  {tabQuery.trim()
                    ? 'Попробуйте изменить поисковый запрос.'
                    : 'Отмечайте тома в каталоге, и они появятся в этом разделе профиля.'}
                </p>
                {tabQuery.trim() && (
                  <button
                    type="button"
                    onClick={() => setTabQuery('')}
                    className="mt-4 rounded-lg border border-[#D8DCE3] bg-white px-3.5 py-2 text-xs font-semibold text-[#111318] transition-colors hover:bg-[#F2F4F7] dark:border-[#2A303C] dark:bg-[#1B1F27] dark:text-[#F3F5F8] dark:hover:bg-[#232832]"
                  >
                    Сбросить поиск
                  </button>
                )}
              </div>
            )}
          </section>
        ) : (
          <>
        {/* 2. THREE LARGE TASTE & STATUS SHOWCASE TILES (Любимый том · Последнее прочитанное · Ближайшая цель) */}
        <section className="grid grid-cols-3 gap-5">
          {/* Tile 1: Favorite / Highest-rated Volume */}
          {(() => {
            const favVol = allTopRated[0] || null;
            const favEntry = favVol ? collection[favVol.id] : undefined;
            const favRating = favEntry?.rating || 0;
            return (
              <LatestVolumeTile
                label="Любимый том"
                actionLabel={favVol ? 'Открыть том' : 'В каталог'}
                headerMeta={favRating > 0 ? `${favRating}/10` : undefined}
                accentClass="text-[#D97706] dark:text-[#FBBF24]"
                icon={<Star className="h-4 w-4 fill-current" aria-hidden="true" />}
                volume={favVol}
                entry={favEntry}
                footerLeft={
                  favRating > 0
                    ? stats.ratedCount > 1
                      ? `Топ из ${stats.ratedCount} ${pluralRu(stats.ratedCount, 'оценки', 'оценок', 'оценок')}`
                      : 'Лучшая оценка на полке'
                    : ''
                }
                emptyTitle="Оценок пока нет"
                emptySubtitle="Оцените любимую мангу от 1 до 10 — здесь появится главный фаворит вашей коллекции."
                onAction={() => (favVol ? onOpenVolume(favVol) : onNavigateTab('catalog'))}
                onOpenVolume={onOpenVolume}
                onContextMenu={onContextMenu}
              />
            );
          })()}

          {/* Tile 2: Latest Read Volume */}
          {(() => {
            const lastRead = allRecentRead[0] || null;
            const lastReadEntry = lastRead ? collection[lastRead.id] : undefined;
            const readTs = lastReadEntry?.readAt || lastReadEntry?.updatedAt;
            const readDate = readTs ? formatDayGroupLabel(readTs) : '';
            return (
              <LatestVolumeTile
                label="Последнее прочитанное"
                actionLabel="Все прочитанные"
                accentClass="text-[#2563EB] dark:text-[#60A5FA]"
                icon={<Bookmark className="h-4 w-4 fill-current" aria-hidden="true" />}
                volume={lastRead}
                entry={lastReadEntry}
                footerLeft={readDate ? `Прочитано · ${readDate}` : 'Прочитано'}
                emptyTitle="Прочитанного пока нет"
                emptySubtitle="Отмечайте прочитанные тома — здесь отобразится ваша последняя книга."
                onAction={() => switchProfileTab('read', true)}
                onOpenVolume={onOpenVolume}
                onContextMenu={onContextMenu}
              />
            );
          })()}

          {/* Tile 3: Nearest Completion Goal (Series almost complete, or Wishlist fallback) */}
          {nearestSeriesGoal ? (
            <LatestVolumeTile
              label="Ближайшая цель"
              actionLabel="К серии"
              headerMeta={`${nearestSeriesGoal.series.ownedCount}/${nearestSeriesGoal.series.totalCount}`}
              accentClass="text-[#D93829] dark:text-[#F05243]"
              icon={<Layers className="h-4 w-4" aria-hidden="true" />}
              volume={nearestSeriesGoal.nextVolume}
              entry={collection[nearestSeriesGoal.nextVolume.id]}
              progress={{
                current: nearestSeriesGoal.series.ownedCount,
                total: nearestSeriesGoal.series.totalCount,
                pct: nearestSeriesGoal.pct,
              }}
              footerLeft={`Осталось докупить ${nearestSeriesGoal.missingCount} ${pluralRu(nearestSeriesGoal.missingCount, 'том', 'тома', 'томов')}`}
              footerRight=""
              emptyTitle="Все серии собраны"
              emptySubtitle="Начните новую серию или добавьте тома в желаемое."
              onAction={() => onOpenSeries(nearestSeriesGoal.series.name)}
              onOpenVolume={onOpenVolume}
              onContextMenu={onContextMenu}
            />
          ) : (
            (() => {
              const wishVol = allWishlist[0] || null;
              const wishEntry = wishVol ? collection[wishVol.id] : undefined;
              const wishDate = wishEntry?.updatedAt
                ? formatDayGroupLabel(wishEntry.updatedAt)
                : '';
              return (
                <LatestVolumeTile
                  label="Ближайшая цель"
                  actionLabel="Всё желаемое"
                  accentClass="text-[#D93829] dark:text-[#F05243]"
                  icon={<Heart className="h-4 w-4 fill-current" aria-hidden="true" />}
                  volume={wishVol}
                  entry={wishEntry}
                  footerLeft={wishDate ? `В желаемом · ${wishDate}` : 'В списке покупок'}
                  footerRight=""
                  emptyTitle="Все серии собраны"
                  emptySubtitle="Все начатые серии укомплектованы. Добавьте интересные тома в желаемое — ближайшая цель появится здесь."
                  onAction={() => switchProfileTab('wishlist', true)}
                  onOpenVolume={onOpenVolume}
                  onContextMenu={onContextMenu}
                />
              );
            })()
          )}
        </section>

        {/* 3. ANALYTICS ROW 1: STARTED SERIES & COLLECTION PROGRESS (7 cols) + TASTE PROFILE (5 cols) */}
        <section className="grid grid-cols-12 items-stretch gap-5 pt-2">
          {/* Left 7 cols: Collection Progress Meters + Started Series Stacks */}
          <div className="col-span-7 flex flex-col rounded-2xl border border-[#E4E7EC] bg-white p-6 dark:border-[#232832] dark:bg-[#15181E]">
            <div className="flex items-baseline justify-between gap-3">
              <div>
                <h2 className="text-base font-bold tracking-tight text-[#111318] dark:text-[#F3F5F8]">
                  Серии и прогресс
                </h2>
                <p className="mt-0.5 text-xs text-[#646B7A] dark:text-[#8B93A3]">
                  {stats.startedSeriesCount > 0
                    ? `${stats.completedSeriesCount} собрано полностью · ${stats.startedSeriesCount} в коллекции`
                    : 'Прогресс сбора и прочтения коллекции'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => switchProfileTab('owned', true)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#D93829] hover:underline dark:text-[#F05243]"
              >
                <span>Вся коллекция</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* Dual Visual Progress Meters */}
            <div className="mt-4 grid grid-cols-2 gap-4 rounded-xl border border-[#ECEEF2] bg-[#FAFBFD] p-4 dark:border-[#232832] dark:bg-[#101318]">
              <div>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-xs font-semibold text-[#111318] dark:text-[#F3F5F8]">
                    Прочитано с полки
                  </span>
                  <span className="font-mono text-xs font-semibold text-[#2563EB] tabular-nums dark:text-[#60A5FA]">
                    {stats.readOfOwnedCount}/{stats.ownedCount} · {stats.readProgressPct}%
                  </span>
                </div>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#E4E7EC] dark:bg-[#232832]">
                  <div
                    className="h-full rounded-full bg-[#2563EB] transition-all duration-300 dark:bg-[#60A5FA]"
                    style={{ width: `${stats.readProgressPct}%` }}
                  />
                </div>
                <p className="mt-1.5 truncate text-[11px] text-[#646B7A] dark:text-[#8B93A3]">
                  {stats.ownedCount > stats.readOfOwnedCount
                    ? `Ещё ${stats.ownedCount - stats.readOfOwnedCount} ${pluralRu(stats.ownedCount - stats.readOfOwnedCount, 'том', 'тома', 'томов')} ждут прочтения`
                    : stats.ownedCount > 0
                      ? 'Вся купленная манга прочитана'
                      : 'Добавьте тома на полку'}
                </p>
              </div>

              <div>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-xs font-semibold text-[#111318] dark:text-[#F3F5F8]">
                    Полнота начатых серий
                  </span>
                  <span className="font-mono text-xs font-semibold text-[#15803D] tabular-nums dark:text-[#4ADE80]">
                    {stats.ownedInStarted}/{stats.totalInStarted} · {stats.seriesFillPct}%
                  </span>
                </div>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#E4E7EC] dark:bg-[#232832]">
                  <div
                    className="h-full rounded-full bg-[#15803D] transition-all duration-300 dark:bg-[#4ADE80]"
                    style={{ width: `${stats.seriesFillPct}%` }}
                  />
                </div>
                <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px]">
                  <span className="truncate text-[#646B7A] dark:text-[#8B93A3]">
                    {stats.missingInStarted > 0
                      ? `Не хватает ${stats.missingInStarted} ${pluralRu(stats.missingInStarted, 'тома', 'томов', 'томов')}`
                      : stats.startedSeriesCount > 0
                        ? 'Все серии укомплектованы'
                        : 'Начатых серий пока нет'}
                  </span>
                  {stats.missingInStarted > 0 && (
                    <button
                      type="button"
                      onClick={() => onNavigateShelf('missing')}
                      className="inline-flex shrink-0 items-center gap-0.5 font-semibold text-[#D93829] hover:underline dark:text-[#F05243]"
                    >
                      <span>Докупить</span>
                      <ArrowRight className="h-3 w-3" />
                    </button>
                  )}
                </div>
              </div>
            </div>

            {startedSeriesShowcase.length > 0 ? (
              <div className="mt-4 grid flex-1 grid-cols-2 content-start gap-3">
                {startedSeriesShowcase.map((series) => {
                  const isOngoing = isSeriesOngoing(series.status);
                  const pct =
                    series.totalCount > 0
                      ? Math.min(100, Math.round((series.ownedCount / series.totalCount) * 100))
                      : 0;
                  const barPct = getSeriesProgressBarPct(
                    series.ownedCount,
                    series.totalCount,
                    series.status
                  );
                  const isComplete = isSeriesFullyCollected(series);
                  return (
                    <button
                      key={series.key}
                      type="button"
                      onClick={() => onOpenSeries(series.name)}
                      className="group flex items-center gap-3.5 rounded-xl border border-[#ECEEF2] bg-[#FAFBFD] p-3 text-left transition-colors hover:border-[#C5CBD6] hover:bg-white dark:border-[#232832] dark:bg-[#101318] dark:hover:border-[#38404F] dark:hover:bg-[#181C24]"
                    >
                      <div className="w-[46px] shrink-0">
                        <SeriesCoverStack
                          leadVolume={series.leadVolume}
                          size="mini"
                          highlighted={isComplete}
                          interactive
                        />
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1.5">
                          <p className="truncate text-[13px] font-semibold text-[#111318] transition-colors group-hover:text-[#D93829] dark:text-[#F3F5F8] dark:group-hover:text-[#F05243]">
                            {series.name}
                          </p>
                          {isComplete && (
                            <CheckCircle2
                              className="h-3.5 w-3.5 shrink-0 text-[#15803D] dark:text-[#4ADE80]"
                              aria-label="Серия собрана"
                            />
                          )}
                        </div>

                        <p className="mt-0.5 truncate text-[11px] text-[#646B7A] dark:text-[#8B93A3]">
                          {series.publisher || series.status || 'Серия манги'}
                        </p>

                        <div className="mt-2 flex items-center justify-between font-mono text-[11px] tabular-nums">
                          <span className="font-semibold text-[#111318] dark:text-[#F3F5F8]">
                            {series.ownedCount} / {series.totalCount} т.
                          </span>
                          <span
                            className={
                              isComplete
                                ? 'font-semibold text-[#15803D] dark:text-[#4ADE80]'
                                : 'text-[#646B7A] dark:text-[#8B93A3]'
                            }
                          >
                            {isOngoing && series.ownedCount >= series.totalCount
                              ? 'выпускается'
                              : `${pct}%`}
                          </span>
                        </div>

                        <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-[#E4E7EC] dark:bg-[#232832]">
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${
                              isComplete
                                ? 'bg-[#15803D] dark:bg-[#4ADE80]'
                                : 'bg-[#D93829] dark:bg-[#F05243]'
                            }`}
                            style={{ width: `${barPct}%` }}
                          />
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="mt-4 flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-[#D8DCE3] bg-[#FAFBFD] px-6 py-8 text-center dark:border-[#2A303C] dark:bg-[#101318]">
                <Layers className="h-7 w-7 text-[#949BA8]" aria-hidden="true" />
                <p className="mt-2.5 text-sm font-semibold text-[#111318] dark:text-[#F3F5F8]">
                  Начатых серий пока нет
                </p>
                <p className="mt-1 max-w-sm text-xs leading-relaxed text-[#646B7A] dark:text-[#8B93A3]">
                  Отметьте тома в коллекцию — здесь появятся ваши серии с визуальным прогрессом
                  сбора.
                </p>
              </div>
            )}
          </div>

          {/* Right 5 cols: Genre Donut Ring + 1-10 Rating Distribution */}
          <div className="col-span-5 flex flex-col justify-between rounded-2xl border border-[#E4E7EC] bg-white p-6 dark:border-[#232832] dark:bg-[#15181E]">
            <div>
              <div className="flex items-baseline justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold tracking-tight text-[#111318] dark:text-[#F3F5F8]">
                    Вкусовой профиль
                  </h2>
                  <p className="mt-0.5 text-xs text-[#646B7A] dark:text-[#8B93A3]">
                    Топ жанров вашей библиотеки
                  </p>
                </div>
                {genreBreakdown.totalGenresCount > 0 && (
                  <span className="font-mono text-xs text-[#646B7A] tabular-nums dark:text-[#8B93A3]">
                    {genreBreakdown.totalGenresCount}{' '}
                    {pluralRu(genreBreakdown.totalGenresCount, 'жанр', 'жанра', 'жанров')}
                  </span>
                )}
              </div>

              {genreBreakdown.items.length > 0 ? (
                <div className="mt-5 flex items-center gap-5">
                  {/* Real Interactive SVG Donut Chart */}
                  <div className="relative h-[152px] w-[152px] shrink-0">
                    <svg
                      viewBox="0 0 152 152"
                      className="h-full w-full -rotate-90"
                      role="img"
                      aria-label="Распределение жанров в коллекции"
                    >
                      <circle
                        cx="76"
                        cy="76"
                        r={donutRadius}
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="17"
                        className="text-[#ECEEF2] dark:text-[#1F242E]"
                      />
                      {(() => {
                        let offset = 0;
                        const gap = genreBreakdown.items.length > 1 ? 3 : 0;
                        return genreBreakdown.items.map((item) => {
                          const fraction = item.count / genreBreakdown.totalTopMentions;
                          const segLen = Math.max(0, fraction * donutCircumference - gap);
                          const currentOffset = offset;
                          offset += fraction * donutCircumference;
                          const isDimmed = hoveredGenre !== null && hoveredGenre !== item.name;
                          return (
                            <circle
                              key={item.name}
                              cx="76"
                              cy="76"
                              r={donutRadius}
                              fill="none"
                              stroke={item.color}
                              strokeWidth={hoveredGenre === item.name ? 20 : 17}
                              strokeDasharray={`${segLen} ${donutCircumference - segLen}`}
                              strokeDashoffset={-currentOffset}
                              strokeLinecap="butt"
                              className="cursor-pointer transition-all duration-200"
                              style={{ opacity: isDimmed ? 0.35 : 1 }}
                              onMouseEnter={() => setHoveredGenre(item.name)}
                              onMouseLeave={() => setHoveredGenre(null)}
                              onClick={() => onFilterByFacet({ genre: item.name })}
                            />
                          );
                        });
                      })()}
                    </svg>
                    <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-5 text-center">
                      <span className="font-mono text-xl font-bold text-[#111318] tabular-nums dark:text-[#F3F5F8]">
                        {donutCenterItem ? `${donutCenterItem.pct}%` : '—'}
                      </span>
                      <span className="mt-0.5 max-w-[84px] truncate text-[11px] font-medium text-[#646B7A] dark:text-[#8B93A3]">
                        {donutCenterItem ? donutCenterItem.name : 'Жанры'}
                      </span>
                    </div>
                  </div>

                  {/* Interactive Genre Legend */}
                  <div className="min-w-0 flex-1 space-y-1.5">
                    {genreBreakdown.items.map((item) => {
                      const isActive = hoveredGenre === item.name;
                      return (
                        <button
                          key={item.name}
                          type="button"
                          onMouseEnter={() => setHoveredGenre(item.name)}
                          onMouseLeave={() => setHoveredGenre(null)}
                          onClick={() => onFilterByFacet({ genre: item.name })}
                          className={`flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1 text-left transition-colors ${
                            isActive
                              ? 'bg-[#F2F4F7] dark:bg-[#1B1F27]'
                              : 'hover:bg-[#F8F9FA] dark:hover:bg-[#181C24]'
                          }`}
                        >
                          <span className="flex min-w-0 items-center gap-2">
                            <span
                              className="h-2.5 w-2.5 shrink-0 rounded-full"
                              style={{ backgroundColor: item.color }}
                            />
                            <span className="truncate text-xs font-medium text-[#111318] dark:text-[#F3F5F8]">
                              {item.name}
                            </span>
                          </span>
                          <span className="shrink-0 font-mono text-[11px] text-[#646B7A] tabular-nums dark:text-[#8B93A3]">
                            {item.count} · {item.pct}%
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="mt-5 rounded-xl border border-dashed border-[#D8DCE3] bg-[#FAFBFD] px-4 py-10 text-center dark:border-[#2A303C] dark:bg-[#101318]">
                  <p className="text-xs leading-relaxed text-[#646B7A] dark:text-[#8B93A3]">
                    Добавьте или прочитайте хотя бы несколько томов — здесь построится диаграмма
                    ваших любимых жанров.
                  </p>
                </div>
              )}
            </div>

            {/* Publication Type Breakdown (Манга, Манхва, etc.) */}
            {typeBreakdown.items.length > 0 && (
              <div className="mt-5 border-t border-[#ECEEF2] pt-4 dark:border-[#232832]">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-xs font-semibold text-[#111318] dark:text-[#F3F5F8]">
                    Тип издания
                  </span>
                  <span className="font-mono text-[11px] text-[#646B7A] tabular-nums dark:text-[#8B93A3]">
                    {typeBreakdown.total}{' '}
                    {pluralRu(typeBreakdown.total, 'том', 'тома', 'томов')}
                  </span>
                </div>

                <div className="mt-2.5 flex h-2.5 w-full gap-0.5 overflow-hidden rounded-full bg-[#ECEEF2] dark:bg-[#1E232D]">
                  {typeBreakdown.items.map((item) => (
                    <button
                      key={item.name}
                      type="button"
                      onClick={() => onFilterByFacet({ type: item.name })}
                      title={`${item.name}: ${item.count} ${pluralRu(item.count, 'том', 'тома', 'томов')} (${item.pct}%)`}
                      className={`h-full transition-opacity hover:opacity-85 ${item.colorClass}`}
                      style={{ flex: `${Math.max(4, item.count)} 1 0%` }}
                    />
                  ))}
                </div>

                <div className="mt-2.5 flex flex-wrap gap-x-3.5 gap-y-1.5">
                  {typeBreakdown.items.map((item) => (
                    <button
                      key={item.name}
                      type="button"
                      onClick={() => onFilterByFacet({ type: item.name })}
                      className="group inline-flex items-center gap-1.5 text-xs transition-colors"
                    >
                      <span
                        aria-hidden="true"
                        className={`h-2 w-2 shrink-0 rounded-full ${item.colorClass}`}
                      />
                      <span className="font-medium text-[#111318] group-hover:text-[#D93829] dark:text-[#F3F5F8] dark:group-hover:text-[#F05243]">
                        {item.name}
                      </span>
                      <span className="font-mono text-[11px] text-[#646B7A] tabular-nums dark:text-[#8B93A3]">
                        {item.count} · {item.pct}%
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Compact 1-10 Rating Distribution Bar Chart */}
            <div className="mt-5 border-t border-[#ECEEF2] pt-4 dark:border-[#232832]">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-xs font-semibold text-[#111318] dark:text-[#F3F5F8]">
                  Распределение оценок
                </span>
                <span className="font-mono text-[11px] text-[#646B7A] tabular-nums dark:text-[#8B93A3]">
                  {stats.ratedCount > 0 ? `ср. ${stats.avgRating} / 10` : 'нет оценок'}
                </span>
              </div>

              <div className="mt-3 grid h-20 grid-cols-10 items-end gap-1.5">
                {stats.ratingBuckets.map((count, idx) => {
                  const score = idx + 1;
                  const heightPct =
                    stats.ratedCount > 0 && count > 0
                      ? Math.max(14, Math.round((count / maxRatingBucket) * 100))
                      : 6;
                  const isHigh = score >= 9;
                  const isMid = score >= 7 && score <= 8;
                  const barTone =
                    count === 0
                      ? 'bg-[#ECEEF2] dark:bg-[#1E232D]'
                      : isHigh
                        ? 'bg-[#D93829] dark:bg-[#F05243]'
                        : isMid
                          ? 'bg-[#111318] dark:bg-[#E5E7EB]'
                          : 'bg-[#94A3B8] dark:bg-[#64748B]';
                  return (
                    <div
                      key={score}
                      title={`Оценка ${score}/10: ${count} ${pluralRu(count, 'том', 'тома', 'томов')}`}
                      className="flex h-full flex-col items-center justify-end gap-1"
                    >
                      <div className="flex w-full flex-1 items-end">
                        <div
                          className={`w-full rounded-t-[3px] transition-all duration-300 ${barTone}`}
                          style={{ height: `${heightPct}%` }}
                        />
                      </div>
                      <span className="font-mono text-[10px] leading-none text-[#646B7A] tabular-nums dark:text-[#8B93A3]">
                        {score}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* 4. ANALYTICS ROW 2: FULL-WIDTH 52-WEEK (1 YEAR) ACTIVITY HEATMAP */}
        <section className="rounded-2xl border border-[#E4E7EC] bg-white p-6 dark:border-[#232832] dark:bg-[#15181E]">
          <div className="flex items-baseline justify-between gap-4">
            <div className="min-w-0">
              <h2 className="text-base font-bold tracking-tight text-[#111318] dark:text-[#F3F5F8]">
                Ритм активности
              </h2>
              <p className="mt-0.5 text-xs text-[#646B7A] dark:text-[#8B93A3]">
                Пульс пополнений, прочтений и оценок за год
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1 text-[11px] text-[#646B7A] dark:text-[#8B93A3]">
              <span>Меньше</span>
              <span className="h-2.5 w-2.5 rounded-[2px] bg-[#E6E9EF] dark:bg-[#1C212B]" />
              <span className="h-2.5 w-2.5 rounded-[2px] bg-[#D93829]/30 dark:bg-[#F05243]/35" />
              <span className="h-2.5 w-2.5 rounded-[2px] bg-[#D93829]/65 dark:bg-[#F05243]/70" />
              <span className="h-2.5 w-2.5 rounded-[2px] bg-[#D93829] dark:bg-[#F05243]" />
              <span>Больше</span>
            </div>
          </div>

          <div className="mt-5 flex items-stretch gap-6">
            {/* 52-Week (1 Year) Heatmap with Month Headers */}
            <div className="min-w-0 flex-1 rounded-xl border border-[#ECEEF2] bg-[#FAFBFD] p-3.5 dark:border-[#232832] dark:bg-[#101318]">
              <div className="thin-scrollbar overflow-x-auto pb-0.5">
                <div className="flex min-w-[720px] items-end gap-2">
                  {/* Weekday column */}
                  <div className="grid shrink-0 grid-rows-7 gap-[3px] pt-[18px] font-mono text-[10px] leading-none text-[#646B7A] dark:text-[#8B93A3]">
                    <span className="flex h-3 items-center">Пн</span>
                    <span className="h-3" />
                    <span className="flex h-3 items-center">Ср</span>
                    <span className="h-3" />
                    <span className="flex h-3 items-center">Пт</span>
                    <span className="h-3" />
                    <span className="h-3" />
                  </div>

                  {/* 52 Week Columns */}
                  <div className="grid min-w-0 flex-1 grid-cols-[repeat(52,minmax(10px,1fr))] gap-[3px]">
                    {heatmapData.weeks.map((week, wIdx) => (
                      <div key={wIdx} className="flex min-w-0 flex-col gap-[3px]">
                        <div className="relative h-3.5 overflow-visible">
                          {week.monthLabel && (
                            <span className="absolute top-0 left-0 font-mono text-[10px] leading-none whitespace-nowrap text-[#646B7A] dark:text-[#8B93A3]">
                              {week.monthLabel}
                            </span>
                          )}
                        </div>
                        <div className="grid grid-rows-7 gap-[3px]">
                          {week.cells.map((cell) => {
                            if (cell.isFuture) {
                              return (
                                <div
                                  key={cell.key}
                                  aria-hidden="true"
                                  className="h-3 w-full rounded-[2px] bg-transparent"
                                />
                              );
                            }
                            let toneClass = 'bg-[#E6E9EF] dark:bg-[#1C212B]';
                            if (cell.count >= 4) {
                              toneClass = 'bg-[#D93829] dark:bg-[#F05243]';
                            } else if (cell.count >= 2) {
                              toneClass = 'bg-[#D93829]/65 dark:bg-[#F05243]/70';
                            } else if (cell.count >= 1) {
                              toneClass = 'bg-[#D93829]/30 dark:bg-[#F05243]/35';
                            }
                            const tooltip = `${formatShortDateRu(cell.date)}: ${
                              cell.count > 0
                                ? `${cell.count} ${pluralRu(cell.count, 'действие', 'действия', 'действий')}`
                                : 'нет действий'
                            }`;
                            return (
                              <div
                                key={cell.key}
                                title={tooltip}
                                className={`h-3 w-full rounded-[2px] transition-opacity hover:opacity-80 ${toneClass}`}
                              />
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Right vertical 3-Metric Summary Column */}
            <div className="flex w-[195px] shrink-0 flex-col justify-between divide-y divide-[#ECEEF2] xl:w-[215px] dark:divide-[#232832]">
              <div className="pb-2">
                <p className="text-[11px] text-[#646B7A] dark:text-[#8B93A3]">За год</p>
                <p className="mt-0.5 font-mono text-xl font-bold text-[#111318] tabular-nums dark:text-[#F3F5F8]">
                  {heatmapData.totalActions}{' '}
                  <span className="text-xs font-normal text-[#646B7A] dark:text-[#8B93A3]">
                    {pluralRu(heatmapData.totalActions, 'событие', 'события', 'событий')}
                  </span>
                </p>
              </div>
              <div className="py-2">
                <p className="text-[11px] text-[#646B7A] dark:text-[#8B93A3]">Активных дней</p>
                <p className="mt-0.5 font-mono text-xl font-bold text-[#111318] tabular-nums dark:text-[#F3F5F8]">
                  {heatmapData.activeDays}{' '}
                  <span className="text-xs font-normal text-[#646B7A] dark:text-[#8B93A3]">
                    {pluralRu(heatmapData.activeDays, 'день', 'дня', 'дней')}
                  </span>
                </p>
              </div>
              <div className="pt-2">
                <p className="text-[11px] text-[#646B7A] dark:text-[#8B93A3]">Рекорд за день</p>
                <p className="mt-0.5 font-mono text-xl font-bold text-[#111318] tabular-nums dark:text-[#F3F5F8]">
                  {heatmapData.maxDayCount}{' '}
                  <span className="text-xs font-normal text-[#646B7A] dark:text-[#8B93A3]">
                    {pluralRu(heatmapData.maxDayCount, 'действие', 'действия', 'действий')}
                  </span>
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* 5. ANALYTICS ROW 3: FAVORITE AUTHORS & PUBLISHERS — TOP-3 SPOTLIGHT PODIUM */}
        {(favoriteAuthors.length > 0 || favoritePublishers.length > 0) && (
          <section className="grid grid-cols-2 items-stretch gap-5">
            {favoriteAuthors.length > 0 && (
              <div className="flex flex-col rounded-2xl border border-[#E4E7EC] bg-white p-6 dark:border-[#232832] dark:bg-[#15181E]">
                <div className="flex items-baseline justify-between gap-2 border-b border-[#ECEEF2] pb-3.5 dark:border-[#232832]">
                  <h2 className="text-base font-bold tracking-tight text-[#111318] dark:text-[#F3F5F8]">
                    Любимые авторы
                  </h2>
                  <span className="font-mono text-xs text-[#646B7A] tabular-nums dark:text-[#8B93A3]">
                    {totalOwnedAuthorsCount}{' '}
                    {pluralRu(totalOwnedAuthorsCount, 'автор', 'автора', 'авторов')}
                  </span>
                </div>

                <div className="mt-4 flex flex-1 flex-col gap-3">
                  {favoriteAuthors.map((item, rankIdx) => {
                    const rankStyle =
                      PODIUM_RANK_STYLES[rankIdx] ?? PODIUM_RANK_STYLES[PODIUM_RANK_STYLES.length - 1];
                    return (
                      <button
                        key={item.name}
                        type="button"
                        onClick={() => onOpenAuthor(item.name)}
                        className="group overflow-hidden rounded-xl border border-[#E4E7EC] bg-[#FAFBFD] p-4 text-left transition-colors hover:border-[#C5CBD6] hover:bg-white dark:border-[#232832] dark:bg-[#101318] dark:hover:border-[#38404F] dark:hover:bg-[#181C24]"
                      >
                        <div className="flex items-start justify-between gap-4">
                          <div className="flex min-w-0 flex-1 items-start gap-3.5">
                            <AvatarImage
                              src={item.photo}
                              name={item.name}
                              className="h-16 w-16"
                              initialsClassName="text-base"
                            />
                            <div className="min-w-0 flex-1">
                              <p className="flex flex-wrap items-center gap-x-1.5 font-mono text-[11px] tabular-nums">
                                <span className={rankStyle.className}>{rankStyle.label}</span>
                                <span aria-hidden="true" className="text-[#B5BCC8] dark:text-[#4B5363]">
                                  ·
                                </span>
                                <span className="text-[#646B7A] dark:text-[#8B93A3]">
                                  {item.sharePct}% коллекции
                                </span>
                                {item.avgRating && (
                                  <>
                                    <span
                                      aria-hidden="true"
                                      className="text-[#B5BCC8] dark:text-[#4B5363]"
                                    >
                                      ·
                                    </span>
                                    <span className="inline-flex items-center gap-0.5 font-semibold text-[#B45309] dark:text-[#FBBF24]">
                                      <Star className="h-2.5 w-2.5 fill-current" aria-hidden="true" />
                                      {item.avgRating}
                                    </span>
                                  </>
                                )}
                              </p>

                              <h3 className="mt-0.5 truncate text-[17px] leading-snug font-bold tracking-tight text-[#111318] transition-colors group-hover:text-[#D93829] dark:text-[#F3F5F8] dark:group-hover:text-[#F05243]">
                                {item.name}
                              </h3>

                              <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#525866] tabular-nums dark:text-[#949BA8]">
                                <span className="font-mono font-semibold text-[#111318] dark:text-[#F3F5F8]">
                                  {item.count} {pluralRu(item.count, 'том', 'тома', 'томов')}
                                </span>
                                <span aria-hidden="true" className="text-[#B5BCC8] dark:text-[#4B5363]">
                                  ·
                                </span>
                                <span>
                                  {item.seriesCount}{' '}
                                  {pluralRu(item.seriesCount, 'тайтл', 'тайтла', 'тайтлов')}
                                </span>
                                <span aria-hidden="true" className="text-[#B5BCC8] dark:text-[#4B5363]">
                                  ·
                                </span>
                                <span>прочитано {item.readCount}</span>
                              </div>

                              {item.topSeries.length > 0 && (
                                <p className="mt-1.5 truncate text-[11px] text-[#646B7A] dark:text-[#8B93A3]">
                                  {item.topSeries.join(' · ')}
                                </p>
                              )}
                            </div>
                          </div>

                          {item.sampleVolumes.length > 0 && (
                            <div className="flex shrink-0 items-center -space-x-3 pt-0.5">
                              {item.sampleVolumes.map((v, idx) => (
                                <div
                                  key={v.id}
                                  style={{ zIndex: item.sampleVolumes.length - idx }}
                                  className="w-[42px] overflow-hidden rounded-md border border-white bg-[#ECEEF2] shadow-xs transition-transform duration-200 ease-out group-hover:-translate-y-0.5 dark:border-[#15181E] dark:bg-[#1B1F27]"
                                >
                                  <MangaCover volume={v} variant="mini" />
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {favoritePublishers.length > 0 && (
              <div className="flex flex-col rounded-2xl border border-[#E4E7EC] bg-white p-6 dark:border-[#232832] dark:bg-[#15181E]">
                <div className="flex items-baseline justify-between gap-2 border-b border-[#ECEEF2] pb-3.5 dark:border-[#232832]">
                  <h2 className="text-base font-bold tracking-tight text-[#111318] dark:text-[#F3F5F8]">
                    Любимые издательства
                  </h2>
                  <span className="font-mono text-xs text-[#646B7A] tabular-nums dark:text-[#8B93A3]">
                    {totalOwnedPublishersCount}{' '}
                    {pluralRu(
                      totalOwnedPublishersCount,
                      'издательство',
                      'издательства',
                      'издательств'
                    )}
                  </span>
                </div>

                <div className="mt-4 flex flex-1 flex-col gap-3">
                  {favoritePublishers.map((item, rankIdx) => {
                    const rankStyle =
                      PODIUM_RANK_STYLES[rankIdx] ?? PODIUM_RANK_STYLES[PODIUM_RANK_STYLES.length - 1];
                    return (
                      <button
                        key={item.name}
                        type="button"
                        onClick={() => onOpenPublisher(item.name)}
                        className="group overflow-hidden rounded-xl border border-[#E4E7EC] bg-[#FAFBFD] p-4 text-left transition-colors hover:border-[#C5CBD6] hover:bg-white dark:border-[#232832] dark:bg-[#101318] dark:hover:border-[#38404F] dark:hover:bg-[#181C24]"
                      >
                        <div className="flex items-start justify-between gap-4">
                          <div className="flex min-w-0 flex-1 items-start gap-3.5">
                            <AvatarImage
                              src={item.photo}
                              name={item.name}
                              shape="rounded"
                              className="h-16 w-16"
                              initialsClassName="text-base"
                            />
                            <div className="min-w-0 flex-1">
                              <p className="flex flex-wrap items-center gap-x-1.5 font-mono text-[11px] tabular-nums">
                                <span className={rankStyle.className}>{rankStyle.label}</span>
                                <span aria-hidden="true" className="text-[#B5BCC8] dark:text-[#4B5363]">
                                  ·
                                </span>
                                <span className="text-[#646B7A] dark:text-[#8B93A3]">
                                  {item.sharePct}% коллекции
                                </span>
                                {item.avgRating && (
                                  <>
                                    <span
                                      aria-hidden="true"
                                      className="text-[#B5BCC8] dark:text-[#4B5363]"
                                    >
                                      ·
                                    </span>
                                    <span className="inline-flex items-center gap-0.5 font-semibold text-[#B45309] dark:text-[#FBBF24]">
                                      <Star className="h-2.5 w-2.5 fill-current" aria-hidden="true" />
                                      {item.avgRating}
                                    </span>
                                  </>
                                )}
                              </p>

                              <h3 className="mt-0.5 truncate text-[17px] leading-snug font-bold tracking-tight text-[#111318] transition-colors group-hover:text-[#D93829] dark:text-[#F3F5F8] dark:group-hover:text-[#F05243]">
                                {item.name}
                              </h3>

                              <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#525866] tabular-nums dark:text-[#949BA8]">
                                <span className="font-mono font-semibold text-[#111318] dark:text-[#F3F5F8]">
                                  {item.count} {pluralRu(item.count, 'том', 'тома', 'томов')}
                                </span>
                                <span aria-hidden="true" className="text-[#B5BCC8] dark:text-[#4B5363]">
                                  ·
                                </span>
                                <span>
                                  {item.seriesCount}{' '}
                                  {pluralRu(item.seriesCount, 'тайтл', 'тайтла', 'тайтлов')}
                                </span>
                                <span aria-hidden="true" className="text-[#B5BCC8] dark:text-[#4B5363]">
                                  ·
                                </span>
                                <span>прочитано {item.readCount}</span>
                              </div>

                              {item.topSeries.length > 0 && (
                                <p className="mt-1.5 truncate text-[11px] text-[#646B7A] dark:text-[#8B93A3]">
                                  {item.topSeries.join(' · ')}
                                </p>
                              )}
                            </div>
                          </div>

                          {item.sampleVolumes.length > 0 && (
                            <div className="flex shrink-0 items-center -space-x-3 pt-0.5">
                              {item.sampleVolumes.map((v, idx) => (
                                <div
                                  key={v.id}
                                  style={{ zIndex: item.sampleVolumes.length - idx }}
                                  className="w-[42px] overflow-hidden rounded-md border border-white bg-[#ECEEF2] shadow-xs transition-transform duration-200 ease-out group-hover:-translate-y-0.5 dark:border-[#15181E] dark:bg-[#1B1F27]"
                                >
                                  <MangaCover volume={v} variant="mini" />
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </section>
        )}
          </>
        )}
      </div>

      {activeMedal && (
        <MedalInspectModal
          preview={activeMedal}
          onClose={() => setActiveMedal(null)}
          onOpenSeries={onOpenSeries}
        />
      )}
    </>
  );
};
