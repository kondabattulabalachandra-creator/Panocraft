import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { imageSize } from 'image-size';
import type { Config } from './config.js';
import { LIMITS } from './config.js';
import type { Db } from './db.js';
import { nowMs } from './db.js';
import { ApiError, notFound, payloadTooLarge, unprocessable } from './http.js';
import { sha256Hex } from './security.js';

export const ASSET_KINDS = ['panorama', 'publisher', 'image'] as const;
export type AssetKind = (typeof ASSET_KINDS)[number];

export interface AssetRow {
  id: string;
  owner_id: string | null;
  kind: string;
  filename: string;
  mime: string;
  ext: string;
  bytes: number;
  width: number;
  height: number;
  sha256: string;
  storage_path: string;
  is_public: number;
  created_at: number;
}

export interface PublicAsset {
  id: string;
  kind: string;
  filename: string;
  mime: string;
  bytes: number;
  width: number;
  height: number;
  sha256: string;
  url: string;
  createdAt: number;
}

export function publicAsset(row: AssetRow): PublicAsset {
  return {
    id: row.id, kind: row.kind, filename: row.filename, mime: row.mime, bytes: row.bytes,
    width: row.width, height: row.height, sha256: row.sha256, url: `/api/assets/${row.id}`, createdAt: row.created_at,
  };
}

export function sniffImage(buffer: Buffer): { mime: string; ext: string } | null {
  if (buffer.length < 16) return null;
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return { mime: 'image/jpeg', ext: 'jpg' };
  if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47 && buffer[4] === 0x0d && buffer[5] === 0x0a && buffer[6] === 0x1a && buffer[7] === 0x0a) return { mime: 'image/png', ext: 'png' };
  if (buffer.subarray(0, 4).toString('latin1') === 'RIFF' && buffer.subarray(8, 12).toString('latin1') === 'WEBP') return { mime: 'image/webp', ext: 'webp' };
  return null;
}

export function getAsset(db: Db, id: string): AssetRow | undefined {
  return db.prepare('SELECT * FROM assets WHERE id = ?').get(id) as AssetRow | undefined;
}

export function assetFilePath(config: Config, asset: AssetRow): string {
  return path.join(config.uploadsDir, asset.storage_path);
}

function validateDimensions(kind: AssetKind, width: number, height: number): void {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width < 1 || height < 1) throw unprocessable('The image has invalid dimensions.', { code: 'invalid_image' });
  if (width > LIMITS.maxAssetWidth || height > LIMITS.maxAssetHeight) throw unprocessable('The image dimensions exceed the supported limit.', { code: 'image_too_large' });
  const ratio = width / height;
  if (kind === 'panorama') {
    if (width < 1024) throw unprocessable('Panoramas must be at least 1024 pixels wide (for example 4096 × 2048).', { code: 'panorama_too_small' });
    if (ratio < 1.9 || ratio > 2.1) throw unprocessable('Panoramas must be equirectangular images with a 2:1 aspect ratio (for example 4096 × 2048).', { code: 'not_equirectangular' });
  } else if (kind === 'publisher') {
    if (width < 512) throw unprocessable('Photos must be at least 512 pixels wide.', { code: 'photo_too_small' });
    if (ratio < 1.8 || ratio > 2.2) throw unprocessable('Street View photos must be full 360° equirectangular images with a 2:1 aspect ratio.', { code: 'not_equirectangular' });
  }
}

export interface StoreAssetInput {
  ownerId: string | null;
  buffer: Buffer;
  filename?: string;
  kind?: string;
  /** Client-computed SHA-256 of the exact buffer. Used only to short-circuit deduplication. */
  declaredSha256?: string;
}

/**
 * Validate, deduplicate (by content hash per owner + kind) and store an uploaded image.
 * The file is written atomically under uploads/blobs/<sha256>.<ext>; identical content is stored once.
 */
