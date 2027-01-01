import React, { useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import { ArrowRight, Eye, EyeOff, MessageSquare, RefreshCw } from 'lucide-react';
import { useRecentComments } from '../hooks/useComments';
import type { CommentItem, MangaVolume, SeriesGroup } from '../types';
import {
  buildSeriesCommentThreadId,
  buildVolumeCommentThreadId,
  formatDateRu,
  formatTimeRu,
  formatVolumeBadge,
  isOneshotVolume,
} from '../utils/manga';
import { AvatarImage, MangaCover } from './CoverImage';

interface RecentCommentsSectionProps {
  volumes: MangaVolume[];
  seriesGroups: SeriesGroup[];
  authUser: User | null;
  isCloudVerified: boolean;
  onRequireAuth: () => void;
  onOpenVolume: (vol: MangaVolume) => void;
  onOpenSeries: (seriesName: string) => void;
  onNavigateCatalog: () => void;
}

interface ResolvedCommentTarget {
  kind: 'series' | 'volume';
  title: string;
  sublabel: string;
  coverVolume: MangaVolume;
  seriesName?: string;
  volume?: MangaVolume;
}

function formatCommentTimestamp(ms: number): string {
  const d = new Date(ms);
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (sameDay) {
    return `Сегодня, ${formatTimeRu(ms)}`;
  }
  return `${formatDateRu(ms)}, ${formatTimeRu(ms)}`;
}

export const RecentCommentsSection: React.FC<RecentCommentsSectionProps> = ({
  volumes,
  seriesGroups,
  authUser,
  isCloudVerified,
  onRequireAuth,
  onOpenVolume,
  onOpenSeries,
  onNavigateCatalog,
}) => {
  const [revealedSpoilers, setRevealedSpoilers] = useState<Record<string, boolean>>({});

  const { comments, loading, loaded, loadError, refresh } = useRecentComments({
    authUser,
    isCloudVerified,
    limitCount: 5,
  });

  const { volumeById, seriesByThreadId, oneshotByThreadId } = useMemo(() => {
    const volMap = new Map<string, MangaVolume>();
    const oneshotMap = new Map<string, MangaVolume>();
    for (const v of volumes) {
      volMap.set(v.id, v);
      if (isOneshotVolume(v)) {
        oneshotMap.set(buildVolumeCommentThreadId(v), v);
      }
    }

    const serMap = new Map<string, SeriesGroup>();
    for (const s of seriesGroups) {
      serMap.set(buildSeriesCommentThreadId(s.name), s);
    }

    return {
      volumeById: volMap,
      seriesByThreadId: serMap,
      oneshotByThreadId: oneshotMap,
    };
  }, [volumes, seriesGroups]);

  const resolveTarget = (item: CommentItem): ResolvedCommentTarget | null => {
    if (item.volumeId) {
      const vol = volumeById.get(item.volumeId);
      if (vol) {
        if (isOneshotVolume(vol)) {
          return {
            kind: 'volume',
            title: vol.t,
            sublabel: 'Ваншот',
            coverVolume: vol,
            volume: vol,
          };
        }
        return {
          kind: 'volume',
          title: (vol.series || vol.t).trim(),
          sublabel: formatVolumeBadge(vol),
          coverVolume: vol,
          volume: vol,
        };
      }
    }

    const matchedSeries = seriesByThreadId.get(item.threadId);
    if (matchedSeries) {
      return {
        kind: 'series',
        title: matchedSeries.name,
        sublabel: item.volumeLabel || 'Серия',
        coverVolume: matchedSeries.leadVolume,
        seriesName: matchedSeries.name,
      };
    }

    const matchedOneshot = oneshotByThreadId.get(item.threadId);
    if (matchedOneshot) {
      return {
        kind: 'volume',
        title: matchedOneshot.t,
        sublabel: 'Ваншот',
        coverVolume: matchedOneshot,
        volume: matchedOneshot,
      };
    }

    return null;
  };

  const handleOpenTarget = (target: ResolvedCommentTarget) => {
    if (target.kind === 'volume' && target.volume) {
      onOpenVolume(target.volume);
    } else if (target.kind === 'series' && target.seriesName) {
      onOpenSeries(target.seriesName);
    }
  };

  return (
    <section aria-label="Свежие комментарии сообщества">
      <div className="mb-4 flex items-center justify-between gap-4 border-b border-[#E4E7EC] pb-2.5 lg:mb-5 lg:pb-3 dark:border-[#232832]">
        <h2 className="text-lg font-bold tracking-tight text-[#111318] lg:text-xl dark:text-[#F3F5F8]">
          Свежие комментарии сообщества
        </h2>

        {isCloudVerified && loaded && (
          <button
            type="button"
            disabled={loading}
            onClick={refresh}
            title="Обновить комментарии"
            aria-label="Обновить комментарии"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#D8DCE3] bg-white text-[#525866] transition-colors hover:text-[#111318] disabled:opacity-45 dark:border-[#2A303C] dark:bg-[#15181E] dark:text-[#949BA8] dark:hover:text-[#F3F5F8]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        )}
      </div>

      <div className="overflow-hidden rounded-2xl border border-[#E4E7EC] bg-white dark:border-[#232832] dark:bg-[#15181E]">
        {!isCloudVerified ? (
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
            <p className="text-sm text-[#525866] dark:text-[#949BA8]">
              {!authUser
                ? 'Войдите в аккаунт, чтобы видеть свежие комментарии сообщества.'
                : 'Подтвердите электронную почту, чтобы видеть свежие комментарии сообщества.'}
            </p>
            <button
              type="button"
              onClick={onRequireAuth}
              className="inline-flex h-9 items-center justify-center rounded-lg bg-[#111318] px-4 text-[13px] font-semibold text-white transition-colors hover:bg-[#2A2F3B] whitespace-nowrap dark:bg-[#F3F5F8] dark:text-[#111318] dark:hover:bg-white"
            >
              {!authUser ? 'Войти' : 'Подтвердить почту'}
            </button>
          </div>
        ) : loading && !loaded ? (
          <div className="divide-y divide-[#ECEEF2] dark:divide-[#232832]">
            {Array.from({ length: 3 }).map((_, idx) => (
              <div key={idx} className="flex items-start gap-3.5 px-4 py-4 sm:px-5">
                <div className="h-9 w-9 shrink-0 animate-pulse rounded-full bg-[#ECEEF2] dark:bg-[#232832]" />
                <div className="min-w-0 flex-1 space-y-2">
                  <div className="h-3.5 w-44 animate-pulse rounded bg-[#ECEEF2] dark:bg-[#232832]" />
                  <div className="h-3.5 w-60 animate-pulse rounded bg-[#ECEEF2] dark:bg-[#232832]" />
                  <div className="h-3.5 w-11/12 animate-pulse rounded bg-[#ECEEF2] dark:bg-[#232832]" />
                </div>
                <div className="hidden aspect-[2/3] w-10 shrink-0 animate-pulse rounded-[5px] bg-[#ECEEF2] sm:block dark:bg-[#232832]" />
              </div>
            ))}
          </div>
        ) : loadError && !loaded ? (
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
            <p className="text-sm text-[#525866] dark:text-[#949BA8]">{loadError}</p>
            <button
              type="button"
              onClick={refresh}
              className="inline-flex h-9 items-center justify-center rounded-lg border border-[#D8DCE3] bg-white px-3.5 text-[13px] font-semibold text-[#111318] transition-colors hover:bg-[#F2F4F7] whitespace-nowrap dark:border-[#2A303C] dark:bg-[#1B1F27] dark:text-[#F3F5F8] dark:hover:bg-[#232832]"
            >
              Повторить
            </button>
          </div>
        ) : comments.length === 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-6">
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#F2F4F7] text-[#646B7A] dark:bg-[#1D222B] dark:text-[#8B93A3]">
                <MessageSquare className="h-4 w-4" />
              </div>
              <div>
                <p className="text-sm font-semibold text-[#111318] dark:text-[#F3F5F8]">
                  Свежих комментариев пока нет
                </p>
                <p className="mt-0.5 text-[13px] text-[#525866] dark:text-[#949BA8]">
                  Откройте любую серию или том в каталоге и поделитесь впечатлением первым.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onNavigateCatalog}
              className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#D93829] transition-colors hover:text-[#BD2B1D] whitespace-nowrap dark:text-[#F05243] dark:hover:text-[#FF796D]"
            >
              <span>Перейти в каталог</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : (
          <div className="divide-y divide-[#ECEEF2] dark:divide-[#232832]">
            {comments.map((item) => {
              const target = resolveTarget(item);
              const isSpoilerHidden = item.hasSpoiler && !revealedSpoilers[item.id];

              return (
                <article
                  key={item.id}
                  className="flex items-start gap-3.5 px-4 py-3.5 transition-colors duration-150 hover:bg-[#FAFBFD] sm:px-5 sm:py-4 dark:hover:bg-[#181C24]"
                >
                  <AvatarImage
                    src={item.authorAvatarUrl}
                    name={item.authorName}
                    className="mt-0.5 h-9 w-9 shrink-0"
                  />

                  <div className="min-w-0 flex-1">
                    {/* Author & Timestamp Meta */}
                    <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 text-xs text-[#646B7A] dark:text-[#8B93A3]">
                      <span className="truncate text-[13px] font-semibold text-[#111318] dark:text-[#F3F5F8]">
                        {item.authorName}
                      </span>
                      <span className="truncate font-mono">@{item.authorUsername}</span>
                      <span aria-hidden="true">·</span>
                      <time className="font-mono tabular-nums">
                        {formatCommentTimestamp(item.createdAtMs)}
                      </time>
                      {item.edited && <span className="italic">(изм.)</span>}
                    </div>

                    {/* Target Series / Volume Link */}
                    {target && (
                      <div className="mt-1">
                        <button
                          type="button"
                          onClick={() => handleOpenTarget(target)}
                          className="group inline-flex max-w-full flex-wrap items-baseline gap-x-1.5 text-left text-[13px] font-semibold text-[#111318] transition-colors hover:text-[#D93829] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D93829] dark:text-[#F3F5F8] dark:hover:text-[#F05243]"
                        >
                          <span className="truncate">{target.title}</span>
                          {target.sublabel && (
                            <>
                              <span
                                className="font-normal text-[#8B93A3] dark:text-[#646B7A]"
                                aria-hidden="true"
                              >
                                ·
                              </span>
                              <span className="shrink-0 font-mono text-xs font-medium text-[#D93829] tabular-nums dark:text-[#F05243]">
                                {target.sublabel}
                              </span>
                            </>
                          )}
                        </button>
                      </div>
                    )}

                    {/* Body or Spoiler Veil */}
                    {isSpoilerHidden ? (
                      <button
                        type="button"
                        onClick={() =>
                          setRevealedSpoilers((prev) => ({ ...prev, [item.id]: true }))
                        }
                        className="mt-2 inline-flex items-center gap-2 rounded-lg border border-[#E4E7EC] bg-[#F8F9FA] px-3 py-1.5 text-xs font-medium text-[#525866] transition-colors hover:border-[#D93829]/40 hover:text-[#111318] dark:border-[#262B35] dark:bg-[#101318] dark:text-[#949BA8] dark:hover:border-[#F05243]/40 dark:hover:text-[#F3F5F8]"
                      >
                        <Eye className="h-3.5 w-3.5 shrink-0 text-[#D93829] dark:text-[#F05243]" />
                        <span>Спойлер — нажмите, чтобы прочитать</span>
                      </button>
                    ) : (
                      <div className="mt-1.5">
                        <p className="line-clamp-3 whitespace-pre-wrap break-words text-[13.5px] leading-relaxed text-[#2C313A] dark:text-[#D7DCE5]">
                          {item.text}
                        </p>
                        {item.hasSpoiler && (
                          <button
                            type="button"
                            onClick={() =>
                              setRevealedSpoilers((prev) => ({ ...prev, [item.id]: false }))
                            }
                            className="mt-1.5 inline-flex items-center gap-1 text-xs font-medium text-[#646B7A] transition-colors hover:text-[#111318] dark:text-[#8B93A3] dark:hover:text-[#F3F5F8]"
                          >
                            <EyeOff className="h-3 w-3" />
                            <span>Скрыть спойлер</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Clickable Miniature Cover */}
                  {target && (
                    <button
                      type="button"
                      onClick={() => handleOpenTarget(target)}
                      title={`Открыть: ${target.title}`}
                      aria-label={`Открыть: ${target.title}`}
                      className="hidden w-10 shrink-0 overflow-hidden rounded-[5px] border border-[#D8DCE3] bg-[#F3F5F8] transition-transform duration-200 ease-out hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D93829] sm:block sm:w-11 dark:border-[#2A303C] dark:bg-[#101318]"
                    >
                      <MangaCover volume={target.coverVolume} variant="mini" />
                    </button>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
};
