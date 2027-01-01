import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  ChevronDown,
  Eye,
  EyeOff,
  Pencil,
  RefreshCw,
  Send,
  Trash2,
} from 'lucide-react';
import { COMMENT_MAX_LENGTH, COMMENT_MIN_LENGTH } from '../firebase';
import {
  canEditComment,
  formatEditWindowRemaining,
  isCommentThreadCached,
  useComments,
} from '../hooks/useComments';
import type { CommentItem, MangaVolume, ToastItem, UserProfile } from '../types';
import { formatDateRu, formatTimeRu, formatVolumeBadge } from '../utils/manga';
import { AvatarImage } from './CoverImage';

interface CommentsSectionProps {
  mode: 'series' | 'volume';
  threadId: string;
  seriesVolumes?: MangaVolume[];
  currentVolume?: MangaVolume;
  isOneshot?: boolean;
  authUser: User | null;
  isCloudVerified: boolean;
  profile: UserProfile | null;
  onRequireAuth: () => void;
  onOpenVolume?: (vol: MangaVolume) => void;
  pushToast: (message: string, options?: { tone?: ToastItem['tone']; undo?: () => void }) => void;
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

export const CommentsSection: React.FC<CommentsSectionProps> = ({
  mode,
  threadId,
  seriesVolumes = [],
  currentVolume,
  isOneshot = false,
  authUser,
  isCloudVerified,
  profile,
  onRequireAuth,
  onOpenVolume,
  pushToast,
}) => {
  const isSeriesVolume = mode === 'volume' && !isOneshot && Boolean(currentVolume);
  const currentVolBadge = currentVolume ? formatVolumeBadge(currentVolume) : '';
  const sectionRef = useRef<HTMLElement | null>(null);

  // Lazy-load comments only when the section approaches the viewport (or immediately if cached)
  const [shouldLoad, setShouldLoad] = useState<boolean>(() => isCommentThreadCached(threadId));
  const [seriesFilterVolId, setSeriesFilterVolId] = useState<string>('all');

  // Composer state
  const [draftText, setDraftText] = useState('');
  const [draftSpoiler, setDraftSpoiler] = useState(false);

  // Per-comment UI states
  const [revealedSpoilers, setRevealedSpoilers] = useState<Record<string, boolean>>({});
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState('');
  const [editSpoiler, setEditSpoiler] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  // Reset local view state when navigating to a different thread or volume
  useEffect(() => {
    setShouldLoad(isCommentThreadCached(threadId));
    setSeriesFilterVolId('all');
    setDraftText('');
    setDraftSpoiler(false);
    setEditingId(null);
    setConfirmDeleteId(null);
  }, [mode, threadId, currentVolume?.id]);

  // Trigger initial load once user scrolls near the comments block (saves Firestore reads)
  useEffect(() => {
    if (shouldLoad || !isCloudVerified) return;
    const node = sectionRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') {
      setShouldLoad(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setShouldLoad(true);
          observer.disconnect();
        }
      },
      { rootMargin: '220px 0px' }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [shouldLoad, isCloudVerified, threadId, currentVolume?.id]);

  const {
    comments,
    loading,
    loadingMore,
    submitting,
    loadError,
    loaded,
    hasMore,
    canModerate,
    loadComments,
    loadMore,
    addComment,
    editComment,
    deleteComment,
  } = useComments({
    threadId,
    authUser,
    isCloudVerified,
    profile,
    autoLoad: shouldLoad,
    onRequireAuth,
    pushToast,
  });

  const volumeById = useMemo(() => {
    const map = new Map<string, MangaVolume>();
    for (const v of seriesVolumes) {
      map.set(v.id, v);
    }
    if (currentVolume) {
      map.set(currentVolume.id, currentVolume);
    }
    return map;
  }, [seriesVolumes, currentVolume]);

  // In series mode, only list volumes that actually have comments in the filter dropdown
  const commentedVolumes = useMemo(() => {
    if (mode !== 'series') return [];
    const counts = new Map<string, { id: string; label: string; count: number }>();
    for (const c of comments) {
      if (!c.volumeId) continue;
      const existing = counts.get(c.volumeId);
      if (existing) {
        existing.count += 1;
      } else {
        const vol = volumeById.get(c.volumeId);
        counts.set(c.volumeId, {
          id: c.volumeId,
          label: vol ? formatVolumeBadge(vol) : c.volumeLabel || 'Том',
          count: 1,
        });
      }
    }
    const ordered: { id: string; label: string; count: number }[] = [];
    for (const v of seriesVolumes) {
      const entry = counts.get(v.id);
      if (entry) {
        ordered.push(entry);
        counts.delete(v.id);
      }
    }
    counts.forEach((entry) => ordered.push(entry));
    return ordered;
  }, [mode, comments, seriesVolumes, volumeById]);

  const visibleComments = useMemo(() => {
    if (mode === 'series') {
      if (seriesFilterVolId === 'all') return comments;
      if (seriesFilterVolId === 'general') return comments.filter((c) => !c.volumeId);
      return comments.filter((c) => c.volumeId === seriesFilterVolId);
    }
    if (isSeriesVolume && currentVolume) {
      return comments.filter((c) => c.volumeId === currentVolume.id);
    }
    return comments;
  }, [mode, comments, seriesFilterVolId, isSeriesVolume, currentVolume]);

  // Reset active volume filter if the last comment for that volume was deleted
  useEffect(() => {
    if (
      mode === 'series' &&
      seriesFilterVolId !== 'all' &&
      seriesFilterVolId !== 'general' &&
      !commentedVolumes.some((v) => v.id === seriesFilterVolId)
    ) {
      setSeriesFilterVolId('all');
    }
  }, [mode, seriesFilterVolId, commentedVolumes]);

  const hasOwnEditableComment = useMemo(
    () =>
      Boolean(authUser) &&
      visibleComments.some(
        (c) => c.uid === authUser!.uid && canEditComment(c.createdAtMs, nowMs)
      ),
    [authUser, visibleComments, nowMs]
  );

  useEffect(() => {
    if (!hasOwnEditableComment) return;
    setNowMs((prev) => (Date.now() - prev > 5_000 ? Date.now() : prev));
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 15_000);
    return () => window.clearInterval(timer);
  }, [hasOwnEditableComment]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    let targetVolId = '';
    let targetVolLabel = '';

    if (mode === 'volume' && isOneshot && currentVolume) {
      targetVolId = currentVolume.id;
      targetVolLabel = '';
    } else if (isSeriesVolume && currentVolume) {
      targetVolId = currentVolume.id;
      targetVolLabel = currentVolBadge;
    }

    const ok = await addComment({
      text: draftText,
      volumeId: targetVolId,
      volumeLabel: targetVolLabel,
      hasSpoiler: draftSpoiler,
    });
    if (ok) {
      setDraftText('');
      setDraftSpoiler(false);
      // Ensure the user immediately sees their new general series comment
      if (mode === 'series' && seriesFilterVolId !== 'all' && seriesFilterVolId !== 'general') {
        setSeriesFilterVolId('all');
      }
    }
  };

