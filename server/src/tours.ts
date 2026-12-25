import crypto from 'node:crypto';
import { z } from 'zod';
import { assertAssetOwned, getAsset, recomputeAssetVisibility, type AssetRow } from './assets.js';
import { CATEGORY_IDS, LIMITS, type Config } from './config.js';
import type { Db } from './db.js';
import { nowMs, transaction } from './db.js';
import { ApiError, conflict, notFound, parseWith, unprocessable } from './http.js';
import { hashPassword, slugify, verifyPassword } from './security.js';

export type Visibility = 'private' | 'unlisted' | 'public';
export type TourStatus = 'draft' | 'published';

export interface Hotspot {
  id: string;
  label: string;
  targetSceneId: string;
  pitch: number;
  yaw: number;
  icon: 'arrow' | 'info' | 'pin' | 'star' | 'camera';
  iconDataUrl?: string;
  tint: string;
  width: number;
  height: number;
  opacity: number;
  rotation: number;
  rotationX: number;
  rotationY: number;
  rotationZ: number;
  placementMode: '2d' | 'floor' | 'wall';
  scaleOnZoom: boolean;
  labelFontSize: number;
  labelColor: string;
  labelBackground: string;
  labelBold: boolean;
  labelItalic: boolean;
  labelAlignment: 'left' | 'center' | 'right';
  shadow: boolean;
  onlyHover: boolean;
  force2D: boolean;
  action: 'navigate' | 'none' | 'url' | 'info';
  actionUrl: string;
  actionInfo: string;
  autoFaceBack: boolean;
  arrivalYaw?: number;
  arrivalPitch?: number;
}

export interface StoredScene {
  id: string;
  name: string;
  assetId: string;
  width: number;
  height: number;
  mime: string;
  size: number;
  heading: number;
  latitude?: number;
  longitude?: number;
  hotspots: Hotspot[];
}

export interface TourSettings {
  autoRotate?: boolean;
  showControls?: boolean;
  startSceneId?: string;
}

export interface TourRow {
  id: string;
  owner_id: string;
  slug: string;
  title: string;
  description: string;
  category: string;
  tags: string;
  visibility: Visibility;
  status: TourStatus;
  password_hash: string | null;
  password_updated_at: number;
  cover_asset_id: string | null;
  scenes: string;
  settings: string;
  featured: number;
  view_count: number;
  created_at: number;
  updated_at: number;
  published_at: number | null;
}

export interface OwnerInfo { id: string; name: string }

const sceneInputSchema = z.object({
  id: z.string().max(64).optional(),
  name: z.string().max(120).optional(),
  assetId: z.string().min(1).max(64),
  heading: z.number().optional(),
  latitude: z.number().nullable().optional(),
  longitude: z.number().nullable().optional(),
  hotspots: z.array(z.record(z.string(), z.unknown())).max(LIMITS.maxHotspotsPerScene).optional(),
});

const settingsSchema = z.object({
  autoRotate: z.boolean().optional(),
  showControls: z.boolean().optional(),
  startSceneId: z.string().max(64).optional(),
});

export const tourCreateSchema = z.object({
  title: z.string().trim().min(1, 'A title is required.').max(120),
  description: z.string().max(2000).optional(),
  category: z.enum(CATEGORY_IDS).optional(),
  tags: z.array(z.string().max(32)).max(12).optional(),
  visibility: z.enum(['private', 'unlisted', 'public']).optional(),
  scenes: z.array(sceneInputSchema).max(LIMITS.maxScenesPerTour).optional(),
  settings: settingsSchema.optional(),
  startSceneId: z.string().max(64).optional(),
  coverAssetId: z.string().max(64).nullable().optional(),
  slug: z.string().max(80).optional(),
});

export const tourUpdateSchema = tourCreateSchema.partial();

export type TourCreateInput = z.infer<typeof tourCreateSchema>;
export type TourUpdateInput = z.infer<typeof tourUpdateSchema>;
export type SceneInput = z.infer<typeof sceneInputSchema>;

