import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { BookOpen } from 'lucide-react';
import type { MangaVolume } from '../types';
import { COVER_CACHE_VERSION, formatVolumeBadge, resolveAssetUrl, withBaseUrl } from '../utils/manga';

export type CoverVariant = 'mini' | 'strip' | 'card' | 'detail';

const IS_STATIC_BUILD = import.meta.env.VITE_STATIC_BUILD === 'true';

const COVER_VARIANT_WIDTHS: Record<
  CoverVariant,
  { w1x: number; w15x: number; w2x: number | null }
> = {
  mini: { w1x: 64, w15x: 96, w2x: 128 },
  strip: { w1x: 132, w15x: 198, w2x: 264 },
  card: { w1x: 240, w15x: 360, w2x: 480 },
  detail: { w1x: 256, w15x: 384, w2x: 512 },
};

const STATIC_THUMB_VARIANT_WIDTHS: Record<
  CoverVariant,
  { w1x: number; w15x: number; w2x: number | null }
> = {
  mini: { w1x: 128, w15x: 128, w2x: 128 },
  strip: { w1x: 240, w15x: 240, w2x: 384 },
  card: { w1x: 240, w15x: 384, w2x: 384 },
  detail: { w1x: 240, w15x: 384, w2x: 384 },
};

const PROXYABLE_COVER_RE = /^covers\/[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9._-]+)*\.(?:webp|jpe?g|png)$/i;

