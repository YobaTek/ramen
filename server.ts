import express from 'express';
import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import * as cheerio from 'cheerio';
import type { AnyNode, Element } from 'domhandler';
import sharp from 'sharp';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PUBLIC_DIR = path.resolve(__dirname, 'public');

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

// Strict channel allowlist to prevent open proxy / SSRF abuse
const ALLOWED_CHANNELS = new Set<string>(['ghostshelter']);
const CACHE_TTL_MS = 5 * 60 * 1000;
const REFRESH_COOLDOWN_MS = 15 * 1000;
const MAX_TELEGRAM_HTML_BYTES = 2 * 1024 * 1024;
const TELEGRAM_RATE_WINDOW_MS = 60 * 1000;
const TELEGRAM_RATE_MAX_REQUESTS = 25;
const SHARP_MAX_INPUT_PIXELS = 25_000_000;

// Strict cover proxy & resizer configuration (locked to official ramen GitHub Pages covers)
const COVER_ORIGIN = 'https://yobatek.github.io';
const COVER_BASE_PREFIX = '/ramen/';
const COVER_PATH_RE = /^covers\/[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9._-]+)*\.(?:webp|jpe?g|png)$/i;
const ALLOWED_COVER_WIDTHS = new Set<number>([
  64, 96, 128, 132, 198, 240, 256, 264, 360, 384, 480, 512,
]);
const MAX_COVER_UPSTREAM_BYTES = 2 * 1024 * 1024;
const MAX_RAW_CACHE_ENTRIES = 120;
const MAX_RAW_CACHE_BYTES = 16 * 1024 * 1024;
const MAX_RESIZED_CACHE_ENTRIES = 600;
const MAX_RESIZED_CACHE_BYTES = 32 * 1024 * 1024;
const COVER_NEG_CACHE_TTL_MS = 60 * 1000;
const COVER_NEG_CACHE_MAX_ENTRIES = 500;
const COVER_MISS_RATE_WINDOW_MS = 60 * 1000;
const COVER_MISS_RATE_MAX_REQUESTS = 1200;

class ByteLruCache {
  private map = new Map<string, Buffer>();
  private totalBytes = 0;

  constructor(
    private readonly maxEntries: number,
    private readonly maxBytes: number
  ) {}

  get(key: string): Buffer | undefined {
    const val = this.map.get(key);
    if (!val) return undefined;
    // Refresh recency
    this.map.delete(key);
    this.map.set(key, val);
    return val;
  }

  set(key: string, value: Buffer): void {
    if (value.byteLength > this.maxBytes) return;
    const existing = this.map.get(key);
    if (existing) {
      this.totalBytes -= existing.byteLength;
      this.map.delete(key);
    }
    this.map.set(key, value);
    this.totalBytes += value.byteLength;

    while (this.map.size > this.maxEntries || this.totalBytes > this.maxBytes) {
      const oldestKey = this.map.keys().next().value;
      if (oldestKey === undefined) break;
      const oldestVal = this.map.get(oldestKey);
      this.map.delete(oldestKey);
      if (oldestVal) {
        this.totalBytes -= oldestVal.byteLength;
      }
    }
  }
}

const rawCoverCache = new ByteLruCache(MAX_RAW_CACHE_ENTRIES, MAX_RAW_CACHE_BYTES);
const resizedCoverCache = new ByteLruCache(MAX_RESIZED_CACHE_ENTRIES, MAX_RESIZED_CACHE_BYTES);
const failedCoverCache = new Map<string, number>();
const coverMissRateBuckets = new Map<string, { count: number; resetAt: number }>();
const inFlightRaw = new Map<string, Promise<Buffer>>();
const inFlightResized = new Map<string, Promise<Buffer>>();

function isCoverNegativelyCached(safePath: string): boolean {
  const expiresAt = failedCoverCache.get(safePath);
  if (!expiresAt) return false;
  if (expiresAt <= Date.now()) {
    failedCoverCache.delete(safePath);
    return false;
  }
  return true;
}

function markCoverFailed(safePath: string): void {
  const now = Date.now();
  if (failedCoverCache.size >= COVER_NEG_CACHE_MAX_ENTRIES) {
    for (const [key, exp] of failedCoverCache.entries()) {
      if (exp <= now) failedCoverCache.delete(key);
    }
    if (failedCoverCache.size >= COVER_NEG_CACHE_MAX_ENTRIES) {
      const oldestKey = failedCoverCache.keys().next().value;
      if (oldestKey !== undefined) failedCoverCache.delete(oldestKey);
    }
  }
  failedCoverCache.set(safePath, now + COVER_NEG_CACHE_TTL_MS);
}