/** Strip control characters and enforce a hard length cap. */
function cleanText(value: unknown, max: number): string {
  return String(value ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim().slice(0, max);
}

function safeColor(value: unknown, fallback: string): string {
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;
}

function safeDataImage(value: unknown): string | undefined {
  return typeof value === 'string' && /^data:image\/(png|jpeg|webp|gif);base64,[a-z0-9+/=]+$/i.test(value) && value.length <= 400_000 ? value : undefined;
}

function safeHttpUrl(value: unknown): string {
  const raw = typeof value === 'string' ? value.trim() : '';
  if (!raw || raw.length > 2048) return '';
  try {
    const url = new URL(raw);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.toString() : '';
  } catch { return ''; }
}

function bounded(value: unknown, fallback: number, min: number, max: number): number {
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(min, Math.min(max, number)) : fallback;
}

function normalizeHeading(value: unknown): number {
  const number = Number(value);
  if (!Number.isFinite(number)) return 0;
  return ((number % 360) + 360) % 360;
}

export function normalizeTags(input: string[] | undefined): string[] {
  const out: string[] = [];
  for (const raw of input || []) {
    const tag = String(raw).trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 32);
    if (tag && !out.includes(tag)) out.push(tag);
    if (out.length >= 12) break;
  }
  return out;
}

export function normalizeHotspot(raw: Record<string, unknown>, sceneId: string, sceneIds: Set<string>): Hotspot {
  const rawId = typeof raw.id === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(raw.id) ? raw.id : crypto.randomUUID();
  const targetSceneId = typeof raw.targetSceneId === 'string' && raw.targetSceneId !== sceneId && sceneIds.has(raw.targetSceneId) ? raw.targetSceneId : '';
  const actionRaw = String(raw.action || (targetSceneId ? 'navigate' : 'none'));
  let action: Hotspot['action'] = ['navigate', 'none', 'url', 'info'].includes(actionRaw) ? (actionRaw as Hotspot['action']) : 'none';
  const actionUrl = safeHttpUrl(raw.actionUrl);
  if (action === 'navigate' && !targetSceneId) action = 'none';
  if (action === 'url' && !actionUrl) action = 'none';
  const icon = ['arrow', 'info', 'pin', 'star', 'camera'].includes(String(raw.icon)) ? (raw.icon as Hotspot['icon']) : 'arrow';
  const placementMode = ['2d', 'floor', 'wall'].includes(String(raw.placementMode)) ? (raw.placementMode as Hotspot['placementMode']) : '2d';
  const labelAlignment = ['left', 'center', 'right'].includes(String(raw.labelAlignment)) ? (raw.labelAlignment as Hotspot['labelAlignment']) : 'center';
  const arrivalYaw = Number.isFinite(Number(raw.arrivalYaw)) ? Math.max(-180, Math.min(180, Number(raw.arrivalYaw))) : undefined;
  const arrivalPitch = Number.isFinite(Number(raw.arrivalPitch)) ? Math.max(-90, Math.min(90, Number(raw.arrivalPitch))) : undefined;
  const hotspot: Hotspot = {
    id: rawId,
    label: cleanText(raw.label, 120),
    targetSceneId,
    pitch: Math.max(-90, Math.min(90, Number.isFinite(Number(raw.pitch)) ? Number(raw.pitch) : 0)),
    yaw: Math.max(-180, Math.min(180, Number.isFinite(Number(raw.yaw)) ? Number(raw.yaw) : 0)),
    icon,
    tint: safeColor(raw.tint, '#e0c45d'),
    width: bounded(raw.width, 44, 16, 120),
    height: bounded(raw.height, 44, 16, 120),
    opacity: bounded(raw.opacity, 100, 5, 100),
    rotation: bounded(raw.rotation, 0, -180, 180),
    rotationX: bounded(raw.rotationX, placementMode === 'floor' ? 65 : 0, -180, 180),
    rotationY: bounded(raw.rotationY, 0, -180, 180),
    rotationZ: bounded(raw.rotationZ, 0, -180, 180),
    placementMode,
    scaleOnZoom: raw.scaleOnZoom !== false,
    labelFontSize: bounded(raw.labelFontSize, 11, 6, 36),
    labelColor: safeColor(raw.labelColor, '#29362e'),
    labelBackground: safeColor(raw.labelBackground, '#ffffff'),
    labelBold: Boolean(raw.labelBold),
    labelItalic: Boolean(raw.labelItalic),
    labelAlignment,
    shadow: raw.shadow !== false,
    onlyHover: Boolean(raw.onlyHover),
    force2D: Boolean(raw.force2D),
    action,
    actionUrl,
    actionInfo: cleanText(raw.actionInfo, 1000),
    autoFaceBack: raw.autoFaceBack !== false,
  };
  const iconDataUrl = safeDataImage(raw.iconDataUrl);
  if (iconDataUrl) hotspot.iconDataUrl = iconDataUrl;
  if (arrivalYaw !== undefined) hotspot.arrivalYaw = arrivalYaw;
  if (arrivalPitch !== undefined) hotspot.arrivalPitch = arrivalPitch;
  return hotspot;
}

