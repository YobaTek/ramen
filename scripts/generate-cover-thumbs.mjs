import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const DATABASE_PATH = path.join(ROOT_DIR, 'public', 'data', 'database.json');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const OUT_DIR = path.resolve(
  ROOT_DIR,
  process.env.THUMBS_OUT_DIR || path.join('dist', 'thumbs')
);

const COVER_ORIGIN = 'https://yobatek.github.io';
const COVER_BASE_PREFIX = '/ramen/';
const COVER_PATH_RE = /^covers\/[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9._-]+)*\.(?:webp|jpe?g|png)$/i;
const THUMB_WIDTHS = [128, 240, 384];
const SHARP_MAX_INPUT_PIXELS = 25_000_000;
const MAX_COVER_UPSTREAM_BYTES = 4 * 1024 * 1024;
const CONCURRENCY = Math.max(2, Number(process.env.THUMBS_CONCURRENCY) || 10);
const LOCAL_ONLY = process.argv.includes('--local-only');

function normalizeCoverRelPath(raw) {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().replace(/^\/+/, '').replace(/^\.\//, '');
  if (
    !trimmed ||
    trimmed.length > 220 ||
    trimmed.includes('..') ||
    trimmed.includes('//') ||
    trimmed.includes('\\') ||
    trimmed.includes('%') ||
    trimmed.includes('\0')
  ) {
    return null;
  }
  if (!COVER_PATH_RE.test(trimmed)) return null;
  return trimmed;
}

function toWebpRelPath(relPath) {
  return relPath.replace(/\.(?:webp|jpe?g|png)$/i, '.webp');
}

async function fileHasContent(filePath) {
  try {
    const st = await fs.stat(filePath);
    return st.isFile() && st.size > 0;
  } catch {
    return false;
  }
}

async function loadCoverBuffer(relPath) {
  // 1. Prefer local file in public/covers/... (works for GUNNM and any locally stored covers)
  const localFile = path.resolve(PUBLIC_DIR, relPath);
  if (localFile.startsWith(PUBLIC_DIR + path.sep)) {
    try {
      const buf = await fs.readFile(localFile);
      if (buf.byteLength > 0) return buf;
    } catch {
      // Not stored locally; fall back to remote catalog origin
    }
  }

  if (LOCAL_ONLY) return null;

  // 2. Fallback to legacy remote GitHub Pages cover archive
  const upstreamUrl = new URL(`${COVER_BASE_PREFIX}${relPath}`, COVER_ORIGIN).toString();
  let lastErr;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(upstreamUrl, {
        redirect: 'error',
        headers: { Accept: 'image/webp,image/*;q=0.8' },
        signal: AbortSignal.timeout(12000),
      });
      if (!res.ok) {
        if (res.status === 404 || res.status === 403 || res.status === 410) {
          return null;
        }
        throw new Error(`HTTP ${res.status}`);
      }
      const arrayBuf = await res.arrayBuffer();
      if (arrayBuf.byteLength === 0 || arrayBuf.byteLength > MAX_COVER_UPSTREAM_BYTES) {
        return null;
      }
      return Buffer.from(arrayBuf);
    } catch (err) {
      lastErr = err;
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 400));
      }
    }
  }
  throw lastErr;
}

async function processCover(relPath, stats) {
  const webpRel = toWebpRelPath(relPath);
  const missingWidths = [];

  for (const width of THUMB_WIDTHS) {
    const destPath = path.join(OUT_DIR, String(width), webpRel);
    if (!(await fileHasContent(destPath))) {
      missingWidths.push({ width, destPath });
    }
  }

  if (missingWidths.length === 0) {
    stats.cached++;
    return;
  }

  let rawBuf;
  try {
    rawBuf = await loadCoverBuffer(relPath);
  } catch {
    stats.failed++;
    return;
  }

  if (!rawBuf) {
    stats.skipped++;
    return;
  }

  for (const { width, destPath } of missingWidths) {
    await fs.mkdir(path.dirname(destPath), { recursive: true });
    await sharp(rawBuf, {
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
      .toFile(destPath);
  }

  stats.generated++;
}

async function main() {
  const rawJson = await fs.readFile(DATABASE_PATH, 'utf8');
  const volumes = JSON.parse(rawJson);
  if (!Array.isArray(volumes)) {
    throw new Error('database.json must be an array');
  }

  const uniqueCovers = [];
  const seen = new Set();
  for (const vol of volumes) {
    const relPath = normalizeCoverRelPath(vol?.c);
    if (relPath && !seen.has(relPath)) {
      seen.add(relPath);
      uniqueCovers.push(relPath);
    }
  }

  await fs.mkdir(OUT_DIR, { recursive: true });

  const stats = { cached: 0, generated: 0, skipped: 0, failed: 0 };
  const startedAt = Date.now();
  let cursor = 0;

  const workers = Array.from({ length: Math.min(CONCURRENCY, uniqueCovers.length) }, async () => {
    while (cursor < uniqueCovers.length) {
      const idx = cursor++;
      const relPath = uniqueCovers[idx];
      await processCover(relPath, stats);
      const done = stats.cached + stats.generated + stats.skipped + stats.failed;
      if (done % 250 === 0 || done === uniqueCovers.length) {
        console.log(
          `[thumbs] ${done}/${uniqueCovers.length} (cached: ${stats.cached}, generated: ${stats.generated}, skipped: ${stats.skipped}, failed: ${stats.failed})`
        );
      }
    }
  });

  await Promise.all(workers);

  const elapsedSec = ((Date.now() - startedAt) / 1000).toFixed(1);
  console.log(
    `[thumbs] Done in ${elapsedSec}s -> ${path.relative(ROOT_DIR, OUT_DIR)} (total: ${uniqueCovers.length}, cached: ${stats.cached}, generated: ${stats.generated}, skipped: ${stats.skipped}, failed: ${stats.failed})`
  );
}

await main();