function checkCoverMissRateLimit(clientKey: string): boolean {
  const now = Date.now();
  if (coverMissRateBuckets.size > 2000) {
    for (const [key, bucket] of coverMissRateBuckets.entries()) {
      if (bucket.resetAt <= now) coverMissRateBuckets.delete(key);
    }
  }
  const existing = coverMissRateBuckets.get(clientKey);
  if (!existing || existing.resetAt <= now) {
    coverMissRateBuckets.set(clientKey, {
      count: 1,
      resetAt: now + COVER_MISS_RATE_WINDOW_MS,
    });
    return true;
  }
  if (existing.count >= COVER_MISS_RATE_MAX_REQUESTS) {
    return false;
  }
  existing.count += 1;
  return true;
}

function validateCoverPath(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 200) return null;
  if (
    trimmed.includes('..') ||
    trimmed.includes('//') ||
    trimmed.includes('\\') ||
    trimmed.includes('%') ||
    trimmed.includes('\0')
  ) {
    return null;
  }
  if (!COVER_PATH_RE.test(trimmed)) return null;

  try {
    const url = new URL(`${COVER_BASE_PREFIX}${trimmed}`, COVER_ORIGIN);
    if (url.origin !== COVER_ORIGIN || !url.pathname.startsWith('/ramen/covers/')) {
      return null;
    }
    return trimmed;
  } catch {
    return null;
  }
}

async function readResponseBufferWithLimit(res: Response, maxBytes: number): Promise<Buffer> {
  const declaredLength = Number(res.headers.get('content-length') || '0');
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
    throw new Error('Upstream response exceeds size limit');
  }

  if (!res.body) {
    const arrayBuf = await res.arrayBuffer();
    if (arrayBuf.byteLength > maxBytes) {
      throw new Error('Upstream response exceeds size limit');
    }
    return Buffer.from(arrayBuf);
  }

  const reader = res.body.getReader();
  const chunks: Buffer[] = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => undefined);
        throw new Error('Upstream response exceeds size limit');
      }
      chunks.push(Buffer.from(value));
    }
  } finally {
    reader.releaseLock();
  }

  return Buffer.concat(chunks, total);
}

async function getLocalCoverStamp(safePath: string): Promise<string> {
  const localFile = path.resolve(PUBLIC_DIR, safePath);
  if (localFile.startsWith(PUBLIC_DIR + path.sep)) {
    try {
      const st = await fs.stat(localFile);
      if (st.isFile() && st.size > 0) {
        return `${Math.trunc(st.mtimeMs)}-${st.size}`;
      }
    } catch {
      // Not present locally
    }
  }
  return 'remote';
}

async function fetchRawCover(safePath: string, stamp: string): Promise<Buffer> {
  const rawKey = `${safePath}#${stamp}`;
  const cached = rawCoverCache.get(rawKey);
  if (cached) return cached;

  if (isCoverNegativelyCached(safePath)) {
    throw new Error('Upstream cover temporarily unavailable');
  }

  const existing = inFlightRaw.get(rawKey);
  if (existing) return existing;

  const task = (async () => {
    const webpPath = safePath.replace(/\.(?:webp|jpe?g|png)$/i, '.webp');

    // 1. Prefer local file in public/covers/... (or pre-generated public/thumbs/384/...) when available
    for (const relCandidate of [safePath, `thumbs/384/${webpPath}`]) {
      const localFile = path.resolve(PUBLIC_DIR, relCandidate);
      if (localFile.startsWith(PUBLIC_DIR + path.sep)) {
        try {
          const localBuf = await fs.readFile(localFile);
          if (localBuf.byteLength > 0 && localBuf.byteLength <= MAX_COVER_UPSTREAM_BYTES) {
            rawCoverCache.set(rawKey, localBuf);
            return localBuf;
          }
        } catch {
          // Try next local candidate or fall back to remote cover archive
        }
      }
    }

    // 2. Fallback to remote GitHub Pages archive (static deploys publish thumbs/{384,240}/covers/...)
    const remoteCandidates = [
      `${COVER_BASE_PREFIX}thumbs/384/${webpPath}`,
      `${COVER_BASE_PREFIX}${safePath}`,
      `${COVER_BASE_PREFIX}thumbs/240/${webpPath}`,
    ];

    let lastStatus = 0;
    let sawNotFoundOnly = true;

    for (const remotePath of remoteCandidates) {
      const upstreamUrl = new URL(remotePath, COVER_ORIGIN).toString();
      let res: Response;
      try {
        res = await fetch(upstreamUrl, {
          redirect: 'error',
          headers: {
            Accept: 'image/webp,image/*;q=0.8',
          },
          signal: AbortSignal.timeout(8000),
        });
      } catch {
        sawNotFoundOnly = false;
        continue;
      }

      if (!res.ok) {
        lastStatus = res.status;
        if (res.status !== 404 && res.status !== 403 && res.status !== 410) {
          sawNotFoundOnly = false;
        }
        continue;
      }

      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      if (!contentType.startsWith('image/')) {
        continue;
      }

      const buf = await readResponseBufferWithLimit(res, MAX_COVER_UPSTREAM_BYTES);
      if (buf.byteLength === 0) {
        continue;
      }

      rawCoverCache.set(rawKey, buf);
      return buf;
    }

    if (sawNotFoundOnly && lastStatus) {
      markCoverFailed(safePath);
    }
    throw new Error(`Upstream cover HTTP ${lastStatus || 'unavailable'}`);
  })();

  inFlightRaw.set(rawKey, task);
  try {
    return await task;
  } finally {
    inFlightRaw.delete(rawKey);
  }
}

