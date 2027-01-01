import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  EyeOff,
  MessageSquare,
  Pencil,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { COMMENT_MAX_LENGTH, COMMENT_MIN_LENGTH } from '../firebase';
import { canEditComment, formatEditWindowRemaining } from '../hooks/useComments';
import type { CommentItem, MangaVolume, SeriesGroup } from '../types';
import {
  buildSeriesCommentThreadId,
  buildVolumeCommentThreadId,
  formatDateRu,
  formatTimeRu,
  formatVolumeBadge,
  isOneshotVolume,
  pluralRu,
} from '../utils/manga';
import { MangaCover } from './CoverImage';

interface ProfileCommentsTabProps {
  comments: CommentItem[];
  loading: boolean;
  loadingMore: boolean;
  submitting: boolean;
  loaded: boolean;
  hasMore: boolean;
  loadError: string | null;
  onLoadMore: () => void;
  onRefresh: () => void;
  onEditComment: (
    item: CommentItem,
    params: { text: string; hasSpoiler: boolean }
  ) => Promise<boolean>;
  onDeleteComment: (item: CommentItem) => Promise<boolean>;
  volumes: MangaVolume[];
  seriesGroups: SeriesGroup[];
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

export const ProfileCommentsTab: React.FC<ProfileCommentsTabProps> = ({
  comments,
  loading,
  loadingMore,
  submitting,
  loaded,
  hasMore,
  loadError,
  onLoadMore,
  onRefresh,
  onEditComment,
  onDeleteComment,
  volumes,
  seriesGroups,
  onOpenVolume,
  onOpenSeries,
  onNavigateCatalog,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState('');
  const [editSpoiler, setEditSpoiler] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const hasEditableComment = useMemo(
    () => comments.some((c) => canEditComment(c.createdAtMs, nowMs)),
    [comments, nowMs]
  );

  useEffect(() => {
    if (!hasEditableComment) return;
    setNowMs((prev) => (Date.now() - prev > 5_000 ? Date.now() : prev));
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 15_000);
    return () => window.clearInterval(timer);
  }, [hasEditableComment]);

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

  const enrichedComments = useMemo(() => {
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

    return comments.map((item) => ({
      item,
      target: resolveTarget(item),
    }));
  }, [comments, volumeById, seriesByThreadId, oneshotByThreadId]);

  const filteredComments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return enrichedComments;
    return enrichedComments.filter(({ item, target }) => {
      if (item.text.toLowerCase().includes(q)) return true;
      if (target?.title.toLowerCase().includes(q)) return true;
      if (target?.sublabel.toLowerCase().includes(q)) return true;
      return false;
    });
  }, [enrichedComments, searchQuery]);

  const handleOpenTarget = (target: ResolvedCommentTarget) => {
    if (target.kind === 'volume' && target.volume) {
      onOpenVolume(target.volume);
    } else if (target.kind === 'series' && target.seriesName) {
      onOpenSeries(target.seriesName);
    }
  };

  const startEdit = (item: CommentItem) => {
    const currentNow = Date.now();
    setNowMs(currentNow);
    if (!canEditComment(item.createdAtMs, currentNow)) return;
    setConfirmDeleteId(null);
    setEditingId(item.id);
    setEditText(item.text);
    setEditSpoiler(item.hasSpoiler);
  };

  const handleSaveEdit = async (e: React.FormEvent, item: CommentItem) => {
    e.preventDefault();
    if (submitting) return;
    const ok = await onEditComment(item, {
      text: editText,
      hasSpoiler: editSpoiler,
    });
    if (ok) {
      setEditingId(null);
    }
  };

  const handleConfirmDelete = async (item: CommentItem) => {
    if (submitting) return;
    const ok = await onDeleteComment(item);
    if (ok) {
      setConfirmDeleteId(null);
      if (editingId === item.id) setEditingId(null);
    }
  };

  return (
    <section className="space-y-5" aria-label="Мои комментарии">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-baseline gap-x-2 text-xs text-[#646B7A] dark:text-[#8B93A3]">
          <span className="font-mono font-semibold text-[#111318] tabular-nums dark:text-[#F3F5F8]">
            {loaded ? filteredComments.length : '—'}
          </span>
          <span>
            {loaded
              ? pluralRu(filteredComments.length, 'комментарий', 'комментария', 'комментариев')
              : 'загрузка'}
          </span>
          <span aria-hidden="true">·</span>
          <span>новые сверху</span>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="relative w-64">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#646B7A] dark:text-[#8B93A3]"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Поиск по комментариям..."
              className="h-9 w-full rounded-lg border border-[#D8DCE3] bg-white pr-8 pl-8 text-xs text-[#111318] placeholder-[#8B93A3] transition-colors focus:border-[#D93829] focus:outline-none dark:border-[#2A303C] dark:bg-[#15181E] dark:text-[#F3F5F8] dark:focus:border-[#F05243]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Очистить поиск"
                className="absolute top-1/2 right-2.5 -translate-y-1/2 text-[#646B7A] hover:text-[#111318] dark:text-[#8B93A3] dark:hover:text-[#F3F5F8]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <button
            type="button"
            disabled={loading}
            onClick={onRefresh}
            title="Обновить комментарии"
            aria-label="Обновить комментарии"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#D8DCE3] bg-white text-[#525866] transition-colors hover:text-[#111318] disabled:opacity-45 dark:border-[#2A303C] dark:bg-[#15181E] dark:text-[#949BA8] dark:hover:text-[#F3F5F8]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Content Card */}
      <div className="overflow-hidden rounded-2xl border border-[#E4E7EC] bg-white dark:border-[#232832] dark:bg-[#15181E]">
        {loading && !loaded ? (
          <div className="divide-y divide-[#ECEEF2] dark:divide-[#232832]">
            {Array.from({ length: 4 }).map((_, idx) => (
              <div key={idx} className="flex items-start gap-4 px-5 py-4">
                <div className="min-w-0 flex-1 space-y-2.5">
                  <div className="h-4 w-56 animate-pulse rounded bg-[#ECEEF2] dark:bg-[#232832]" />
                  <div className="h-3 w-36 animate-pulse rounded bg-[#ECEEF2] dark:bg-[#232832]" />
                  <div className="h-4 w-11/12 animate-pulse rounded bg-[#ECEEF2] dark:bg-[#232832]" />
                </div>
                <div className="aspect-[2/3] w-11 shrink-0 animate-pulse rounded-[5px] bg-[#ECEEF2] dark:bg-[#232832]" />
              </div>
            ))}
          </div>
        ) : loadError && !loaded ? (
          <div className="flex items-center justify-between gap-4 px-6 py-5">
            <p className="text-sm text-[#525866] dark:text-[#949BA8]">{loadError}</p>
            <button
              type="button"
              onClick={onRefresh}
              className="inline-flex h-9 items-center justify-center rounded-lg border border-[#D8DCE3] bg-white px-4 text-xs font-semibold text-[#111318] transition-colors hover:bg-[#F2F4F7] whitespace-nowrap dark:border-[#2A303C] dark:bg-[#1B1F27] dark:text-[#F3F5F8] dark:hover:bg-[#232832]"
            >
              Повторить
            </button>
          </div>
        ) : comments.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#F2F4F7] text-[#646B7A] dark:bg-[#1D222B] dark:text-[#8B93A3]">
              <MessageSquare className="h-5 w-5" />
            </div>
            <p className="mt-3 text-sm font-semibold text-[#111318] dark:text-[#F3F5F8]">
              Вы ещё не оставляли комментариев
            </p>
            <p className="mt-1 max-w-sm text-xs leading-relaxed text-[#646B7A] dark:text-[#8B93A3]">
              Откройте любую серию, том или ваншот в каталоге и поделитесь впечатлением — все ваши
              комментарии соберутся здесь.
            </p>
            <button
              type="button"
              onClick={onNavigateCatalog}
              className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-[#D93829] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#BD2B1D] dark:bg-[#E54537] dark:hover:bg-[#CF3527]"
            >
              <span>Перейти в каталог</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : filteredComments.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
            <p className="text-sm font-semibold text-[#111318] dark:text-[#F3F5F8]">
              По вашему запросу ничего не найдено
            </p>
            <p className="mt-1 max-w-sm text-xs text-[#646B7A] dark:text-[#8B93A3]">
              Попробуйте изменить поисковый запрос.
            </p>
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="mt-4 rounded-lg border border-[#D8DCE3] bg-white px-3.5 py-2 text-xs font-semibold text-[#111318] transition-colors hover:bg-[#F2F4F7] dark:border-[#2A303C] dark:bg-[#1B1F27] dark:text-[#F3F5F8] dark:hover:bg-[#232832]"
            >
              Сбросить поиск
            </button>
          </div>
        ) : (
          <>
            <div className="divide-y divide-[#ECEEF2] dark:divide-[#232832]">
              {filteredComments.map(({ item, target }) => {
                const canEdit = canEditComment(item.createdAtMs, nowMs);
                const isEditing = editingId === item.id;

                return (
                  <article
                    key={item.id}
                    className="flex items-start justify-between gap-4 px-5 py-4 transition-colors duration-150 hover:bg-[#FAFBFD] dark:hover:bg-[#181C24]"
                  >
                    <div className="min-w-0 flex-1">
                      {/* Target Series / Volume Header + Inline Actions */}
                      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
                        <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
                          {target ? (
                            <button
                              type="button"
                              onClick={() => handleOpenTarget(target)}
                              className="inline-flex max-w-full flex-wrap items-baseline gap-x-1.5 text-left text-[14px] font-bold text-[#111318] transition-colors hover:text-[#D93829] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D93829] dark:text-[#F3F5F8] dark:hover:text-[#F05243]"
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
                                  <span className="shrink-0 font-mono text-xs font-semibold text-[#D93829] tabular-nums dark:text-[#F05243]">
                                    {target.sublabel}
                                  </span>
                                </>
                              )}
                            </button>
                          ) : (
                            <span className="text-[14px] font-semibold text-[#525866] dark:text-[#949BA8]">
                              Издание из каталога
                            </span>
                          )}
                        </div>

                        {!isEditing && (
                          <div className="flex shrink-0 items-center gap-1">
                            {confirmDeleteId === item.id ? (
                              <div className="flex items-center gap-1.5 text-xs">
                                <span className="text-[#646B7A] dark:text-[#8B93A3]">Удалить?</span>
                                <button
                                  type="button"
                                  disabled={submitting}
                                  onClick={() => void handleConfirmDelete(item)}
                                  className="rounded px-2 py-0.5 font-semibold text-[#D93829] hover:bg-[#D93829]/10 disabled:opacity-45 dark:text-[#F87171] dark:hover:bg-[#F87171]/15"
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
                                    className="flex h-7 w-7 items-center justify-center rounded-md text-[#646B7A] transition-colors hover:bg-[#F2F4F7] hover:text-[#111318] dark:text-[#8B93A3] dark:hover:bg-[#222731] dark:hover:text-[#F3F5F8]"
                                  >
                                    <Pencil className="h-3.5 w-3.5" />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingId(null);
                                    setConfirmDeleteId(item.id);
                                  }}
                                  title="Удалить"
                                  aria-label="Удалить комментарий"
                                  className="flex h-7 w-7 items-center justify-center rounded-md text-[#646B7A] transition-colors hover:bg-[#D93829]/10 hover:text-[#D93829] dark:text-[#8B93A3] dark:hover:bg-[#F05243]/15 dark:hover:text-[#F87171]"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Zero-pill Timestamp & Attributes */}
                      <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-[#646B7A] dark:text-[#8B93A3]">
                        <time className="font-mono tabular-nums">
                          {formatCommentTimestamp(item.createdAtMs)}
                        </time>
                        {item.edited && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="italic">изменено</span>
                          </>
                        )}
                        {item.hasSpoiler && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-medium text-[#D93829] dark:text-[#F05243]">
                              со спойлером
                            </span>
                          </>
                        )}
                      </div>

                      {/* Comment Body or Inline Edit Form */}
                      {isEditing ? (
                        <form
                          onSubmit={(e) => void handleSaveEdit(e, item)}
                          className="mt-2.5 space-y-2.5"
                        >
                          <textarea
                            value={editText}
                            onChange={(e) =>
                              setEditText(e.target.value.slice(0, COMMENT_MAX_LENGTH))
                            }
                            rows={3}
                            maxLength={COMMENT_MAX_LENGTH}
                            className="w-full resize-y rounded-lg border border-[#D8DCE3] bg-[#F8F9FA] px-3 py-2 text-sm leading-relaxed text-[#111318] focus:border-[#D93829] focus:bg-white focus:outline-none dark:border-[#2A303C] dark:bg-[#0D0F12] dark:text-[#F3F5F8] dark:focus:border-[#F05243]"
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
                      ) : (
                        <p className="mt-2 whitespace-pre-wrap break-words text-[14px] leading-relaxed text-[#2C313A] dark:text-[#D7DCE5]">
                          {item.text}
                        </p>
                      )}
                    </div>

                    {/* Clickable Cover Preview */}
                    {target && (
                      <button
                        type="button"
                        onClick={() => handleOpenTarget(target)}
                        title={`Открыть: ${target.title}`}
                        aria-label={`Открыть: ${target.title}`}
                        className="w-11 shrink-0 overflow-hidden rounded-[5px] border border-[#D8DCE3] bg-[#F3F5F8] transition-transform duration-200 ease-out hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D93829] dark:border-[#2A303C] dark:bg-[#101318]"
                      >
                        <MangaCover volume={target.coverVolume} variant="mini" />
                      </button>
                    )}
                  </article>
                );
              })}
            </div>

            {hasMore && !searchQuery.trim() && (
              <div className="border-t border-[#ECEEF2] dark:border-[#232832]">
                <button
                  type="button"
                  disabled={loadingMore}
                  onClick={onLoadMore}
                  className="flex w-full items-center justify-center bg-white px-4 py-3 text-xs font-semibold text-[#525866] transition-colors hover:bg-[#F8F9FA] hover:text-[#111318] disabled:opacity-50 dark:bg-[#15181E] dark:text-[#949BA8] dark:hover:bg-[#1A1E26] dark:hover:text-[#F3F5F8]"
                >
                  {loadingMore ? 'Загрузка…' : 'Загрузить ещё комментарии'}
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
};
