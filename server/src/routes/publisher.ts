import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { getAsset, publicAsset, type PublicAsset } from '../assets.js';
import { LIMITS } from '../config.js';
import type { AppContext } from '../context.js';
import { ApiError, asyncRoute, conflict, notFound, parseWith, payloadTooLarge, unprocessable } from '../http.js';
import { requireAuth } from '../middleware.js';
import { nowMs } from '../db.js';

const photoSchema = z.object({
  id: z.string().min(1).max(100),
  assetId: z.string().min(1).max(64).optional(),
}).passthrough();

const dataSchema = z.object({
  photos: z.array(photoSchema).max(LIMITS.maxPublisherPhotos),
}).passthrough();

const saveSchema = z.object({
  clientId: z.string().min(8).max(100),
  name: z.string().trim().min(1).max(120),
  baseRevision: z.number().int().min(0).optional(),
  force: z.boolean().optional(),
  data: dataSchema,
});

interface PublisherRow {
  id: string;
  owner_id: string;
  client_id: string;
  name: string;
  revision: number;
  data: string;
  photo_count: number;
  published_count: number;
  created_at: number;
  updated_at: number;
}

type PublisherData = z.infer<typeof dataSchema>;

function parseData(raw: string): PublisherData {
  try {
    const parsed = JSON.parse(raw);
    if (parsed && Array.isArray(parsed.photos)) return parsed as PublisherData;
  } catch { /* fall through */ }
  return { photos: [] };
}

function getRow(db: AppContext['db'], id: string): PublisherRow | undefined {
  return db.prepare('SELECT * FROM publisher_projects WHERE id = ?').get(id) as PublisherRow | undefined;
}

/** Resolve asset metadata for every photo that references an uploaded original. */
function assetsForData(ctx: AppContext, ownerId: string, data: PublisherData): Record<string, PublicAsset> {
  const out: Record<string, PublicAsset> = {};
  for (const photo of data.photos) {
    if (!photo.assetId) continue;
    const asset = getAsset(ctx.db, photo.assetId);
    if (!asset || asset.owner_id !== ownerId) {
      throw unprocessable('A photo in this publisher project references an image that is not in your library. Re-import the photo and sync again.', { code: 'invalid_asset', photoId: photo.id, assetId: photo.assetId });
    }
    out[asset.id] = publicAsset(asset);
  }
  return out;
}

function serialize(ctx: AppContext, row: PublisherRow) {
  const data = parseData(row.data);
  return {
    id: row.id, clientId: row.client_id, name: row.name, revision: row.revision, data,
    photoCount: row.photo_count, publishedCount: row.published_count,
    createdAt: row.created_at, updatedAt: row.updated_at,
    assets: assetsForData(ctx, row.owner_id, data),
  };
}

function summary(row: PublisherRow) {
  return {
    id: row.id, clientId: row.client_id, name: row.name, revision: row.revision,
    photoCount: row.photo_count, publishedCount: row.published_count,
    createdAt: row.created_at, updatedAt: row.updated_at,
  };
}

function countsOf(data: PublisherData): { photoCount: number; publishedCount: number } {
  const publishedCount = data.photos.filter((photo) => Boolean(photo.googlePhotoId) || photo.publishStatus === 'published' || photo.googleStatus === 'PUBLISHED').length;
  return { photoCount: data.photos.length, publishedCount };
}

export function publisherRoutes(ctx: AppContext): Router {
  const { db } = ctx;
  const router = Router();
  router.use(requireAuth);

  router.get('/projects', asyncRoute((req, res) => {
    const rows = db.prepare('SELECT id, client_id, name, revision, photo_count, published_count, created_at, updated_at FROM publisher_projects WHERE owner_id = ? ORDER BY updated_at DESC').all(req.user!.id) as unknown as PublisherRow[];
    res.json({ projects: rows.map(summary), limits: { maxProjects: LIMITS.maxPublisherProjects, maxPhotos: LIMITS.maxPublisherPhotos } });
  }));

  router.get('/projects/:id', asyncRoute((req, res) => {
    const row = getRow(db, String(req.params.id));
    if (!row || row.owner_id !== req.user!.id) throw notFound('Publisher project not found.');
    res.json({ project: serialize(ctx, row) });
  }));

  router.post('/projects', asyncRoute((req, res) => {
    const input = parseWith(saveSchema, req.body, 'The publisher project payload is invalid.');
    if (Buffer.byteLength(JSON.stringify(input.data), 'utf8') > 2_000_000) throw payloadTooLarge('This publisher project is too large to sync (2 MB metadata limit).');
    assetsForData(ctx, req.user!.id, input.data);
    const { photoCount, publishedCount } = countsOf(input.data);
    const dataJson = JSON.stringify(input.data);
    const now = nowMs();
    const existing = db.prepare('SELECT * FROM publisher_projects WHERE owner_id = ? AND client_id = ?').get(req.user!.id, input.clientId) as PublisherRow | undefined;

    if (existing) {
      if (!input.force) {
        if (input.baseRevision === undefined) {
          throw conflict('Send baseRevision to update this publisher project.', { code: 'base_revision_required', current: serialize(ctx, existing) });
        }
        if (input.baseRevision !== existing.revision) {
          throw conflict('This publisher project was changed on another device. Review the latest version and try again.', { code: 'revision_conflict', current: serialize(ctx, existing) });
        }
      }
      const nextRevision = existing.revision + 1;
      const result = db.prepare(`UPDATE publisher_projects SET name = ?, revision = ?, data = ?, photo_count = ?, published_count = ?, updated_at = ? WHERE id = ? AND revision = ?`)
        .run(input.name, nextRevision, dataJson, photoCount, publishedCount, now, existing.id, existing.revision);
      if (Number(result.changes) !== 1) {
        const fresh = getRow(db, existing.id);
        throw conflict('This publisher project changed while saving. Reload and try again.', { code: 'revision_conflict', current: fresh ? serialize(ctx, fresh) : null });
      }
      res.json({ project: serialize(ctx, getRow(db, existing.id)!) });
      return;
    }

    if (input.baseRevision !== undefined && input.baseRevision > 0) {
      throw conflict('This publisher project was deleted on the server. Save it again with baseRevision 0 to restore it.', { code: 'revision_conflict', current: null });
    }
    const count = db.prepare('SELECT COUNT(*) AS count FROM publisher_projects WHERE owner_id = ?').get(req.user!.id) as { count: number };
    if (Number(count.count) >= LIMITS.maxPublisherProjects) throw new ApiError(409, 'publisher_project_limit', `You have reached the limit of ${LIMITS.maxPublisherProjects} cloud publisher projects.`);
    const id = crypto.randomUUID();
    db.prepare('INSERT INTO publisher_projects (id, owner_id, client_id, name, revision, data, photo_count, published_count, created_at, updated_at) VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?, ?)')
      .run(id, req.user!.id, input.clientId, input.name, dataJson, photoCount, publishedCount, now, now);
    res.status(201).json({ project: serialize(ctx, getRow(db, id)!) });
  }));

  router.delete('/projects/:id', asyncRoute((req, res) => {
    const row = getRow(db, String(req.params.id));
    if (!row || row.owner_id !== req.user!.id) throw notFound('Publisher project not found.');
    db.prepare('DELETE FROM publisher_projects WHERE id = ?').run(row.id);
    res.status(204).end();
  }));

  return router;
}
