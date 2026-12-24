import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as cheerio from 'cheerio';
import sharp from 'sharp';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const ALLOWED_CHANNELS = new Set(['ghostshelter']);
const MAX_TELEGRAM_HTML_BYTES = 2 * 1024 * 1024;
const MAX_MEDIA_BYTES = 15 * 1024 * 1024;
const CHANNEL = (process.env.TELEGRAM_CHANNEL || 'ghostshelter').trim().replace(/^@+/, '').toLowerCase();
const OUTPUT_FILE = path.join(ROOT_DIR, 'public', 'data', `telegram-${CHANNEL}.json`);
const MEDIA_DIR = path.join(ROOT_DIR, 'public', 'telegram-media', CHANNEL);

function isAllowedTelegramMediaUrl(raw) {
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

function sanitizeHttpHref(raw) {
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

function extractInlineTokens($, node, out) {
  if (node.type === 'text') {
    const text = node.data || '';
    if (text) out.push({ kind: 'text', text });
    return;
  }
  if (node.type !== 'tag') return;
  const tag = node.name.toLowerCase();

  if (tag === 'br') {
    out.push({ kind: 'br' });
    return;
  }
  if (tag === 'a') {
    const href = sanitizeHttpHref($(node).attr('href'));
    const text = $(node).text();
    if (text) {
      out.push(href ? { kind: 'link', text, href } : { kind: 'text', text });
    }
    return;
  }
  if (tag === 'b' || tag === 'strong') {
    const text = $(node).text();
    if (text) out.push({ kind: 'bold', text });
    return;
  }
  if (tag === 'i' || tag === 'em') {
    const text = $(node).text();
    if (text) out.push({ kind: 'italic', text });
    return;
  }
  if (tag === 'code' || tag === 'pre') {
    const text = $(node).text();
    if (text) out.push({ kind: 'code', text });
    return;
  }
  for (const child of node.children || []) {
    extractInlineTokens($, child, out);
  }
}

function normalizeTokens(tokens) {
  const cleaned = [];
  let consecutiveBr = 0;

  for (const tok of tokens) {
    if (tok.kind === 'br') {
      if (cleaned.length === 0) continue;
      consecutiveBr++;
      if (consecutiveBr <= 2) cleaned.push(tok);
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

async function downloadAndSaveMedia(remoteUrl, fileBaseName) {
  if (!isAllowedTelegramMediaUrl(remoteUrl)) return '';
  try {
    const res = await fetch(remoteUrl, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
      },
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) return '';
    const arrayBuf = await res.arrayBuffer();
    if (arrayBuf.byteLength === 0 || arrayBuf.byteLength > MAX_MEDIA_BYTES) return '';

    const rawBuffer = Buffer.from(arrayBuf);
    const outFileName = `${fileBaseName}.webp`;
    const outPath = path.join(MEDIA_DIR, outFileName);

    try {
      await sharp(rawBuffer)
        .rotate()
        .resize({ width: 1200, height: 1200, fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 84 })
        .toFile(outPath);
      return `/telegram-media/${CHANNEL}/${outFileName}`;
    } catch {
      // Fall back to saving original JPEG if sharp cannot decode
      const fallbackName = `${fileBaseName}.jpg`;
      await fs.writeFile(path.join(MEDIA_DIR, fallbackName), rawBuffer);
      return `/telegram-media/${CHANNEL}/${fallbackName}`;
    }
  } catch {
    return '';
  }
}

async function mirrorFeedMediaLocally(payload) {
  await fs.mkdir(MEDIA_DIR, { recursive: true });
  const keepFiles = new Set();
  let downloaded = 0;
  let failed = 0;

  if (payload.channel?.avatarUrl) {
    const localAvatar = await downloadAndSaveMedia(payload.channel.avatarUrl, 'avatar');
    if (localAvatar) {
      payload.channel.avatarUrl = localAvatar;
      keepFiles.add(path.basename(localAvatar));
      downloaded++;
    } else {
      failed++;
    }
  }

  const tasks = [];
  for (const post of payload.posts || []) {
    if (!Array.isArray(post.photos) || post.photos.length === 0) continue;
    post.photos.forEach((photoUrl, idx) => {
      tasks.push(async () => {
        const localPath = await downloadAndSaveMedia(photoUrl, `post-${post.postNumber}-${idx}`);
        if (localPath) {
          post.photos[idx] = localPath;
          keepFiles.add(path.basename(localPath));
          downloaded++;
        } else {
          failed++;
        }
      });
    });
  }

  // Run downloads in small concurrent batches
  const CONCURRENCY = 6;
  for (let i = 0; i < tasks.length; i += CONCURRENCY) {
    await Promise.all(tasks.slice(i, i + CONCURRENCY).map((fn) => fn()));
  }

  // Remove stale media files from older posts no longer in the feed
  try {
    const existing = await fs.readdir(MEDIA_DIR);
    for (const file of existing) {
      if (!keepFiles.has(file)) {
        await fs.unlink(path.join(MEDIA_DIR, file)).catch(() => {});
      }
    }
  } catch {
    // ignore cleanup errors
  }

  return { downloaded, failed };
}

async function fetchTelegramSnapshot(channel) {
  if (!ALLOWED_CHANNELS.has(channel)) {
    throw new Error(`Unsupported Telegram channel: ${channel}`);
  }

  const targetUrl = `https://t.me/s/${encodeURIComponent(channel)}`;
  const res = await fetch(targetUrl, {
    redirect: 'error',
    headers: {
      'User-Agent':
        'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
      'Accept-Language': 'ru-RU,ru;q=0.9,en;q=0.8',
    },
    signal: AbortSignal.timeout(12000),
  });

  if (!res.ok) {
    throw new Error(`Telegram HTTP ${res.status}`);
  }

  const arrayBuf = await res.arrayBuffer();
  if (arrayBuf.byteLength > MAX_TELEGRAM_HTML_BYTES) {
    throw new Error('Telegram HTML exceeds size limit');
  }
  const html = Buffer.from(arrayBuf).toString('utf8');
  const $ = cheerio.load(html);

  const channelTitle =
    $('.tgme_channel_info_header_title span').first().text().trim() || `@${channel}`;
  const rawAvatar = $('.tgme_page_photo_image img').first().attr('src') || '';
  const avatarUrl = isAllowedTelegramMediaUrl(rawAvatar) ? rawAvatar : '';

  const posts = [];

  $('.tgme_widget_message_wrap').each((_, wrap) => {
    const msgEl = $(wrap).find('.tgme_widget_message').first();
    const dataPost = (msgEl.attr('data-post') || '').trim();
    if (!dataPost || !dataPost.includes('/')) return;

    const [, numStr] = dataPost.split('/');
    const postNumber = Number(numStr) || 0;
    if (postNumber <= 0) return;

    const link = `https://t.me/${channel}/${postNumber}`;
    const dateIso = msgEl.find('.tgme_widget_message_date time').first().attr('datetime') || '';
    const views = msgEl.find('.tgme_widget_message_views').first().text().trim();

    const photos = [];
    const seenPhotos = new Set();
    msgEl.find('.tgme_widget_message_photo_wrap').each((__, photoEl) => {
      const style = $(photoEl).attr('style') || '';
      const match = style.match(/background-image\s*:\s*url\(['"]?(https:\/\/[^'")]+)['"]?\)/i);
      const url = match?.[1] || '';
      if (url && isAllowedTelegramMediaUrl(url) && !seenPhotos.has(url)) {
        seenPhotos.add(url);
        photos.push(url);
      }
    });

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

    const textEl = msgEl.find('.tgme_widget_message_text.js-message_text').first();
    const rawTokens = [];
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
}

async function main() {
  try {
    const payload = await fetchTelegramSnapshot(CHANNEL);
    const mediaStats = await mirrorFeedMediaLocally(payload);
    await fs.mkdir(path.dirname(OUTPUT_FILE), { recursive: true });
    await fs.writeFile(OUTPUT_FILE, JSON.stringify(payload, null, 2) + '\n', 'utf8');
    console.log(
      `[telegram-sync] Saved ${payload.posts.length} posts (${mediaStats.downloaded} local images, ${mediaStats.failed} fallback) from @${CHANNEL} -> ${path.relative(ROOT_DIR, OUTPUT_FILE)}`
    );
  } catch (err) {
    try {
      await fs.access(OUTPUT_FILE);
      console.warn(
        `[telegram-sync] Live fetch failed (${err instanceof Error ? err.message : String(err)}); keeping existing snapshot.`
      );
    } catch {
      console.warn(
        `[telegram-sync] Live fetch failed and no prior snapshot exists (${err instanceof Error ? err.message : String(err)}).`
      );
      await fs.mkdir(path.dirname(OUTPUT_FILE), { recursive: true });
      const emptyFallback = {
        success: true,
        channel: {
          handle: CHANNEL,
          title: `@${CHANNEL}`,
          url: `https://t.me/${CHANNEL}`,
          avatarUrl: '',
        },
        fetchedAt: Date.now(),
        posts: [],
      };
      await fs.writeFile(OUTPUT_FILE, JSON.stringify(emptyFallback, null, 2) + '\n', 'utf8');
    }
  }
}

await main();
