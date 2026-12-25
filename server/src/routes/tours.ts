import { Router } from 'express';
import { z } from 'zod';
import type { AppContext } from '../context.js';
import { baseUrl } from '../context.js';
import { ApiError, asyncRoute, notFound, parseWith } from '../http.js';
import { requireAuth } from '../middleware.js';
import {
  createTour, deleteTour, duplicateTour, getTourById, listOwnTours, publishTour, setTourPassword, setTourSlug,
  tourDetail, tourStats, unpublishTour, updateTour, type TourRow,
} from '../tours.js';

function ownedTourOr404(db: AppContext['db'], id: string, userId: string): TourRow {
  const row = getTourById(db, id);
  if (!row || row.owner_id !== userId) throw notFound('Tour not found.');
  return row;
}

export function tourRoutes(ctx: AppContext): Router {
  const { db, config } = ctx;
  const router = Router();
  router.use(requireAuth);

  router.get('/', asyncRoute((req, res) => {
    res.json({ tours: listOwnTours(db, req.user!.id, baseUrl(req, config)) });
  }));

  router.post('/', asyncRoute((req, res) => {
    const tour = createTour(db, config, req.user!.id, req.body, baseUrl(req, config));
    res.status(201).json({ tour });
  }));

  router.get('/:id', asyncRoute((req, res) => {
    const row = getTourById(db, String(req.params.id));
    if (!row || (row.owner_id !== req.user!.id && req.user!.role !== 'admin')) throw notFound('Tour not found.');
    res.json({ tour: tourDetail(row, baseUrl(req, config)) });
  }));

  router.put('/:id', asyncRoute((req, res) => {
    const tour = updateTour(db, config, req.user!.id, String(req.params.id), req.body, baseUrl(req, config));
    res.json({ tour });
  }));

  router.delete('/:id', asyncRoute((req, res) => {
    deleteTour(db, config, req.user!.id, String(req.params.id));
    res.status(204).end();
  }));

  router.post('/:id/publish', asyncRoute((req, res) => {
    const tour = publishTour(db, config, req.user!.id, String(req.params.id), baseUrl(req, config));
    res.json({ tour });
  }));

  router.post('/:id/unpublish', asyncRoute((req, res) => {
    const tour = unpublishTour(db, config, req.user!.id, String(req.params.id), baseUrl(req, config));
    res.json({ tour });
  }));

  router.post('/:id/password', asyncRoute((req, res) => {
    const input = parseWith(z.object({ password: z.string().max(128).nullable() }), req.body);
    const tour = setTourPassword(db, config, req.user!.id, String(req.params.id), input.password, baseUrl(req, config));
    res.json({ tour });
  }));

  router.patch('/:id/slug', asyncRoute((req, res) => {
    const input = parseWith(z.object({ slug: z.string().min(1).max(80) }), req.body);
    const tour = setTourSlug(db, req.user!.id, String(req.params.id), input.slug, baseUrl(req, config));
    res.json({ tour });
  }));

  router.post('/:id/duplicate', asyncRoute((req, res) => {
    const tour = duplicateTour(db, config, req.user!.id, String(req.params.id), baseUrl(req, config));
    res.status(201).json({ tour });
  }));

  router.get('/:id/stats', asyncRoute((req, res) => {
    const row = ownedTourOr404(db, String(req.params.id), req.user!.id);
    res.json({ stats: tourStats(db, row) });
  }));

  return router;
}

export { ApiError };
