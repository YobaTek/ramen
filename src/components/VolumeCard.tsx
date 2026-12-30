import React from 'react';
import { Bookmark, Check, Heart, MoreHorizontal, Star } from 'lucide-react';
import type { CollectionEntry, MangaVolume, ViewStyle } from '../types';
import { formatIsbn, formatVolumeBadge } from '../utils/manga';
import { MangaCover } from './CoverImage';

interface VolumeCardProps {
  volume: MangaVolume;
  entry?: CollectionEntry;
  viewStyle: ViewStyle;
  onOpen: (volume: MangaVolume) => void;
  onToggleOwned: (volume: MangaVolume) => void;
  onToggleRead: (volume: MangaVolume) => void;
  onToggleWishlist: (volume: MangaVolume) => void;
  onContextMenu: (e: React.MouseEvent, volume: MangaVolume) => void;
}

export const VolumeCard: React.FC<VolumeCardProps> = ({
  volume,
  entry,
  viewStyle,
  onOpen,
  onToggleOwned,
  onToggleRead,
  onToggleWishlist,
  onContextMenu,
}) => {
  const isOwned = entry?.owned === true;
  const isRead = entry?.read === true;
  const isWishlist = entry?.wishlist === true;
  const rating = entry?.rating && entry.rating > 0 ? entry.rating : 0;
  const yearNum = Number(volume.y);
  const yearLabel =
    Number.isFinite(yearNum) && yearNum >= 1950 && yearNum <= 2100 ? String(yearNum) : '';

  const handleOpenMenuBtn = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    const rect = e.currentTarget.getBoundingClientRect();
    onContextMenu(
      {
        ...e,
        clientX: rect.right,
        clientY: rect.bottom + 4,
        preventDefault: () => {},
      } as React.MouseEvent,
      volume
    );
  };

  if (viewStyle === 'list') {
    return (
      <div
        role="button"
        tabIndex={0}
        onClick={() => onOpen(volume)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onOpen(volume);
          }
        }}
        onContextMenu={(e) => onContextMenu(e, volume)}
        className="group flex items-center gap-3 border-b border-[#E4E7EC] px-3 py-3 text-left transition-colors duration-150 hover:bg-[#F2F4F7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D93829] sm:gap-4 dark:border-[#232832] dark:hover:bg-[#191D24]"
      >
        <div className="@container w-11 shrink-0">
          <div className="pt-[clamp(4px,5.2cqw,12px)]">
            <div className="overflow-hidden rounded-[clamp(4px,4.6cqw,9px)] border border-[#E4E7EC] dark:border-[#262B35]">
              <MangaCover volume={volume} variant="mini" />
            </div>
          </div>
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-baseline gap-2 sm:gap-2.5">
            <h3 className="truncate text-sm font-semibold text-[#111318] group-hover:text-[#D93829] dark:text-[#F3F5F8] dark:group-hover:text-[#F05243]">
              {volume.t}
            </h3>
            <span className="shrink-0 font-mono text-xs font-medium text-[#525866] sm:text-[13px] dark:text-[#949BA8] tabular-nums">
              {formatVolumeBadge(volume)}
            </span>
          </div>
          {volume.a && volume.a.length > 0 && (
            <p className="mt-0.5 truncate text-[13px] text-[#525866] dark:text-[#949BA8]">
              {volume.a.join(', ')}
            </p>
          )}
          {(volume.pub || volume.y || volume.p || isOwned || isRead || isWishlist || rating > 0) && (
            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#646B7A] dark:text-[#8B93A3]">
              {volume.pub && <span className="truncate">{volume.pub}</span>}
              {volume.y && (
                <>
                  {volume.pub && <span aria-hidden="true">·</span>}
                  <span className="font-mono tabular-nums">{volume.y}</span>
                </>
              )}
              {volume.p ? (
                <>
                  {(volume.pub || volume.y) && <span aria-hidden="true">·</span>}
                  <span className="font-mono tabular-nums">{volume.p} стр.</span>
                </>
              ) : null}
              {/* Mobile-only compact status markers (desktop shows full action buttons on the right) */}
              {(isOwned || isRead || isWishlist || rating > 0) && (
                <span className="inline-flex items-center gap-1 sm:hidden">
                  {isOwned && (
                    <span className="inline-flex h-4 w-4 items-center justify-center rounded bg-[#15803D]/14 text-[#15803D] dark:bg-[#22C55E]/18 dark:text-[#4ADE80]">
                      <Check className="h-2.5 w-2.5" strokeWidth={2.6} />
                    </span>
                  )}
                  {isRead && (
                    <span className="inline-flex h-4 w-4 items-center justify-center rounded bg-[#2563EB]/14 text-[#2563EB] dark:bg-[#60A5FA]/18 dark:text-[#60A5FA]">
                      <Bookmark className="h-2.5 w-2.5 fill-current" />
                    </span>
                  )}
                  {isWishlist && (
                    <span className="inline-flex h-4 w-4 items-center justify-center rounded bg-[#D93829]/14 text-[#D93829] dark:bg-[#F05243]/18 dark:text-[#F87171]">
                      <Heart className="h-2.5 w-2.5 fill-current" />
                    </span>
                  )}
                  {rating > 0 && (
                    <span className="inline-flex items-center gap-0.5 font-mono text-[11px] font-semibold text-[#B45309] dark:text-[#FBBF24] tabular-nums">
                      <Star className="h-2.5 w-2.5 fill-current" aria-hidden="true" />
                      <span>{rating}</span>
                    </span>
                  )}
                </span>
              )}
            </div>
          )}
        </div>

        {volume.isbn && (
          <div className="hidden shrink-0 font-mono text-[13px] text-[#646B7A] dark:text-[#8B93A3] xl:block tabular-nums">
            {formatIsbn(volume.isbn)}
          </div>
        )}

        {rating > 0 && (
          <div
            className="hidden shrink-0 items-center gap-1 font-mono text-[13px] font-semibold text-[#B45309] dark:text-[#FBBF24] sm:flex tabular-nums"
            title={`Ваша оценка: ${rating} из 10`}
          >
            <Star className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
            <span>{rating}</span>
          </div>
        )}

        <div className="flex shrink-0 items-center gap-1">
          <div className="hidden items-center gap-1 sm:flex">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleOwned(volume);
              }}
              title={isOwned ? 'Убрать из коллекции' : 'Добавить в коллекцию'}
              aria-label={isOwned ? 'Убрать из коллекции' : 'Добавить в коллекцию'}
              className={`flex h-8 w-8 items-center justify-center rounded-md transition-colors duration-150 ${
                isOwned
                  ? 'bg-[#15803D]/12 text-[#15803D] dark:bg-[#22C55E]/15 dark:text-[#4ADE80]'
                  : 'text-[#646B7A] hover:bg-black/5 hover:text-[#111318] dark:text-[#8B93A3] dark:hover:bg-white/8 dark:hover:text-[#F3F5F8]'
              }`}
            >
              <Check className="h-4 w-4" strokeWidth={isOwned ? 2.4 : 2} />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleRead(volume);
              }}
              title={isRead ? 'Убрать из прочитанного' : 'Отметить прочитанным'}
              aria-label={isRead ? 'Убрать из прочитанного' : 'Отметить прочитанным'}
              className={`flex h-8 w-8 items-center justify-center rounded-md transition-colors duration-150 ${
                isRead
                  ? 'bg-[#2563EB]/12 text-[#2563EB] dark:bg-[#60A5FA]/15 dark:text-[#60A5FA]'
                  : 'text-[#646B7A] hover:bg-black/5 hover:text-[#111318] dark:text-[#8B93A3] dark:hover:bg-white/8 dark:hover:text-[#F3F5F8]'
              }`}
            >
              <Bookmark className={`h-4 w-4 ${isRead ? 'fill-current' : ''}`} />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleWishlist(volume);
              }}
              title={isWishlist ? 'Убрать из желаемого' : 'Добавить в желаемое'}
              aria-label={isWishlist ? 'Убрать из желаемого' : 'Добавить в желаемое'}
              className={`flex h-8 w-8 items-center justify-center rounded-md transition-colors duration-150 ${
                isWishlist
                  ? 'bg-[#D93829]/12 text-[#D93829] dark:bg-[#F05243]/15 dark:text-[#F87171]'
                  : 'text-[#646B7A] hover:bg-black/5 hover:text-[#111318] dark:text-[#8B93A3] dark:hover:bg-white/8 dark:hover:text-[#F3F5F8]'
              }`}
            >
              <Heart className={`h-4 w-4 ${isWishlist ? 'fill-current' : ''}`} />
            </button>
          </div>
          <button
            type="button"
            onClick={handleOpenMenuBtn}
            title="Действия"
            aria-label="Открыть меню действий"
            className="flex h-10 w-10 items-center justify-center rounded-lg text-[#646B7A] transition-colors duration-150 hover:bg-black/5 hover:text-[#111318] active:bg-black/8 sm:h-8 sm:w-8 sm:rounded-md dark:text-[#8B93A3] dark:hover:bg-white/8 dark:hover:text-[#F3F5F8] dark:active:bg-white/10"
          >
            <MoreHorizontal className="h-4.5 w-4.5 sm:h-4 sm:w-4" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <article
      onClick={() => onOpen(volume)}
      onContextMenu={(e) => onContextMenu(e, volume)}
      className="group relative flex cursor-pointer flex-col transition-transform duration-200 ease-out hover:-translate-y-1"
    >
      <div className="@container w-full">
        <div className="pt-[clamp(4px,5.2cqw,12px)]">
          <div className="relative overflow-hidden rounded-[clamp(4px,4.6cqw,9px)] border border-[#E4E7EC] dark:border-[#232832]">
          <MangaCover volume={volume} />

          {/* Subtle bottom scrim when rating or owned indicator is visible */}
          {(rating > 0 || isOwned || isRead || isWishlist) && (
            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-black/75 via-black/30 to-transparent" />
          )}

          {/* Bottom-left compact status markers on cover */}
          <div className="pointer-events-none absolute bottom-1.5 left-1.5 flex items-center gap-1">
            {isOwned && (
              <span
                className="inline-flex h-4 w-4 items-center justify-center rounded bg-[#15803D] text-white shadow-sm"
                title="В коллекции"
              >
                <Check className="h-2.5 w-2.5" strokeWidth={2.8} />
              </span>
            )}
            {isRead && (
              <span
                className="inline-flex h-4 w-4 items-center justify-center rounded bg-[#2563EB] text-white shadow-sm"
                title="Прочитано"
              >
                <Bookmark className="h-2.5 w-2.5 fill-current" />
              </span>
            )}
            {isWishlist && (
              <span
                className="inline-flex h-4 w-4 items-center justify-center rounded bg-[#D93829] text-white shadow-sm"
                title="В желаемом"
              >
                <Heart className="h-2.5 w-2.5 fill-current" />
              </span>
            )}
          </div>

          {/* Bottom-right rating number in JetBrains Mono */}
          {rating > 0 && (
            <div className="pointer-events-none absolute right-1.5 bottom-1.5 flex items-center gap-0.5 rounded bg-black/70 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-[#FBBF24] backdrop-blur-xs tabular-nums">
              <Star className="h-3 w-3 fill-current" aria-hidden="true" />
              <span>{rating}</span>
            </div>
          )}

          {/* Top-right context action button (subtle compact trigger on mobile touch, hover/focus on desktop) */}
          <button
            type="button"
            onClick={handleOpenMenuBtn}
            aria-label="Действия с томом"
            title="Действия"
            className="absolute top-1.5 right-1.5 z-10 flex h-7 w-7 items-center justify-center rounded-md bg-black/55 text-white opacity-90 backdrop-blur-xs transition-opacity duration-150 hover:bg-black/80 focus-visible:opacity-100 sm:top-2 sm:right-2 sm:h-7 sm:w-7 [@media(any-hover:hover)]:opacity-0 [@media(any-hover:hover)]:group-hover:opacity-100 lg:opacity-0 lg:group-hover:opacity-100"
          >
            <MoreHorizontal className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
          </button>
          </div>
        </div>
      </div>

      <div className="mt-1.5 flex flex-col items-center px-0.5 text-center">
        <p
          className="w-full truncate text-[13px] leading-snug font-medium text-[#111318] transition-colors duration-200 ease-out group-hover:text-[#D93829] dark:text-[#E5E8EE] dark:group-hover:text-[#F05243]"
          title={volume.t}
        >
          {volume.t}
        </p>
        <span className="w-full truncate font-mono text-xs text-[#646B7A] dark:text-[#8B93A3] tabular-nums">
          {formatVolumeBadge(volume)}
          {yearLabel ? ` · ${yearLabel}` : ''}
        </span>
      </div>
    </article>
  );
};
