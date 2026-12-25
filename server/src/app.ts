import crypto from 'node:crypto';
import path from 'node:path';
import { createRequire } from 'node:module';
import express, { type NextFunction, type Request, type Response } from 'express';
import { CATEGORIES, LIMITS, type Config } from './config.js';
import { openDatabase, type Db } from './db.js';
import { ApiError, errorPayload, notFound } from './http.js';
import { attachUser } from './middleware.js';
import { RateLimiter } from './security.js';
import { adminRoutes } from './routes/admin.js';
import { assetRoutes } from './routes/assets.js';
import { authRoutes } from './routes/auth.js';
import { publicRoutes, viewerRoutes } from './routes/public.js';
import { publisherRoutes } from './routes/publisher.js';
import { tourRoutes } from './routes/tours.js';

export const API_VERSION = '0.2.0';

export interface AppInstance {
  app: express.Express;
  db: Db;
  config: Config;
  limiter: RateLimiter;
  close: () => void;
}

let cachedPannellumDir: string | null = null;
function pannellumDir(): string {
  if (cachedPannellumDir) return cachedPannellumDir;
  try {
    const require = createRequire(import.meta.url);
    cachedPannellumDir = path.join(path.dirname(require.resolve('pannellum/package.json')), 'build');
  } catch {
    cachedPannellumDir = path.join(process.cwd(), 'node_modules', 'pannellum', 'build');
  }
  return cachedPannellumDir;
}

export function createApp(config: Config, options: { db?: Db } = {}): AppInstance {
  const db = options.db ?? openDatabase(config.dbFile);
  const limiter = new RateLimiter();
  const ctx = { db, config, limiter };
  const app = express();
  app.disable('x-powered-by');
  if (config.trustProxy) app.set('trust proxy', 1);

  // Request id, baseline security headers and optional access log.
  app.use((req: Request, res: Response, next: NextFunction) => {
    const requestId = String(req.get('x-request-id') || '').slice(0, 80) || crypto.randomUUID();
    res.locals.requestId = requestId;
    res.setHeader('X-Request-Id', requestId);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    if (config.logRequests) {
      const start = process.hrtime.bigint();
      res.on('finish', () => {
        const ms = Number(process.hrtime.bigint() - start) / 1e6;
        console.log(`${req.method} ${req.originalUrl.split('?')[0]} -> ${res.statusCode} ${ms.toFixed(1)}ms`);
      });
    }
    next();
  });

  // CORS for configured browser origins (credentials included).
  app.use((req: Request, res: Response, next: NextFunction) => {
    const origin = req.get('origin');
    if (origin) {
      const sameHost = origin === `${req.protocol}://${req.get('host')}`;
      if (config.corsOrigins.includes(origin) || sameHost) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
        res.setHeader('Access-Control-Allow-Credentials', 'true');
        res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Requested-With');
        res.setHeader('Access-Control-Max-Age', '600');
      }
    }
    if (req.method === 'OPTIONS') { res.status(204).end(); return; }
    next();
  });

  // CSRF guard: browsers always send Origin on cross-site mutations, so reject foreign origins.
  app.use((req: Request, _res: Response, next: NextFunction) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) { next(); return; }
    const origin = req.get('origin');
    if (!origin) { next(); return; }
    const sameHost = origin === `${req.protocol}://${req.get('host')}`;
    if (sameHost || config.corsOrigins.includes(origin)) { next(); return; }
    next(new ApiError(403, 'bad_origin', 'This request came from an origin that is not allowed to change data.'));
  });

  app.use(express.json({ limit: '2mb' }));
  app.use(attachUser(db));

  app.get('/api/health', (_req, res) => {
    let database = 'ok';
    try { db.prepare('SELECT 1').get(); } catch { database = 'error'; }
    res.status(database === 'ok' ? 200 : 503).json({
      ok: database === 'ok', service: 'panocraft-api', version: API_VERSION,
      time: new Date().toISOString(), uptimeSec: Math.round(process.uptime()), database,
      hostedViewer: true, storage: 'sqlite',
    });
  });

  app.get('/api/meta', (_req, res) => {
    res.json({
      name: 'Panocraft API', version: API_VERSION,
      tagline: 'Create. Connect. Explore. Publish.',
      categories: CATEGORIES,
      limits: {
        maxUploadMb: Math.round(config.maxUploadBytes / (1024 * 1024)),
        maxScenesPerTour: LIMITS.maxScenesPerTour,
        maxHotspotsPerScene: LIMITS.maxHotspotsPerScene,
        maxToursPerUser: LIMITS.maxToursPerUser,
        maxPublisherProjects: LIMITS.maxPublisherProjects,
        maxPublisherPhotos: LIMITS.maxPublisherPhotos,
      },
      features: {
        accounts: true, cloudTours: true, hostedViewer: true, embed: true, passwordTours: true,
        exploreGallery: true, publisherSync: true, adminDashboard: true, platformOAuth: false,
      },
    });
  });

  app.use('/api/auth', authRoutes(ctx));
  app.use('/api/assets', assetRoutes(ctx));
  app.use('/api/tours', tourRoutes(ctx));
  app.use('/api/publisher', publisherRoutes(ctx));
  app.use('/api/admin', adminRoutes(ctx));
  app.use('/api', publicRoutes(ctx));
  app.use(viewerRoutes(ctx));

  // API 404 for anything unmatched under /api.
  app.use('/api', (_req, _res, next) => next(notFound('API endpoint not found.')));

  // Pannellum runtime for hosted tour pages.
  app.use('/pannellum', express.static(pannellumDir(), { index: false, maxAge: '30d', immutable: true, fallthrough: true }));

  // Built frontend (Vite base is /Panocraft/).
  if (config.webDir) {
    const indexFile = path.join(config.webDir, 'index.html');
    app.use('/Panocraft', express.static(config.webDir, { index: false, maxAge: '1h' }));
    app.use(express.static(config.webDir, { index: false, maxAge: '1h' }));
    const sendIndex = (_req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(indexFile);
    };
    app.get('/', sendIndex);
    app.get('/Panocraft', sendIndex);
    app.get('/Panocraft/', sendIndex);
  } else {
    app.get('/', (_req, res) => {
      res.json({ name: 'Panocraft API', version: API_VERSION, health: '/api/health', meta: '/api/meta' });
    });
  }

  app.use((req: Request, _res: Response, next: NextFunction) => next(notFound(`No route for ${req.method} ${req.path}.`)));

  // Central error handler: every failure is returned as { error: { code, message, details? }, requestId }.
  app.use((error: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) { next(error); return; }
    let normalized = error;
    const maybe = error as { type?: string; code?: string; status?: number; message?: string };
    if (maybe?.type === 'entity.parse.failed' || (error instanceof SyntaxError && maybe?.status === 400)) {
      normalized = new ApiError(400, 'invalid_json', 'The request body is not valid JSON.');
    } else if (maybe?.type === 'entity.too.large') {
      normalized = new ApiError(413, 'payload_too_large', 'The request body is too large.');
    }
    const { status, body } = errorPayload(normalized);
    body.requestId = res.locals.requestId;
    if (status >= 500) console.error(`[${String(res.locals.requestId)}]`, error);
    res.status(status).json(body);
  });

  return {
    app, db, config, limiter,
    close: () => { try { db.close(); } catch { /* already closed */ } },
  };
}