async function getResizedCover(safePath: string, width: number, stamp: string): Promise<Buffer> {
  const cacheKey = `${safePath}#${stamp}@${width}`;
  const cached = resizedCoverCache.get(cacheKey);
  if (cached) return cached;

  const existing = inFlightResized.get(cacheKey);
  if (existing) return existing;

  const task = (async () => {
    const rawBuf = await fetchRawCover(safePath, stamp);
    const output = await sharp(rawBuf, {
      failOn: 'none',
      limitInputPixels: SHARP_MAX_INPUT_PIXELS,
    })
      .resize({
        width,
        withoutEnlargement: true,
        fastShrinkOnLoad: false,
        kernel: sharp.kernel.mitchell,
      })
      .webp({
        quality: 90,
        smartSubsample: true,
        effort: 4,
      })
      .toBuffer();

    resizedCoverCache.set(cacheKey, output);
    return output;
  })();

  inFlightResized.set(cacheKey, task);
  try {
    return await task;
  } finally {
    inFlightResized.delete(cacheKey);
  }
}

interface TelegramTextToken {
  kind: 'text' | 'bold' | 'italic' | 'link' | 'code' | 'br';
  text?: string;
  href?: string;
}

interface TelegramPost {
  id: string;
  postNumber: number;
  link: string;
  dateIso: string;
  views: string;
  photos: string[];
  tokens: TelegramTextToken[];
  plainText: string;
}

interface TelegramFeedPayload {
  success: boolean;
  channel: {
    handle: string;
    title: string;
    url: string;
    avatarUrl: string;
  };
  fetchedAt: number;
  posts: TelegramPost[];
}

const feedCache = new Map<string, { payload: TelegramFeedPayload; fetchedAt: number }>();
const inFlightTelegram = new Map<string, Promise<TelegramFeedPayload>>();
const telegramRateBuckets = new Map<string, { count: number; resetAt: number }>();

function checkTelegramRateLimit(clientKey: string): boolean {
  const now = Date.now();
  if (telegramRateBuckets.size > 2000) {
    for (const [key, bucket] of telegramRateBuckets.entries()) {
      if (bucket.resetAt <= now) telegramRateBuckets.delete(key);
    }
  }
  const existing = telegramRateBuckets.get(clientKey);
  if (!existing || existing.resetAt <= now) {
    telegramRateBuckets.set(clientKey, { count: 1, resetAt: now + TELEGRAM_RATE_WINDOW_MS });
    return true;
  }
  if (existing.count >= TELEGRAM_RATE_MAX_REQUESTS) {
    return false;
  }
  existing.count += 1;
  return true;
}

function isAllowedTelegramMediaUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:') return false;
    const host = u.hostname.toLowerCase();
    return (
      host.endsWith('.telesco.pe') ||
      host === 'telesco.pe' ||
      host.endsWith('.telegram.org') ||
      host.endsWith('.cdn-telegram.org')
    );
  } catch {
    return false;
  }
}

function sanitizeHttpHref(raw?: string): string {
  if (!raw) return '';
  try {
    const u = new URL(raw);
    if (u.protocol === 'https:' || u.protocol === 'http:') {
      return u.toString();
    }
    return '';
  } catch {
    return '';
  }
}