  const startEdit = (item: CommentItem) => {
    const currentNow = Date.now();
    setNowMs(currentNow);
    if (!canEditComment(item.createdAtMs, currentNow)) {
      pushToast('Редактировать комментарий можно только в первые 10 минут после публикации', {
        tone: 'neutral',
      });
      return;
    }
    setConfirmDeleteId(null);
    setEditingId(item.id);
    setEditText(item.text);
    setEditSpoiler(item.hasSpoiler);
  };

  const handleSaveEdit = async (e: React.FormEvent, commentId: string) => {
    e.preventDefault();
    if (submitting) return;
    const ok = await editComment(commentId, {
      text: editText,
      hasSpoiler: editSpoiler,
    });
    if (ok) {
      setEditingId(null);
    }
  };

  const handleConfirmDelete = async (commentId: string) => {
    if (submitting) return;
    const ok = await deleteComment(commentId);
    if (ok) {
      setConfirmDeleteId(null);
      if (editingId === commentId) setEditingId(null);
    }
  };

  return (
    <section ref={sectionRef} className="w-full min-w-0 space-y-3">
      {/* Section Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E4E7EC] pb-2.5 dark:border-[#232832]">
        <div className="flex items-baseline gap-2.5">
          <h2 className="text-base font-bold tracking-tight text-[#111318] sm:text-lg dark:text-[#F3F5F8]">
            Комментарии
          </h2>
          {isCloudVerified && loaded && (
            <span className="font-mono text-[13px] text-[#646B7A] tabular-nums dark:text-[#8B93A3]">
              {visibleComments.length}
            </span>
          )}
        </div>

        {isCloudVerified && loaded && (
          <div className="flex items-center gap-2">
            {mode === 'series' && commentedVolumes.length > 0 && (
              <div className="relative">
                <select
                  value={seriesFilterVolId}
                  onChange={(e) => setSeriesFilterVolId(e.target.value)}
                  aria-label="Фильтр комментариев"
                  className="h-9 appearance-none rounded-lg border border-[#D8DCE3] bg-white pr-7 pl-2.5 text-sm font-medium text-[#111318] focus:border-[#D93829] focus:outline-none sm:h-8 sm:text-xs dark:border-[#2A303C] dark:bg-[#15181E] dark:text-[#F3F5F8] dark:focus:border-[#F05243]"
                >
                  <option value="all">Все комментарии</option>
                  <option value="general">Только о серии</option>
                  {commentedVolumes.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.label} ({v.count})
                    </option>
                  ))}
                </select>
                <ChevronDown className="pointer-events-none absolute top-1/2 right-2 h-3.5 w-3.5 -translate-y-1/2 text-[#646B7A]" />
              </div>
            )}

            <button
              type="button"
              disabled={loading}
              onClick={() => void loadComments(true)}
              title="Обновить комментарии"
              aria-label="Обновить комментарии"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#D8DCE3] bg-white text-[#525866] transition-colors hover:text-[#111318] disabled:opacity-45 sm:h-8 sm:w-8 dark:border-[#2A303C] dark:bg-[#15181E] dark:text-[#949BA8] dark:hover:text-[#F3F5F8]"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        )}
      </div>

      {/* Comments Card */}
      <div className="overflow-hidden rounded-2xl border border-[#E4E7EC] bg-white dark:border-[#232832] dark:bg-[#15181E]">
        {!isCloudVerified ? (
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
            <p className="text-sm text-[#525866] dark:text-[#949BA8]">
              {!authUser
                ? 'Войдите в аккаунт, чтобы читать и оставлять комментарии.'
                : 'Подтвердите электронную почту, чтобы читать и оставлять комментарии.'}
            </p>
            <button
              type="button"
              onClick={onRequireAuth}
              className="inline-flex h-9 items-center justify-center rounded-lg bg-[#111318] px-4 text-[13px] font-semibold text-white transition-colors hover:bg-[#2A2F3B] whitespace-nowrap dark:bg-[#F3F5F8] dark:text-[#111318] dark:hover:bg-white"
            >
              {!authUser ? 'Войти' : 'Подтвердить почту'}
            </button>
          </div>
        ) : (
          <>
            {/* Composer */}
            <form
              onSubmit={handleSubmit}
              className="border-b border-[#ECEEF2] p-4 sm:p-5 dark:border-[#232832]"
            >
              <div className="space-y-3">
                <textarea
                  value={draftText}
                  onChange={(e) => setDraftText(e.target.value.slice(0, COMMENT_MAX_LENGTH))}
                  rows={3}
                  maxLength={COMMENT_MAX_LENGTH}
                  placeholder={
                    isSeriesVolume
                      ? `Написать комментарий к ${currentVolBadge.toLowerCase()}…`
                      : mode === 'series'
                        ? 'Написать комментарий о серии…'
                        : 'Написать комментарий о ваншоте…'
                  }
                  className="w-full resize-y rounded-lg border border-[#D8DCE3] bg-[#F8F9FA] px-3.5 py-2.5 text-base leading-relaxed text-[#111318] placeholder:text-[#646B7A] focus:border-[#D93829] focus:bg-white focus:outline-none sm:text-sm dark:border-[#2A303C] dark:bg-[#0D0F12] dark:text-[#F3F5F8] dark:placeholder:text-[#7D8596] dark:focus:border-[#F05243] dark:focus:bg-[#12151B]"
                />

                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <button
                    type="button"
                    onClick={() => setDraftSpoiler((v) => !v)}
                    aria-pressed={draftSpoiler}
                    className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                      draftSpoiler
                        ? 'border-[#D93829]/45 bg-[#D93829]/10 text-[#D93829] dark:border-[#F05243]/50 dark:bg-[#F05243]/15 dark:text-[#FCA5A5]'
                        : 'border-[#D8DCE3] bg-white text-[#525866] hover:bg-[#F2F4F7] hover:text-[#111318] dark:border-[#2A303C] dark:bg-[#1B1F27] dark:text-[#949BA8] dark:hover:bg-[#232832] dark:hover:text-[#F3F5F8]'
                    }`}
                  >
                    <EyeOff className="h-3.5 w-3.5" />
                    <span>Спойлер</span>
                  </button>

                  <div className="flex items-center gap-3">
                    {draftText.trim().length > 0 &&
                      draftText.trim().length < COMMENT_MIN_LENGTH && (
                        <span className="text-xs text-[#646B7A] dark:text-[#8B93A3]">
                          Ещё {COMMENT_MIN_LENGTH - draftText.trim().length} симв.
                        </span>
                      )}
                    <span
                      className={`font-mono text-xs tabular-nums ${
                        draftText.length >= COMMENT_MAX_LENGTH - 50
                          ? 'text-[#D93829] dark:text-[#F05243]'
                          : 'text-[#646B7A] dark:text-[#8B93A3]'
                      }`}
                    >
                      {draftText.length}/{COMMENT_MAX_LENGTH}
                    </span>
                    <button
                      type="submit"
                      disabled={submitting || draftText.trim().length < COMMENT_MIN_LENGTH}
                      className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-[#111318] px-4 text-[13px] font-semibold text-white transition-colors hover:bg-[#2A2F3B] disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap dark:bg-[#F3F5F8] dark:text-[#111318] dark:hover:bg-white"
                    >
                      <Send className="h-3.5 w-3.5" />
                      <span>{submitting ? 'Отправка…' : 'Отправить'}</span>
                    </button>
                  </div>
                </div>
              </div>
            </form>

            {/* Feed Body */}
            {!loaded && !loadError ? (
              <div className="divide-y divide-[#ECEEF2] dark:divide-[#232832]">
                {[0, 1].map((idx) => (
                  <div key={idx} className="flex gap-3 p-4 sm:p-5">
                    <div className="h-9 w-9 shrink-0 animate-pulse rounded-full bg-[#ECEEF2] dark:bg-[#1E222B]" />
                    <div className="flex-1 space-y-2">
                      <div className="h-3.5 w-40 animate-pulse rounded bg-[#ECEEF2] dark:bg-[#1E222B]" />
                      <div className="h-3 w-full animate-pulse rounded bg-[#ECEEF2] dark:bg-[#1E222B]" />
                      <div className="h-3 w-2/3 animate-pulse rounded bg-[#ECEEF2] dark:bg-[#1E222B]" />
                    </div>
                  </div>
                ))}
              </div>
            ) : loadError ? (
              <div className="px-5 py-8 text-center">
                <p className="text-sm text-[#525866] dark:text-[#949BA8]">{loadError}</p>
                <button
                  type="button"
                  onClick={() => void loadComments(true)}
                  className="mt-3 inline-flex h-8 items-center rounded-lg border border-[#D8DCE3] bg-white px-3 text-xs font-semibold text-[#111318] hover:bg-[#F2F4F7] dark:border-[#2A303C] dark:bg-[#1B1F27] dark:text-[#F3F5F8] dark:hover:bg-[#232832]"
                >
                  Повторить
                </button>
              </div>
            ) : visibleComments.length === 0 ? (
              <div className="px-5 py-9 text-center">
                <p className="text-sm font-medium text-[#525866] dark:text-[#949BA8]">
                  {isSeriesVolume
                    ? `К ${currentVolBadge.toLowerCase()} пока нет комментариев.`
                    : mode === 'series' && seriesFilterVolId === 'general'
                      ? 'Общих комментариев о серии пока нет.'
                      : 'Комментариев пока нет. Станьте первым!'}
                </p>
              </div>
            ) : (
              <>
                <div className="divide-y divide-[#ECEEF2] dark:divide-[#232832]">
                  {visibleComments.map((item) => {
                    const isOwn = Boolean(authUser && item.uid === authUser.uid);
                    const canEdit = isOwn && canEditComment(item.createdAtMs, nowMs);
                    const canDelete = isOwn || canModerate;
                    const isEditing = editingId === item.id;
                    const isSpoilerHidden = item.hasSpoiler && !revealedSpoilers[item.id];
                    const linkedVol = item.volumeId ? volumeById.get(item.volumeId) : undefined;
                    const showVolRef = mode === 'series' && Boolean(item.volumeLabel);

                    return (
                      <article key={item.id} className="flex gap-3 p-4 sm:p-5">
                      <AvatarImage
                        src={item.authorAvatarUrl}
                        name={item.authorName}
                        className="h-9 w-9 shrink-0"
                      />

                      <div className="min-w-0 flex-1">
                        {/* Author & Meta Line (Zero-Pill Clean Typography) */}
                        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-xs text-[#646B7A] dark:text-[#8B93A3]">
                            <span className="text-sm font-semibold text-[#111318] dark:text-[#F3F5F8]">
                              {item.authorName}
                            </span>
                            <span className="font-mono">@{item.authorUsername}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">
                              {formatCommentTimestamp(item.createdAtMs)}
                            </span>
                            {item.edited && <span>(изм.)</span>}
                            {showVolRef && (
                              <>
                                <span aria-hidden="true">·</span>
                                {linkedVol && onOpenVolume ? (
                                  <button
                                    type="button"
                                    onClick={() => onOpenVolume(linkedVol)}
                                    className="font-mono font-semibold text-[#D93829] hover:underline tabular-nums dark:text-[#F05243]"
                                  >
                                    {item.volumeLabel}
                                  </button>
                                ) : (
                                  <span className="font-mono font-semibold text-[#525866] tabular-nums dark:text-[#949BA8]">
                                    {item.volumeLabel}
                                  </span>
                                )}
                              </>
                            )}
                          </div>

                          {/* Owner / Admin Actions */}
                          {!isEditing && (canEdit || canDelete) && (
                            <div className="flex items-center gap-1">
                              {confirmDeleteId === item.id ? (
                                <div className="flex items-center gap-1.5 text-xs">
                                  <span className="text-[#646B7A] dark:text-[#8B93A3]">
                                    Удалить?
                                  </span>
                                  <button
                                    type="button"
                                    disabled={submitting}
                                    onClick={() => void handleConfirmDelete(item.id)}
                                    className="rounded px-2 py-0.5 font-semibold text-[#D93829] hover:bg-[#D93829]/10 dark:text-[#F87171] dark:hover:bg-[#F87171]/15"
                                  >
                                    Да
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(null)}
                                    className="rounded px-1.5 py-0.5 text-[#525866] hover:bg-[#F2F4F7] dark:text-[#949BA8] dark:hover:bg-[#232832]"
                                  >
                                    Нет
                                  </button>
                                </div>
                              ) : (
                                <>
                                  {canEdit && (
                                    <button
                                      type="button"
                                      onClick={() => startEdit(item)}
                                      title={`Редактировать (осталось ${formatEditWindowRemaining(item.createdAtMs, nowMs)})`}
                                      aria-label="Редактировать комментарий"
                                      className="flex h-9 w-9 items-center justify-center rounded-md text-[#646B7A] transition-colors hover:bg-[#F2F4F7] hover:text-[#111318] sm:h-7 sm:w-7 dark:text-[#8B93A3] dark:hover:bg-[#222731] dark:hover:text-[#F3F5F8]"
                                    >
                                      <Pencil className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
                                    </button>
                                  )}
                                  {canDelete && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditingId(null);
                                        setConfirmDeleteId(item.id);
                                      }}
                                      title="Удалить"
                                      aria-label="Удалить комментарий"
                                      className="flex h-9 w-9 items-center justify-center rounded-md text-[#646B7A] transition-colors hover:bg-[#D93829]/10 hover:text-[#D93829] sm:h-7 sm:w-7 dark:text-[#8B93A3] dark:hover:bg-[#F05243]/15 dark:hover:text-[#F87171]"
                                    >
                                      <Trash2 className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
                                    </button>
                                  )}
                                </>
                              )}
                            </div>
                          )}
                        </div>

                        {/* Body or Inline Edit Form */}
                        {isEditing ? (
                          <form
                            onSubmit={(e) => void handleSaveEdit(e, item.id)}
                            className="mt-2.5 space-y-2.5"
                          >
                            <textarea
                              value={editText}
                              onChange={(e) =>
                                setEditText(e.target.value.slice(0, COMMENT_MAX_LENGTH))
                              }
                              rows={3}
                              maxLength={COMMENT_MAX_LENGTH}
                              className="w-full resize-y rounded-lg border border-[#D8DCE3] bg-[#F8F9FA] px-3 py-2 text-base leading-relaxed text-[#111318] focus:border-[#D93829] focus:bg-white focus:outline-none sm:text-sm dark:border-[#2A303C] dark:bg-[#0D0F12] dark:text-[#F3F5F8] dark:focus:border-[#F05243]"
                            />
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <button
                                type="button"
                                onClick={() => setEditSpoiler((v) => !v)}
                                className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors ${
                                  editSpoiler
                                    ? 'border-[#D93829]/45 bg-[#D93829]/10 text-[#D93829] dark:border-[#F05243]/50 dark:bg-[#F05243]/15 dark:text-[#FCA5A5]'
                                    : 'border-[#D8DCE3] bg-white text-[#525866] dark:border-[#2A303C] dark:bg-[#1B1F27] dark:text-[#949BA8]'
                                }`}
                              >
                                <EyeOff className="h-3.5 w-3.5" />
                                <span>Спойлер</span>
                              </button>
                              <div className="flex items-center gap-2">
                                {!canEdit ? (
                                  <span className="text-xs text-[#D93829] dark:text-[#F87171]">
                                    Время редактирования (10 мин.) истекло
                                  </span>
                                ) : editText.trim().length < COMMENT_MIN_LENGTH ? (
                                  <span className="text-xs text-[#646B7A] dark:text-[#8B93A3]">
                                    Мин. {COMMENT_MIN_LENGTH} симв.
                                  </span>
                                ) : (
                                  <span className="font-mono text-xs text-[#646B7A] tabular-nums dark:text-[#8B93A3]">
                                    осталось {formatEditWindowRemaining(item.createdAtMs, nowMs)}
                                  </span>
                                )}
                                <button
                                  type="button"
                                  onClick={() => setEditingId(null)}
                                  className="h-8 rounded-lg border border-[#D8DCE3] bg-white px-3 text-xs font-medium text-[#525866] hover:bg-[#F2F4F7] dark:border-[#2A303C] dark:bg-[#1B1F27] dark:text-[#949BA8] dark:hover:bg-[#232832]"
                                >
                                  Отмена
                                </button>
                                <button
                                  type="submit"
                                  disabled={
                                    submitting ||
                                    !canEdit ||
                                    editText.trim().length < COMMENT_MIN_LENGTH
                                  }
                                  className="h-8 rounded-lg bg-[#111318] px-3.5 text-xs font-semibold text-white hover:bg-[#2A2F3B] disabled:cursor-not-allowed disabled:opacity-45 dark:bg-[#F3F5F8] dark:text-[#111318] dark:hover:bg-white"
                                >
                                  Сохранить
                                </button>
                              </div>
                            </div>
                          </form>
                        ) : isSpoilerHidden ? (
                          <div className="mt-2 flex flex-wrap items-center gap-2.5 rounded-lg border border-dashed border-[#D8DCE3] bg-[#F8F9FA] px-3 py-2 dark:border-[#2A303C] dark:bg-[#101319]">
                            <span className="text-xs font-medium text-[#646B7A] dark:text-[#8B93A3]">
                              Комментарий содержит спойлер
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setRevealedSpoilers((prev) => ({ ...prev, [item.id]: true }))
                              }
                              className="inline-flex items-center gap-1 text-xs font-semibold text-[#D93829] hover:underline dark:text-[#F05243]"
                            >
                              <Eye className="h-3.5 w-3.5" />
                              <span>Показать</span>
                            </button>
                          </div>
                        ) : (
                          <div className="mt-1.5 space-y-1.5">
                            <p className="text-sm leading-relaxed whitespace-pre-wrap break-words text-[#252A34] dark:text-[#C9CFD9]">
                              {item.text}
                            </p>
                            {item.hasSpoiler && (
                              <button
                                type="button"
                                onClick={() =>
                                  setRevealedSpoilers((prev) => ({ ...prev, [item.id]: false }))
                                }
                                className="inline-flex items-center gap-1 text-xs text-[#646B7A] hover:text-[#111318] dark:text-[#8B93A3] dark:hover:text-[#F3F5F8]"
                              >
                                <EyeOff className="h-3 w-3" />
                                <span>Скрыть спойлер</span>
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>

              {hasMore && (
                <div className="border-t border-[#ECEEF2] px-4 py-3 text-center dark:border-[#232832]">
                  <button
                    type="button"
                    disabled={loadingMore}
                    onClick={() => void loadMore()}
                    className="inline-flex h-8 items-center justify-center rounded-lg border border-[#D8DCE3] bg-white px-4 text-xs font-semibold text-[#111318] transition-colors hover:bg-[#F2F4F7] disabled:opacity-45 dark:border-[#2A303C] dark:bg-[#1B1F27] dark:text-[#F3F5F8] dark:hover:bg-[#232832]"
                  >
                    {loadingMore ? 'Загрузка…' : 'Показать ещё'}
                  </button>
                </div>
              )}
              </>
            )}
          </>
        )}
      </div>
    </section>
  );
};
