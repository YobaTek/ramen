import React, { useCallback, useEffect, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Eye,
  RefreshCw,
  Send,
  X,
} from 'lucide-react';
import type {
  TelegramFeedResponse,
  TelegramPost,
  TelegramTextToken,
} from '../types';
import { isSafeHttpUrl, withBaseUrl } from '../utils/manga';

const IS_STATIC_BUILD = import.meta.env.VITE_STATIC_BUILD === 'true';

function isSafeTelegramPhotoUrl(raw?: string | null): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  if (
    /^\/telegram-media\/[a-z0-9_-]+\/[a-z0-9_-]+\.(?:webp|jpg|jpeg|png)$/i.test(
      trimmed
    )
  ) {
    return withBaseUrl(trimmed);
  }
  const safe = isSafeHttpUrl(trimmed);
  if (!safe) return '';
  try {
    const parsed = new URL(safe);
    if (parsed.protocol !== 'https:') return '';
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'telesco.pe' ||
      host.endsWith('.telesco.pe') ||
      host.endsWith('.telegram.org') ||
      host.endsWith('.cdn-telegram.org')
    ) {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

function formatPostDate(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const now = new Date();
  const sameYear = d.getFullYear() === now.getFullYear();
  const datePart = d.toLocaleDateString('ru-RU', {
    day: '2-digit',
    month: 'short',
    year: sameYear ? undefined : 'numeric',
  });
  const timePart = d.toLocaleTimeString('ru-RU', {
    hour: '2-digit',
    minute: '2-digit',
  });
  return `${datePart}, ${timePart}`;
}

const TokenizedPostBody: React.FC<{ tokens: TelegramTextToken[] }> = ({ tokens }) => {
  return (
    <>
      {tokens.map((tok, idx) => {
        if (tok.kind === 'br') {
          return <br key={idx} />;
        }
        if (tok.kind === 'bold') {
          return (
            <strong key={idx} className="font-semibold text-[#111318] dark:text-[#F3F5F8]">
              {tok.text}
            </strong>
          );
        }
        if (tok.kind === 'italic') {
          return (
            <em key={idx} className="italic">
              {tok.text}
            </em>
          );
        }
        if (tok.kind === 'code') {
          return (
            <code
              key={idx}
              className="rounded bg-[#ECEEF2] px-1 py-0.5 font-mono text-[13px] text-[#111318] dark:bg-[#232832] dark:text-[#F3F5F8]"
            >
              {tok.text}
            </code>
          );
        }
        if (tok.kind === 'link') {
          const safeHref = isSafeHttpUrl(tok.href);
          if (!safeHref) return <React.Fragment key={idx}>{tok.text}</React.Fragment>;
          return (
            <a
              key={idx}
              href={safeHref}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
              className="font-medium text-[#D93829] underline decoration-[#D93829]/35 underline-offset-2 transition-colors hover:decoration-[#D93829] dark:text-[#F05243] dark:decoration-[#F05243]/40"
            >
              {tok.text}
            </a>
          );
        }
        return <React.Fragment key={idx}>{tok.text}</React.Fragment>;
      })}
    </>
  );
};

interface LightboxState {
  photos: string[];
  index: number;
  postLink: string;
}

export const TelegramNewsSection: React.FC = () => {
  const [data, setData] = useState<TelegramFeedResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [lightbox, setLightbox] = useState<LightboxState | null>(null);

  const loadFeed = useCallback(async (forceRefresh = false) => {
    if (forceRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);

    const fetchStaticSnapshot = async (): Promise<TelegramFeedResponse> => {
      const snapshotBase = withBaseUrl('/data/telegram-ghostshelter.json');
      const snapshotUrl = forceRefresh
        ? `${snapshotBase}${snapshotBase.includes('?') ? '&' : '?'}t=${Date.now()}`
        : snapshotBase;
      const res = await fetch(snapshotUrl, { cache: 'no-cache' });
      if (!res.ok) {
        throw new Error(`Не удалось загрузить ленту новостей (${res.status})`);
      }
      const json = (await res.json()) as TelegramFeedResponse;
      if (!json.success) {
        throw new Error(json.error || 'Не удалось получить посты из Telegram');
      }
      return json;
    };

    try {
      if (IS_STATIC_BUILD) {
        const json = await fetchStaticSnapshot();
        setData(json);
        return;
      }

      const url = `/api/telegram/posts?channel=ghostshelter${forceRefresh ? '&refresh=1' : ''}`;
      try {
        const res = await fetch(url);
        if (!res.ok) {
          throw new Error(`Сервер вернул статус ${res.status}`);
        }
        const json = (await res.json()) as TelegramFeedResponse;
        if (!json.success) {
          throw new Error(json.error || 'Не удалось получить посты из Telegram');
        }
        setData(json);
      } catch (liveErr) {
        // Gracefully fall back to static snapshot if deployed without Express backend
        try {
          const fallbackJson = await fetchStaticSnapshot();
          setData(fallbackJson);
        } catch {
          throw liveErr;
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка подключения к ленте новостей');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadFeed(false);
  }, [loadFeed]);

  // Keyboard navigation & scroll lock inside image lightbox
  useEffect(() => {
    if (!lightbox) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setLightbox(null);
      } else if (e.key === 'ArrowRight' && lightbox.photos.length > 1) {
        setLightbox((prev) =>
          prev ? { ...prev, index: (prev.index + 1) % prev.photos.length } : null
        );
      } else if (e.key === 'ArrowLeft' && lightbox.photos.length > 1) {
        setLightbox((prev) =>
          prev
            ? {
                ...prev,
                index: (prev.index - 1 + prev.photos.length) % prev.photos.length,
              }
            : null
        );
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [lightbox]);

  const posts = data?.posts || [];
  const visiblePosts = showAll ? posts.slice(0, 8) : posts.slice(0, 4);
  const mobileCarouselPosts = posts.slice(0, 8);
  const channelHandle = (data?.channel?.handle || 'ghostshelter').replace(/[^a-zA-Z0-9_]/g, '') || 'ghostshelter';
  const channelUrl = isSafeHttpUrl(data?.channel?.url) || 'https://t.me/ghostshelter';

  const renderGallery = (post: TelegramPost, compact = false) => {
    const safePhotos = (post.photos || [])
      .map((url) => isSafeTelegramPhotoUrl(url))
      .filter(Boolean);
    if (safePhotos.length === 0) return null;
    const shown = safePhotos.slice(0, 4);
    const extraCount = Math.max(0, safePhotos.length - 4);

    if (shown.length === 1) {
      return (
        <button
          type="button"
          onClick={() =>
            setLightbox({ photos: safePhotos, index: 0, postLink: post.link })
          }
          className={`group/img relative block w-full overflow-hidden border-b border-[#ECEEF2] bg-[#ECEEF2] dark:border-[#232832] dark:bg-[#1B1F27] ${
            compact ? 'aspect-[16/10]' : 'aspect-square'
          }`}
        >
          <img
            src={shown[0]}
            alt="Иллюстрация к новости"
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            className="block h-full w-full object-cover will-change-transform [backface-visibility:hidden] [transform:translate3d(0,0,0)_scale(1)] transition-transform duration-300 ease-out group-hover/img:[transform:translate3d(0,0,0)_scale(1.03)]"
          />
        </button>
      );
    }

    const gridCols = shown.length === 2 ? 'grid-cols-2' : 'grid-cols-2';
    return (
      <div
        className={`grid ${gridCols} gap-0.5 overflow-hidden border-b border-[#ECEEF2] bg-[#ECEEF2] dark:border-[#232832] dark:bg-[#232832]`}
      >
        {shown.map((photo, idx) => {
          const isWideFirst = shown.length === 3 && idx === 0;
          const isTwoPhotos = shown.length === 2;
          const isFourPhotos = shown.length === 4;
          const isLastWithExtra = idx === 3 && extraCount > 0;
          const aspectClass = isWideFirst
            ? 'col-span-2 aspect-[16/10]'
            : isTwoPhotos
              ? 'aspect-[3/4]'
              : isFourPhotos
                ? 'aspect-square'
                : 'aspect-[4/3]';
          return (
            <button
              key={photo}
              type="button"
              onClick={() =>
                setLightbox({ photos: safePhotos, index: idx, postLink: post.link })
              }
              className={`group/img relative overflow-hidden bg-[#ECEEF2] dark:bg-[#1B1F27] ${aspectClass}`}
            >
              <img
                src={photo}
                alt={`Фото ${idx + 1}`}
                loading="lazy"
                decoding="async"
                referrerPolicy="no-referrer"
                className="block h-full w-full object-cover will-change-transform [backface-visibility:hidden] [transform:translate3d(0,0,0)_scale(1)] transition-transform duration-300 ease-out group-hover/img:[transform:translate3d(0,0,0)_scale(1.03)]"
              />
              {isLastWithExtra && (
                <div className="absolute inset-0 flex items-center justify-center bg-black/55 font-mono text-sm font-semibold text-white tabular-nums">
                  +{extraCount}
                </div>
              )}
            </button>
          );
        })}
      </div>
    );
  };

  return (
    <section className="space-y-4 lg:space-y-5">
      {/* Section Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E4E7EC] pb-2.5 lg:gap-4 lg:pb-3 dark:border-[#232832]">
        <div className="flex flex-wrap items-baseline gap-2.5">
          <h2 className="text-lg font-bold tracking-tight text-[#111318] lg:text-xl dark:text-[#F3F5F8]">
            Новости
          </h2>
          <a
            href={channelUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-mono text-[13px] font-medium text-[#525866] transition-colors hover:text-[#D93829] dark:text-[#949BA8] dark:hover:text-[#F05243]"
          >
            <Send className="h-3.5 w-3.5" aria-hidden="true" />
            <span>@{channelHandle}</span>
          </a>
        </div>

        <div className="flex items-center gap-2">
          {posts.length > 4 && (
            <button
              type="button"
              onClick={() => setShowAll((s) => !s)}
              className="hidden rounded-lg border border-[#D8DCE3] bg-white px-3 py-1.5 text-[13px] font-medium text-[#525866] transition-colors hover:text-[#111318] whitespace-nowrap shrink-0 md:inline-flex dark:border-[#2A303C] dark:bg-[#15181E] dark:text-[#949BA8] dark:hover:text-[#F3F5F8]"
            >
              {showAll ? 'Свернуть' : `Показать ещё (${Math.min(8, posts.length) - 4})`}
            </button>
          )}
          <button
            type="button"
            onClick={() => loadFeed(true)}
            disabled={loading || refreshing}
            title="Обновить ленту Telegram"
            aria-label="Обновить ленту Telegram"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#D8DCE3] bg-white px-2.5 text-[13px] font-medium text-[#525866] transition-colors hover:text-[#111318] disabled:opacity-50 whitespace-nowrap shrink-0 sm:h-auto sm:px-3 sm:py-1.5 dark:border-[#2A303C] dark:bg-[#15181E] dark:text-[#949BA8] dark:hover:text-[#F3F5F8]"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span className="hidden sm:inline">Обновить</span>
          </button>
        </div>
      </div>

      {/* Loading Skeleton */}
      {loading && !data && (
        <>
          {/* Mobile horizontal skeleton (< md) */}
          <div className="no-scrollbar -mx-4 flex gap-3 overflow-x-auto px-4 pb-1 md:hidden">
            {Array.from({ length: 3 }).map((_, i) => (
              <div
                key={i}
                className="w-[82vw] max-w-[300px] shrink-0 overflow-hidden rounded-xl border border-[#E4E7EC] bg-white dark:border-[#232832] dark:bg-[#15181E]"
              >
                <div className="aspect-[16/10] w-full animate-pulse bg-[#ECEEF2] dark:bg-[#1E222B]" />
                <div className="space-y-2 p-3.5">
                  <div className="h-3.5 w-5/6 animate-pulse rounded bg-[#ECEEF2] dark:bg-[#1E222B]" />
                  <div className="h-3.5 w-2/3 animate-pulse rounded bg-[#ECEEF2] dark:bg-[#1E222B]" />
                </div>
              </div>
            ))}
          </div>

          {/* Desktop/Tablet skeleton (>= md) */}
          <div className="hidden grid-cols-1 gap-4 md:grid md:grid-cols-2 xl:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div
                key={i}
                className="overflow-hidden rounded-xl border border-[#E4E7EC] bg-white dark:border-[#232832] dark:bg-[#15181E]"
              >
                <div className="aspect-square w-full animate-pulse bg-[#ECEEF2] dark:bg-[#1E222B]" />
                <div className="space-y-2 p-3.5">
                  <div className="h-3.5 w-5/6 animate-pulse rounded bg-[#ECEEF2] dark:bg-[#1E222B]" />
                  <div className="h-3.5 w-2/3 animate-pulse rounded bg-[#ECEEF2] dark:bg-[#1E222B]" />
                  <div className="pt-2.5 flex items-center justify-between">
                    <div className="h-3 w-20 animate-pulse rounded bg-[#ECEEF2] dark:bg-[#1E222B]" />
                    <div className="h-3 w-14 animate-pulse rounded bg-[#ECEEF2] dark:bg-[#1E222B]" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {/* Error State */}
      {error && !data && !loading && (
        <div className="flex flex-col items-center justify-center rounded-xl border border-[#E4E7EC] bg-white px-6 py-10 text-center dark:border-[#232832] dark:bg-[#15181E]">
          <p className="text-sm font-semibold text-[#111318] dark:text-[#F3F5F8]">
            Не удалось загрузить новости из Telegram
          </p>
          <p className="mt-1 text-sm text-[#525866] dark:text-[#949BA8]">{error}</p>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={() => loadFeed(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#D93829] px-4 py-2 text-[13px] font-semibold text-white transition-colors hover:bg-[#BD2B1D]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Повторить</span>
            </button>
            <a
              href={channelUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#D8DCE3] bg-white px-4 py-2 font-mono text-[13px] font-medium text-[#111318] transition-colors hover:bg-[#F2F4F7] dark:border-[#2A303C] dark:bg-[#1B1F27] dark:text-[#F3F5F8]"
            >
              <span>@{channelHandle}</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>
        </div>
      )}

      {/* Empty State */}
      {!loading && !error && data && visiblePosts.length === 0 && (
        <div className="rounded-xl border border-[#E4E7EC] bg-white px-6 py-10 text-center dark:border-[#232832] dark:bg-[#15181E]">
          <p className="text-sm font-semibold text-[#111318] dark:text-[#F3F5F8]">
            Публикаций пока нет
          </p>
          <p className="mt-1 text-sm text-[#525866] dark:text-[#949BA8]">
            Новые посты из @{channelHandle} появятся здесь автоматически.
          </p>
        </div>
      )}

      {/* Posts: Mobile Horizontal Swipe Carousel (< md) + Desktop Editorial Grid (>= md, 100% preserved) */}
      {visiblePosts.length > 0 && (
        <>
          {/* MOBILE Horizontal Swipe Carousel (< md only) */}
          <div className="no-scrollbar -mx-4 flex snap-x snap-mandatory items-stretch gap-3 overflow-x-auto px-4 pb-1 md:hidden">
            {mobileCarouselPosts.map((post) => {
              const isLong = post.plainText.length > 130;
              const isExpanded = expandedIds[post.id] === true;
              return (
                <article
                  key={post.id}
                  className="flex w-[82vw] max-w-[310px] shrink-0 snap-start flex-col overflow-hidden rounded-xl border border-[#E4E7EC] bg-white dark:border-[#232832] dark:bg-[#15181E]"
                >
                  {renderGallery(post, true)}

                  <div className="flex flex-1 flex-col justify-between p-3.5">
                    <div>
                      {post.tokens.length > 0 ? (
                        <div
                          className={`text-[13px] leading-snug text-[#252A34] break-words dark:text-[#C9CFD9] ${
                            !isExpanded && isLong ? 'line-clamp-3' : ''
                          }`}
                        >
                          <TokenizedPostBody tokens={post.tokens} />
                        </div>
                      ) : (
                        <p className="text-xs italic text-[#646B7A] dark:text-[#8B93A3]">
                          Медиа-публикация без текста
                        </p>
                      )}

                      {isLong && (
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedIds((prev) => ({
                              ...prev,
                              [post.id]: !prev[post.id],
                            }))
                          }
                          className="mt-1.5 text-xs font-semibold text-[#525866] dark:text-[#949BA8]"
                        >
                          {isExpanded ? 'Свернуть' : 'Показать полностью'}
                        </button>
                      )}
                    </div>

                    <footer className="mt-3 flex items-center justify-between gap-2 border-t border-[#ECEEF2] pt-2.5 text-xs text-[#646B7A] dark:border-[#232832] dark:text-[#8B93A3]">
                      <div className="flex min-w-0 items-center gap-2 font-mono tabular-nums">
                        <time dateTime={post.dateIso} className="truncate">
                          {formatPostDate(post.dateIso)}
                        </time>
                        {post.views && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex shrink-0 items-center gap-1">
                              <Eye className="h-3 w-3" aria-hidden="true" />
                              <span>{post.views}</span>
                            </span>
                          </>
                        )}
                      </div>
                      <a
                        href={isSafeHttpUrl(post.link) || channelUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex shrink-0 items-center gap-1 font-semibold text-[#D93829] whitespace-nowrap dark:text-[#F05243]"
                      >
                        <span>Читать</span>
                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      </a>
                    </footer>
                  </div>
                </article>
              );
            })}
          </div>

          {/* DESKTOP & TABLET Editorial Grid (>= md, 100% preserved) */}
          <div className="hidden grid-cols-1 items-stretch gap-4 md:grid md:grid-cols-2 xl:grid-cols-4">
            {visiblePosts.map((post) => {
              const isLong = post.plainText.length > 145;
              const isExpanded = expandedIds[post.id] === true;
              return (
                <article
                  key={post.id}
                  className="flex flex-col overflow-hidden rounded-xl border border-[#E4E7EC] bg-white transition-colors duration-150 hover:border-[#C5CBD6] dark:border-[#232832] dark:bg-[#15181E] dark:hover:border-[#343B49]"
                >
                  {renderGallery(post)}

                  <div className="flex flex-1 flex-col justify-between p-3.5">
                    <div>
                      {post.tokens.length > 0 ? (
                        <div
                          className={`text-[13px] leading-snug text-[#252A34] break-words dark:text-[#C9CFD9] ${
                            !isExpanded && isLong ? 'line-clamp-4' : ''
                          }`}
                        >
                          <TokenizedPostBody tokens={post.tokens} />
                        </div>
                      ) : (
                        <p className="text-xs italic text-[#646B7A] dark:text-[#8B93A3]">
                          Медиа-публикация без текста
                        </p>
                      )}

                      {isLong && (
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedIds((prev) => ({
                              ...prev,
                              [post.id]: !prev[post.id],
                            }))
                          }
                          className="mt-1.5 text-xs font-semibold text-[#525866] transition-colors hover:text-[#111318] dark:text-[#949BA8] dark:hover:text-[#F3F5F8]"
                        >
                          {isExpanded ? 'Свернуть' : 'Показать полностью'}
                        </button>
                      )}
                    </div>

                    <footer className="mt-3 flex items-center justify-between gap-2 border-t border-[#ECEEF2] pt-2.5 text-xs text-[#646B7A] dark:border-[#232832] dark:text-[#8B93A3]">
                      <div className="flex min-w-0 items-center gap-2 font-mono tabular-nums">
                        <time dateTime={post.dateIso} className="truncate">
                          {formatPostDate(post.dateIso)}
                        </time>
                        {post.views && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex shrink-0 items-center gap-1">
                              <Eye className="h-3 w-3" aria-hidden="true" />
                              <span>{post.views}</span>
                            </span>
                          </>
                        )}
                      </div>
                      <a
                        href={isSafeHttpUrl(post.link) || channelUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex shrink-0 items-center gap-1 font-semibold text-[#D93829] transition-colors hover:text-[#BD2B1D] whitespace-nowrap dark:text-[#F05243] dark:hover:text-[#FF796D]"
                      >
                        <span>Читать</span>
                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      </a>
                    </footer>
                  </div>
                </article>
              );
            })}
          </div>
        </>
      )}

      {/* Photo Lightbox Modal */}
      {lightbox && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Просмотр фотографии из новости"
          onClick={() => setLightbox(null)}
          className="animate-overlay-fade fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="animate-modal-in relative flex max-h-[90vh] max-w-5xl flex-col items-center gap-3"
          >
            <div className="flex w-full items-center justify-between text-[13px] text-white/85">
              <span className="font-mono tabular-nums">
                {lightbox.index + 1} / {lightbox.photos.length}
              </span>
              <div className="flex items-center gap-3">
                <a
                  href={isSafeHttpUrl(lightbox.postLink) || channelUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-medium text-white/85 hover:text-white"
                >
                  <span>Открыть пост</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
                <button
                  type="button"
                  onClick={() => setLightbox(null)}
                  aria-label="Закрыть просмотр"
                  className="flex h-10 w-10 items-center justify-center rounded-full bg-white/12 text-white transition-colors hover:bg-white/25 sm:h-8 sm:w-8"
                >
                  <X className="h-5 w-5 sm:h-4 sm:w-4" />
                </button>
              </div>
            </div>

            <div className="relative flex items-center justify-center">
              {lightbox.photos.length > 1 && (
                <button
                  type="button"
                  onClick={() =>
                    setLightbox((prev) =>
                      prev
                        ? {
                            ...prev,
                            index:
                              (prev.index - 1 + prev.photos.length) %
                              prev.photos.length,
                          }
                        : null
                    )
                  }
                  aria-label="Предыдущее фото"
                  className="absolute left-2 z-10 flex h-10 w-10 items-center justify-center rounded-full bg-black/60 text-white transition-colors hover:bg-black/80"
                >
                  <ChevronLeft className="h-5 w-5" />
                </button>
              )}

              <img
                src={lightbox.photos[lightbox.index]}
                alt="Увеличенное фото из Telegram"
                referrerPolicy="no-referrer"
                className="max-h-[80vh] max-w-[90vw] rounded-lg object-contain shadow-2xl"
              />

              {lightbox.photos.length > 1 && (
                <button
                  type="button"
                  onClick={() =>
                    setLightbox((prev) =>
                      prev
                        ? { ...prev, index: (prev.index + 1) % prev.photos.length }
                        : null
                    )
                  }
                  aria-label="Следующее фото"
                  className="absolute right-2 z-10 flex h-10 w-10 items-center justify-center rounded-full bg-black/60 text-white transition-colors hover:bg-black/80"
                >
                  <ChevronRight className="h-5 w-5" />
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