/**
 * Validate and hydrate scenes from client input: resolves asset ownership and metadata,
 * regenerates missing/duplicate IDs, drops dangling navigation targets and sanitizes hotspots.
 */
export function normalizeScenes(db: Db, ownerId: string, inputs: SceneInput[]): StoredScene[] {
  if (inputs.length > LIMITS.maxScenesPerTour) throw unprocessable(`A tour can contain at most ${LIMITS.maxScenesPerTour} scenes.`);
  const seenSceneIds = new Set<string>();
  const prepared: { id: string; name: string; asset: AssetRow; input: SceneInput }[] = [];
  for (const [index, input] of inputs.entries()) {
    const asset = assertAssetOwned(db, input.assetId, ownerId);
    if (asset.kind !== 'panorama') throw unprocessable(`Scene ${index + 1} must reference a panorama image upload.`, { code: 'scene_asset_not_panorama' });
    let id = typeof input.id === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(input.id) ? input.id : '';
    if (!id || seenSceneIds.has(id)) id = crypto.randomUUID();
    seenSceneIds.add(id);
    const name = cleanText(input.name, 120) || `Scene ${index + 1}`;
    prepared.push({ id, name, asset, input });
  }
  const sceneIds = new Set(prepared.map((item) => item.id));
  return prepared.map(({ id, name, asset, input }) => {
    const hasLat = input.latitude !== undefined && input.latitude !== null;
    const hasLng = input.longitude !== undefined && input.longitude !== null;
    let latitude: number | undefined; let longitude: number | undefined;
    if (hasLat || hasLng) {
      if (!hasLat || !hasLng) throw unprocessable(`Scene "${name}" needs both a latitude and a longitude.`, { code: 'incomplete_coordinates' });
      const lat = Number(input.latitude); const lng = Number(input.longitude);
      if (!Number.isFinite(lat) || lat < -90 || lat > 90) throw unprocessable(`Scene "${name}" has an invalid latitude (must be between -90 and 90).`);
      if (!Number.isFinite(lng) || lng < -180 || lng > 180) throw unprocessable(`Scene "${name}" has an invalid longitude (must be between -180 and 180).`);
      latitude = Math.round(lat * 1e7) / 1e7; longitude = Math.round(lng * 1e7) / 1e7;
    }
    const hotspotIds = new Set<string>();
    const hotspots = (input.hotspots || []).map((raw) => {
      const hotspot = normalizeHotspot(raw, id, sceneIds);
      if (hotspotIds.has(hotspot.id)) hotspot.id = crypto.randomUUID();
      hotspotIds.add(hotspot.id);
      return hotspot;
    });
    const scene: StoredScene = {
      id, name, assetId: asset.id, width: asset.width, height: asset.height, mime: asset.mime, size: asset.bytes,
      heading: Math.round(normalizeHeading(input.heading) * 10) / 10, hotspots,
    };
    if (latitude !== undefined && longitude !== undefined) { scene.latitude = latitude; scene.longitude = longitude; }
    return scene;
  });
}

export function getTourById(db: Db, id: string): TourRow | undefined {
  return db.prepare('SELECT * FROM tours WHERE id = ?').get(id) as TourRow | undefined;
}

export function getTourBySlug(db: Db, slug: string): TourRow | undefined {
  return db.prepare('SELECT * FROM tours WHERE slug = ?').get(slug) as TourRow | undefined;
}

export function uniqueSlug(db: Db, desired: string, excludeId?: string): string {
  const base = slugify(desired || 'tour', 'tour');
  for (let n = 1; n < 200; n++) {
    const candidate = n === 1 ? base : `${base}-${n}`;
    const existing = db.prepare('SELECT id FROM tours WHERE slug = ?').get(candidate) as { id: string } | undefined;
    if (!existing || existing.id === excludeId) return candidate;
  }
  return `${base}-${crypto.randomBytes(3).toString('hex')}`;
}

