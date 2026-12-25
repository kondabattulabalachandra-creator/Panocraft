import fs from 'node:fs';
import { Router, type Response } from 'express';
import multer from 'multer';
import {
  assetFilePath, canReadAsset, deleteAssetIfUnused, getAsset, publicAsset, storeAsset, type AssetRow,
} from '../assets.js';
import type { AppContext } from '../context.js';
import { enforceRate } from '../context.js';
import { ApiError, asyncRoute, badRequest, conflict, notFound } from '../http.js';
import { requireAuth } from '../middleware.js';
import { scenesOf, tourSummary, type TourRow } from '../tours.js';

export function sendAsset(res: Response, ctx: AppContext, asset: AssetRow, cacheControl: string): void {
  const absolute = assetFilePath(ctx.config, asset);
  if (!fs.existsSync(absolute)) throw notFound('The image file is missing from storage.');
  const etag = `"${asset.sha256}"`;
  res.setHeader('ETag', etag);
  res.setHeader('Cache-Control', cacheControl);
  res.setHeader('Content-Type', asset.mime);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (res.req.headers['if-none-match'] === etag) { res.status(304).end(); return; }
  res.sendFile(absolute);
}

export function assetRoutes(ctx: AppContext): Router {
  const { db, config } = ctx;
  const router = Router();
  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: config.maxUploadBytes, files: 1, fields: 6 } });

  router.post('/', requireAuth, (req, res, next) => {
    try { enforceRate(ctx, `upload:${req.user!.id}`, 400, 60 * 60 * 1000, res); }
    catch (error) { next(error); return; }
    upload.single('file')(req, res, (error) => {
      if (error) { next(error); return; }
      try {
        const file = req.file;
        if (!file) throw badRequest('Attach an image file in the "file" field.');
        let originalName = file.originalname || 'image';
        try { originalName = Buffer.from(originalName, 'latin1').toString('utf8'); } catch { /* keep as provided */ }
        const kind = String((req.query.kind as string | undefined) || (req.body && (req.body as Record<string, unknown>).kind) || 'image');
        const asset = storeAsset(db, config, { ownerId: req.user!.id, buffer: file.buffer, filename: originalName, kind });
        res.status(201).json({ asset: publicAsset(asset) });
      } catch (err) { next(err); }
    });
  });

  router.get('/:id', (req, res) => {
    const asset = getAsset(db, String(req.params.id));
    if (!asset || !canReadAsset(asset, req.user)) throw notFound('Image not found.');
    sendAsset(res, ctx, asset, asset.is_public === 1 ? 'public, max-age=31536000, immutable' : 'private, max-age=60');
  });

  router.delete('/:id', requireAuth, asyncRoute((req, res) => {
    const asset = getAsset(db, String(req.params.id));
    if (!asset) throw notFound('Image not found.');
    if (asset.owner_id !== req.user!.id) throw new ApiError(403, 'forbidden', 'You can only delete images you uploaded.');
    const tours = db.prepare('SELECT * FROM tours WHERE owner_id = ?').all(req.user!.id) as unknown as TourRow[];
    for (const tour of tours) {
      const used = tour.cover_asset_id === asset.id || scenesOf(tour).some((scene) => scene.assetId === asset.id);
      if (used) throw conflict('This image is used by one of your tours and cannot be deleted.', { code: 'asset_in_use', tour: tourSummary(tour) });
    }
    const publisherUsing = db.prepare(`SELECT id FROM publisher_projects WHERE owner_id = ? AND data LIKE ? LIMIT 1`).get(req.user!.id, `%"assetId":"${asset.id}"%`) as { id: string } | undefined;
    if (publisherUsing) throw conflict('This image is referenced by a saved publisher project and cannot be deleted.', { code: 'asset_in_use', publisherProjectId: publisherUsing.id });
    deleteAssetIfUnused(db, config, asset);
    res.status(204).end();
  }));

  return router;
}
