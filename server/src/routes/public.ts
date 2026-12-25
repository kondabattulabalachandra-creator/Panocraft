import { Router, type Request } from 'express';
import { z } from 'zod';
import { getAsset } from '../assets.js';
import type { AppContext } from '../context.js';
import { baseUrl, enforceRate } from '../context.js';
import { ApiError, asyncRoute, notFound, parseWith, parseCookies, requestClientIp } from '../http.js';
import { signValue, verifySignedValue } from '../security.js';
import {
  exploreCategories, exploreTours, getTourBySlug, recordTourView, scenesOf, settingsOf, startSceneIdOf, verifyTourPassword,
  type TourRow,
} from '../tours.js';
import { renderMessagePage, renderViewerPage } from '../viewer.js';
import { sendAsset } from './assets.js';

export const TOUR_UNLOCK_TTL_MS = 12 * 60 * 60 * 1000;

function unlockCookieName(tourId: string): string {
  return `pc_tour_${tourId}`;
}

function unlockPayload(row: TourRow): string {
  return `${row.id}:${row.password_updated_at}`;
}

export function hasTourUnlock(req: Request, row: TourRow, secret: string): boolean {
  const raw = parseCookies(req.headers.cookie)[unlockCookieName(row.id)];
  if (!raw || !row.password_hash) return false;
  const payload = verifySignedValue(raw, secret);
  return payload !== null && payload === unlockPayload(row);
}

/** A tour is publicly reachable when published with public or unlisted visibility. */
function publiclyReachable(row: TourRow | undefined): row is TourRow {
  return !!row && row.status === 'published' && (row.visibility === 'public' || row.visibility === 'unlisted');
}

function isLocked(req: Request, row: TourRow, ctx: AppContext): boolean {
  return Boolean(row.password_hash) && !hasTourUnlock(req, row, ctx.config.secret);
}

function ownerName(ctx: AppContext, ownerId: string): string {
  const row = ctx.db.prepare('SELECT name FROM users WHERE id = ?').get(ownerId) as { name: string } | undefined;
  return row?.name || 'Panocraft creator';
}

export function publicRoutes(ctx: AppContext): Router {
  const { db, config } = ctx;
  const router = Router();

  router.get('/explore/tours', asyncRoute((req, res) => {
    const sortRaw = String(req.query.sort || 'trending');
    const sort = sortRaw === 'newest' || sortRaw === 'featured' ? sortRaw : 'trending';
    res.json(exploreTours(db, {
      category: typeof req.query.category === 'string' ? req.query.category : undefined,
      q: typeof req.query.q === 'string' ? req.query.q : undefined,
      sort, page: Number(req.query.page) || 1, limit: Number(req.query.limit) || 12,
    }, baseUrl(req, config)));
  }));

  router.get('/explore/categories', asyncRoute((_req, res) => {
    res.json({ categories: exploreCategories(db) });
  }));

  router.get('/public/tours/:slug/config', asyncRoute((req, res) => {
    const row = getTourBySlug(db, String(req.params.slug));
    if (!publiclyReachable(row)) throw notFound('This tour is not published.');
    res.setHeader('Cache-Control', 'no-store');
    if (isLocked(req, row, ctx)) {
      res.json({ locked: true, slug: row.slug, title: row.title, hasPassword: true });
      return;
    }
    res.json({
      locked: false, slug: row.slug, title: row.title, description: row.description, category: row.category,
      tags: JSON.parse(row.tags || '[]'), ownerName: ownerName(ctx, row.owner_id),
      scenes: scenesOf(row).map((scene) => ({
        id: scene.id, name: scene.name, heading: scene.heading,
        imageUrl: `/api/public/tours/${encodeURIComponent(row.slug)}/scenes/${encodeURIComponent(scene.id)}/image?v=${row.updated_at}`,
        hotspots: scene.hotspots,
      })),
      startSceneId: startSceneIdOf(row), settings: settingsOf(row),
    });
  }));

  router.get('/public/tours/:slug/scenes/:sceneId/image', asyncRoute((req, res) => {
    const row = getTourBySlug(db, String(req.params.slug));
    if (!publiclyReachable(row)) throw notFound('This tour is not published.');
    if (isLocked(req, row, ctx)) throw new ApiError(403, 'password_required', 'This tour is password protected.');
    const scene = scenesOf(row).find((item) => item.id === String(req.params.sceneId));
    if (!scene) throw notFound('Scene not found.');
    const asset = getAsset(db, scene.assetId);
    if (!asset) throw notFound('Scene image not found.');
    sendAsset(res, ctx, asset, 'private, max-age=3600');
  }));

  router.get('/public/tours/:slug/cover', asyncRoute((req, res) => {
    const row = getTourBySlug(db, String(req.params.slug));
    if (!publiclyReachable(row)) throw notFound('This tour is not published.');
    if (isLocked(req, row, ctx)) throw new ApiError(403, 'password_required', 'This tour is password protected.');
    const scenes = scenesOf(row);
    const asset = getAsset(db, row.cover_asset_id || scenes[0]?.assetId || '');
    if (!asset) throw notFound('Cover image not found.');
    sendAsset(res, ctx, asset, 'public, max-age=3600');
  }));

  router.post('/public/tours/:slug/unlock', asyncRoute((req, res) => {
    const row = getTourBySlug(db, String(req.params.slug));
    if (!publiclyReachable(row)) throw notFound('This tour is not published.');
    enforceRate(ctx, `unlock:${requestClientIp(req)}:${row.id}`, 10, 10 * 60 * 1000, res);
    const input = parseWith(z.object({ password: z.string().min(1).max(128) }), req.body);
    if (!row.password_hash) { res.json({ ok: true }); return; }
    if (!verifyTourPassword(row, input.password)) throw new ApiError(401, 'invalid_password', 'That password is not correct.');
    res.cookie(unlockCookieName(row.id), signValue(unlockPayload(row), config.secret), {
      httpOnly: true, sameSite: config.cookieSameSite, secure: config.cookieSecure, path: '/', maxAge: TOUR_UNLOCK_TTL_MS,
    });
    res.json({ ok: true });
  }));

  return router;
}

/** Server-rendered hosted viewer and embed pages: /t/:slug and /embed/:slug. */
export function viewerRoutes(ctx: AppContext): Router {
  const { db, config } = ctx;
  const router = Router();

  const handler = (embed: boolean) => asyncRoute((req, res) => {
    const row = getTourBySlug(db, String(req.params.slug));
    if (!publiclyReachable(row)) {
      res.status(404).setHeader('Cache-Control', 'no-store');
      res.type('html').send(renderMessagePage(
        'Tour not available',
        'This tour is private, unpublished, or the link is no longer valid. Check with the creator for a current link.',
        '/',
        'Go to Panocraft',
      ));
      return;
    }
    const referrer = String(req.get('referer') || req.query.ref || '').slice(0, 300);
    recordTourView(db, row.id, referrer, embed);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Security-Policy', embed ? 'frame-ancestors *' : "frame-ancestors 'self'");
    res.type('html').send(renderViewerPage({
      slug: row.slug, title: row.title, description: row.description,
      ownerName: ownerName(ctx, row.owner_id), embed,
    }));
  });

  router.get('/t/:slug', handler(false));
  router.get('/embed/:slug', handler(true));
  return router;
}
