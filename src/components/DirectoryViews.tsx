import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ExternalLink, Search, X } from 'lucide-react';
import type {
  AuthorRecord,
  CollectionEntry,
  MangaVolume,
  PublisherRecord,
} from '../types';
import {
  getAuthorRecord,
  getCanonicalAuthorName,
  getPublisherRecord,
  getVolumeNumberValue,
  isOneshotVolume,
  isSafeHttpUrl,
  pluralRu,
} from '../utils/manga';
import { AvatarImage } from './CoverImage';
import { VolumeCard } from './VolumeCard';

interface AuthorsDirectoryViewProps {
  volumes: MangaVolume[];
  authorsDb: AuthorRecord[];
  onOpenAuthor: (name: string) => void;
}

export const AuthorsDirectoryView: React.FC<AuthorsDirectoryViewProps> = ({
  volumes,
  authorsDb,
  onOpenAuthor,
}) => {
  const [filterText, setFilterText] = useState('');

  const authorList = useMemo(() => {
    const map = new Map<
      string,
      { name: string; count: number; pages: number; record?: AuthorRecord }
    >();
    for (const v of volumes) {
      const seen = new Set<string>();
      for (const raw of v.a || []) {
        const canonical = getCanonicalAuthorName(raw, authorsDb);
        const key = canonical.toLowerCase();
        if (!canonical || seen.has(key)) continue;
        seen.add(key);
        const existing = map.get(key);
        if (existing) {
          existing.count += 1;
          existing.pages += Number(v.p) || 0;
        } else {
          map.set(key, {
            name: canonical,
            count: 1,
            pages: Number(v.p) || 0,
            record: getAuthorRecord(canonical, authorsDb),
          });
        }
      }
    }
    return Array.from(map.values()).sort(
      (a, b) =>
        b.count - a.count ||
        (b.record?.photo ? 1 : 0) - (a.record?.photo ? 1 : 0) ||
        a.name.localeCompare(b.name, 'ru')
    );
  }, [volumes, authorsDb]);

  const filtered = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    if (!q) return authorList;
    return authorList.filter(
      (a) =>
        a.name.toLowerCase().includes(q) ||
        (a.record?.aliases || []).some((al) => al.toLowerCase().includes(q)) ||
        (a.record?.bio || '').toLowerCase().includes(q)
    );
  }, [authorList, filterText]);

  return (
    <div className="space-y-6 pb-12">
      <div className="border-b border-[#E4E7EC] pb-3 lg:pb-4 dark:border-[#232832]">
        <div className="flex min-h-9 flex-wrap items-center justify-between gap-3 sm:gap-4">
          <div className="flex items-baseline gap-3">
            <h1 className="text-xl leading-7 font-bold tracking-tight text-[#111318] lg:text-2xl lg:leading-8 dark:text-[#F3F5F8]">
              Авторы
            </h1>
            <span className="font-mono text-sm font-medium text-[#646B7A] dark:text-[#8B93A3] tabular-nums">
              {filtered.length}
            </span>
          </div>

          <div className="relative flex h-10 w-full items-center sm:h-9 sm:w-64">
            <Search
              className="pointer-events-none absolute left-3 h-4 w-4 text-[#646B7A] sm:h-3.5 sm:w-3.5"
              aria-hidden="true"
            />
            <input
              type="text"
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              placeholder="Фильтр по имени автора..."
              className="h-10 w-full rounded-xl border border-[#D8DCE3] bg-white py-0 pr-9 pl-9 text-base leading-none text-[#111318] placeholder:text-[#646B7A] focus:border-[#D93829] focus:outline-none sm:h-9 sm:rounded-lg sm:pr-8 sm:text-[13px] dark:border-[#2A303C] dark:bg-[#15181E] dark:text-[#F3F5F8] dark:focus:border-[#F05243]"
            />
            {filterText && (
              <button
                type="button"
                onClick={() => setFilterText('')}
                aria-label="Очистить фильтр"
                className="absolute right-1.5 flex h-7 w-7 items-center justify-center rounded-md text-[#646B7A] hover:text-[#111318] dark:text-[#8B93A3] dark:hover:text-[#F3F5F8]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-[#E4E7EC] bg-white px-6 py-14 text-center dark:border-[#232832] dark:bg-[#15181E]">
          <p className="text-sm font-semibold text-[#111318] dark:text-[#F3F5F8]">
            Авторы по запросу «{filterText.trim()}» не найдены
          </p>
          <p className="mt-1 text-sm text-[#525866] dark:text-[#949BA8]">
            Попробуйте изменить имя или сбросить фильтр.
          </p>
          <button
            type="button"
            onClick={() => setFilterText('')}
            className="mt-4 rounded-lg bg-[#111318] px-4 py-2 text-[13px] font-semibold text-white transition-colors hover:bg-[#2A2F3B] dark:bg-[#F3F5F8] dark:text-[#111318]"
          >
            Сбросить поиск
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 md:grid-cols-4 lg:grid-cols-5">
          {filtered.map((author) => (
            <button
              key={author.name}
              type="button"
              onClick={() => onOpenAuthor(author.name)}
              className="group flex cursor-pointer flex-col items-center rounded-xl border border-[#E4E7EC] bg-white p-3.5 text-center transition-colors duration-150 hover:border-[#C5CBD6] sm:p-5 dark:border-[#232832] dark:bg-[#15181E] dark:hover:border-[#38404F]"
            >
              <AvatarImage
                src={author.record?.photo}
                name={author.name}
                className="h-24 w-24 sm:h-32 sm:w-32"
                initialsClassName="text-xl sm:text-2xl"
              />
              <h3 className="mt-3.5 line-clamp-1 text-sm font-semibold text-[#111318] group-hover:text-[#D93829] dark:text-[#F3F5F8] dark:group-hover:text-[#F05243]">
                {author.name}
              </h3>
              <p className="mt-0.5 font-mono text-xs text-[#646B7A] dark:text-[#8B93A3] tabular-nums">
                {author.count} {pluralRu(author.count, 'том', 'тома', 'томов')}
              </p>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

interface AuthorDetailViewProps {
  authorName: string;
  volumes: MangaVolume[];
  authorsDb: AuthorRecord[];
  collection: Record<string, CollectionEntry>;
  onBack: () => void;
  onOpenAuthor: (name: string) => void;
  onOpenVolume: (vol: MangaVolume) => void;
  onToggleOwned: (vol: MangaVolume) => void;
  onToggleRead: (vol: MangaVolume) => void;
  onToggleWishlist: (vol: MangaVolume) => void;
  onContextMenu: (e: React.MouseEvent, vol: MangaVolume) => void;
}

export const AuthorDetailView: React.FC<AuthorDetailViewProps> = ({
  authorName,
  volumes,
  authorsDb,
  collection,
  onBack,
  onOpenAuthor,
  onOpenVolume,
  onToggleOwned,
  onToggleRead,
  onToggleWishlist,
  onContextMenu,
}) => {
  const canonical = getCanonicalAuthorName(authorName, authorsDb);
  const record = getAuthorRecord(canonical, authorsDb);

  const authorVolumes = useMemo(() => {
    const key = canonical.toLowerCase();
    return volumes
      .filter((v) =>
        (v.a || []).some((raw) => getCanonicalAuthorName(raw, authorsDb).toLowerCase() === key)
      )
      .sort(
        (a, b) =>
          a.t.localeCompare(b.t, 'ru') || getVolumeNumberValue(a) - getVolumeNumberValue(b)
      );
  }, [volumes, authorsDb, canonical]);

  const coAuthors = useMemo(() => {
    const selfKey = canonical.toLowerCase();
    const map = new Map<string, { name: string; count: number }>();
    for (const vol of authorVolumes) {
      const seenInVol = new Set<string>();
      for (const raw of vol.a || []) {
        const coName = getCanonicalAuthorName(raw, authorsDb);
        const coKey = coName.toLowerCase();
        if (!coName || coKey === selfKey || seenInVol.has(coKey)) continue;
        seenInVol.add(coKey);
        const existing = map.get(coKey);
        if (existing) {
          existing.count += 1;
        } else {
          map.set(coKey, {
            name: coName,
            count: 1,
          });
        }
      }
    }
    return Array.from(map.values()).sort(
      (a, b) => b.count - a.count || a.name.localeCompare(b.name, 'ru')
    );
  }, [authorVolumes, authorsDb, canonical]);

  const [bioExpanded, setBioExpanded] = useState(false);

  useEffect(() => {
    setBioExpanded(false);
  }, [canonical]);

  const ownedCount = authorVolumes.filter((v) => collection[v.id]?.owned).length;
  const isLongBio = Boolean(record?.bio && record.bio.length > 220);

  return (
    <div className="space-y-6 pb-10 sm:space-y-8 sm:pb-14">
      <div className="flex items-center justify-between border-b border-[#E4E7EC] pb-3 sm:pb-3.5 dark:border-[#232832]">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex h-9 items-center gap-1.5 rounded-md px-2 text-[13px] font-medium text-[#111318] transition-colors hover:bg-[#ECEEF2] sm:h-auto sm:py-1 dark:text-[#F3F5F8] dark:hover:bg-[#1E222B]"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Назад</span>
        </button>
        <span className="font-mono text-[13px] text-[#646B7A] dark:text-[#8B93A3] tabular-nums">
          {authorVolumes.length}{' '}
          {pluralRu(authorVolumes.length, 'издание', 'издания', 'изданий')}
        </span>
      </div>

      {/* Mobile Author Header (< sm) */}
      <div className="space-y-3.5 rounded-2xl border border-[#E4E7EC] bg-white p-4 sm:hidden dark:border-[#232832] dark:bg-[#15181E]">
        <div className="flex items-center gap-4">
          <AvatarImage
            src={record?.photo}
            name={canonical}
            className="h-20 w-20 shrink-0"
            initialsClassName="text-xl"
          />
          <div className="min-w-0 flex-1">
            <h1 className="text-xl leading-snug font-bold tracking-tight text-[#111318] dark:text-[#F3F5F8]">
              {canonical}
            </h1>
            {record?.birth && (
              <p className="mt-0.5 font-mono text-xs text-[#646B7A] dark:text-[#8B93A3] tabular-nums">
                Род. {record.birth}
              </p>
            )}
            <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#525866] dark:text-[#949BA8]">
              <span>
                В каталоге:{' '}
                <strong className="font-mono font-semibold text-[#111318] dark:text-[#F3F5F8] tabular-nums">
                  {authorVolumes.length}
                </strong>
              </span>
              {ownedCount > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>
                    У вас:{' '}
                    <strong className="font-mono font-semibold text-[#15803D] dark:text-[#4ADE80] tabular-nums">
                      {ownedCount}
                    </strong>
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        {record?.bio && (
          <div className="border-t border-[#ECEEF2] pt-3 dark:border-[#232832]">
            <p
              className={`text-sm leading-relaxed text-[#525866] dark:text-[#949BA8] ${
                isLongBio && !bioExpanded ? 'line-clamp-4' : ''
              }`}
            >
              {record.bio}
            </p>
            {isLongBio && (
              <button
                type="button"
                onClick={() => setBioExpanded((prev) => !prev)}
                className="mt-1.5 text-xs font-semibold text-[#D93829] dark:text-[#F05243]"
              >
                {bioExpanded ? 'Свернуть' : 'Читать далее'}
              </button>
            )}
          </div>
        )}

        {coAuthors.length > 0 && (
          <div className="border-t border-[#ECEEF2] pt-3 dark:border-[#232832]">
            <p className="mb-2 text-[11px] font-semibold tracking-wider text-[#646B7A] uppercase dark:text-[#8B93A3]">
              {coAuthors.length === 1 ? 'Соавтор' : 'Соавторы'}
            </p>
            <div className="flex flex-wrap gap-2">
              {coAuthors.map((co) => (
                <button
                  key={co.name}
                  type="button"
                  onClick={() => onOpenAuthor(co.name)}
                  className="group inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#E4E7EC] bg-[#F7F8FA] px-2.5 py-1.5 text-left transition-colors hover:border-[#C5CBD6] hover:bg-white dark:border-[#232832] dark:bg-[#1B1F27] dark:hover:border-[#38404F] dark:hover:bg-[#222731]"
                >
                  <span className="text-xs font-medium text-[#111318] group-hover:text-[#D93829] dark:text-[#F3F5F8] dark:group-hover:text-[#F05243]">
                    {co.name}
                  </span>
                  <span className="font-mono text-[11px] text-[#646B7A] dark:text-[#8B93A3] tabular-nums">
                    {co.count}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Tablet & Desktop Author Header (sm:) */}
      <div className="hidden flex-row items-start gap-6 rounded-2xl border border-[#E4E7EC] bg-white p-8 sm:flex dark:border-[#232832] dark:bg-[#15181E]">
        <AvatarImage
          src={record?.photo}
          name={canonical}
          className="h-40 w-40 shrink-0"
          initialsClassName="text-3xl"
        />
        <div className="min-w-0 flex-1 space-y-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-[#111318] dark:text-[#F3F5F8]">
              {canonical}
            </h1>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-[13px] text-[#525866] dark:text-[#949BA8]">
              {record?.birth && (
                <>
                  <span>Дата рождения:</span>
                  <span className="font-mono font-medium text-[#111318] dark:text-[#E5E8EE] tabular-nums">
                    {record.birth}
                  </span>
                  <span aria-hidden="true">·</span>
                </>
              )}
              <span>
                В каталоге:{' '}
                <strong className="font-mono font-semibold text-[#111318] dark:text-[#F3F5F8] tabular-nums">
                  {authorVolumes.length}
                </strong>
              </span>
              {ownedCount > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>
                    У вас:{' '}
                    <strong className="font-mono font-semibold text-[#15803D] dark:text-[#4ADE80] tabular-nums">
                      {ownedCount}
                    </strong>
                  </span>
                </>
              )}
            </div>
          </div>

          {record?.bio && (
            <p className="max-w-3xl text-sm leading-relaxed text-[#525866] dark:text-[#949BA8]">
              {record.bio}
            </p>
          )}

          {coAuthors.length > 0 && (
            <div className="border-t border-[#ECEEF2] pt-3.5 dark:border-[#232832]">
              <p className="mb-2 text-[11px] font-semibold tracking-wider text-[#646B7A] uppercase dark:text-[#8B93A3]">
                {coAuthors.length === 1 ? 'Соавтор' : 'Соавторы'}
              </p>
              <div className="flex flex-wrap gap-2">
                {coAuthors.map((co) => (
                  <button
                    key={co.name}
                    type="button"
                    onClick={() => onOpenAuthor(co.name)}
                    className="group inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#E4E7EC] bg-[#F7F8FA] px-3 py-1.5 text-left transition-colors hover:border-[#C5CBD6] hover:bg-white dark:border-[#232832] dark:bg-[#1B1F27] dark:hover:border-[#38404F] dark:hover:bg-[#222731]"
                  >
                    <span className="text-[13px] font-medium text-[#111318] group-hover:text-[#D93829] dark:text-[#F3F5F8] dark:group-hover:text-[#F05243]">
                      {co.name}
                    </span>
                    <span className="font-mono text-xs text-[#646B7A] dark:text-[#8B93A3] tabular-nums">
                      · {co.count} {pluralRu(co.count, 'том', 'тома', 'томов')}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      <section className="space-y-4">
        <h2 className="border-b border-[#E4E7EC] pb-3 text-base font-bold tracking-tight text-[#111318] sm:text-lg dark:border-[#232832] dark:text-[#F3F5F8]">
          Библиография в каталоге
        </h2>
        <div className="grid grid-cols-3 gap-x-3 gap-y-5 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-7">
          {authorVolumes.map((vol) => (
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
    </div>
  );
};

interface PublishersDirectoryViewProps {
  volumes: MangaVolume[];
  publishersDb: PublisherRecord[];
  onOpenPublisher: (name: string) => void;
}

export const PublishersDirectoryView: React.FC<PublishersDirectoryViewProps> = ({
  volumes,
  publishersDb,
  onOpenPublisher,
}) => {
  const publisherList = useMemo(() => {
    const map = new Map<
      string,
      {
        name: string;
        count: number;
        seriesCount: number;
        oneshotCount: number;
        record?: PublisherRecord;
      }
    >();
    const seriesByPub = new Map<string, Set<string>>();

    for (const v of volumes) {
      const pubName = (v.pub || '').trim();
      if (!pubName) continue;
      const key = pubName.toLowerCase();
      const oneshot = isOneshotVolume(v);
      if (!oneshot) {
        if (!seriesByPub.has(key)) seriesByPub.set(key, new Set());
        seriesByPub.get(key)!.add((v.series || v.t).trim().toLowerCase());
      }

      const existing = map.get(key);
      if (existing) {
        existing.count += 1;
        if (oneshot) existing.oneshotCount += 1;
      } else {
        map.set(key, {
          name: pubName,
          count: 1,
          seriesCount: 0,
          oneshotCount: oneshot ? 1 : 0,
          record: getPublisherRecord(pubName, publishersDb),
        });
      }
    }

    map.forEach((val, key) => {
      val.seriesCount = seriesByPub.get(key)?.size || 0;
    });

    return Array.from(map.values()).sort(
      (a, b) => b.count - a.count || a.name.localeCompare(b.name, 'ru')
    );
  }, [volumes, publishersDb]);

  return (
    <div className="space-y-6 pb-12">
      <div className="border-b border-[#E4E7EC] pb-3 lg:pb-4 dark:border-[#232832]">
        <div className="flex min-h-9 items-center justify-between gap-4">
          <div className="flex items-baseline gap-3">
            <h1 className="text-xl leading-7 font-bold tracking-tight text-[#111318] lg:text-2xl lg:leading-8 dark:text-[#F3F5F8]">
              Издательства
            </h1>
            <span className="font-mono text-sm font-medium text-[#646B7A] dark:text-[#8B93A3] tabular-nums">
              {publisherList.length}
            </span>
          </div>
        </div>
      </div>

      {/* Mobile & Tablet (< lg): untouched */}
      <div className="grid grid-cols-1 gap-3 sm:gap-4 md:grid-cols-2 lg:hidden">
        {publisherList.map((pub) => (
          <button
            key={pub.name}
            type="button"
            onClick={() => onOpenPublisher(pub.name)}
            className="group flex cursor-pointer items-start gap-3.5 rounded-xl border border-[#E4E7EC] bg-white p-4 text-left transition-colors duration-150 hover:border-[#C5CBD6] sm:gap-4 sm:p-5 dark:border-[#232832] dark:bg-[#15181E] dark:hover:border-[#38404F]"
          >
            <AvatarImage
              src={pub.record?.photo}
              name={pub.name}
              shape="rounded"
              className="h-16 w-16 sm:h-20 sm:w-20"
              initialsClassName="text-base sm:text-lg"
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="truncate text-base font-semibold text-[#111318] group-hover:text-[#D93829] dark:text-[#F3F5F8] dark:group-hover:text-[#F05243]">
                  {pub.name}
                </h3>
                {pub.record?.birth && (
                  <span className="shrink-0 font-mono text-xs text-[#646B7A] dark:text-[#8B93A3] tabular-nums">
                    с {pub.record.birth}
                  </span>
                )}
              </div>
              {pub.record?.bio && (
                <p className="mt-1.5 line-clamp-2 text-[13px] leading-relaxed text-[#525866] dark:text-[#949BA8]">
                  {pub.record.bio}
                </p>
              )}
              <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-xs text-[#525866] dark:text-[#949BA8] tabular-nums">
                <span>
                  {pub.count} {pluralRu(pub.count, 'том', 'тома', 'томов')}
                </span>
                {pub.seriesCount > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>
                      {pub.seriesCount} {pluralRu(pub.seriesCount, 'серия', 'серии', 'серий')}
                    </span>
                  </>
                )}
                {pub.oneshotCount > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>
                      {pub.oneshotCount} {pluralRu(pub.oneshotCount, 'ваншот', 'ваншота', 'ваншотов')}
                    </span>
                  </>
                )}
              </div>
            </div>
          </button>
        ))}
      </div>

      {/* Desktop (lg:): compact publisher tiles with large logos and no description */}
      <div className="hidden gap-4 lg:grid lg:grid-cols-2 xl:grid-cols-3">
        {publisherList.map((pub) => (
          <button
            key={pub.name}
            type="button"
            onClick={() => onOpenPublisher(pub.name)}
            className="group flex cursor-pointer items-center gap-4 rounded-xl border border-[#E4E7EC] bg-white p-3.5 text-left transition-colors duration-150 hover:border-[#C5CBD6] dark:border-[#232832] dark:bg-[#15181E] dark:hover:border-[#38404F]"
          >
            <AvatarImage
              src={pub.record?.photo}
              name={pub.name}
              shape="rounded"
              className="h-24 w-24 shrink-0"
              initialsClassName="text-xl"
            />
            <div className="min-w-0 flex-1">
              <h3 className="text-base leading-snug font-semibold text-[#111318] transition-colors group-hover:text-[#D93829] dark:text-[#F3F5F8] dark:group-hover:text-[#F05243]">
                {pub.name}
              </h3>
              {pub.record?.birth && (
                <p className="mt-0.5 font-mono text-xs text-[#646B7A] dark:text-[#8B93A3] tabular-nums">
                  с {pub.record.birth}
                </p>
              )}

              <div className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-xs text-[#525866] dark:text-[#949BA8] tabular-nums">
                <span>
                  {pub.count} {pluralRu(pub.count, 'том', 'тома', 'томов')}
                </span>
                {pub.seriesCount > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>
                      {pub.seriesCount} {pluralRu(pub.seriesCount, 'серия', 'серии', 'серий')}
                    </span>
                  </>
                )}
                {pub.oneshotCount > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>
                      {pub.oneshotCount} {pluralRu(pub.oneshotCount, 'ваншот', 'ваншота', 'ваншотов')}
                    </span>
                  </>
                )}
              </div>
            </div>
          </button>
        ))}
      </div>
    </div>
  );
};

interface PublisherDetailViewProps {
  publisherName: string;
  volumes: MangaVolume[];
  publishersDb: PublisherRecord[];
  collection: Record<string, CollectionEntry>;
  onBack: () => void;
  onOpenVolume: (vol: MangaVolume) => void;
  onToggleOwned: (vol: MangaVolume) => void;
  onToggleRead: (vol: MangaVolume) => void;
  onToggleWishlist: (vol: MangaVolume) => void;
  onContextMenu: (e: React.MouseEvent, vol: MangaVolume) => void;
}

export const PublisherDetailView: React.FC<PublisherDetailViewProps> = ({
  publisherName,
  volumes,
  publishersDb,
  collection,
  onBack,
  onOpenVolume,
  onToggleOwned,
  onToggleRead,
  onToggleWishlist,
  onContextMenu,
}) => {
  const record = getPublisherRecord(publisherName, publishersDb);
  const pubVolumes = useMemo(() => {
    const key = publisherName.trim().toLowerCase();
    return volumes
      .filter((v) => (v.pub || '').trim().toLowerCase() === key)
      .sort(
        (a, b) =>
          a.t.localeCompare(b.t, 'ru') || getVolumeNumberValue(a) - getVolumeNumberValue(b)
      );
  }, [volumes, publisherName]);

  const [limit, setLimit] = useState(40);
  const [bioExpanded, setBioExpanded] = useState(false);
  const loadMoreRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setLimit(40);
    setBioExpanded(false);
  }, [publisherName]);

  const hasMorePubVols = limit < pubVolumes.length;

  useEffect(() => {
    if (!hasMorePubVols) return;
    const sentinel = loadMoreRef.current;
    if (!sentinel) return;

    if (typeof IntersectionObserver === 'undefined') {
      setLimit(pubVolumes.length);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setLimit((prev) => Math.min(pubVolumes.length, prev + 40));
        }
      },
      { rootMargin: '420px 0px' }
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasMorePubVols, limit, pubVolumes.length]);

  const safeLinks = useMemo(() => {
    const entries = Object.entries(record?.links || {});
    return entries
      .map(([label, href]) => ({ label, href: isSafeHttpUrl(href) }))
      .filter((x) => Boolean(x.href));
  }, [record]);

  const isLongBio = Boolean(record?.bio && record.bio.length > 220);

  return (
    <div className="space-y-6 pb-10 sm:space-y-8 sm:pb-14">
      <div className="flex items-center justify-between border-b border-[#E4E7EC] pb-3 sm:pb-3.5 dark:border-[#232832]">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex h-9 items-center gap-1.5 rounded-md px-2 text-[13px] font-medium text-[#111318] transition-colors hover:bg-[#ECEEF2] sm:h-auto sm:py-1 dark:text-[#F3F5F8] dark:hover:bg-[#1E222B]"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Назад</span>
        </button>
        <span className="font-mono text-[13px] text-[#646B7A] dark:text-[#8B93A3] tabular-nums">
          {pubVolumes.length} {pluralRu(pubVolumes.length, 'том', 'тома', 'томов')}
        </span>
      </div>

      {/* Mobile Publisher Header (< sm) */}
      <div className="space-y-3.5 rounded-2xl border border-[#E4E7EC] bg-white p-4 sm:hidden dark:border-[#232832] dark:bg-[#15181E]">
        <div className="flex items-center gap-3.5">
          <AvatarImage
            src={record?.photo}
            name={publisherName}
            shape="rounded"
            className="h-16 w-16 shrink-0"
            initialsClassName="text-lg"
          />
          <div className="min-w-0 flex-1">
            <h1 className="text-xl leading-snug font-bold tracking-tight text-[#111318] dark:text-[#F3F5F8]">
              {publisherName}
            </h1>
            {record?.birth && (
              <p className="mt-0.5 font-mono text-xs text-[#646B7A] dark:text-[#8B93A3] tabular-nums">
                Основано в {record.birth}
              </p>
            )}
          </div>
        </div>

        {record?.bio && (
          <div className="border-t border-[#ECEEF2] pt-3 dark:border-[#232832]">
            <p
              className={`text-sm leading-relaxed text-[#525866] dark:text-[#949BA8] ${
                isLongBio && !bioExpanded ? 'line-clamp-4' : ''
              }`}
            >
              {record.bio}
            </p>
            {isLongBio && (
              <button
                type="button"
                onClick={() => setBioExpanded((prev) => !prev)}
                className="mt-1.5 text-xs font-semibold text-[#D93829] dark:text-[#F05243]"
              >
                {bioExpanded ? 'Свернуть' : 'Читать далее'}
              </button>
            )}
          </div>
        )}

        {safeLinks.length > 0 && (
          <div className="space-y-1.5 border-t border-[#ECEEF2] pt-3 dark:border-[#232832]">
            {safeLinks.map((lnk) => (
              <a
                key={lnk.label}
                href={lnk.href}
                target="_blank"
                rel="noopener noreferrer"
                className="flex min-h-[40px] items-center justify-between gap-2 rounded-lg border border-[#E4E7EC] bg-[#F8F9FA] px-3 py-2 text-xs text-[#525866] transition-colors active:bg-[#ECEEF2] dark:border-[#232832] dark:bg-[#101318] dark:text-[#949BA8] dark:active:bg-[#191D24]"
              >
                <span className="min-w-0 truncate">
                  <span className="font-semibold text-[#111318] dark:text-[#F3F5F8]">
                    {lnk.label}:
                  </span>{' '}
                  <span className="font-mono">
                    {lnk.href.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')}
                  </span>
                </span>
                <ExternalLink className="h-3.5 w-3.5 shrink-0 text-[#646B7A]" />
              </a>
            ))}
          </div>
        )}
      </div>

      {/* Tablet & Desktop Publisher Header (sm:): 100% untouched original layout */}
      <div className="hidden flex-row items-start gap-6 rounded-2xl border border-[#E4E7EC] bg-white p-8 sm:flex dark:border-[#232832] dark:bg-[#15181E]">
        <AvatarImage
          src={record?.photo}
          name={publisherName}
          shape="rounded"
          className="h-32 w-32"
          initialsClassName="text-2xl"
        />
        <div className="min-w-0 flex-1 space-y-3">
          <div className="flex flex-wrap items-baseline gap-3">
            <h1 className="text-2xl font-bold tracking-tight text-[#111318] dark:text-[#F3F5F8]">
              {publisherName}
            </h1>
            {record?.birth && (
              <span className="font-mono text-[13px] text-[#646B7A] dark:text-[#8B93A3] tabular-nums">
                Основано в {record.birth}
              </span>
            )}
          </div>

          {record?.bio && (
            <p className="max-w-3xl text-sm leading-relaxed text-[#525866] dark:text-[#949BA8]">
              {record.bio}
            </p>
          )}

          {safeLinks.length > 0 && (
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-1">
              {safeLinks.map((lnk) => (
                <a
                  key={lnk.label}
                  href={lnk.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-[13px] text-[#525866] transition-colors hover:text-[#D93829] dark:text-[#949BA8] dark:hover:text-[#F05243]"
                >
                  <span className="font-medium text-[#111318] dark:text-[#E5E8EE]">
                    {lnk.label}:
                  </span>
                  <span className="font-mono text-xs underline decoration-[#CBD0DA] underline-offset-2 dark:decoration-[#38404F]">
                    {lnk.href.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')}
                  </span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              ))}
            </div>
          )}
        </div>
      </div>

      <section className="space-y-4">
        <h2 className="border-b border-[#E4E7EC] pb-3 text-base font-bold tracking-tight text-[#111318] sm:text-lg dark:border-[#232832] dark:text-[#F3F5F8]">
          Издания в каталоге
        </h2>
        <div className="grid grid-cols-3 gap-x-3 gap-y-5 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-7">
          {pubVolumes.slice(0, limit).map((vol) => (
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

        {hasMorePubVols && (
          <div ref={loadMoreRef} className="flex justify-center py-6">
            <p className="font-mono text-[13px] text-[#646B7A] dark:text-[#8B93A3] tabular-nums">
              Показано {Math.min(limit, pubVolumes.length)} из {pubVolumes.length}{' '}
              {pluralRu(pubVolumes.length, 'тома', 'томов', 'томов')}
            </p>
          </div>
        )}
      </section>
    </div>
  );
};
