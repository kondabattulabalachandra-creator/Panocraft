import { Router } from 'express';
import { z } from 'zod';
import { recomputeAssetVisibility } from '../assets.js';
import type { AppContext } from '../context.js';
import { baseUrl } from '../context.js';
import { asyncRoute, notFound, parseWith } from '../http.js';
import { requireAdmin, requireAuth } from '../middleware.js';
import { getTourById, scenesOf, tourSummary, type TourRow } from '../tours.js';
import { nowMs } from '../db.js';

export function adminRoutes(ctx: AppContext): Router {
  const { db, config } = ctx;
  const router = Router();
  router.use(requireAuth, requireAdmin);

  router.get('/overview', asyncRoute((req, res) => {
    const count = (sql: string, ...params: (string | number)[]) => Number((db.prepare(sql).get(...params) as { value: number }).value || 0);
    const recentUsers = db.prepare('SELECT id, email, name, role, created_at AS createdAt FROM users ORDER BY created_at DESC LIMIT 6').all() as { id: string; email: string; name: string; role: string; createdAt: number }[];
    const recentRows = db.prepare('SELECT t.*, u.name AS owner_name, u.email AS owner_email FROM tours t JOIN users u ON u.id = t.owner_id ORDER BY t.created_at DESC LIMIT 6').all() as unknown as (TourRow & { owner_name: string; owner_email: string })[];
    const base = baseUrl(req, config);
    res.json({
      overview: {
        users: count('SELECT COUNT(*) AS value FROM users'),
        admins: count(`SELECT COUNT(*) AS value FROM users WHERE role = 'admin'`),
        tours: count('SELECT COUNT(*) AS value FROM tours'),
        publishedTours: count(`SELECT COUNT(*) AS value FROM tours WHERE status = 'published'`),
        publicTours: count(`SELECT COUNT(*) AS value FROM tours WHERE status = 'published' AND visibility = 'public' AND password_hash IS NULL`),
        assets: count('SELECT COUNT(*) AS value FROM assets'),
        assetBytes: count('SELECT COALESCE(SUM(bytes), 0) AS value FROM assets'),
        publisherProjects: count('SELECT COUNT(*) AS value FROM publisher_projects'),
        totalViews: count('SELECT COALESCE(SUM(view_count), 0) AS value FROM tours'),
        viewsLast30Days: count('SELECT COUNT(*) AS value FROM tour_views WHERE created_at >= ?', Date.now() - 30 * 24 * 60 * 60 * 1000),
        storageDir: config.dataDir,
      },
      recentUsers,
      recentTours: recentRows.map((row) => ({ ...tourSummary(row, base), owner: { id: row.owner_id, name: row.owner_name, email: row.owner_email }, createdAt: row.created_at })),
    });
  }));

  router.get('/tours', asyncRoute((req, res) => {
    const q = String(req.query.q || '').trim().slice(0, 80);
    const status = String(req.query.status || '');
    const where: string[] = []; const params: (string | number)[] = [];
    if (q) { where.push(`(t.title LIKE ? ESCAPE '\\' OR t.slug LIKE ? ESCAPE '\\' OR u.email LIKE ? ESCAPE '\\' OR u.name LIKE ? ESCAPE '\\')`); const like = `%${q.replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`; params.push(like, like, like, like); }
    if (status === 'draft' || status === 'published') { where.push('t.status = ?'); params.push(status); }
    const rows = db.prepare(`SELECT t.*, u.name AS owner_name, u.email AS owner_email FROM tours t JOIN users u ON u.id = t.owner_id ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY t.updated_at DESC LIMIT 200`).all(...params) as unknown as (TourRow & { owner_name: string; owner_email: string })[];
    const base = baseUrl(req, config);
    res.json({ tours: rows.map((row) => ({ ...tourSummary(row, base), owner: { id: row.owner_id, name: row.owner_name, email: row.owner_email }, createdAt: row.created_at, updatedAt: row.updated_at })) });
  }));

  router.patch('/tours/:id', asyncRoute((req, res) => {
    const input = parseWith(z.object({ featured: z.boolean() }), req.body);
    const row = getTourById(db, String(req.params.id));
    if (!row) throw notFound('Tour not found.');
    db.prepare('UPDATE tours SET featured = ?, updated_at = ? WHERE id = ?').run(input.featured ? 1 : 0, nowMs(), row.id);
    res.json({ tour: tourSummary(getTourById(db, row.id)!, baseUrl(req, config)) });
  }));

  router.delete('/tours/:id', asyncRoute((req, res) => {
    const row = getTourById(db, String(req.params.id));
    if (!row) throw notFound('Tour not found.');
    db.prepare('DELETE FROM tours WHERE id = ?').run(row.id);
    recomputeAssetVisibility(db);
    res.status(204).end();
  }));

  return router;
}

// Referenced for clarity in future admin detail views.
export { scenesOf };