function parseJson<T>(value: string, fallback: T): T {
  try { return JSON.parse(value) as T; } catch { return fallback; }
}

export function settingsOf(row: TourRow): TourSettings {
  const parsed = parseJson<Record<string, unknown>>(row.settings, {});
  const out: TourSettings = {};
  if (parsed.autoRotate === true) out.autoRotate = true;
  if (parsed.showControls === false) out.showControls = false;
  if (typeof parsed.startSceneId === 'string') out.startSceneId = parsed.startSceneId;
  return out;
}

export function scenesOf(row: TourRow): StoredScene[] {
  const scenes = parseJson<StoredScene[]>(row.scenes, []);
  return Array.isArray(scenes) ? scenes : [];
}

export function startSceneIdOf(row: TourRow): string | null {
  const scenes = scenesOf(row);
  const preferred = settingsOf(row).startSceneId;
  return scenes.find((s) => s.id === preferred)?.id || scenes[0]?.id || null;
}

export function hostedPaths(slug: string): { hostedPath: string; embedPath: string; configPath: string } {
  return { hostedPath: `/t/${slug}`, embedPath: `/embed/${slug}`, configPath: `/api/public/tours/${slug}/config` };
}

export function coverUrlFor(row: TourRow): string | null {
  const scenes = scenesOf(row);
  const assetId = row.cover_asset_id || scenes[0]?.assetId || null;
  if (!assetId) return null;
  const publiclyReadable = row.status === 'published' && !row.password_hash && (row.visibility === 'public' || row.visibility === 'unlisted');
  return publiclyReadable ? `/api/public/tours/${row.slug}/cover?v=${row.updated_at}` : `/api/assets/${assetId}?v=${row.updated_at}`;
}

export interface TourSummary {
  id: string;
  title: string;
  slug: string;
  description: string;
  category: string;
  tags: string[];
  visibility: Visibility;
  status: TourStatus;
  hasPassword: boolean;
  featured: boolean;
  viewCount: number;
  sceneCount: number;
  coverUrl: string | null;
  hostedPath: string;
  embedPath: string;
}

export function tourSummary(row: TourRow, baseUrl = ''): TourSummary {
  return {
    id: row.id, title: row.title, slug: row.slug, description: row.description, category: row.category,
    tags: parseJson<string[]>(row.tags, []), visibility: row.visibility, status: row.status,
    hasPassword: Boolean(row.password_hash), featured: row.featured === 1, viewCount: row.view_count,
    sceneCount: scenesOf(row).length, coverUrl: coverUrlFor(row),
    hostedPath: `/t/${row.slug}`, embedPath: `/embed/${row.slug}`,
    ...(baseUrl ? { hostedUrl: `${baseUrl}/t/${row.slug}`, embedUrl: `${baseUrl}/embed/${row.slug}` } : {}),
  } as TourSummary & { hostedUrl?: string; embedUrl?: string };
}

export interface TourDetail extends TourSummary {
  scenes: (StoredScene & { imageUrl: string })[];
  settings: TourSettings;
  startSceneId: string | null;
  createdAt: number;
  updatedAt: number;
  publishedAt: number | null;
  hostedUrl?: string;
  embedUrl?: string;
}

export function tourDetail(row: TourRow, baseUrl = ''): TourDetail {
  const summary = tourSummary(row, baseUrl) as TourSummary & { hostedUrl?: string; embedUrl?: string };
  const scenes = scenesOf(row).map((scene) => ({ ...scene, imageUrl: `/api/assets/${scene.assetId}?v=${row.updated_at}` }));
  return {
    ...summary, scenes, settings: settingsOf(row), startSceneId: startSceneIdOf(row),
    createdAt: row.created_at, updatedAt: row.updated_at, publishedAt: row.published_at,
  };
}

function applyCreateFields(db: Db, ownerId: string, input: TourCreateInput) {
  const scenes = input.scenes ? normalizeScenes(db, ownerId, input.scenes) : [];
  const settings = settingsOfInput(input.settings, input.startSceneId, scenes);
  const coverAssetId = input.coverAssetId ? resolveCoverAsset(db, ownerId, input.coverAssetId) : null;
  return { scenes, settings, coverAssetId };
}

