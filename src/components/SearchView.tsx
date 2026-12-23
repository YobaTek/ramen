import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import type {
  AuthorRecord,
  CollectionEntry,
  MangaVolume,
  PublisherRecord,
  SeriesGroup,
} from '../types';
import {
  getAuthorRecord,
  getCanonicalAuthorName,
  getPublisherRecord,
  isOneshotVolume,
  pluralRu,
} from '../utils/manga';
import { AvatarImage } from './CoverImage';
import { SeriesCard } from './SeriesCard';
import { VolumeCard } from './VolumeCard';

interface SearchViewProps {
  query: string;
  onQueryChange: (q: string) => void;
  onClose: () => void;
  volumes: MangaVolume[];
  seriesGroups: SeriesGroup[];
  authorsDb: AuthorRecord[];
  publishersDb: PublisherRecord[];
  collection: Record<string, CollectionEntry>;
  onOpenVolume: (vol: MangaVolume) => void;
  onOpenSeries: (seriesName: string) => void;
  onOpenAuthor: (authorName: string) => void;
  onOpenPublisher: (publisherName: string) => void;
  onToggleOwned: (vol: MangaVolume) => void;
  onToggleRead: (vol: MangaVolume) => void;
  onToggleWishlist: (vol: MangaVolume) => void;
  onContextMenu: (e: React.MouseEvent, vol: MangaVolume) => void;
}

const SUGGESTED_QUERIES = [
  'Человек-бензопила',
  'Атака на титанов',
  'Монолог фармацевта',
  'Ван-Пис',
  'Азбука',
  'Тацуки Фудзимото',
];

const SECTION_LIMITS = {
  authors: 8,
  publishers: 6,
  series: 10,
  oneshots: 15,
  volumes: 30,
} as const;

type SearchSectionKey = keyof typeof SECTION_LIMITS;

