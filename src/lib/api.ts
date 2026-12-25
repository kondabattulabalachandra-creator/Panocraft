/**
 * Typed client for the Panocraft cloud API (server/).
 *
 * The API base defaults to the current origin (Vite proxies /api, /t, /embed and
 * /pannellum to the backend in development). A different server origin can be
 * supplied at build time with VITE_API_BASE or at runtime in the sign-in dialog.
 */

const API_BASE_KEY = 'panocraft-api-base';
const BUILD_API_BASE = (import.meta.env.VITE_API_BASE as string | undefined)?.trim() || '';

export interface User {
  id: string;
  email: string;
  name: string;
  role: 'user' | 'admin';
  createdAt: number;
}

export interface AccountStats {
  tours: number;
  published: number;
  totalViews: number;
}

export type Visibility = 'private' | 'unlisted' | 'public';
export type TourStatus = 'draft' | 'published';

export interface CloudHotspot {
  id: string;
  label: string;
  targetSceneId: string;
  pitch: number;
  yaw: number;
  [key: string]: unknown;
}

export interface TourScene {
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
  hotspots: CloudHotspot[];
  imageUrl?: string;
}

export interface TourSettings {
  autoRotate?: boolean;
  showControls?: boolean;
  startSceneId?: string;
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
  hostedUrl?: string;
  embedUrl?: string;
  createdAt?: number;
  updatedAt?: number;
  publishedAt?: number | null;
}

export interface TourDetail extends TourSummary {
  scenes: TourScene[];
  settings: TourSettings;
  startSceneId: string | null;
  createdAt: number;
  updatedAt: number;
  publishedAt: number | null;
}

export interface TourInput {
  title?: string;
  description?: string;
  category?: string;
  tags?: string[];
  visibility?: Visibility;
  scenes?: {
    id?: string;
    name?: string;
    assetId: string;
    heading?: number;
    latitude?: number;
    longitude?: number;
    hotspots?: Record<string, unknown>[];
  }[];
  settings?: TourSettings;
  startSceneId?: string;
  coverAssetId?: string | null;
  slug?: string;
}

export interface ExploreItem {
  id: string;
  slug: string;
  title: string;
  description: string;
  category: string;
  tags: string[];
  coverUrl: string | null;
  sceneCount: number;
  viewCount: number;
  featured: boolean;
  publishedAt: number | null;
  updatedAt: number;
  ownerName: string;
  ownerId: string;
  hostedPath: string;
  embedPath: string;
  hostedUrl?: string;
  embedUrl?: string;
}

export interface ExploreResponse {
  items: ExploreItem[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasMore: boolean;
}

export interface CategoryCount {
  id: string;
  count: number;
}

export interface Asset {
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

export interface TourStats {
  totalViews: number;
  embedViews: number;
  last30Days: number;
  series: { date: string; views: number }[];
  referrers: { referrer: string; views: number; embeds: number }[];
}

export interface AdminOverview {
  users: number;
  admins: number;
  tours: number;
  publishedTours: number;
  publicTours: number;
  assets: number;
  assetBytes: number;
  publisherProjects: number;
  totalViews: number;
  viewsLast30Days: number;
  storageDir: string;
}

export interface AdminTourSummary extends TourSummary {
  owner: { id: string; name: string; email: string };
  createdAt: number;
  updatedAt?: number;
}

export interface AdminOverviewResponse {
  overview: AdminOverview;
  recentUsers: { id: string; email: string; name: string; role: string; createdAt: number }[];
  recentTours: AdminTourSummary[];
}

export interface MetaResponse {
  name: string;
  version: string;
  tagline: string;
  categories: { id: string; label: string }[];
  limits: Record<string, number>;
  features: Record<string, boolean>;
}

export class ApiError extends Error {
  status: number;
  code: string;
  details?: unknown;
  requestId?: string;