function settingsOfInput(settings: TourCreateInput['settings'], startSceneId: string | undefined, scenes: StoredScene[]): TourSettings {
  const out: TourSettings = {};
  if (settings?.autoRotate) out.autoRotate = true;
  if (settings?.showControls === false) out.showControls = false;
  const ids = new Set(scenes.map((scene) => scene.id));
  const wanted = startSceneId || settings?.startSceneId;
  if (wanted && ids.has(wanted)) out.startSceneId = wanted;
  return out;
}

function resolveCoverAsset(db: Db, ownerId: string, assetId: string): string {
  const asset = assertAssetOwned(db, assetId, ownerId);
  if (asset.kind !== 'panorama' && asset.kind !== 'image') throw unprocessable('Cover images must be uploaded panorama or image assets.');
  return asset.id;
}

export function createTour(db: Db, config: Config, ownerId: string, rawInput: unknown, baseUrl = ''): TourDetail {
  const input = parseWith(tourCreateSchema, rawInput);
  const count = db.prepare('SELECT COUNT(*) AS count FROM tours WHERE owner_id = ?').get(ownerId) as { count: number };
  if (Number(count.count) >= LIMITS.maxToursPerUser) throw new ApiError(409, 'tour_limit', `You have reached the limit of ${LIMITS.maxToursPerUser} cloud tours. Delete one to create another.`);
  const { scenes, settings, coverAssetId } = applyCreateFields(db, ownerId, input);
  const id = crypto.randomUUID();
  const slug = uniqueSlug(db, input.slug || input.title);
  const now = nowMs();
  db.prepare(`INSERT INTO tours (id, owner_id, slug, title, description, category, tags, visibility, status, password_hash, password_updated_at, cover_asset_id, scenes, settings, featured, view_count, created_at, updated_at, published_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'draft', NULL, 0, ?, ?, ?, 0, 0, ?, ?, NULL)`)
    .run(id, ownerId, slug, cleanText(input.title, 120), cleanText(input.description, 2000), input.category || 'other', JSON.stringify(normalizeTags(input.tags)), input.visibility || 'private',
      coverAssetId, JSON.stringify(scenes), JSON.stringify(settings), now, now);
  recomputeAssetVisibility(db);
  return tourDetail(getTourById(db, id)!, baseUrl);
}

export function updateTour(db: Db, config: Config, ownerId: string, tourId: string, rawInput: unknown, baseUrl = ''): TourDetail {
  const row = getTourById(db, tourId);
  if (!row) throw notFound('Tour not found.');
  if (row.owner_id !== ownerId) throw new ApiError(403, 'forbidden', 'You can only edit tours you own.');
  const input = parseWith(tourUpdateSchema, rawInput);
  const scenes = input.scenes !== undefined ? normalizeScenes(db, ownerId, input.scenes) : scenesOf(row);
  const currentSettings = settingsOf(row);
  const mergedSettingsInput: TourCreateInput['settings'] = { ...currentSettings, ...(input.settings || {}) };
  if (input.startSceneId !== undefined) mergedSettingsInput.startSceneId = input.startSceneId;
  const settings = settingsOfInput(mergedSettingsInput, undefined, scenes);
  if (!input.scenes && currentSettings.startSceneId && !scenes.some((s) => s.id === currentSettings.startSceneId)) delete settings.startSceneId;
  const coverAssetId = input.coverAssetId === undefined ? row.cover_asset_id : input.coverAssetId === null ? null : resolveCoverAsset(db, ownerId, input.coverAssetId);
  if (coverAssetId && !getAsset(db, coverAssetId)) throw unprocessable('The selected cover image no longer exists.');
  const slug = input.slug !== undefined ? uniqueSlug(db, input.slug, tourId) : row.slug;
  const tags = input.tags !== undefined ? normalizeTags(input.tags) : row.tags;
  db.prepare(`UPDATE tours SET slug = ?, title = ?, description = ?, category = ?, tags = ?, visibility = ?, cover_asset_id = ?, scenes = ?, settings = ?, updated_at = ? WHERE id = ?`)
    .run(slug, input.title !== undefined ? cleanText(input.title, 120) : row.title, input.description !== undefined ? cleanText(input.description, 2000) : row.description,
      input.category !== undefined ? input.category : row.category, typeof tags === 'string' ? tags : JSON.stringify(tags),
      input.visibility !== undefined ? input.visibility : row.visibility, coverAssetId, JSON.stringify(scenes), JSON.stringify(settings), nowMs(), tourId);
  recomputeAssetVisibility(db);
  return tourDetail(getTourById(db, tourId)!, baseUrl);
}

