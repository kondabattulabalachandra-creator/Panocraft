import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

export const SERVER_ROOT = path.resolve(here, '..');
export const REPO_ROOT = path.resolve(SERVER_ROOT, '..');

export const CATEGORIES = [
  { id: 'real-estate', label: 'Real Estate' },
  { id: 'hospitality', label: 'Hospitality & Travel' },
  { id: 'education', label: 'Education' },
  { id: 'retail', label: 'Retail' },
  { id: 'exhibitions', label: 'Exhibitions & Showrooms' },
  { id: 'industrial', label: 'Industrial' },
  { id: 'office', label: 'Office & Workplace' },
  { id: 'other', label: 'Other' },
] as const;

export type CategoryId = (typeof CATEGORIES)[number]['id'];
export const CATEGORY_IDS = CATEGORIES.map((c) => c.id) as [CategoryId, ...CategoryId[]];

export const LIMITS = {
  maxUploadMb: 64,
  maxToursPerUser: 100,
  maxScenesPerTour: 60,
  maxHotspotsPerScene: 80,
  maxPublisherProjects: 25,
  maxPublisherPhotos: 500,
  maxAssetWidth: 16384,
  maxAssetHeight: 16384,
} as const;

export interface Config {
  port: number;
  host: string;
  dataDir: string;
  uploadsDir: string;
  dbFile: string;
  secret: string;
  /** Public origin used when building absolute share links. Empty string means "derive from request". */
  publicUrl: string;
  corsOrigins: string[];
  cookieSecure: boolean;
  /** SameSite attribute for session and tour-unlock cookies. `none` requires COOKIE_SECURE=true. */
  cookieSameSite: 'lax' | 'none';
  maxUploadBytes: number;
  adminEmails: string[];
  webDir: string | null;
  trustProxy: boolean;
  logRequests: boolean;
}

export function loadDotEnv(file = path.join(SERVER_ROOT, '.env')): void {
  if (!fs.existsSync(file)) return;
  for (const rawLine of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (!(key in process.env)) process.env[key] = value;
  }
}

function readOrCreateSecret(dataDir: string): string {
  const file = path.join(dataDir, 'secret.key');
  try {
    const existing = fs.readFileSync(file, 'utf8').trim();
    if (existing.length >= 32) return existing;
  } catch {
    /* create below */
  }
  fs.mkdirSync(dataDir, { recursive: true });
  const secret = crypto.randomBytes(48).toString('base64url');
  fs.writeFileSync(file, secret + '\n', { mode: 0o600 });
  return secret;
}

function boolEnv(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined || value === '') return fallback;
  return /^(1|true|yes|on)$/i.test(value);
}

export function loadConfig(overrides: Partial<Config> = {}): Config {
  const env = process.env;
  const dataDir = path.resolve(overrides.dataDir || env.PANOCRAFT_DATA_DIR || path.join(SERVER_ROOT, 'data'));
  fs.mkdirSync(dataDir, { recursive: true });
  const uploadsDir = path.join(dataDir, 'uploads');
  fs.mkdirSync(path.join(uploadsDir, 'blobs'), { recursive: true });
  fs.mkdirSync(path.join(dataDir, 'tmp'), { recursive: true });

  const port = overrides.port ?? Number(env.PORT || 8787);
  const host = overrides.host ?? env.HOST ?? '127.0.0.1';
  const maxUploadMb = overrides.maxUploadBytes !== undefined ? Math.floor(overrides.maxUploadBytes / (1024 * 1024)) : (Number(env.MAX_UPLOAD_MB) || 64);
  const publicUrl = (overrides.publicUrl ?? env.PANOCRAFT_PUBLIC_URL ?? '').replace(/\/+$/, '');
  const defaultCorsOrigins = [
    'http://localhost:5173', 'http://127.0.0.1:5173',
    'http://localhost:4173', 'http://127.0.0.1:4173',
    'http://localhost:4310', 'http://127.0.0.1:4310',
    'https://kondabattulabalachandra-creator.github.io',
  ].join(',');
  const corsOrigins = overrides.corsOrigins ?? (env.CORS_ORIGINS || defaultCorsOrigins)
    .split(',').map((item) => item.trim().replace(/\/+$/, '')).filter(Boolean);
  const cookieSecure = overrides.cookieSecure ?? boolEnv(env.COOKIE_SECURE, false);
  const requestedSameSite = (overrides.cookieSameSite ?? env.COOKIE_SAMESITE ?? 'lax').trim().toLowerCase();
  let cookieSameSite: 'lax' | 'none' = requestedSameSite === 'none' ? 'none' : 'lax';
  if (cookieSameSite === 'none' && !cookieSecure) {
    console.warn('[panocraft] COOKIE_SAMESITE=none requires COOKIE_SECURE=true; falling back to SameSite=Lax.');
    cookieSameSite = 'lax';
  }
  const adminEmails = overrides.adminEmails ?? (env.PANOCRAFT_ADMIN_EMAILS || env.PANOCRAFT_ADMIN_EMAIL || '')
    .split(',').map((item) => item.trim().toLowerCase()).filter(Boolean);

  const webCandidate = overrides.webDir ?? env.PANOCRAFT_WEB_DIR ?? path.join(REPO_ROOT, 'dist');
  const webDir = webCandidate && fs.existsSync(path.join(webCandidate, 'index.html')) ? path.resolve(webCandidate) : null;

  return {
    port,
    host,
    dataDir,
    uploadsDir,
    dbFile: overrides.dbFile ?? env.PANOCRAFT_DB_FILE ?? path.join(dataDir, 'panocraft.sqlite'),
    secret: overrides.secret ?? env.PANOCRAFT_SECRET ?? readOrCreateSecret(dataDir),
    publicUrl,
    corsOrigins,
    cookieSecure,
    cookieSameSite,
    maxUploadBytes: maxUploadMb * 1024 * 1024,
    adminEmails,
    webDir,
    trustProxy: overrides.trustProxy ?? boolEnv(env.TRUST_PROXY, false),
    logRequests: overrides.logRequests ?? env.NODE_ENV !== 'test',
  };
}