function extractInlineTokens(
  $: cheerio.CheerioAPI,
  node: AnyNode,
  out: TelegramTextToken[]
): void {
  if (node.type === 'text') {
    const text = (node as unknown as { data?: string }).data || '';
    if (text) {
      out.push({ kind: 'text', text });
    }
    return;
  }

  if (node.type !== 'tag') return;
  const el = node as Element;
  const tag = el.name.toLowerCase();

  if (tag === 'br') {
    out.push({ kind: 'br' });
    return;
  }

  if (tag === 'a') {
    const href = sanitizeHttpHref($(el).attr('href'));
    const text = $(el).text();
    if (text) {
      if (href) {
        out.push({ kind: 'link', text, href });
      } else {
        out.push({ kind: 'text', text });
      }
    }
    return;
  }

  if (tag === 'b' || tag === 'strong') {
    const text = $(el).text();
    if (text) out.push({ kind: 'bold', text });
    return;
  }

  if (tag === 'i' || tag === 'em') {
    // Skip icon elements used by Telegram for emoji placeholders if empty
    const text = $(el).text();
    if (text) out.push({ kind: 'italic', text });
    return;
  }

  if (tag === 'code' || tag === 'pre') {
    const text = $(el).text();
    if (text) out.push({ kind: 'code', text });
    return;
  }

  for (const child of el.children || []) {
    extractInlineTokens($, child, out);
  }
}

function normalizeTokens(tokens: TelegramTextToken[]): TelegramTextToken[] {
  // Collapse >2 consecutive line breaks and trim leading/trailing breaks
  const cleaned: TelegramTextToken[] = [];
  let consecutiveBr = 0;

  for (const tok of tokens) {
    if (tok.kind === 'br') {
      if (cleaned.length === 0) continue;
      consecutiveBr++;
      if (consecutiveBr <= 2) {
        cleaned.push(tok);
      }
      continue;
    }
    consecutiveBr = 0;
    cleaned.push(tok);
  }

  while (cleaned.length > 0 && cleaned[cleaned.length - 1].kind === 'br') {
    cleaned.pop();
  }

  return cleaned;
}