function assertCanPublish(db: Db, config: Config, ownerId: string, tourId: string, row: TourRow): void {
  void config; void ownerId; void tourId;
  const scenes = scenesOf(row);
  if (scenes.length === 0) throw unprocessable('Add at least one 360° scene before publishing.', { code: 'empty_tour' });
  const sceneIds = new Set(scenes.map((scene) => scene.id));
  for (const scene of scenes) {
    const asset = getAsset(db, scene.assetId);
    if (!asset) throw unprocessable(`Scene "${scene.name}" references an image that no longer exists.`, { code: 'missing_scene_asset' });
    const ratio = asset.width / asset.height;
    if (ratio < 1.9 || ratio > 2.1) throw unprocessable(`Scene "${scene.name}" is not a 2:1 equirectangular panorama.`, { code: 'not_equirectangular' });
    for (const hotspot of scene.hotspots) {
      if (hotspot.targetSceneId && !sceneIds.has(hotspot.targetSceneId)) throw unprocessable(`Scene "${scene.name}" has a hotspot pointing to a missing scene.`);
    }
  }
  const start = startSceneIdOf(row);
  if (!start || !sceneIds.has(start)) throw unprocessable('Choose a start scene before publishing.');
}

export function publishTour(db: Db, config: Config, ownerId: string, tourId: string, baseUrl = ''): TourDetail {
  const row = getTourById(db, tourId);
  if (!row) throw notFound('Tour not found.');
  if (row.owner_id !== ownerId) throw new ApiError(403, 'forbidden', 'You can only publish tours you own.');
  assertCanPublish(db, config, ownerId, tourId, row);
  const now = nowMs();
  db.prepare(`UPDATE tours SET status = 'published', published_at = COALESCE(published_at, ?), updated_at = ? WHERE id = ?`).run(now, now, tourId);
  recomputeAssetVisibility(db);
  return tourDetail(getTourById(db, tourId)!, baseUrl);
}

export function unpublishTour(db: Db, config: Config, ownerId: string, tourId: string, baseUrl = ''): TourDetail {
  void config;
  const row = getTourById(db, tourId);
  if (!row) throw notFound('Tour not found.');
  if (row.owner_id !== ownerId) throw new ApiError(403, 'forbidden', 'You can only change tours you own.');
  db.prepare(`UPDATE tours SET status = 'draft', updated_at = ? WHERE id = ?`).run(nowMs(), tourId);
  recomputeAssetVisibility(db);
  return tourDetail(getTourById(db, tourId)!, baseUrl);
}

export function setTourPassword(db: Db, config: Config, ownerId: string, tourId: string, password: unknown, baseUrl = ''): TourDetail {
  void config;
  const row = getTourById(db, tourId);
  if (!row) throw notFound('Tour not found.');
  if (row.owner_id !== ownerId) throw new ApiError(403, 'forbidden', 'You can only change tours you own.');
  if (password === null || password === '') {
    db.prepare('UPDATE tours SET password_hash = NULL, password_updated_at = ?, updated_at = ? WHERE id = ?').run(nowMs(), nowMs(), tourId);
  } else {
    if (typeof password !== 'string' || password.length < 4 || password.length > 128) throw unprocessable('Passwords must be between 4 and 128 characters.', { code: 'weak_password' });
    const now = nowMs();
    db.prepare('UPDATE tours SET password_hash = ?, password_updated_at = ?, updated_at = ? WHERE id = ?').run(hashPassword(password), now, now, tourId);
  }
  recomputeAssetVisibility(db);
  return tourDetail(getTourById(db, tourId)!, baseUrl);
}

export function verifyTourPassword(row: TourRow, password: string): boolean {
  return Boolean(row.password_hash) && verifyPassword(password, row.password_hash as string);
}