export function storeAsset(db: Db, config: Config, input: StoreAssetInput): AssetRow {
  const kind = (input.kind || 'image') as AssetKind;
  if (!ASSET_KINDS.includes(kind)) throw unprocessable('Unknown asset kind.');
  const buffer = input.buffer;
  if (!buffer || buffer.length === 0) throw new ApiError(400, 'empty_upload', 'The uploaded file is empty.');
  if (buffer.length > config.maxUploadBytes) throw payloadTooLarge(`Files must be ${Math.round(config.maxUploadBytes / (1024 * 1024))} MB or smaller.`);

  const sniffed = sniffImage(buffer);
  if (!sniffed) throw unprocessable('Only JPG, PNG and WebP images are supported.', { code: 'unsupported_image' });

  let width = 0; let height = 0;
  try {
    const size = imageSize(buffer) as { width?: number; height?: number; type?: string };
    width = Number(size.width || 0); height = Number(size.height || 0);
  } catch {
    throw unprocessable('The image file could not be read.', { code: 'invalid_image' });
  }
  validateDimensions(kind, width, height);

  const sha256 = sha256Hex(buffer);
  if (input.ownerId) {
    const existing = db.prepare('SELECT * FROM assets WHERE owner_id = ? AND sha256 = ? AND kind = ? ORDER BY created_at LIMIT 1')
      .get(input.ownerId, sha256, kind) as AssetRow | undefined;
    if (existing) return existing;
  }

  const storagePath = path.posix.join('blobs', `${sha256}.${sniffed.ext}`);
  const absolute = path.join(config.uploadsDir, storagePath);
  if (!fs.existsSync(absolute)) {
    fs.mkdirSync(path.dirname(absolute), { recursive: true });
    const temp = `${absolute}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
    fs.writeFileSync(temp, buffer);
    fs.renameSync(temp, absolute);
  }

  const filename = String(input.filename || 'image').replace(/[\u0000-\u001f\u007f]/g, '').replace(/[\\/]/g, '_').slice(0, 160) || 'image';
  const id = crypto.randomUUID();
  db.prepare('INSERT INTO assets (id, owner_id, kind, filename, mime, ext, bytes, width, height, sha256, storage_path, is_public, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)')
    .run(id, input.ownerId, kind, filename, sniffed.mime, sniffed.ext, buffer.length, width, height, sha256, storagePath, nowMs());
  return getAsset(db, id)!;
}

export function canReadAsset(asset: AssetRow, user: { id: string; role: string } | undefined): boolean {
  if (asset.is_public === 1) return true;
  if (!user) return false;
  return user.id === asset.owner_id || user.role === 'admin';
}

/**
 * Recompute the public flag for every asset from published, non-password tours.
 * Password-protected tours never expose direct asset URLs; their scenes are only served
 * through the unlock-checked public tour endpoint.
 */
export function recomputeAssetVisibility(db: Db): void {
  const rows = db.prepare(`SELECT scenes, cover_asset_id FROM tours WHERE status = 'published' AND visibility IN ('public', 'unlisted') AND password_hash IS NULL`).all() as { scenes: string; cover_asset_id: string | null }[];
  const publicIds = new Set<string>();
  for (const row of rows) {
    if (row.cover_asset_id) publicIds.add(row.cover_asset_id);
    try {
      const scenes = JSON.parse(row.scenes) as { assetId?: string }[];
      for (const scene of scenes) if (scene?.assetId) publicIds.add(scene.assetId);
    } catch { /* ignore corrupt scene json */ }
  }
  const current = db.prepare('SELECT id, is_public FROM assets').all() as { id: string; is_public: number }[];
  const update = db.prepare('UPDATE assets SET is_public = ? WHERE id = ?');
  for (const asset of current) {
    const shouldBePublic = publicIds.has(asset.id) ? 1 : 0;
    if (asset.is_public !== shouldBePublic) update.run(shouldBePublic, asset.id);
  }
}

export function deleteAssetIfUnused(db: Db, config: Config, asset: AssetRow): void {
  db.prepare('DELETE FROM assets WHERE id = ?').run(asset.id);
  const remaining = db.prepare('SELECT COUNT(*) AS count FROM assets WHERE storage_path = ?').get(asset.storage_path) as { count: number };
  if (Number(remaining.count) === 0) {
    try { fs.rmSync(assetFilePath(config, asset), { force: true }); } catch { /* best effort cleanup */ }
  }
}

export function assertAssetOwned(db: Db, assetId: string, ownerId: string): AssetRow {
  const asset = getAsset(db, assetId);
  if (!asset) throw notFound('One of the referenced images no longer exists.');
  if (asset.owner_id !== ownerId) throw new ApiError(403, 'asset_not_owned', 'You can only use images that belong to your account.');
  return asset;
}
