import React, { useEffect, useState } from 'react';
import {
  Bookmark,
  Check,
  ExternalLink,
  Heart,
  Layers,
  Link2,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import type {
  CollectionEntry,
  ContextMenuState,
  MangaVolume,
  ToastItem,
  UserProfile,
} from '../types';
import { PRESET_AVATARS, sanitizeAvatarUrl } from '../firebase';
import { formatVolumeBadge, formatVolumeFullTitle, isOneshotVolume } from '../utils/manga';
import { AvatarImage, MangaCover } from './CoverImage';

interface VolumeContextMenuProps {
  menu: ContextMenuState | null;
  entry?: CollectionEntry;
  onClose: () => void;
  onOpenSeries: (seriesName: string) => void;
  onToggleOwned: (vol: MangaVolume) => void;
  onToggleRead: (vol: MangaVolume) => void;
  onToggleWishlist: (vol: MangaVolume) => void;
  onCopyLink: (vol: MangaVolume) => void;
}

export const VolumeContextMenu: React.FC<VolumeContextMenuProps> = ({
  menu,
  entry,
  onClose,
  onOpenSeries,
  onToggleOwned,
  onToggleRead,
  onToggleWishlist,
  onCopyLink,
}) => {
  useEffect(() => {
    if (!menu) return;
    const isDesktop = window.innerWidth >= 1024;
    const handleClick = () => {
      if (window.innerWidth >= 1024) onClose();
    };
    const handleScroll = () => {
      if (window.innerWidth >= 1024) onClose();
    };
    window.addEventListener('click', handleClick);
    window.addEventListener('scroll', handleScroll, true);

    let prevOverflow: string | null = null;
    if (!isDesktop) {
      prevOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
    }

    return () => {
      window.removeEventListener('click', handleClick);
      window.removeEventListener('scroll', handleScroll, true);
      if (prevOverflow !== null) {
        document.body.style.overflow = prevOverflow;
      }
    };
  }, [menu, onClose]);

  if (!menu) return null;

  const { volume, x, y } = menu;
  const menuW = 256;
  const menuH = 304;
  const left = Math.max(12, Math.min(x, window.innerWidth - menuW - 12));
  const top = Math.max(12, Math.min(y, window.innerHeight - menuH - 12));

  const isOwned = entry?.owned === true;
  const isRead = entry?.read === true;
  const isWishlist = entry?.wishlist === true;
  const hasSeries = !isOneshotVolume(volume) && Boolean(volume.series || volume.t);
  const googleQuery = encodeURIComponent(`${formatVolumeFullTitle(volume)} манга`);

  return (
    <>
      {/* Mobile Bottom Sheet (< lg): stable, thumb-friendly volume actions */}
      <div
        className="animate-overlay-fade fixed inset-0 z-50 flex items-end bg-black/50 backdrop-blur-xs lg:hidden"
        onClick={onClose}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Действия: ${volume.t}`}
          onClick={(e) => e.stopPropagation()}
          className="animate-sheet-in w-full max-h-[85dvh] overflow-y-auto rounded-t-2xl border-t border-[#E4E7EC] bg-white pb-[calc(0.75rem+env(safe-area-inset-bottom))] shadow-2xl dark:border-[#2A303C] dark:bg-[#15181E]"
        >
          {/* Grab Handle */}
          <div className="flex justify-center pt-2.5 pb-1">
            <span
              aria-hidden="true"
              className="h-1 w-10 rounded-full bg-[#D8DCE3] dark:bg-[#343B49]"
            />
          </div>

          {/* Volume Preview Header */}
          <div className="flex items-center gap-3 border-b border-[#ECEEF2] px-4 pt-1.5 pb-3.5 dark:border-[#232832]">
            <div className="w-10 shrink-0 overflow-hidden rounded-[6px] border border-[#E4E7EC] dark:border-[#2A303C]">
              <MangaCover volume={volume} variant="mini" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-[#111318] dark:text-[#F3F5F8]">
                {volume.t}
              </p>
              <p className="mt-0.5 truncate font-mono text-xs text-[#646B7A] dark:text-[#8B93A3] tabular-nums">
                {formatVolumeBadge(volume)}
                {volume.y ? ` · ${volume.y}` : ''}
                {volume.pub ? ` · ${volume.pub}` : ''}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Закрыть"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-[#646B7A] active:bg-[#F2F4F7] dark:text-[#8B93A3] dark:active:bg-[#222731]"
            >
              <X className="h-4.5 w-4.5" />
            </button>
          </div>

          {/* Primary Collection Actions (48px touch rows) */}
          <div className="px-2 py-2">
            <button
              type="button"
              onClick={() => {
                onToggleOwned(volume);
                onClose();
              }}
              className="flex min-h-[48px] w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-[#111318] transition-colors active:bg-[#F2F4F7] dark:text-[#F3F5F8] dark:active:bg-[#222731]"
            >
              <span className="flex items-center gap-3">
                <span
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                    isOwned
                      ? 'bg-[#15803D]/14 text-[#15803D] dark:bg-[#22C55E]/18 dark:text-[#4ADE80]'
                      : 'bg-[#F2F4F7] text-[#525866] dark:bg-[#1E222B] dark:text-[#949BA8]'
                  }`}
                >
                  <Check className="h-4.5 w-4.5" strokeWidth={2.4} />
                </span>
                <span>{isOwned ? 'Убрать из коллекции' : 'Добавить в коллекцию'}</span>
              </span>
              {isOwned && (
                <span className="text-xs font-semibold text-[#15803D] dark:text-[#4ADE80]">
                  В полке
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                onToggleRead(volume);
                onClose();
              }}
              className="flex min-h-[48px] w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-[#111318] transition-colors active:bg-[#F2F4F7] dark:text-[#F3F5F8] dark:active:bg-[#222731]"
            >
              <span className="flex items-center gap-3">
                <span
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                    isRead
                      ? 'bg-[#2563EB]/14 text-[#2563EB] dark:bg-[#60A5FA]/18 dark:text-[#60A5FA]'
                      : 'bg-[#F2F4F7] text-[#525866] dark:bg-[#1E222B] dark:text-[#949BA8]'
                  }`}
                >
                  <Bookmark className={`h-4.5 w-4.5 ${isRead ? 'fill-current' : ''}`} />
                </span>
                <span>{isRead ? 'Убрать из прочитанного' : 'Отметить прочитанным'}</span>
              </span>
              {isRead && (
                <span className="text-xs font-semibold text-[#2563EB] dark:text-[#60A5FA]">
                  Прочитано
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                onToggleWishlist(volume);
                onClose();
              }}
              className="flex min-h-[48px] w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-[#111318] transition-colors active:bg-[#F2F4F7] dark:text-[#F3F5F8] dark:active:bg-[#222731]"
            >
              <span className="flex items-center gap-3">
                <span
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                    isWishlist
                      ? 'bg-[#D93829]/14 text-[#D93829] dark:bg-[#F05243]/18 dark:text-[#F87171]'
                      : 'bg-[#F2F4F7] text-[#525866] dark:bg-[#1E222B] dark:text-[#949BA8]'
                  }`}
                >
                  <Heart className={`h-4.5 w-4.5 ${isWishlist ? 'fill-current' : ''}`} />
                </span>
                <span>{isWishlist ? 'Убрать из желаемого' : 'Добавить в желаемое'}</span>
              </span>
              {isWishlist && (
                <span className="text-xs font-semibold text-[#D93829] dark:text-[#F87171]">
                  Желаемое
                </span>
              )}
            </button>
          </div>

          <div className="mx-4 border-t border-[#ECEEF2] dark:border-[#232832]" />

          {/* Secondary Navigation & Utility Actions */}
          <div className="px-2 py-2">
            {hasSeries && (
              <button
                type="button"
                onClick={() => {
                  onOpenSeries((volume.series || volume.t).trim());
                  onClose();
                }}
                className="flex min-h-[48px] w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-[#111318] transition-colors active:bg-[#F2F4F7] dark:text-[#F3F5F8] dark:active:bg-[#222731]"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#F2F4F7] text-[#525866] dark:bg-[#1E222B] dark:text-[#949BA8]">
                  <Layers className="h-4.5 w-4.5" />
                </span>
                <span>Перейти к серии</span>
              </button>
            )}

            <a
              href={`https://www.google.com/search?q=${googleQuery}`}
              target="_blank"
              rel="noopener noreferrer"
              onClick={onClose}
              className="flex min-h-[48px] w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-[#111318] transition-colors active:bg-[#F2F4F7] dark:text-[#F3F5F8] dark:active:bg-[#222731]"
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#F2F4F7] text-[#525866] dark:bg-[#1E222B] dark:text-[#949BA8]">
                <ExternalLink className="h-4.5 w-4.5" />
              </span>
              <span>Поиск в Google</span>
            </a>

            <button
              type="button"
              onClick={() => {
                onCopyLink(volume);
                onClose();
              }}
              className="flex min-h-[48px] w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-[#111318] transition-colors active:bg-[#F2F4F7] dark:text-[#F3F5F8] dark:active:bg-[#222731]"
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#F2F4F7] text-[#525866] dark:bg-[#1E222B] dark:text-[#949BA8]">
                <Link2 className="h-4.5 w-4.5" />
              </span>
              <span>Копировать ссылку</span>
            </button>
          </div>
        </div>
      </div>

      {/* Desktop Context Menu (lg:): 100% untouched original floating popover */}
      <div
        role="menu"
        onClick={(e) => e.stopPropagation()}
        style={{ left, top, width: menuW }}
        className="animate-menu-in fixed z-50 hidden overflow-hidden rounded-xl border border-[#E4E7EC] bg-white py-1.5 shadow-xl shadow-black/12 lg:block dark:border-[#2A303C] dark:bg-[#181C23] dark:shadow-black/50"
      >
        <div className="border-b border-[#ECEEF2] px-3 py-2 dark:border-[#232832]">
          <p className="truncate text-[13px] font-semibold text-[#111318] dark:text-[#F3F5F8]">
            {volume.t}
          </p>
          <p className="font-mono text-xs text-[#646B7A] dark:text-[#8B93A3] tabular-nums">
            {formatVolumeBadge(volume)}
            {volume.y ? ` · ${volume.y}` : ''}
          </p>
        </div>

        {hasSeries && (
          <>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onOpenSeries((volume.series || volume.t).trim());
                onClose();
              }}
              className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-[13px] font-medium text-[#111318] transition-colors hover:bg-[#F4F5F7] dark:text-[#E5E8EE] dark:hover:bg-[#222731]"
            >
              <Layers className="h-3.5 w-3.5 text-[#646B7A]" />
              <span>Перейти к серии</span>
            </button>
            <div className="my-1 border-t border-[#ECEEF2] dark:border-[#232832]" />
          </>
        )}

        <button
          type="button"
          role="menuitem"
          onClick={() => {
            onToggleOwned(volume);
            onClose();
          }}
          className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-[13px] font-medium text-[#111318] transition-colors hover:bg-[#F4F5F7] dark:text-[#E5E8EE] dark:hover:bg-[#222731]"
        >
          <Check
            className={`h-3.5 w-3.5 ${
              isOwned ? 'text-[#15803D] dark:text-[#4ADE80]' : 'text-[#646B7A]'
            }`}
          />
          <span>{isOwned ? 'Убрать из коллекции' : 'Добавить в коллекцию'}</span>
        </button>

        <button
          type="button"
          role="menuitem"
          onClick={() => {
            onToggleRead(volume);
            onClose();
          }}
          className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-[13px] font-medium text-[#111318] transition-colors hover:bg-[#F4F5F7] dark:text-[#E5E8EE] dark:hover:bg-[#222731]"
        >
          <Bookmark
            className={`h-3.5 w-3.5 ${
              isRead ? 'fill-current text-[#2563EB] dark:text-[#60A5FA]' : 'text-[#646B7A]'
            }`}
          />
          <span>{isRead ? 'Убрать из прочитанного' : 'Отметить прочитанным'}</span>
        </button>

        <button
          type="button"
          role="menuitem"
          onClick={() => {
            onToggleWishlist(volume);
            onClose();
          }}
          className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-[13px] font-medium text-[#111318] transition-colors hover:bg-[#F4F5F7] dark:text-[#E5E8EE] dark:hover:bg-[#222731]"
        >
          <Heart
            className={`h-3.5 w-3.5 ${
              isWishlist ? 'fill-current text-[#D93829] dark:text-[#F87171]' : 'text-[#646B7A]'
            }`}
          />
          <span>{isWishlist ? 'Убрать из желаемого' : 'Добавить в желаемое'}</span>
        </button>

        <div className="my-1 border-t border-[#ECEEF2] dark:border-[#232832]" />

        <a
          role="menuitem"
          href={`https://www.google.com/search?q=${googleQuery}`}
          target="_blank"
          rel="noopener noreferrer"
          onClick={onClose}
          className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-[13px] font-medium text-[#111318] transition-colors hover:bg-[#F4F5F7] dark:text-[#E5E8EE] dark:hover:bg-[#222731]"
        >
          <ExternalLink className="h-3.5 w-3.5 text-[#646B7A]" />
          <span>Поиск в Google</span>
        </a>

        <button
          type="button"
          role="menuitem"
          onClick={() => {
            onCopyLink(volume);
            onClose();
          }}
          className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-[13px] font-medium text-[#111318] transition-colors hover:bg-[#F4F5F7] dark:text-[#E5E8EE] dark:hover:bg-[#222731]"
        >
          <Link2 className="h-3.5 w-3.5 text-[#646B7A]" />
          <span>Копировать ссылку</span>
        </button>
      </div>
    </>
  );
};

interface ProfileEditModalProps {
  open: boolean;
  profile: UserProfile;
  googlePhotoUrl?: string;
  onClose: () => void;
  onSave: (next: UserProfile) => void;
  onClearLibrary: () => void;
}

export const ProfileEditModal: React.FC<ProfileEditModalProps> = ({
  open,
  profile,
  googlePhotoUrl,
  onClose,
  onSave,
  onClearLibrary,
}) => {
  const safeGooglePhoto = sanitizeAvatarUrl(googlePhotoUrl || '');
  const [draft, setDraft] = useState<UserProfile>(() => ({
    ...profile,
    avatarUrl: sanitizeAvatarUrl(profile.avatarUrl),
  }));
  const [confirmReset, setConfirmReset] = useState(false);

  useEffect(() => {
    if (open) {
      setDraft({
        ...profile,
        avatarUrl: sanitizeAvatarUrl(profile.avatarUrl),
      });
      setConfirmReset(false);
    }
  }, [open, profile]);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [open]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanUser =
      draft.username
        .trim()
        .replace(/^@+/, '')
        .replace(/[^a-zA-Z0-9_.-]/g, '')
        .slice(0, 40) || 'collector';
    const safeAvatar = sanitizeAvatarUrl(draft.avatarUrl);

    onSave({
      displayName: draft.displayName.trim() || 'Коллекционер',
      username: cleanUser,
      avatarUrl: safeAvatar,
      favoriteGenre: '',
      bio: draft.bio.trim(),
    });
    onClose();
  };

  return (
    <div
      className="animate-overlay-fade fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="profile-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="animate-modal-in max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[#E4E7EC] bg-white shadow-2xl dark:border-[#262B35] dark:bg-[#15181E]"
      >
        <div className="flex items-center justify-between border-b border-[#E4E7EC] px-4 py-3.5 sm:px-6 sm:py-4 dark:border-[#232832]">
          <h2
            id="profile-modal-title"
            className="text-base font-semibold text-[#111318] dark:text-[#F3F5F8]"
          >
            Настройки профиля
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть"
            className="flex h-10 w-10 items-center justify-center rounded-lg text-[#646B7A] transition-colors hover:bg-[#F2F4F7] hover:text-[#111318] sm:h-8 sm:w-8 dark:hover:bg-[#222731] dark:hover:text-[#F3F5F8]"
          >
            <X className="h-5 w-5 sm:h-4 sm:w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-4 sm:p-6">
          <div className="flex items-center gap-4">
            <AvatarImage
              src={draft.avatarUrl}
              name={draft.displayName || 'К'}
              className="h-14 w-14"
            />
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-[#111318] dark:text-[#F3F5F8]">
                {draft.displayName || 'Коллекционер'}
              </p>
              <p className="font-mono text-[13px] text-[#646B7A] dark:text-[#8B93A3]">
                @{draft.username.replace(/^@+/, '') || 'collector'}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-[13px] font-medium text-[#525866] dark:text-[#949BA8]">
                Имя в профиле
              </label>
              <input
                type="text"
                maxLength={60}
                value={draft.displayName}
                onChange={(e) => setDraft({ ...draft, displayName: e.target.value })}
                className="w-full rounded-lg border border-[#D8DCE3] bg-[#F8F9FA] px-3 py-2.5 text-base text-[#111318] focus:border-[#D93829] focus:bg-white focus:outline-none sm:py-2 sm:text-sm dark:border-[#2A303C] dark:bg-[#0D0F12] dark:text-[#F3F5F8] dark:focus:border-[#F05243]"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-[13px] font-medium text-[#525866] dark:text-[#949BA8]">
                Логин
              </label>
              <input
                type="text"
                maxLength={30}
                value={draft.username}
                onChange={(e) => setDraft({ ...draft, username: e.target.value })}
                className="w-full rounded-lg border border-[#D8DCE3] bg-[#F8F9FA] px-3 py-2.5 font-mono text-base text-[#111318] focus:border-[#D93829] focus:bg-white focus:outline-none sm:py-2 sm:text-sm dark:border-[#2A303C] dark:bg-[#0D0F12] dark:text-[#F3F5F8] dark:focus:border-[#F05243]"
              />
            </div>
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between gap-2">
              <label className="block text-[13px] font-medium text-[#525866] dark:text-[#949BA8]">
                Аватар профиля
              </label>
              <span className="text-[11px] text-[#646B7A] dark:text-[#8B93A3]">
                {draft.avatarUrl === ''
                  ? 'Инициалы'
                  : safeGooglePhoto && draft.avatarUrl === safeGooglePhoto
                    ? 'Фото Google'
                    : PRESET_AVATARS.find((a) => a.src === draft.avatarUrl)?.label || 'Аватар'}
              </span>
            </div>

            <div className="grid grid-cols-4 gap-2 sm:grid-cols-4">
              {/* Initials option */}
              <button
                type="button"
                onClick={() => setDraft({ ...draft, avatarUrl: '' })}
                aria-pressed={draft.avatarUrl === ''}
                className={`group relative flex flex-col items-center gap-1.5 rounded-xl border p-2 transition-colors ${
                  draft.avatarUrl === ''
                    ? 'border-[#D93829] bg-[#D93829]/5 dark:border-[#F05243] dark:bg-[#F05243]/10'
                    : 'border-[#E4E7EC] bg-[#F8F9FA] hover:border-[#C5CBD6] dark:border-[#232832] dark:bg-[#0D0F12] dark:hover:border-[#343B49]'
                }`}
              >
                <div className="relative">
                  <AvatarImage
                    src=""
                    name={draft.displayName || 'К'}
                    className="h-11 w-11"
                    initialsClassName="text-sm"
                  />
                  {draft.avatarUrl === '' && (
                    <span className="absolute -right-0.5 -bottom-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-[#D93829] text-white dark:bg-[#F05243]">
                      <Check className="h-2.5 w-2.5" strokeWidth={3} />
                    </span>
                  )}
                </div>
                <span className="max-w-full truncate text-[11px] font-medium text-[#525866] dark:text-[#949BA8]">
                  Инициалы
                </span>
              </button>

              {/* Official Google account photo (only if available & verified Google host) */}
              {safeGooglePhoto && (
                <button
                  type="button"
                  onClick={() => setDraft({ ...draft, avatarUrl: safeGooglePhoto })}
                  aria-pressed={draft.avatarUrl === safeGooglePhoto}
                  className={`group relative flex flex-col items-center gap-1.5 rounded-xl border p-2 transition-colors ${
                    draft.avatarUrl === safeGooglePhoto
                      ? 'border-[#D93829] bg-[#D93829]/5 dark:border-[#F05243] dark:bg-[#F05243]/10'
                      : 'border-[#E4E7EC] bg-[#F8F9FA] hover:border-[#C5CBD6] dark:border-[#232832] dark:bg-[#0D0F12] dark:hover:border-[#343B49]'
                  }`}
                >
                  <div className="relative">
                    <AvatarImage
                      src={safeGooglePhoto}
                      name={draft.displayName || 'Google'}
                      className="h-11 w-11"
                    />
                    {draft.avatarUrl === safeGooglePhoto && (
                      <span className="absolute -right-0.5 -bottom-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-[#D93829] text-white dark:bg-[#F05243]">
                        <Check className="h-2.5 w-2.5" strokeWidth={3} />
                      </span>
                    )}
                  </div>
                  <span className="max-w-full truncate text-[11px] font-medium text-[#525866] dark:text-[#949BA8]">
                    Google
                  </span>
                </button>
              )}

              {/* Built-in editorial manga preset avatars */}
              {PRESET_AVATARS.map((preset) => {
                const selected = draft.avatarUrl === preset.src;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setDraft({ ...draft, avatarUrl: preset.src })}
                    aria-pressed={selected}
                    className={`group relative flex flex-col items-center gap-1.5 rounded-xl border p-2 transition-colors ${
                      selected
                        ? 'border-[#D93829] bg-[#D93829]/5 dark:border-[#F05243] dark:bg-[#F05243]/10'
                        : 'border-[#E4E7EC] bg-[#F8F9FA] hover:border-[#C5CBD6] dark:border-[#232832] dark:bg-[#0D0F12] dark:hover:border-[#343B49]'
                    }`}
                  >
                    <div className="relative">
                      <AvatarImage
                        src={preset.src}
                        name={preset.label}
                        className="h-11 w-11"
                      />
                      {selected && (
                        <span className="absolute -right-0.5 -bottom-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-[#D93829] text-white dark:bg-[#F05243]">
                          <Check className="h-2.5 w-2.5" strokeWidth={3} />
                        </span>
                      )}
                    </div>
                    <span className="max-w-full truncate text-[11px] font-medium text-[#525866] dark:text-[#949BA8]">
                      {preset.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-[13px] font-medium text-[#525866] dark:text-[#949BA8]">
              О себе
            </label>
            <textarea
              rows={2}
              maxLength={300}
              value={draft.bio}
              onChange={(e) => setDraft({ ...draft, bio: e.target.value })}
              className="w-full resize-none rounded-lg border border-[#D8DCE3] bg-[#F8F9FA] px-3 py-2.5 text-base text-[#111318] focus:border-[#D93829] focus:bg-white focus:outline-none sm:py-2 sm:text-sm dark:border-[#2A303C] dark:bg-[#0D0F12] dark:text-[#F3F5F8] dark:focus:border-[#F05243]"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E4E7EC] pt-4 dark:border-[#232832]">
            {!confirmReset ? (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-[13px] font-medium text-[#646B7A] transition-colors hover:bg-[#FEE2E2] hover:text-[#B91C1C] dark:hover:bg-[#7F1D1D]/30 dark:hover:text-[#FCA5A5]"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Очистить коллекцию</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  onClearLibrary();
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#DC2626] px-3 py-2 text-[13px] font-semibold text-white transition-colors hover:bg-[#B91C1C]"
              >
                <span>Подтвердить очистку</span>
              </button>
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-[#D8DCE3] px-4 py-2 text-[13px] font-medium text-[#525866] transition-colors hover:bg-[#F2F4F7] dark:border-[#2A303C] dark:text-[#949BA8] dark:hover:bg-[#222731]"
              >
                Отмена
              </button>
              <button
                type="submit"
                className="rounded-lg bg-[#111318] px-4 py-2 text-[13px] font-semibold text-white transition-colors hover:bg-[#2A2F3B] dark:bg-[#F3F5F8] dark:text-[#111318] dark:hover:bg-white"
              >
                Сохранить
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};

interface AboutModalProps {
  open: boolean;
  totalVolumes: number;
  totalSeries: number;
  totalAuthors: number;
  totalPublishers: number;
  onClose: () => void;
}

export const AboutModal: React.FC<AboutModalProps> = ({
  open,
  totalVolumes,
  totalSeries,
  totalAuthors,
  totalPublishers,
  onClose,
}) => {
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="animate-overlay-fade fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="about-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="animate-modal-in max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-2xl border border-[#E4E7EC] bg-white shadow-2xl dark:border-[#262B35] dark:bg-[#15181E]"
      >
        <div className="flex items-center justify-between border-b border-[#E4E7EC] px-4 py-3.5 sm:px-6 sm:py-4 dark:border-[#232832]">
          <h2
            id="about-modal-title"
            className="text-base font-semibold text-[#111318] dark:text-[#F3F5F8]"
          >
            О проекте
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть"
            className="flex h-10 w-10 items-center justify-center rounded-lg text-[#646B7A] transition-colors hover:bg-[#F2F4F7] hover:text-[#111318] sm:h-8 sm:w-8 dark:hover:bg-[#222731] dark:hover:text-[#F3F5F8]"
          >
            <X className="h-5 w-5 sm:h-4 sm:w-4" />
          </button>
        </div>

        <div className="p-4 sm:p-6">
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-bold tracking-tight text-[#111318] dark:text-[#F3F5F8]">
              ramen
            </span>
          </div>
          <p className="mt-2 text-sm leading-relaxed text-[#525866] dark:text-[#949BA8]">
            Каталог печатной манги и личный менеджер коллекции: учёт томов, серий, ваншотов,
            дат прочтения, оценок и списка желаемого.
          </p>

          <dl className="mt-5 grid grid-cols-2 gap-3 border-y border-[#E4E7EC] py-4 dark:border-[#232832]">
            <div>
              <dt className="text-[13px] text-[#646B7A] dark:text-[#8B93A3]">Томов в базе</dt>
              <dd className="mt-0.5 font-mono text-base font-semibold text-[#111318] dark:text-[#F3F5F8] tabular-nums">
                {totalVolumes}
              </dd>
            </div>
            <div>
              <dt className="text-[13px] text-[#646B7A] dark:text-[#8B93A3]">Серий</dt>
              <dd className="mt-0.5 font-mono text-base font-semibold text-[#111318] dark:text-[#F3F5F8] tabular-nums">
                {totalSeries}
              </dd>
            </div>
            <div>
              <dt className="text-[13px] text-[#646B7A] dark:text-[#8B93A3]">Авторов</dt>
              <dd className="mt-0.5 font-mono text-base font-semibold text-[#111318] dark:text-[#F3F5F8] tabular-nums">
                {totalAuthors}
              </dd>
            </div>
            <div>
              <dt className="text-[13px] text-[#646B7A] dark:text-[#8B93A3]">Издательств</dt>
              <dd className="mt-0.5 font-mono text-base font-semibold text-[#111318] dark:text-[#F3F5F8] tabular-nums">
                {totalPublishers}
              </dd>
            </div>
          </dl>

          <div className="mt-4 flex items-center justify-end text-xs text-[#646B7A] dark:text-[#8B93A3]">
            <span className="font-mono whitespace-nowrap">© 2026 YobaTek Systems Corp.</span>
          </div>
        </div>
      </div>
    </div>
  );
};

interface ToastStackProps {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}

export const ToastStack: React.FC<ToastStackProps> = ({ toasts, onDismiss }) => {
  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-4 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-50 flex flex-col items-center gap-2 sm:inset-x-auto sm:right-4 sm:items-end lg:bottom-5"
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className="animate-toast-in pointer-events-auto flex max-w-sm items-center gap-3 rounded-xl border border-[#2A303C] bg-[#111318] px-4 py-2.5 text-[13px] font-medium text-[#F3F5F8] shadow-lg dark:border-[#343B49] dark:bg-[#1E222B]"
        >
          <span className="leading-snug">{toast.message}</span>
            {toast.undo && (
              <button
                type="button"
                onClick={() => {
                  toast.undo?.();
                  onDismiss(toast.id);
                }}
                className="inline-flex shrink-0 items-center gap-1 rounded-md bg-white/12 px-2 py-1 font-semibold text-white transition-colors hover:bg-white/20"
              >
                <RotateCcw className="h-3 w-3" />
                <span>Отменить</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              aria-label="Скрыть уведомление"
              className="-mr-1 shrink-0 p-1 text-[#949BA8] transition-colors hover:text-white sm:mr-0 sm:p-0"
            >
              <X className="h-3.5 w-3.5" />
            </button>
        </div>
      ))}
    </div>
  );
};