export function setTourSlug(db: Db, ownerId: string, tourId: string, rawSlug: string, baseUrl = ''): TourDetail {
  const row = getTourById(db, tourId);
  if (!row) throw notFound('Tour not found.');
  if (row.owner_id !== ownerId) throw new ApiError(403, 'forbidden', 'You can only change tours you own.');
  const requested = slugify(String(rawSlug || ''), '');
  if (requested.length < 2) throw unprocessable('Use at least two letters or numbers for the link address.');
  const slug = uniqueSlug(db, requested, tourId);
  if (slug !== requested) throw conflict('That link address is already taken. Try another one.', { code: 'slug_taken', suggested: slug });
  db.prepare('UPDATE tours SET slug = ?, updated_at = ? WHERE id = ?').run(slug, nowMs(), tourId);
  return tourDetail(getTourById(db, tourId)!, baseUrl);
}

export function deleteTour(db: Db, config: Config, ownerId: string, tourId: string): void {
  void config;
  const row = getTourById(db, tourId);
  if (!row) throw notFound('Tour not found.');
  if (row.owner_id !== ownerId) throw new ApiError(403, 'forbidden', 'You can only delete tours you own.');
  db.prepare('DELETE FROM tours WHERE id = ?').run(tourId);
  recomputeAssetVisibility(db);
}

export function duplicateTour(db: Db, config: Config, ownerId: string, tourId: string, baseUrl = ''): TourDetail {
  const row = getTourById(db, tourId);
  if (!row) throw notFound('Tour not found.');
  if (row.owner_id !== ownerId) throw new ApiError(403, 'forbidden', 'You can only duplicate tours you own.');
  const count = db.prepare('SELECT COUNT(*) AS count FROM tours WHERE owner_id = ?').get(ownerId) as { count: number };
  if (Number(count.count) >= LIMITS.maxToursPerUser) throw new ApiError(409, 'tour_limit', `You have reached the limit of ${LIMITS.maxToursPerUser} cloud tours.`);
  const id = crypto.randomUUID(); const now = nowMs();
  const slug = uniqueSlug(db, `${row.title} copy`);
  db.prepare(`INSERT INTO tours (id, owner_id, slug, title, description, category, tags, visibility, status, password_hash, password_updated_at, cover_asset_id, scenes, settings, featured, view_count, created_at, updated_at, published_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'draft', NULL, 0, ?, ?, ?, 0, 0, ?, ?, NULL)`)
    .run(id, ownerId, slug, `${row.title} copy`.slice(0, 120), row.description, row.category, row.tags, row.visibility === 'private' ? 'private' : row.visibility,
      row.cover_asset_id, row.scenes, row.settings, now, now);
  recomputeAssetVisibility(db);
  return tourDetail(getTourById(db, id)!, baseUrl);
}

export function listOwnTours(db: Db, ownerId: string, baseUrl = ''): (TourSummary & { createdAt: number; updatedAt: number; publishedAt: number | null; hostedUrl?: string; embedUrl?: string })[] {
  const rows = db.prepare('SELECT * FROM tours WHERE owner_id = ? ORDER BY updated_at DESC').all(ownerId) as unknown as TourRow[];
  return rows.map((row) => {
    const summary = tourSummary(row, baseUrl);
    return { ...summary, createdAt: row.created_at, updatedAt: row.updated_at, publishedAt: row.published_at };
  });
}