function extractServerProxyCoverPath(raw?: string | null): string | null {
  if (!raw) return null;
  const clean = String(raw).trim().replace(/^\/+/, '').replace(/^\.\//, '');
  if (!clean || clean.includes('..')) return null;
  if (PROXYABLE_COVER_RE.test(clean)) {
    return clean;
  }
  return null;
}

function extractStaticThumbCoverPath(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = String(raw).trim().replace(/^\/+/, '').replace(/^\.\//, '');
  if (trimmed.includes('..')) return null;
  if (PROXYABLE_COVER_RE.test(trimmed)) {
    return trimmed;
  }
  return null;
}

function buildCoverProxyUrl(coverPath: string, width: number): string {
  return `/api/cover?path=${encodeURIComponent(coverPath)}&w=${width}&v=${COVER_CACHE_VERSION}`;
}

function buildStaticThumbUrl(coverPath: string, width: number): string {
  const webpPath = coverPath.replace(/\.(?:webp|jpe?g|png)$/i, '.webp');
  return `${withBaseUrl(`/thumbs/${width}/${webpPath}`)}?v=${COVER_CACHE_VERSION}`;
}

interface MangaCoverProps {
  volume: MangaVolume;
  className?: string;
  priority?: boolean;
  variant?: CoverVariant;
}

export const MangaCover: React.FC<MangaCoverProps> = ({
  volume,
  className = '',
  priority = false,
  variant = 'card',
}) => {
  const directUrl = resolveAssetUrl(volume.c);
  const optimizedPath = IS_STATIC_BUILD
    ? extractStaticThumbCoverPath(volume.c)
    : extractServerProxyCoverPath(volume.c);
  const sourceKey = `${directUrl}|${optimizedPath ?? ''}|${variant}`;

  const [useOptimized, setUseOptimized] = useState<boolean>(() => Boolean(optimizedPath));
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const prevSourceKeyRef = useRef(sourceKey);
  const imgRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    if (prevSourceKeyRef.current === sourceKey) return;
    prevSourceKeyRef.current = sourceKey;
    setUseOptimized(Boolean(optimizedPath));
    setFailed(false);
    setLoaded(false);
  }, [sourceKey, optimizedPath]);

  const showFallback = !directUrl || failed;

  let imgSrc = directUrl;
  let imgSrcSet: string | undefined;

  if (useOptimized && optimizedPath) {
    if (IS_STATIC_BUILD) {
      const spec = STATIC_THUMB_VARIANT_WIDTHS[variant];
      const url1x = buildStaticThumbUrl(optimizedPath, spec.w1x);
      const url15x = buildStaticThumbUrl(optimizedPath, spec.w15x);
      const url2x = spec.w2x ? buildStaticThumbUrl(optimizedPath, spec.w2x) : directUrl;
      imgSrc = url1x;
      imgSrcSet =
        url1x === url15x && url15x === url2x
          ? undefined
          : `${url1x} 1x, ${url15x} 1.5x, ${url2x} 2x`;
    } else {
      const spec = COVER_VARIANT_WIDTHS[variant];
      const url1x = buildCoverProxyUrl(optimizedPath, spec.w1x);
      const url15x = buildCoverProxyUrl(optimizedPath, spec.w15x);
      const url2x = spec.w2x ? buildCoverProxyUrl(optimizedPath, spec.w2x) : directUrl;
      imgSrc = url1x;
      imgSrcSet = `${url1x} 1x, ${url15x} 1.5x, ${url2x} 2x`;
    }
  }

  // Handle cached images whose load already completed before React attached listeners
  useLayoutEffect(() => {
    if (showFallback) return;
    const el = imgRef.current;
    if (el && el.complete && el.naturalWidth > 0) {
      setLoaded(true);
      setFailed(false);
    }
  }, [imgSrc, imgSrcSet, showFallback]);

  const handleError = () => {
    if (useOptimized) {
      // Gracefully fall back to direct cover URL if proxy or pre-generated thumb is unavailable
      setUseOptimized(false);
      return;
    }
    setFailed(true);
  };

  return (
    <div
      className={`relative aspect-[2/3] w-full overflow-hidden bg-[#ECEEF2] dark:bg-[#1B1F27] ${className}`}
    >
      {!showFallback && (
        <img
          ref={imgRef}
          src={imgSrc}
          srcSet={imgSrcSet}
          alt={volume.t}
          loading={priority ? 'eager' : 'lazy'}
          decoding="async"
          referrerPolicy="no-referrer"
          onLoad={() => {
            setLoaded(true);
            setFailed(false);
          }}
          onError={handleError}
          className={`h-full w-full object-cover transition-opacity duration-150 ${loaded ? 'opacity-100' : 'opacity-0'}`}
        />
      )}

      {(showFallback || !loaded) && (
        <div
          className={`absolute inset-0 flex flex-col justify-between p-3.5 transition-opacity duration-200 ${
            !showFallback && loaded ? 'pointer-events-none opacity-0' : 'opacity-100'
          } bg-gradient-to-br from-[#EFEFF2] via-[#E6E8EE] to-[#DCDEE6] dark:from-[#1B1F27] dark:via-[#171B22] dark:to-[#12151B]`}
        >
          {/* Subtle spine groove */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-2.5 w-px bg-black/8 dark:bg-white/8"
          />
          <div className="flex items-center justify-between gap-2 pl-2">
            <span className="font-mono text-[11px] font-medium tracking-wider text-[#525866] dark:text-[#949BA8] tabular-nums">
              {formatVolumeBadge(volume)}
            </span>
            <BookOpen className="h-3.5 w-3.5 text-[#646B7A] dark:text-[#8B93A3]" aria-hidden="true" />
          </div>
          <div className="pl-2">
            <p className="line-clamp-3 text-[13px] font-semibold leading-snug text-[#111318] dark:text-[#F3F5F8]">
              {volume.t}
            </p>
            {volume.pub && (
              <p className="mt-1 truncate text-xs text-[#525866] dark:text-[#949BA8]">
                {volume.pub}
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

interface AvatarImageProps {
  src?: string;
  name: string;
  className?: string;
  shape?: 'circle' | 'rounded';
  initialsClassName?: string;
}

export const AvatarImage: React.FC<AvatarImageProps> = ({
  src,
  name,
  className = 'h-10 w-10',
  shape = 'circle',
  initialsClassName = 'text-xs',
}) => {
  const url = resolveAssetUrl(src);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [url]);

  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('') || 'М';

  const radiusClass = shape === 'circle' ? 'rounded-full' : 'rounded-lg';

  return (
    <div
      className={`relative shrink-0 overflow-hidden border border-[#E4E7EC] bg-white text-[#525866] dark:border-[#262B35] dark:bg-[#1B1F27] dark:text-[#949BA8] ${radiusClass} ${className}`}
    >
      {url && !failed ? (
        <img
          src={url}
          alt={name}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        <span
          className={`flex h-full w-full items-center justify-center font-mono font-semibold tracking-tight select-none ${initialsClassName}`}
        >
          {initials}
        </span>
      )}
    </div>
  );
};

interface SeriesCoverStackProps {
  leadVolume: MangaVolume;
  volumes?: MangaVolume[];
  size?: CoverVariant;
  priority?: boolean;
  interactive?: boolean;
  highlighted?: boolean;
  children?: React.ReactNode;
}

export const SeriesCoverStack: React.FC<SeriesCoverStackProps> = ({
  leadVolume,
  size = 'card',
  priority = false,
  interactive = false,
  highlighted = false,
  children,
}) => {
  return (
    <div className="@container w-full">
      <div className="relative pt-[clamp(4px,5.2cqw,12px)]">
        <div
          aria-hidden="true"
          className={`absolute inset-x-[9.5cqw] top-0 h-[clamp(10px,12cqw,28px)] rounded-t-[clamp(2.5px,3.6cqw,8px)] border border-b-0 ${
            interactive
              ? 'transition-transform duration-[320ms] ease-out group-hover:translate-y-[clamp(-8px,-3.5cqw,-3px)]'
              : ''
          } ${
            highlighted
              ? 'border-[#15803D]/40 bg-[#15803D]/15 dark:border-[#22C55E]/35 dark:bg-[#22C55E]/12'
              : 'border-[#D0D5DD] bg-[#E3E6EC] dark:border-[#282E3A] dark:bg-[#181C24]'
          }`}
        />
        <div
          aria-hidden="true"
          className={`absolute inset-x-[4.75cqw] top-[clamp(2px,2.6cqw,6px)] h-[clamp(10px,12cqw,28px)] rounded-t-[clamp(3px,4.1cqw,9px)] border border-b-0 ${
            interactive
              ? 'transition-transform duration-[260ms] ease-out group-hover:translate-y-[clamp(-4px,-1.75cqw,-1.5px)]'
              : ''
          } ${
            highlighted
              ? 'border-[#15803D]/50 bg-[#15803D]/20 dark:border-[#22C55E]/45 dark:bg-[#22C55E]/18'
              : 'border-[#D0D5DD] bg-[#ECEEF2] dark:border-[#2E3440] dark:bg-[#1E222B]'
          }`}
        />
        <div
          className={`relative overflow-hidden rounded-[clamp(4px,4.6cqw,9px)] border ${
            highlighted
              ? size === 'mini'
                ? 'border-[#15803D]/60 dark:border-[#22C55E]/55'
                : 'border-[#15803D]/70 ring-1 ring-inset ring-[#15803D]/25 dark:border-[#22C55E]/65 dark:ring-[#22C55E]/25'
              : 'border-[#E4E7EC] dark:border-[#232832]'
          }`}
        >
          <MangaCover volume={leadVolume} priority={priority} variant={size} />
          {children}
        </div>
      </div>
    </div>
  );
};