export const SearchView: React.FC<SearchViewProps> = ({
  query,
  onQueryChange,
  onClose,
  volumes,
  seriesGroups,
  authorsDb,
  publishersDb,
  collection,
  onOpenVolume,
  onOpenSeries,
  onOpenAuthor,
  onOpenPublisher,
  onToggleOwned,
  onToggleRead,
  onToggleWishlist,
  onContextMenu,
}) => {
  const normalized = query.trim().toLowerCase();
  const cleanDigits = normalized.replace(/[^0-9]/g, '');
  const [expanded, setExpanded] = useState<Partial<Record<SearchSectionKey, boolean>>>({});

  useEffect(() => {
    setExpanded({});
  }, [normalized]);

  const toggleSection = (key: SearchSectionKey) => {
    setExpanded((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const results = useMemo(() => {
    if (!normalized) {
      return { series: [], oneshots: [], volumes: [], authors: [], publishers: [] };
    }

    const authorMatchesQuery = (raw: string) => {
      const canonical = getCanonicalAuthorName(raw, authorsDb);
      if (raw.toLowerCase().includes(normalized)) return true;
      if (canonical.toLowerCase().includes(normalized)) return true;
      const rec = getAuthorRecord(canonical, authorsDb);
      return Boolean(rec?.aliases?.some((al) => al.toLowerCase().includes(normalized)));
    };

    const matchedSeries = seriesGroups.filter(
      (s) =>
        s.name.toLowerCase().includes(normalized) ||
        s.authors.some((a) => authorMatchesQuery(a))
    );

    const matchesVolume = (v: MangaVolume) => {
      if (v.t.toLowerCase().includes(normalized)) return true;
      if ((v.series || '').toLowerCase().includes(normalized)) return true;
      if ((v.a || []).some((a) => authorMatchesQuery(a))) return true;
      if ((v.pub || '').toLowerCase().includes(normalized)) return true;
      if (cleanDigits.length >= 4 && (v.isbn || '').includes(cleanDigits)) return true;
      return false;
    };

    const matchedOneshots = volumes.filter((v) => isOneshotVolume(v) && matchesVolume(v));
    const matchedVolumes = volumes.filter((v) => !isOneshotVolume(v) && matchesVolume(v));

    // Collect distinct authors matching (canonical name or alias)
    const authorMap = new Map<string, { name: string; count: number; photo?: string }>();
    for (const v of volumes) {
      const seenInVol = new Set<string>();
      for (const raw of v.a || []) {
        const canonical = getCanonicalAuthorName(raw, authorsDb);
        const key = canonical.toLowerCase();
        if (!key || seenInVol.has(key)) continue;
        seenInVol.add(key);
        if (!authorMatchesQuery(raw)) continue;
        const cur = authorMap.get(key);
        if (cur) cur.count += 1;
        else {
          authorMap.set(key, {
            name: canonical,
            count: 1,
            photo: getAuthorRecord(canonical, authorsDb)?.photo,
          });
        }
      }
    }

    const pubMap = new Map<string, { name: string; count: number; photo?: string }>();
    for (const v of volumes) {
      const p = (v.pub || '').trim();
      if (!p || !p.toLowerCase().includes(normalized)) continue;
      const key = p.toLowerCase();
      const cur = pubMap.get(key);
      if (cur) cur.count += 1;
      else {
        pubMap.set(key, {
          name: p,
          count: 1,
          photo: getPublisherRecord(p, publishersDb)?.photo,
        });
      }
    }

    return {
      series: matchedSeries,
      oneshots: matchedOneshots,
      volumes: matchedVolumes,
      authors: Array.from(authorMap.values()).sort((a, b) => b.count - a.count),
      publishers: Array.from(pubMap.values()).sort((a, b) => b.count - a.count),
    };
  }, [normalized, cleanDigits, volumes, seriesGroups, authorsDb, publishersDb]);

  const totalMatches =
    results.series.length +
    results.oneshots.length +
    results.volumes.length +
    results.authors.length +
    results.publishers.length;

  const visibleAuthors = expanded.authors
    ? results.authors
    : results.authors.slice(0, SECTION_LIMITS.authors);
  const visiblePublishers = expanded.publishers
    ? results.publishers
    : results.publishers.slice(0, SECTION_LIMITS.publishers);
  const visibleSeries = expanded.series
    ? results.series
    : results.series.slice(0, SECTION_LIMITS.series);
  const visibleOneshots = expanded.oneshots
    ? results.oneshots
    : results.oneshots.slice(0, SECTION_LIMITS.oneshots);
  const visibleVolumes = expanded.volumes
    ? results.volumes
    : results.volumes.slice(0, SECTION_LIMITS.volumes);

  return (
    <div className="space-y-8 pb-14">
      {/* Search Header & Suggestions */}
      <div className="space-y-3 border-b border-[#E4E7EC] pb-4 dark:border-[#232832]">
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 rounded-md px-2 py-2 text-[13px] font-medium text-[#111318] transition-colors hover:bg-[#ECEEF2] sm:py-1 dark:text-[#F3F5F8] dark:hover:bg-[#1E222B]"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Назад</span>
          </button>
          <span className="hidden font-mono text-xs text-[#646B7A] sm:inline dark:text-[#8B93A3]">
            Esc — закрыть
          </span>
        </div>

        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h1 className="text-xl font-bold tracking-tight text-[#111318] sm:text-2xl dark:text-[#F3F5F8]">
            {normalized ? `Поиск: «${query.trim()}»` : 'Поиск по каталогу'}
          </h1>
          {normalized && totalMatches > 0 && (
            <span className="font-mono text-[13px] text-[#646B7A] tabular-nums dark:text-[#8B93A3]">
              Найдено: {totalMatches}
            </span>
          )}
        </div>

        {!normalized && (
          <>
            {/* Mobile (< sm): tappable query chips */}
            <div className="space-y-2 sm:hidden">
              <p className="text-xs font-medium text-[#646B7A] dark:text-[#8B93A3]">Например:</p>
              <div className="flex flex-wrap gap-2">
                {SUGGESTED_QUERIES.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => onQueryChange(s)}
                    className="min-h-[38px] rounded-xl border border-[#D8DCE3] bg-white px-3 text-[13px] font-medium text-[#111318] transition-colors active:border-[#D93829] active:text-[#D93829] dark:border-[#2A303C] dark:bg-[#15181E] dark:text-[#E5E8EE]"
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>

            {/* Tablet & Desktop (>= sm): exact preserved inline links */}
            <div className="hidden flex-wrap items-center gap-x-3 gap-y-1.5 text-[13px] text-[#646B7A] sm:flex dark:text-[#8B93A3]">
              <span>Например:</span>
              {SUGGESTED_QUERIES.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => onQueryChange(s)}
                  className="font-medium text-[#525866] underline decoration-[#CBD0DA] underline-offset-4 transition-colors hover:text-[#D93829] dark:text-[#949BA8] dark:decoration-[#343B49] dark:hover:text-[#F05243]"
                >
                  {s}
                </button>
              ))}
            </div>
          </>
        )}
      </div>

      {normalized && totalMatches === 0 && (
        <div className="rounded-2xl border border-[#E4E7EC] bg-white px-6 py-14 text-center dark:border-[#232832] dark:bg-[#15181E]">
          <p className="text-base font-semibold text-[#111318] dark:text-[#F3F5F8]">
            По запросу «{query}» ничего не найдено
          </p>
          <p className="mt-1 text-sm text-[#525866] dark:text-[#949BA8]">
            Проверьте написание или попробуйте поиск по ISBN, автору или издательству.
          </p>
        </div>
      )}

      {/* Authors & Publishers quick row */}
      {(results.authors.length > 0 || results.publishers.length > 0) && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {results.authors.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-baseline justify-between gap-2 border-b border-[#E4E7EC] pb-2 dark:border-[#232832]">
                <div className="flex items-baseline gap-2">
                  <h2 className="text-base font-bold text-[#111318] dark:text-[#F3F5F8]">Авторы</h2>
                  <span className="font-mono text-xs text-[#646B7A] tabular-nums">
                    {visibleAuthors.length < results.authors.length
                      ? `${visibleAuthors.length} из ${results.authors.length}`
                      : results.authors.length}
                  </span>
                </div>
                {results.authors.length > SECTION_LIMITS.authors && (
                  <button
                    type="button"
                    onClick={() => toggleSection('authors')}
                    className="text-[13px] font-semibold text-[#D93829] hover:underline dark:text-[#F05243]"
                  >
                    {expanded.authors ? 'Свернуть' : `Показать все (${results.authors.length})`}
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {visibleAuthors.map((a) => (
                  <button
                    key={a.name}
                    type="button"
                    onClick={() => onOpenAuthor(a.name)}
                    className="flex items-center gap-3 rounded-xl border border-[#E4E7EC] bg-white p-2.5 text-left transition-colors hover:border-[#C5CBD6] dark:border-[#232832] dark:bg-[#15181E] dark:hover:border-[#38404F]"
                  >
                    <AvatarImage src={a.photo} name={a.name} className="h-9 w-9" />
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-semibold text-[#111318] dark:text-[#F3F5F8]">
                        {a.name}
                      </p>
                      <p className="font-mono text-xs text-[#646B7A] tabular-nums">
                        {a.count} {pluralRu(a.count, 'том', 'тома', 'томов')}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}

          {results.publishers.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-baseline justify-between gap-2 border-b border-[#E4E7EC] pb-2 dark:border-[#232832]">
                <div className="flex items-baseline gap-2">
                  <h2 className="text-base font-bold text-[#111318] dark:text-[#F3F5F8]">
                    Издательства
                  </h2>
                  <span className="font-mono text-xs text-[#646B7A] tabular-nums">
                    {visiblePublishers.length < results.publishers.length
                      ? `${visiblePublishers.length} из ${results.publishers.length}`
                      : results.publishers.length}
                  </span>
                </div>
                {results.publishers.length > SECTION_LIMITS.publishers && (
                  <button
                    type="button"
                    onClick={() => toggleSection('publishers')}
                    className="text-[13px] font-semibold text-[#D93829] hover:underline dark:text-[#F05243]"
                  >
                    {expanded.publishers
                      ? 'Свернуть'
                      : `Показать все (${results.publishers.length})`}
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {visiblePublishers.map((p) => (
                  <button
                    key={p.name}
                    type="button"
                    onClick={() => onOpenPublisher(p.name)}
                    className="flex items-center gap-3 rounded-xl border border-[#E4E7EC] bg-white p-2.5 text-left transition-colors hover:border-[#C5CBD6] dark:border-[#232832] dark:bg-[#15181E] dark:hover:border-[#38404F]"
                  >
                    <AvatarImage
                      src={p.photo}
                      name={p.name}
                      shape="rounded"
                      className="h-9 w-9"
                    />
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-semibold text-[#111318] dark:text-[#F3F5F8]">
                        {p.name}
                      </p>
                      <p className="font-mono text-xs text-[#646B7A] tabular-nums">
                        {p.count} {pluralRu(p.count, 'том', 'тома', 'томов')}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {/* Matched Series */}
      {results.series.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-baseline justify-between gap-2 border-b border-[#E4E7EC] pb-2.5 dark:border-[#232832]">
            <div className="flex items-baseline gap-2">
              <h2 className="text-base font-bold text-[#111318] dark:text-[#F3F5F8]">Серии</h2>
              <span className="font-mono text-xs text-[#646B7A] tabular-nums">
                {visibleSeries.length < results.series.length
                  ? `${visibleSeries.length} из ${results.series.length}`
                  : results.series.length}
              </span>
            </div>
            {results.series.length > SECTION_LIMITS.series && (
              <button
                type="button"
                onClick={() => toggleSection('series')}
                className="text-[13px] font-semibold text-[#D93829] hover:underline dark:text-[#F05243]"
              >
                {expanded.series ? 'Свернуть' : `Показать все (${results.series.length})`}
              </button>
            )}
          </div>
          <div className="grid grid-cols-3 gap-x-3 gap-y-5 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-7">
            {visibleSeries.map((s) => (
              <SeriesCard
                key={s.key}
                series={s}
                viewStyle="cards"
                onOpenSeries={onOpenSeries}
              />
            ))}
          </div>
        </section>
      )}

      {/* Matched Oneshots */}
      {results.oneshots.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-baseline justify-between gap-2 border-b border-[#E4E7EC] pb-2.5 dark:border-[#232832]">
            <div className="flex items-baseline gap-2">
              <h2 className="text-base font-bold text-[#111318] dark:text-[#F3F5F8]">Ваншоты</h2>
              <span className="font-mono text-xs text-[#646B7A] tabular-nums">
                {visibleOneshots.length < results.oneshots.length
                  ? `${visibleOneshots.length} из ${results.oneshots.length}`
                  : results.oneshots.length}
              </span>
            </div>
            {results.oneshots.length > SECTION_LIMITS.oneshots && (
              <button
                type="button"
                onClick={() => toggleSection('oneshots')}
                className="text-[13px] font-semibold text-[#D93829] hover:underline dark:text-[#F05243]"
              >
                {expanded.oneshots ? 'Свернуть' : `Показать все (${results.oneshots.length})`}
              </button>
            )}
          </div>
          <div className="grid grid-cols-3 gap-x-3 gap-y-5 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-7">
            {visibleOneshots.map((vol) => (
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

      {/* Matched Volumes */}
      {results.volumes.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-baseline justify-between gap-2 border-b border-[#E4E7EC] pb-2.5 dark:border-[#232832]">
            <div className="flex items-baseline gap-2">
              <h2 className="text-base font-bold text-[#111318] dark:text-[#F3F5F8]">Тома</h2>
              <span className="font-mono text-xs text-[#646B7A] tabular-nums">
                {visibleVolumes.length < results.volumes.length
                  ? `${visibleVolumes.length} из ${results.volumes.length}`
                  : results.volumes.length}
              </span>
            </div>
            {results.volumes.length > SECTION_LIMITS.volumes && (
              <button
                type="button"
                onClick={() => toggleSection('volumes')}
                className="text-[13px] font-semibold text-[#D93829] hover:underline dark:text-[#F05243]"
              >
                {expanded.volumes ? 'Свернуть' : `Показать все (${results.volumes.length})`}
              </button>
            )}
          </div>
          <div className="grid grid-cols-3 gap-x-3 gap-y-5 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-7">
            {visibleVolumes.map((vol) => (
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
    </div>
  );
};