export interface ExploreQuery {
  category?: string;
  q?: string;
  sort?: 'trending' | 'newest' | 'featured';
  page?: number;
  limit?: number;
  includePasswordProtected?: boolean;
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

export function exploreTours(db: Db, query: ExploreQuery, baseUrl = '') {
  const page = Math.max(1, Math.min(1000, Math.floor(Number(query.page) || 1)));
  const limit = Math.max(1, Math.min(48, Math.floor(Number(query.limit) || 12)));
  const where: string[] = ["t.status = 'published'", "t.visibility = 'public'", 't.password_hash IS NULL'];
  const params: (string | number)[] = [];
  if (query.category && query.category !== 'all') {
    if (!(CATEGORY_IDS as readonly string[]).includes(query.category)) return { items: [], page, limit, total: 0, totalPages: 0, hasMore: false };
    where.push('t.category = ?'); params.push(query.category);
  }
  const q = String(query.q || '').trim().slice(0, 80);
  if (q) {
    where.push(`(t.title LIKE ? ESCAPE '\\' OR t.description LIKE ? ESCAPE '\\' OR t.tags LIKE ? ESCAPE '\\' OR u.name LIKE ? ESCAPE '\\')`);
    const like = `%${escapeLike(q)}%`;
    params.push(like, like, like, like);
  }
  const order = query.sort === 'newest' ? 't.published_at DESC, t.created_at DESC'
    : query.sort === 'featured' ? 't.featured DESC, t.view_count DESC, t.published_at DESC'
      : 't.featured DESC, t.view_count DESC, t.published_at DESC';
  const baseFrom = `FROM tours t JOIN users u ON u.id = t.owner_id WHERE ${where.join(' AND ')}`;
  const totalRow = db.prepare(`SELECT COUNT(*) AS count ${baseFrom}`).get(...params) as { count: number };
  const rows = db.prepare(`SELECT t.*, u.name AS owner_name ${baseFrom} ORDER BY ${order} LIMIT ? OFFSET ?`)
    .all(...params, limit, (page - 1) * limit) as unknown as (TourRow & { owner_name: string })[];
  const total = Number(totalRow.count);
  const items = rows.map((row) => {
    const summary = tourSummary(row, baseUrl);
    const scenes = scenesOf(row);
    return {
      id: row.id, slug: row.slug, title: row.title, description: row.description, category: row.category,
      tags: summary.tags, coverUrl: summary.coverUrl, sceneCount: scenes.length, viewCount: row.view_count,
      featured: row.featured === 1, publishedAt: row.published_at, updatedAt: row.updated_at,
      ownerName: row.owner_name, ownerId: row.owner_id,
      hostedPath: `/t/${row.slug}`, embedPath: `/embed/${row.slug}`,
      ...(baseUrl ? { hostedUrl: `${baseUrl}/t/${row.slug}`, embedUrl: `${baseUrl}/embed/${row.slug}` } : {}),
    };
  });
  return { items, page, limit, total, totalPages: Math.ceil(total / limit), hasMore: page * limit < total };
}

export function exploreCategories(db: Db) {
  const rows = db.prepare(`SELECT category, COUNT(*) AS count FROM tours WHERE status = 'published' AND visibility = 'public' AND password_hash IS NULL GROUP BY category`).all() as { category: string; count: number }[];
  const counts = new Map(rows.map((row) => [row.category, Number(row.count)]));
  return CATEGORY_IDS.map((id) => ({ id, count: counts.get(id) || 0 }));
}

export function recordTourView(db: Db, tourId: string, referrer: string, embed: boolean): void {
  const now = nowMs();
  transaction(db, () => {
    db.prepare('INSERT INTO tour_views (tour_id, referrer, embed, created_at) VALUES (?, ?, ?, ?)').run(tourId, cleanText(referrer, 300), embed ? 1 : 0, now);
    db.prepare('UPDATE tours SET view_count = view_count + 1 WHERE id = ?').run(tourId);
  });
}

export function tourStats(db: Db, row: TourRow) {
  const since = Date.now() - 30 * 24 * 60 * 60 * 1000;
  const days = db.prepare(`SELECT date(created_at / 1000, 'unixepoch') AS date, COUNT(*) AS views FROM tour_views WHERE tour_id = ? AND created_at >= ? GROUP BY date ORDER BY date`).all(row.id, since) as { date: string; views: number }[];
  const byDay = new Map(days.map((day) => [day.date, Number(day.views)]));
  const series: { date: string; views: number }[] = [];
  const today = new Date(); today.setUTCHours(0, 0, 0, 0);
  for (let i = 29; i >= 0; i--) {
    const date = new Date(today.getTime() - i * 86_400_000).toISOString().slice(0, 10);
    series.push({ date, views: byDay.get(date) || 0 });
  }
  const referrers = db.prepare(`SELECT CASE WHEN referrer = '' THEN 'Direct' ELSE referrer END AS referrer, COUNT(*) AS views, SUM(embed) AS embeds FROM tour_views WHERE tour_id = ? GROUP BY 1 ORDER BY views DESC LIMIT 8`).all(row.id) as { referrer: string; views: number; embeds: number }[];
  const embedRow = db.prepare('SELECT COUNT(*) AS count FROM tour_views WHERE tour_id = ? AND embed = 1').get(row.id) as { count: number };
  return {
    totalViews: row.view_count, embedViews: Number(embedRow.count), last30Days: series.reduce((sum, day) => sum + day.views, 0),
    series, referrers: referrers.map((r) => ({ referrer: r.referrer, views: Number(r.views), embeds: Number(r.embeds) })),
  };
}
