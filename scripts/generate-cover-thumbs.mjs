import crypto from 'node:crypto';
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
const HASHES_MANIFEST_PATH = path.join(OUT_DIR, '.hashes.json');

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

function hashBuffer(buf) {
  return crypto.createHash('sha1').update(buf).digest('hex').slice(0, 16);
}

async function fileHasContent(filePath) {
  try {
    const st = await fs.stat(filePath);
    return st.isFile() && st.size > 0;
  } catch {
    return false;
  }
}

async function readHashesManifest() {
  try {
    const raw = await fs.readFile(HASHES_MANIFEST_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed;
    }
  } catch {
    // Manifest does not exist yet
  }
  return {};
}

async function readLocalCoverBuffer(relPath) {
  const localFile = path.resolve(PUBLIC_DIR, relPath);
  if (!localFile.startsWith(PUBLIC_DIR + path.sep)) return null;
  try {
    const buf = await fs.readFile(localFile);
    if (buf.byteLength > 0) return buf;
  } catch {
    // Not stored locally
  }
  return null;
}

async function fetchRemoteCoverBuffer(relPath) {
  if (LOCAL_ONLY) return null;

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

async function writeThumbnails(rawBuf, targets) {
  for (const { width, destPath } of targets) {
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
}

async function processCover(relPath, stats, hashes) {
  const webpRel = toWebpRelPath(relPath);
  const allTargets = THUMB_WIDTHS.map((width) => ({
    width,
    destPath: path.join(OUT_DIR, String(width), webpRel),
  }));

  const missingTargets = [];
  for (const target of allTargets) {
    if (!(await fileHasContent(target.destPath))) {
      missingTargets.push(target);
    }
  }

  // Prefer local file in public/covers/... and verify its content hash against manifest
  const localBuf = await readLocalCoverBuffer(relPath);
  if (localBuf) {
    const currentHash = hashBuffer(localBuf);
    const prevHash = hashes[relPath];
    const sourceChanged = prevHash !== currentHash;

    if (!sourceChanged && missingTargets.length === 0) {
      stats.cached++;
      return;
    }

    const targetsToBuild = sourceChanged ? allTargets : missingTargets;
    await writeThumbnails(localBuf, targetsToBuild);
    hashes[relPath] = currentHash;
    stats.manifestDirty = true;
    stats.generated++;
    return;
  }

  if (missingTargets.length === 0) {
    stats.cached++;
    return;
  }

  let rawBuf;
  try {
    rawBuf = await fetchRemoteCoverBuffer(relPath);
  } catch {
    stats.failed++;
    return;
  }

  if (!rawBuf) {
    stats.skipped++;
    return;
  }

  await writeThumbnails(rawBuf, missingTargets);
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
  const hashes = await readHashesManifest();

  const stats = { cached: 0, generated: 0, skipped: 0, failed: 0, manifestDirty: false };
  const startedAt = Date.now();
  let cursor = 0;

  const workers = Array.from({ length: Math.min(CONCURRENCY, uniqueCovers.length) }, async () => {
    while (cursor < uniqueCovers.length) {
      const idx = cursor++;
      const relPath = uniqueCovers[idx];
      await processCover(relPath, stats, hashes);
      const done = stats.cached + stats.generated + stats.skipped + stats.failed;
      if (done % 250 === 0 || done === uniqueCovers.length) {
        console.log(
          `[thumbs] ${done}/${uniqueCovers.length} (cached: ${stats.cached}, generated: ${stats.generated}, skipped: ${stats.skipped}, failed: ${stats.failed})`
        );
      }
    }
  });

  await Promise.all(workers);

  if (stats.manifestDirty) {
    await fs.writeFile(HASHES_MANIFEST_PATH, JSON.stringify(hashes) + '\n', 'utf8');
  }

  const elapsedSec = ((Date.now() - startedAt) / 1000).toFixed(1);
  console.log(
    `[thumbs] Done in ${elapsedSec}s -> ${path.relative(ROOT_DIR, OUT_DIR)} (total: ${uniqueCovers.length}, cached: ${stats.cached}, generated: ${stats.generated}, skipped: ${stats.skipped}, failed: ${stats.failed})`
  );
}

await main();