  constructor(status: number, code: string, message: string, details?: unknown, requestId?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
    this.requestId = requestId;
  }
}

function normalizeBase(value: string): string {
  return value.trim().replace(/\/+$/, '');
}

export function getApiBase(): string {
  try {
    const stored = localStorage.getItem(API_BASE_KEY);
    if (stored !== null) return normalizeBase(stored);
  } catch {
    /* storage can be unavailable in private modes */
  }
  return normalizeBase(BUILD_API_BASE);
}

export function setApiBase(value: string): void {
  const normalized = normalizeBase(value);
  try {
    if (normalized) localStorage.setItem(API_BASE_KEY, normalized);
    else localStorage.removeItem(API_BASE_KEY);
  } catch {
    /* ignore */
  }
}

/** Resolve an API-relative path or image URL against the configured base. */
export function resolveUrl(pathOrUrl: string | null | undefined): string {
  if (!pathOrUrl) return '';
  if (/^(https?:|blob:|data:)/i.test(pathOrUrl)) return pathOrUrl;
  return `${getApiBase()}${pathOrUrl.startsWith('/') ? '' : '/'}${pathOrUrl}`;
}

/** Hosted tour link (full page or embed). */
export function viewerUrl(slug: string, embed = false): string {
  return `${getApiBase()}/${embed ? 'embed' : 't'}/${encodeURIComponent(slug)}`;
}

export function iframeSnippet(slug: string, title = '360° tour'): string {
  const safeTitle = title.replace(/"/g, '&quot;');
  return `<iframe src="${viewerUrl(slug, true)}" title="${safeTitle}" width="960" height="540" style="border:0;border-radius:16px" loading="lazy" allow="fullscreen; accelerometer; gyroscope" allowfullscreen></iframe>`;
}

async function toApiError(response: Response): Promise<ApiError> {
  let payload: { error?: { code?: string; message?: string; details?: unknown }; requestId?: string } | null = null;
  try {
    payload = await response.json();
  } catch {
    /* non-JSON error body (proxies, static hosts) */
  }
  const code = payload?.error?.code || (response.status === 404 ? 'not_found' : 'http_error');
  const fallback = response.status >= 500
    ? 'The Panocraft server ran into a problem. Try again in a moment.'
    : response.status === 404
      ? 'The Panocraft server could not be reached at this address.'
      : `Request failed (${response.status}).`;
  return new ApiError(response.status, code, payload?.error?.message || fallback, payload?.error?.details, payload?.requestId);
}

export interface RequestOptions {
  method?: string;
  body?: unknown;
  formData?: FormData;
  signal?: AbortSignal;
}

export async function apiFetch<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const headers = new Headers({ Accept: 'application/json' });
  let body: BodyInit | undefined;
  if (options.formData) {
    body = options.formData;
  } else if (options.body !== undefined) {
    headers.set('Content-Type', 'application/json');
    body = JSON.stringify(options.body);
  }
  let response: Response;
  try {
    response = await fetch(`${getApiBase()}${path}`, {
      method: options.method || (body ? 'POST' : 'GET'),
      headers,
      body,
      credentials: 'include',
      cache: 'no-store',
      signal: options.signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new ApiError(0, 'network_error', 'Could not reach the Panocraft cloud server. Check that it is running and that the API address is correct.');
  }
  if (response.status === 204) return undefined as T;
  if (!response.ok) throw await toApiError(response);
  try {
    return (await response.json()) as T;
  } catch {
    throw new ApiError(response.status, 'invalid_response', 'The server returned an unexpected response.');
  }
}

function query(params: Record<string, string | number | undefined | null>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') search.set(key, String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : '';
}

export const api = {
  meta: () => apiFetch<MetaResponse>('/api/meta'),
  health: () => apiFetch<{ status: string }>('/api/health'),

  auth: {
    me: () => apiFetch<{ user: User | null; stats: AccountStats | null }>('/api/auth/me'),
    login: (email: string, password: string) => apiFetch<{ user: User; stats: AccountStats }>('/api/auth/login', { body: { email, password } }),
    register: (email: string, name: string, password: string) => apiFetch<{ user: User; stats: AccountStats }>('/api/auth/register', { body: { email, name, password } }),
    logout: () => apiFetch<{ ok: true }>('/api/auth/logout', { body: {} }),
    updateMe: (name: string) => apiFetch<{ user: User }>('/api/auth/me', { method: 'PATCH', body: { name } }),
    changePassword: (currentPassword: string, newPassword: string) => apiFetch<{ ok: true }>('/api/auth/password', { body: { currentPassword, newPassword } }),
  },

  assets: {
    async upload(file: Blob, filename: string, kind: 'panorama' | 'publisher' | 'image' = 'image'): Promise<Asset> {
      const form = new FormData();
      form.append('file', new File([file], filename, { type: blobType(file, filename) }), filename);
      const result = await apiFetch<{ asset: Asset }>(`/api/assets${query({ kind })}`, { method: 'POST', formData: form });
      return result.asset;
    },
    remove: (id: string) => apiFetch<void>(`/api/assets/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  },

  tours: {
    list: () => apiFetch<{ tours: TourSummary[] }>('/api/tours'),
    create: (input: TourInput) => apiFetch<{ tour: TourDetail }>('/api/tours', { body: input }),
    get: (id: string) => apiFetch<{ tour: TourDetail }>(`/api/tours/${encodeURIComponent(id)}`),
    update: (id: string, input: TourInput) => apiFetch<{ tour: TourDetail }>(`/api/tours/${encodeURIComponent(id)}`, { method: 'PUT', body: input }),
    remove: (id: string) => apiFetch<void>(`/api/tours/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    publish: (id: string) => apiFetch<{ tour: TourDetail }>(`/api/tours/${encodeURIComponent(id)}/publish`, { body: {} }),
    unpublish: (id: string) => apiFetch<{ tour: TourDetail }>(`/api/tours/${encodeURIComponent(id)}/unpublish`, { body: {} }),
    setPassword: (id: string, password: string | null) => apiFetch<{ tour: TourDetail }>(`/api/tours/${encodeURIComponent(id)}/password`, { body: { password } }),
    setSlug: (id: string, slug: string) => apiFetch<{ tour: TourDetail }>(`/api/tours/${encodeURIComponent(id)}/slug`, { method: 'PATCH', body: { slug } }),
    duplicate: (id: string) => apiFetch<{ tour: TourDetail }>(`/api/tours/${encodeURIComponent(id)}/duplicate`, { body: {} }),
    stats: (id: string) => apiFetch<{ stats: TourStats }>(`/api/tours/${encodeURIComponent(id)}/stats`),
  },

  explore: {
    tours: (params: { category?: string; q?: string; sort?: string; page?: number; limit?: number } = {}) =>
      apiFetch<ExploreResponse>(`/api/explore/tours${query(params)}`),
    categories: () => apiFetch<{ categories: CategoryCount[] }>('/api/explore/categories'),
  },

  admin: {
    overview: () => apiFetch<AdminOverviewResponse>('/api/admin/overview'),
    tours: (params: { q?: string; status?: string } = {}) => apiFetch<{ tours: AdminTourSummary[] }>(`/api/admin/tours${query(params)}`),
    feature: (id: string, featured: boolean) => apiFetch<{ tour: TourSummary }>(`/api/admin/tours/${encodeURIComponent(id)}`, { method: 'PATCH', body: { featured } }),
    remove: (id: string) => apiFetch<void>(`/api/admin/tours/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  },
};

function blobType(blob: Blob, filename: string): string {
  if (blob.type) return blob.type;
  if (/\.png$/i.test(filename)) return 'image/png';
  if (/\.webp$/i.test(filename)) return 'image/webp';
  return 'image/jpeg';
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.code === 'network_error') return 'Cloud server offline — local editing still works. Check the server address or start the API.';
    return error.message;
  }
  if (error instanceof Error) return error.message;
  return 'Something went wrong. Please try again.';
}

export const CATEGORY_OPTIONS = [
  { id: 'real-estate', label: 'Real Estate' },
  { id: 'hospitality', label: 'Hospitality & Travel' },
  { id: 'education', label: 'Education' },
  { id: 'retail', label: 'Retail' },
  { id: 'exhibitions', label: 'Exhibitions & Showrooms' },
  { id: 'industrial', label: 'Industrial' },
  { id: 'office', label: 'Office & Workplace' },
  { id: 'other', label: 'Other' },
] as const;

export function categoryLabel(id: string): string {
  return CATEGORY_OPTIONS.find((item) => item.id === id)?.label || 'Other';
}

export function formatNumber(value: number): string {
  return new Intl.NumberFormat(undefined, { notation: value >= 100000 ? 'compact' : 'standard', maximumFractionDigits: 1 }).format(value || 0);
}

export function formatBytes(bytes: number): string {
  if (!bytes) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const index = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  return `${(bytes / 1024 ** index).toFixed(index === 0 ? 0 : 1)} ${units[index]}`;
}

export function formatDate(ms: number | null | undefined): string {
  if (!ms) return '—';
  return new Date(ms).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

export function relativeTime(ms: number | null | undefined): string {
  if (!ms) return '—';
  const seconds = Math.round((Date.now() - ms) / 1000);
  if (seconds < 60) return 'just now';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days}d ago`;
  return formatDate(ms);
}