async function fetchTelegramChannelPosts(channel: string): Promise<TelegramFeedPayload> {
  const existing = inFlightTelegram.get(channel);
  if (existing) return existing;

  const task = (async () => {
    const targetUrl = `https://t.me/s/${encodeURIComponent(channel)}`;
    const res = await fetch(targetUrl, {
      redirect: 'error',
      headers: {
        'User-Agent':
          'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
        'Accept-Language': 'ru-RU,ru;q=0.9,en;q=0.8',
      },
      signal: AbortSignal.timeout(9000),
    });

    if (!res.ok) {
      throw new Error(`Telegram upstream HTTP ${res.status}`);
    }

    const htmlBuf = await readResponseBufferWithLimit(res, MAX_TELEGRAM_HTML_BYTES);
    const html = htmlBuf.toString('utf8');
    const $ = cheerio.load(html);

  const channelTitle =
    $('.tgme_channel_info_header_title span').first().text().trim() || `@${channel}`;
  const rawAvatar = $('.tgme_page_photo_image img').first().attr('src') || '';
  const avatarUrl = isAllowedTelegramMediaUrl(rawAvatar) ? rawAvatar : '';

  const posts: TelegramPost[] = [];

  $('.tgme_widget_message_wrap').each((_, wrap) => {
    const msgEl = $(wrap).find('.tgme_widget_message').first();
    const dataPost = (msgEl.attr('data-post') || '').trim();
    if (!dataPost || !dataPost.includes('/')) return;

    const [, numStr] = dataPost.split('/');
    const postNumber = Number(numStr) || 0;
    if (postNumber <= 0) return;

    const link = `https://t.me/${channel}/${postNumber}`;
    const dateIso =
      msgEl.find('.tgme_widget_message_date time').first().attr('datetime') || '';
    const views = msgEl.find('.tgme_widget_message_views').first().text().trim();

    // Collect photo URLs (supports single image and grouped photo albums)
    const photos: string[] = [];
    const seenPhotos = new Set<string>();
    msgEl.find('.tgme_widget_message_photo_wrap').each((__, photoEl) => {
      const style = $(photoEl).attr('style') || '';
      const match = style.match(/background-image\s*:\s*url\(['"]?(https:\/\/[^'")]+)['"]?\)/i);
      const url = match?.[1] || '';
      if (url && isAllowedTelegramMediaUrl(url) && !seenPhotos.has(url)) {
        seenPhotos.add(url);
        photos.push(url);
      }
    });

    // Also include video preview thumbnail if post has video without photos
    if (photos.length === 0) {
      msgEl.find('.tgme_widget_message_video_thumb').each((__, thumbEl) => {
        const style = $(thumbEl).attr('style') || '';
        const match = style.match(/background-image\s*:\s*url\(['"]?(https:\/\/[^'")]+)['"]?\)/i);
        const url = match?.[1] || '';
        if (url && isAllowedTelegramMediaUrl(url) && !seenPhotos.has(url)) {
          seenPhotos.add(url);
          photos.push(url);
        }
      });
    }

    // Extract structured safe text tokens from the main message body (not forwarded reply previews)
    const textEl = msgEl.find('.tgme_widget_message_text.js-message_text').first();
    const rawTokens: TelegramTextToken[] = [];
    if (textEl.length > 0) {
      for (const child of textEl[0].children || []) {
        extractInlineTokens($, child, rawTokens);
      }
    }
    const tokens = normalizeTokens(rawTokens);
    const plainText = tokens
      .map((t) => (t.kind === 'br' ? '\n' : t.text || ''))
      .join('')
      .trim();

    // Skip empty service messages (e.g. channel photo changed)
    if (!plainText && photos.length === 0) return;

    posts.push({
      id: dataPost,
      postNumber,
      link,
      dateIso,
      views,
      photos,
      tokens,
      plainText,
    });
  });

  // Sort newest first
  posts.sort((a, b) => b.postNumber - a.postNumber);

    return {
      success: true,
      channel: {
        handle: channel,
        title: channelTitle,
        url: `https://t.me/${channel}`,
        avatarUrl,
      },
      fetchedAt: Date.now(),
      posts: posts.slice(0, 16),
    };
  })();

  inFlightTelegram.set(channel, task);
  try {
    return await task;
  } finally {
    inFlightTelegram.delete(channel);
  }
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Baseline security headers (compatible with iframe previews and Google Sign-In popups)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    next();
  });

  app.get('/api/cover', async (req, res) => {
    const safePath = validateCoverPath(req.query.path);
    const rawW = typeof req.query.w === 'string' ? req.query.w.trim() : '';
    const width = /^\d{2,3}$/.test(rawW) ? Number(rawW) : NaN;

    if (!safePath || !ALLOWED_COVER_WIDTHS.has(width)) {
      res.status(400).json({ error: 'Invalid cover parameters' });
      return;
    }

    const stamp = await getLocalCoverStamp(safePath);
    const cacheKey = `${safePath}#${stamp}@${width}`;
    const cacheControl = IS_PROD ? 'public, max-age=604800, immutable' : 'no-cache';
    const cached = resizedCoverCache.get(cacheKey);
    if (cached) {
      res.setHeader('Content-Type', 'image/webp');
      res.setHeader('Cache-Control', cacheControl);
      res.send(cached);
      return;
    }

    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkCoverMissRateLimit(clientIp)) {
      res.status(429).json({ error: 'Too many cover requests' });
      return;
    }

    try {
      const webpBuffer = await getResizedCover(safePath, width, stamp);
      res.setHeader('Content-Type', 'image/webp');
      res.setHeader('Cache-Control', cacheControl);
      res.send(webpBuffer);
    } catch {
      res.status(502).json({ error: 'Cover unavailable' });
    }
  });

  app.get('/api/telegram/posts', async (req, res) => {
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';

    if (!checkTelegramRateLimit(clientIp)) {
      res.status(429).json({
        success: false,
        error: 'Слишком много запросов. Попробуйте позже.',
      });
      return;
    }

    const rawChannel = String(req.query.channel || 'ghostshelter')
      .trim()
      .replace(/^@+/, '')
      .toLowerCase();

    if (!ALLOWED_CHANNELS.has(rawChannel)) {
      res.status(400).json({
        success: false,
        error: 'Указанный канал не поддерживается',
      });
      return;
    }

    const forceRefresh = req.query.refresh === '1' || req.query.refresh === 'true';
    const cached = feedCache.get(rawChannel);
    const now = Date.now();

    if (cached) {
      const age = now - cached.fetchedAt;
      if ((!forceRefresh && age < CACHE_TTL_MS) || (forceRefresh && age < REFRESH_COOLDOWN_MS)) {
        res.json(cached.payload);
        return;
      }
    }

    try {
      const payload = await fetchTelegramChannelPosts(rawChannel);
      feedCache.set(rawChannel, { payload, fetchedAt: now });
      res.json(payload);
    } catch {
      if (cached) {
        // Return last good cached posts if Telegram is temporarily unreachable
        res.json(cached.payload);
        return;
      }
      res.status(502).json({
        success: false,
        error: 'Не удалось загрузить ленту Telegram',
      });
    }
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Not found' });
  });

  if (IS_PROD) {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir, { dotfiles: 'ignore' }));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
