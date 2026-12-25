import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { imageSize } from 'image-size';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { encodePng } from '../src/demo-images.js';
import { RateLimiter, hashPassword, signValue, slugify, verifyPassword, verifySignedValue } from '../src/security.js';
import { createUser } from '../src/users.js';

function png(width: number, height: number, r = 40, g = 120, b = 160): Uint8Array {
  const rgba = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    rgba[i * 4] = r; rgba[i * 4 + 1] = g; rgba[i * 4 + 2] = b; rgba[i * 4 + 3] = 255;
  }
  return new Uint8Array(encodePng(width, height, rgba));
}

interface RequestInitLite {
  json?: unknown;
  form?: FormData;
  headers?: Record<string, string>;
  text?: string;
}

class Client {
  cookies = new Map<string, string>();
  constructor(public base: string) {}

  private cookieHeader(): string {
    return [...this.cookies].map(([key, value]) => `${key}=${value}`).join('; ');
  }

  private storeCookies(res: Response): void {
    const list = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
    for (const raw of list) {
      const parts = raw.split(';');
      const pair = parts[0] || '';
      const eq = pair.indexOf('=');
      if (eq < 0) continue;
      const name = pair.slice(0, eq).trim();
      const value = pair.slice(eq + 1).trim();
      const expired = parts.slice(1).some((attr) => /^\s*max-age=0\s*$/i.test(attr)) || value === '';
      if (expired) this.cookies.delete(name); else this.cookies.set(name, value);
    }
  }

  async raw(method: string, url: string, init: RequestInitLite = {}): Promise<Response> {
    const headers = new Headers(init.headers || {});
    const cookie = this.cookieHeader();
    if (cookie) headers.set('Cookie', cookie);
    let body: any;
    if (init.json !== undefined) { headers.set('Content-Type', 'application/json'); body = JSON.stringify(init.json); }
    else if (init.text !== undefined) { body = init.text; }
    else if (init.form) { body = init.form; }
    const res = await fetch(this.base + url, { method, headers, body, redirect: 'manual' });
    this.storeCookies(res);
    return res;
  }

  async call(method: string, url: string, init: RequestInitLite = {}): Promise<{ status: number; data: any }> {
    const res = await this.raw(method, url, init);
    const text = await res.text();
    let data: any = null;
    if (text) { try { data = JSON.parse(text); } catch { data = text; } }
    return { status: res.status, data };
  }

  get(url: string, init?: RequestInitLite) { return this.call('GET', url, init); }
  post(url: string, json?: unknown, init?: RequestInitLite) { return this.call('POST', url, { ...init, json: json === undefined ? {} : json }); }
  put(url: string, json: unknown) { return this.call('PUT', url, { json }); }
  patch(url: string, json: unknown) { return this.call('PATCH', url, { json }); }
  delete(url: string) { return this.call('DELETE', url); }

  async upload(file: Uint8Array, filename: string, kind: string, type = 'image/png') {
    const form = new FormData();
    form.append('file', new Blob([file as any], { type }), filename);
    return this.call('POST', `/api/assets?kind=${encodeURIComponent(kind)}`, { form });
  }
}

test('security, slug, signing, rate limiter and PNG helpers', () => {
  const hash = hashPassword('correct-horse-1');
  assert.ok(hash.startsWith('scrypt$'));
  assert.notEqual(hash, 'correct-horse-1');
  assert.equal(verifyPassword('correct-horse-1', hash), true);
  assert.equal(verifyPassword('wrong-password', hash), false);
  assert.equal(verifyPassword('correct-horse-1', 'garbage'), false);

  assert.equal(slugify('  Héllo, World!  '), 'hello-world');
  assert.equal(slugify('!!!', 'tour'), 'tour');
  assert.equal(slugify('Lakeside Glass Pavilion'), 'lakeside-glass-pavilion');

  const signed = signValue('tour-1:1700', 's3cret');
  assert.equal(verifySignedValue(signed, 's3cret'), 'tour-1:1700');
  assert.equal(verifySignedValue(signed, 'another-secret'), null);
  assert.equal(verifySignedValue(signed + 'x', 's3cret'), null);
  assert.equal(verifySignedValue('no-dot', 's3cret'), null);

  const limiter = new RateLimiter();
  assert.equal(limiter.check('k', 2, 60_000).allowed, true);
  assert.equal(limiter.check('k', 2, 60_000).allowed, true);
  const blocked = limiter.check('k', 2, 60_000);
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSec >= 1);
  assert.equal(limiter.check('other', 2, 60_000).allowed, true);
  limiter.reset();
  assert.equal(limiter.check('k', 2, 60_000).allowed, true);

  const image = encodePng(12, 6, new Uint8Array(12 * 6 * 4).fill(128));
  const info = imageSize(image);
  assert.equal(info.width, 12);
  assert.equal(info.height, 6);
  assert.equal(info.type, 'png');
});

test('Panocraft API — end-to-end', async (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'panocraft-test-'));
  const config = loadConfig({
    dataDir: tmp, dbFile: path.join(tmp, 'test.sqlite'), secret: 'test-secret-'.repeat(6),
    publicUrl: '', corsOrigins: ['http://allowed.example'], cookieSecure: false, logRequests: false, webDir: null,
  });
  const instance = createApp(config);
  const server = instance.app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', () => resolve()));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  const anon = new Client(base);
  const alice = new Client(base);
  const bob = new Client(base);
  const admin = new Client(base);
  const visitor = new Client(base);

  let alicePanoA: any; let alicePanoB: any; let aliceImage: any;
  let bobPano: any; let bobPrivate: any;
  let tour: any; let tourId = '';
  let lakeNotesId = '';
  let secretId = '';
  let publisherAssetId = '';
  let publisherProjectId = '';

  try {
    await t.test('health, meta and unknown API routes', async () => {
      const health = await anon.get('/api/health');
      assert.equal(health.status, 200);
      assert.equal(health.data.ok, true);
      assert.equal(health.data.database, 'ok');
      assert.equal(health.data.hostedViewer, true);
      assert.ok(health.data.version);

      const meta = await anon.get('/api/meta');
      assert.equal(meta.data.name, 'Panocraft API');
      assert.ok(meta.data.categories.some((c: any) => c.id === 'hospitality'));
      assert.equal(meta.data.features.publisherSync, true);
      assert.equal(meta.data.features.passwordTours, true);
      assert.equal(meta.data.limits.maxUploadMb, 64);

      const missing = await anon.get('/api/does-not-exist');
      assert.equal(missing.status, 404);
      assert.equal(missing.data.error.code, 'not_found');
      assert.ok(missing.data.requestId);
    });

    await t.test('registration, login, profile, logout and password change', async () => {
      const invalid = await anon.post('/api/auth/register', { email: 'not-an-email', name: 'A', password: 'abcd1234' });
      assert.equal(invalid.status, 422);
      assert.equal(invalid.data.error.code, 'unprocessable');
      assert.ok(Array.isArray(invalid.data.error.details));

      const weak = await anon.post('/api/auth/register', { email: 'weak@example.com', name: 'Weak', password: 'short' });
      assert.equal(weak.status, 422);
      assert.equal(weak.data.error.code, 'weak_password');

      const regRes = await alice.raw('POST', '/api/auth/register', { json: { email: ' Alice@Example.com ', name: 'Alice', password: 'alice-pass-1' } });
      assert.equal(regRes.status, 201);
      assert.match(regRes.headers.get('set-cookie') || '', /pc_session=.*HttpOnly/i);
      const reg = { data: await regRes.json() } as { data: any };
      assert.equal(reg.data.user.email, 'alice@example.com');
      assert.equal(reg.data.user.name, 'Alice');
      assert.equal(reg.data.stats.tours, 0);
      assert.ok(alice.cookies.has('pc_session'));

      const dup = await anon.post('/api/auth/register', { email: 'alice@example.com', name: 'Other', password: 'alice-pass-2' });
      assert.equal(dup.status, 409);
      assert.equal(dup.data.error.code, 'conflict');

      const me = await alice.get('/api/auth/me');
      assert.equal(me.data.user.email, 'alice@example.com');
      assert.equal(me.data.stats.tours, 0);

      const renamed = await alice.patch('/api/auth/me', { name: 'Alice Updated' });
      assert.equal(renamed.data.user.name, 'Alice Updated');

      assert.equal((await alice.post('/api/auth/logout')).status, 200);
      assert.equal(alice.cookies.has('pc_session'), false);
      assert.equal((await alice.get('/api/auth/me')).data.user, null);

      const wrong = await anon.post('/api/auth/login', { email: 'alice@example.com', password: 'not-the-password' });
      assert.equal(wrong.status, 401);
      assert.equal(wrong.data.error.code, 'invalid_credentials');

      const login = await alice.post('/api/auth/login', { email: 'ALICE@example.com', password: 'alice-pass-1' });
      assert.equal(login.status, 200);
      assert.equal(login.data.user.name, 'Alice Updated');

      const changed = await alice.post('/api/auth/password', { currentPassword: 'wrong', newPassword: 'alice-pass-2' });
      assert.equal(changed.status, 400);
      const okChange = await alice.post('/api/auth/password', { currentPassword: 'alice-pass-1', newPassword: 'alice-pass-2' });
      assert.equal(okChange.status, 200);
      // Old session cookie was invalidated; the response sets a fresh one.
      assert.equal((await alice.get('/api/auth/me')).data.user.email, 'alice@example.com');

      assert.equal((await bob.post('/api/auth/register', { email: 'bob@example.com', name: 'Bob', password: 'bob-pass-123' })).status, 201);
      createUser(instance.db, { email: 'admin@example.com', name: 'Admin', password: 'admin-pass-123', role: 'admin' });
      assert.equal((await admin.post('/api/auth/login', { email: 'admin@example.com', password: 'admin-pass-123' })).data.user.role, 'admin');
    });

    await t.test('authentication guard, origin/CSRF checks and JSON errors', async () => {
      assert.equal((await anon.get('/api/tours')).status, 401);
      assert.equal((await anon.post('/api/tours', { title: 'No auth' })).status, 401);
      assert.equal((await anon.post('/api/tours', { title: 'No auth' })).data.error.code, 'unauthorized');

      const evil = await alice.post('/api/tours', { title: 'From evil' }, { headers: { Origin: 'http://evil.example' } });
      assert.equal(evil.status, 403);
      assert.equal(evil.data.error.code, 'bad_origin');

      const allowed = await alice.raw('GET', '/api/health', { headers: { Origin: 'http://allowed.example' } });
      assert.equal(allowed.headers.get('access-control-allow-origin'), 'http://allowed.example');
      assert.equal(allowed.headers.get('access-control-allow-credentials'), 'true');
      const disallowed = await anon.raw('GET', '/api/health', { headers: { Origin: 'http://evil.example' } });
      assert.equal(disallowed.headers.get('access-control-allow-origin'), null);

      const badJson = await anon.call('POST', '/api/auth/login', { text: '{bad json', headers: { 'Content-Type': 'application/json' } });
      assert.equal(badJson.status, 400);
      assert.equal(badJson.data.error.code, 'invalid_json');
    });

    await t.test('asset uploads: validation, dimension checks, dedupe and access control', async () => {
      const noFile = await alice.call('POST', '/api/assets?kind=panorama', {});
      assert.equal(noFile.status, 400);
      assert.equal(noFile.data.error.code, 'bad_request');

      const notImage = await alice.upload(new TextEncoder().encode('this is not an image at all'), 'notes.txt', 'panorama', 'text/plain');
      assert.equal(notImage.status, 422);
      assert.equal(notImage.data.error.code, 'unsupported_image');

      const tiny = await alice.upload(png(300, 150), 'tiny.png', 'panorama');
      assert.equal(tiny.status, 422);
      assert.equal(tiny.data.error.code, 'panorama_too_small');

      const badRatio = await alice.upload(png(1024, 700), 'bad-ratio.png', 'panorama');
      assert.equal(badRatio.status, 422);
      assert.equal(badRatio.data.error.code, 'not_equirectangular');

      const first = await alice.upload(png(1024, 512, 40, 120, 160), 'deck.png', 'panorama');
      assert.equal(first.status, 201);
      assert.equal(first.data.asset.kind, 'panorama');
      assert.equal(first.data.asset.width, 1024);
      assert.equal(first.data.asset.height, 512);
      assert.equal(first.data.asset.mime, 'image/png');
      assert.match(first.data.asset.sha256, /^[0-9a-f]{64}$/);
      assert.equal(first.data.asset.url, `/api/assets/${first.data.asset.id}`);
      alicePanoA = first.data.asset;

      const again = await alice.upload(png(1024, 512, 40, 120, 160), 'deck-copy.png', 'panorama');
      assert.equal(again.status, 201);
      assert.equal(again.data.asset.id, alicePanoA.id, 'identical uploads dedupe to the same asset');

      const second = await alice.upload(png(1024, 512, 200, 90, 40), 'hall.png', 'panorama');
      assert.equal(second.status, 201);
      alicePanoB = second.data.asset;

      const image = await alice.upload(png(100, 100, 10, 10, 10), 'logo.png', 'image');
      assert.equal(image.status, 201);
      assert.equal(image.data.asset.kind, 'image');
      aliceImage = image.data.asset;

      const bobUpload = await bob.upload(png(1024, 512, 20, 200, 90), 'bob-pano.png', 'panorama');
      assert.equal(bobUpload.status, 201);
      bobPano = bobUpload.data.asset;
      const bobPrivateUpload = await bob.upload(png(1024, 512, 220, 220, 20), 'bob-private.png', 'publisher');
      assert.equal(bobPrivateUpload.status, 201);
      bobPrivate = bobPrivateUpload.data.asset;

      // Private assets are invisible to others.
      assert.equal((await anon.get(`/api/assets/${alicePanoA.id}`)).status, 404);
      assert.equal((await bob.get(`/api/assets/${alicePanoA.id}`)).status, 404);
      assert.equal((await alice.get(`/api/assets/${bobPano.id}`)).status, 404);
      const own = await bob.raw('GET', `/api/assets/${bobPrivate.id}`);
      assert.equal(own.status, 200);
      assert.equal(own.headers.get('content-type'), 'image/png');
      const etag = own.headers.get('etag');
      assert.ok(etag);
      assert.equal((await own.arrayBuffer()).byteLength > 0, true);
      const cached = await bob.raw('GET', `/api/assets/${bobPrivate.id}`, { headers: { 'If-None-Match': etag as string } });
      assert.equal(cached.status, 304);

      assert.equal((await bob.delete(`/api/assets/${alicePanoA.id}`)).status, 403);
    });

    await t.test('tour creation: sanitization, validation and ownership of assets', async () => {
      const empty = await alice.post('/api/tours', { title: 'Empty Draft' });
      assert.equal(empty.status, 201);
      assert.equal(empty.data.tour.scenes.length, 0);
      assert.equal(empty.data.tour.status, 'draft');
      assert.equal(empty.data.tour.visibility, 'private');
      const publishEmpty = await alice.post(`/api/tours/${empty.data.tour.id}/publish`);
      assert.equal(publishEmpty.status, 422);
      assert.equal(publishEmpty.data.error.code, 'empty_tour');
      assert.equal((await alice.delete(`/api/tours/${empty.data.tour.id}`)).status, 204);

      const crossUser = await alice.post('/api/tours', { title: 'Steal', scenes: [{ name: 'X', assetId: bobPano.id }] });
      assert.equal(crossUser.status, 403);
      assert.equal(crossUser.data.error.code, 'asset_not_owned');

      const notPano = await alice.post('/api/tours', { title: 'Bad asset', scenes: [{ name: 'X', assetId: aliceImage.id }] });
      assert.equal(notPano.status, 422);
      assert.equal(notPano.data.error.code, 'scene_asset_not_panorama');

      const halfCoords = await alice.post('/api/tours', { title: 'Half coords', scenes: [{ name: 'X', assetId: alicePanoA.id, latitude: 24.5 }] });
      assert.equal(halfCoords.status, 422);
      assert.equal(halfCoords.data.error.code, 'incomplete_coordinates');

      const badCategory = await alice.post('/api/tours', { title: 'Cat', category: 'not-a-category' });
      assert.equal(badCategory.status, 422);

      const created = await alice.post('/api/tours', {
        title: 'Harbour Light', visibility: 'private', category: 'hospitality',
        scenes: [
          {
            id: 'deck', name: 'Arrival deck', assetId: alicePanoA.id, heading: 380, latitude: 24.576, longitude: 73.683,
            hotspots: [
              { label: 'Enter hall', targetSceneId: 'hall', yaw: 62, pitch: -3, action: 'navigate' },
              { label: 'Self link', targetSceneId: 'deck', yaw: 0 },
              { label: 'Unsafe', action: 'url', actionUrl: 'javascript:alert(1)', yaw: 10 },
              { id: 'link-ok', label: 'Website', action: 'url', actionUrl: 'https://example.com/info', icon: 'star', yaw: 20, width: 9999, tint: 'red' },
              { label: 'Ghost', targetSceneId: 'missing', yaw: 30, action: 'navigate' },
            ],
          },
          {
            id: 'hall', name: 'Glass hall', assetId: alicePanoB.id, heading: -10,
            hotspots: [{ label: 'Back to deck', targetSceneId: 'deck', yaw: -128, pitch: -2, action: 'navigate' }],
          },
        ],
      });
      assert.equal(created.status, 201);
      tour = created.data.tour;
      tourId = tour.id;
      assert.equal(tour.slug, 'harbour-light');
      assert.equal(tour.status, 'draft');
      assert.equal(tour.hasPassword, false);
      assert.equal(tour.startSceneId, 'deck');
      assert.equal(tour.scenes.length, 2);
      assert.equal(tour.scenes[0].heading, 20, 'heading normalizes into 0..360');
      assert.equal(tour.scenes[0].width, 1024);
      assert.equal(tour.scenes[0].imageUrl.startsWith(`/api/assets/${alicePanoA.id}`), true);
      assert.equal(tour.coverUrl.startsWith(`/api/assets/${alicePanoA.id}`), true, 'private drafts reference owner-only asset URLs');
      assert.ok(tour.hostedUrl.endsWith('/t/harbour-light'));

      const deckHotspots = tour.scenes[0].hotspots;
      assert.equal(deckHotspots.length, 5);
      assert.equal(deckHotspots[0].action, 'navigate');
      assert.equal(deckHotspots[0].targetSceneId, 'hall');
      assert.equal(deckHotspots[0].id.length > 0, true);
      assert.equal(deckHotspots[1].targetSceneId, '');
      assert.equal(deckHotspots[1].action, 'none');
      assert.equal(deckHotspots[2].action, 'none');
      assert.equal(deckHotspots[2].actionUrl, '');
      assert.equal(deckHotspots[3].id, 'link-ok');
      assert.equal(deckHotspots[3].actionUrl, 'https://example.com/info');
      assert.equal(deckHotspots[3].width, 120);
      assert.equal(deckHotspots[3].tint, '#e0c45d');
      assert.equal(deckHotspots[4].action, 'none');
      assert.equal(deckHotspots[4].targetSceneId, '');
      assert.equal(tour.scenes[1].hotspots[0].targetSceneId, 'deck');

      // Slugs stay unique across tours.
      const second = await alice.post('/api/tours', { title: 'Harbour Light' });
      assert.equal(second.status, 201);
      assert.equal(second.data.tour.slug, 'harbour-light-2');
      await alice.delete(`/api/tours/${second.data.tour.id}`);

      // Owner can read, others cannot.
      assert.equal((await alice.get(`/api/tours/${tourId}`)).status, 200);
      assert.equal((await bob.get(`/api/tours/${tourId}`)).status, 404);
      assert.equal((await bob.put(`/api/tours/${tourId}`, { title: 'Hijack' })).status, 403);
      assert.equal((await bob.post(`/api/tours/${tourId}/publish`)).status, 403);
      assert.equal((await bob.delete(`/api/tours/${tourId}`)).status, 403);
      assert.equal((await bob.get(`/api/tours/${tourId}/stats`)).status, 404);
    });

    await t.test('update, publish, hosted viewer, explore gallery and stats', async () => {
      const updated = await alice.put(`/api/tours/${tourId}`, {
        title: 'Harbour Light', description: 'A glass pavilion glowing at sunset.', category: 'hospitality',
        tags: ['Lake', ' architecture ', 'lake!!'], visibility: 'public',
      });
      assert.equal(updated.status, 200);
      assert.deepEqual(updated.data.tour.tags, ['lake', 'architecture']);

      const published = await alice.post(`/api/tours/${tourId}/publish`);
      assert.equal(published.status, 200);
      assert.equal(published.data.tour.status, 'published');
      assert.ok(published.data.tour.publishedAt > 0);
      assert.equal(published.data.tour.hostedUrl, `${base}/t/harbour-light`);
      assert.equal(published.data.tour.embedUrl, `${base}/embed/harbour-light`);
      assert.equal(published.data.tour.coverUrl.startsWith('/api/public/tours/harbour-light/cover'), true);

      // Public configuration and readable assets.
      const pubConfig = await anon.get('/api/public/tours/harbour-light/config');
      assert.equal(pubConfig.status, 200);
      assert.equal(pubConfig.data.locked, false);
      assert.equal(pubConfig.data.title, 'Harbour Light');
      assert.equal(pubConfig.data.ownerName, 'Alice Updated');
      assert.equal(pubConfig.data.startSceneId, 'deck');
      assert.equal(pubConfig.data.scenes.length, 2);
      assert.equal(pubConfig.data.scenes[0].imageUrl, '/api/public/tours/harbour-light/scenes/deck/image?v=' + published.data.tour.updatedAt);
      assert.equal(pubConfig.data.scenes[0].hotspots[0].targetSceneId, 'hall');

      const sceneImage = await anon.raw('GET', '/api/public/tours/harbour-light/scenes/deck/image');
      assert.equal(sceneImage.status, 200);
      assert.equal(sceneImage.headers.get('content-type'), 'image/png');
      assert.ok((await sceneImage.arrayBuffer()).byteLength > 0);
      assert.equal((await anon.raw('GET', '/api/public/tours/harbour-light/cover')).status, 200);
      assert.equal((await anon.get('/api/public/tours/harbour-light/scenes/nope/image')).status, 404);

      const publicAsset = await anon.raw('GET', `/api/assets/${alicePanoA.id}`);
      assert.equal(publicAsset.status, 200, 'assets used by a published public tour become publicly readable');
      assert.match(publicAsset.headers.get('cache-control') || '', /public/);
      assert.equal((await anon.get(`/api/assets/${aliceImage.id}`)).status, 404, 'unreferenced assets stay private');

      // Explore.
      const explore = await anon.get('/api/explore/tours');
      assert.equal(explore.status, 200);
      assert.equal(explore.data.total, 1);
      const card = explore.data.items[0];
      assert.equal(card.slug, 'harbour-light');
      assert.equal(card.ownerName, 'Alice Updated');
      assert.equal(card.sceneCount, 2);
      assert.equal(card.category, 'hospitality');
      assert.deepEqual(card.tags, ['lake', 'architecture']);
      assert.equal(card.coverUrl.startsWith('/api/public/tours/harbour-light/cover'), true);
      assert.equal(card.hostedUrl, `${base}/t/harbour-light`);

      assert.equal((await anon.get('/api/explore/tours?category=hospitality')).data.total, 1);
      assert.equal((await anon.get('/api/explore/tours?category=education')).data.total, 0);
      assert.equal((await anon.get('/api/explore/tours?q=pavilion')).data.total, 1, 'searches description');
      assert.equal((await anon.get('/api/explore/tours?q=Alice')).data.total, 1, 'searches owner name');
      assert.equal((await anon.get('/api/explore/tours?q=zzzz')).data.total, 0);
      assert.equal((await anon.get('/api/explore/tours?q=%25')).data.total, 0, 'LIKE wildcards are escaped');
      assert.equal((await anon.get('/api/explore/tours?limit=1&page=1')).data.items.length, 1);
      assert.equal((await anon.get('/api/explore/tours?sort=newest')).data.total, 1);
      const categories = await anon.get('/api/explore/categories');
      assert.equal(categories.data.categories.find((c: any) => c.id === 'hospitality').count, 1);

      // Viewer HTML pages count views.
      const hosted = await anon.raw('GET', '/t/harbour-light');
      assert.equal(hosted.status, 200);
      assert.match(hosted.headers.get('content-type') || '', /text\/html/);
      const html = await hosted.text();
      assert.ok(html.includes('Harbour Light'));
      assert.ok(html.includes('/pannellum/pannellum.js'));
      assert.ok(html.includes('/api/public/tours/harbour-light/config'));
      assert.ok(html.includes('Made with Panocraft'));
      assert.ok(html.includes('id="pc-state"'));

      const embed = await anon.raw('GET', '/embed/harbour-light');
      assert.equal(embed.status, 200);
      assert.match(embed.headers.get('content-security-policy') || '', /frame-ancestors \*/);
      assert.ok((await embed.text()).includes('is-embed'));

      const stats = await alice.get(`/api/tours/${tourId}/stats`);
      assert.equal(stats.status, 200);
      assert.equal(stats.data.stats.totalViews, 2);
      assert.equal(stats.data.stats.embedViews, 1);
      assert.equal(stats.data.stats.series.length, 30);
      assert.equal(stats.data.stats.last30Days, 2);
      assert.ok(stats.data.stats.referrers.length >= 1);
      await anon.raw('GET', '/t/harbour-light');
      await anon.get('/api/public/tours/harbour-light/config');
      assert.equal((await alice.get(`/api/tours/${tourId}/stats`)).data.stats.totalViews, 3, 'config fetches do not inflate views');

      // Pannellum runtime is served for hosted pages.
      const runtime = await anon.raw('GET', '/pannellum/pannellum.js');
      assert.equal(runtime.status, 200);
    });

    await t.test('visibility rules: unlisted, private and draft tours', async () => {
      const lake = await alice.post('/api/tours', {
        title: 'Lake Notes', visibility: 'unlisted',
        scenes: [{ id: 'only', name: 'Only scene', assetId: alicePanoB.id }],
      });
      lakeNotesId = lake.data.tour.id;
      assert.equal((await alice.post(`/api/tours/${lakeNotesId}/publish`)).status, 200);
      assert.equal((await anon.get('/api/public/tours/lake-notes/config')).status, 200);
      assert.equal((await anon.get('/api/explore/tours')).data.total, 1, 'unlisted tours are not in Explore');
      assert.equal((await anon.raw('GET', '/t/lake-notes')).status, 200);

      const secret = await alice.post('/api/tours', {
        title: 'Secret Plans', visibility: 'private', scenes: [{ id: 's', name: 'S', assetId: alicePanoA.id }],
      });
      secretId = secret.data.tour.id;
      await alice.post(`/api/tours/${secretId}/publish`);
      assert.equal((await anon.get('/api/public/tours/secret-plans/config')).status, 404);
      assert.equal((await anon.raw('GET', '/t/secret-plans')).status, 404);
      assert.ok((await (await anon.raw('GET', '/t/secret-plans')).text()).includes('Tour not available'));

      const draft = await alice.post('/api/tours', {
        title: 'Coming Soon', visibility: 'public', scenes: [{ id: 'd', name: 'D', assetId: alicePanoA.id }],
      });
      assert.equal((await anon.get('/api/public/tours/coming-soon/config')).status, 404);
      await alice.delete(`/api/tours/${draft.data.tour.id}`);
      assert.equal((await anon.raw('GET', '/t/not-a-real-tour')).status, 404);
    });

    await t.test('password protection: lock, unlock cookie, expiry on change and removal', async () => {
      const setPw = await alice.post(`/api/tours/${tourId}/password`, { password: 'lake-pass-9' });
      assert.equal(setPw.status, 200);
      assert.equal(setPw.data.tour.hasPassword, true);

      const lockedConfig = await anon.get('/api/public/tours/harbour-light/config');
      assert.equal(lockedConfig.status, 200);
      assert.equal(lockedConfig.data.locked, true);
      assert.equal(lockedConfig.data.scenes, undefined, 'locked responses never include scenes');
      assert.equal((await anon.raw('GET', '/api/public/tours/harbour-light/scenes/deck/image')).status, 403);
      assert.equal((await anon.raw('GET', '/api/public/tours/harbour-light/cover')).status, 403);
      assert.equal((await anon.get(`/api/assets/${alicePanoA.id}`)).status, 404, 'password-protected tours revoke public asset access');
      assert.equal((await anon.get('/api/explore/tours')).data.total, 0, 'password-protected tours are excluded from Explore');

      const wrong = await visitor.post('/api/public/tours/harbour-light/unlock', { password: 'nope-nope' });
      assert.equal(wrong.status, 401);
      assert.equal(wrong.data.error.code, 'invalid_password');
      const right = await visitor.post('/api/public/tours/harbour-light/unlock', { password: 'lake-pass-9' });
      assert.equal(right.status, 200);
      assert.equal(right.data.ok, true);
      assert.ok([...visitor.cookies.keys()].some((name) => name.startsWith('pc_tour_')));

      const unlockedConfig = await visitor.get('/api/public/tours/harbour-light/config');
      assert.equal(unlockedConfig.data.locked, false);
      assert.equal(unlockedConfig.data.scenes.length, 2);
      assert.equal((await visitor.raw('GET', '/api/public/tours/harbour-light/scenes/deck/image')).status, 200);
      assert.equal((await anon.raw('GET', '/api/public/tours/harbour-light/scenes/deck/image')).status, 403, 'unlock is cookie-scoped');

      // Rotating the password invalidates old unlock cookies.
      await alice.post(`/api/tours/${tourId}/password`, { password: 'new-lake-pass-1' });
      assert.equal((await visitor.get('/api/public/tours/harbour-light/config')).data.locked, true);

      const cleared = await alice.post(`/api/tours/${tourId}/password`, { password: null });
      assert.equal(cleared.data.tour.hasPassword, false);
      assert.equal((await anon.get('/api/public/tours/harbour-light/config')).data.locked, false);
      assert.equal((await anon.get(`/api/assets/${alicePanoA.id}`)).status, 200);
      assert.equal((await anon.get('/api/explore/tours')).data.total, 1);
    });

    await t.test('custom slug, duplicate, unpublish and deletion guards', async () => {
      const moved = await alice.patch(`/api/tours/${tourId}/slug`, { slug: 'Harbour Light V2' });
      assert.equal(moved.status, 200);
      assert.equal(moved.data.tour.slug, 'harbour-light-v2');
      assert.equal(moved.data.tour.hostedUrl, `${base}/t/harbour-light-v2`);
      const blankSlug = await alice.patch(`/api/tours/${tourId}/slug`, { slug: '!!!' });
      assert.equal(blankSlug.status, 422);
      const taken = await alice.patch(`/api/tours/${tourId}/slug`, { slug: 'lake-notes' });
      assert.equal(taken.status, 409);
      assert.equal(taken.data.error.code, 'slug_taken');
      assert.equal(taken.data.error.details.suggested, 'lake-notes-2');
      assert.equal((await alice.patch(`/api/tours/${tourId}/slug`, { slug: 'harbour-light' })).status, 200);

      const dup = await alice.post(`/api/tours/${tourId}/duplicate`);
      assert.equal(dup.status, 201);
      assert.equal(dup.data.tour.title, 'Harbour Light copy');
      assert.equal(dup.data.tour.slug, 'harbour-light-copy');
      assert.equal(dup.data.tour.status, 'draft');
      assert.equal(dup.data.tour.scenes.length, 2);
      assert.equal(dup.data.tour.id === tourId, false);
      assert.equal((await alice.delete(`/api/tours/${dup.data.tour.id}`)).status, 204);
      assert.equal((await alice.get(`/api/tours/${dup.data.tour.id}`)).status, 404);

      assert.equal((await alice.post(`/api/tours/${lakeNotesId}/unpublish`)).status, 200);
      assert.equal((await anon.get('/api/public/tours/lake-notes/config')).status, 404);
      assert.equal((await alice.post(`/api/tours/${lakeNotesId}/publish`)).status, 200);

      const inUse = await alice.delete(`/api/assets/${alicePanoA.id}`);
      assert.equal(inUse.status, 409);
      assert.equal(inUse.data.error.code, 'asset_in_use');
    });

    await t.test('publisher cloud sync: dedupe, optimistic concurrency, ownership and assets', async () => {
      const lastTours = await alice.get('/api/tours');
      const before = lastTours.data.tours.length;

      const upload = await alice.upload(png(1024, 512, 80, 60, 160), 'pano-deck.png', 'publisher');
      assert.equal(upload.status, 201);
      publisherAssetId = upload.data.asset.id;

      const clientId = 'alice-device-0001';
      const dataOne = {
        watermark: false, formatVersion: 2,
        photos: [{ id: 'p1', assetId: publisherAssetId, name: 'Arrival deck', heading: 62, latitude: 24.576, longitude: 73.683, connections: ['p2'], googlePhotoId: 'GAoK123', publishStatus: 'published' }],
      };
      const create = await alice.post('/api/publisher/projects', { clientId, name: 'Udaipur shoot', baseRevision: 0, data: dataOne });
      assert.equal(create.status, 201);
      assert.equal(create.data.project.revision, 1);
      assert.equal(create.data.project.photoCount, 1);
      assert.equal(create.data.project.publishedCount, 1);
      assert.equal(create.data.project.data.watermark, false);
      assert.equal(create.data.project.data.photos[0].heading, 62);
      assert.equal(create.data.project.assets[publisherAssetId].url, `/api/assets/${publisherAssetId}`);
      publisherProjectId = create.data.project.id;

      const list = await alice.get('/api/publisher/projects');
      assert.equal(list.data.projects.length, 1);
      assert.equal(list.data.projects[0].revision, 1);
      assert.equal(list.data.projects[0].photoCount, 1);

      const stale = await alice.post('/api/publisher/projects', { clientId, name: 'Udaipur shoot', baseRevision: 0, data: dataOne });
      assert.equal(stale.status, 409);
      assert.equal(stale.data.error.code, 'revision_conflict');
      assert.equal(stale.data.error.details.current.revision, 1);
      assert.equal(stale.data.error.details.current.data.photos[0].id, 'p1');

      const noBase = await alice.post('/api/publisher/projects', { clientId, name: 'Udaipur shoot', data: dataOne });
      assert.equal(noBase.status, 409);
      assert.equal(noBase.data.error.code, 'base_revision_required');

      const dataTwo = {
        watermark: true,
        photos: [
          { id: 'p1', assetId: publisherAssetId, name: 'Arrival deck', heading: 70, publishStatus: 'draft' },
          { id: 'p2', assetId: publisherAssetId, name: 'Glass hall', heading: 140, publishStatus: 'draft' },
        ],
      };
      const second = await alice.post('/api/publisher/projects', { clientId, name: 'Udaipur shoot — day 2', baseRevision: 1, data: dataTwo });
      assert.equal(second.status, 200);
      assert.equal(second.data.project.revision, 2);
      assert.equal(second.data.project.photoCount, 2);
      assert.equal(second.data.project.publishedCount, 0);
      assert.equal(second.data.project.name, 'Udaipur shoot — day 2');

      const forced = await alice.post('/api/publisher/projects', { clientId, name: 'Forced', baseRevision: 0, force: true, data: dataTwo });
      assert.equal(forced.status, 200);
      assert.equal(forced.data.project.revision, 3);

      const unknownAsset = await alice.post('/api/publisher/projects', { clientId, name: 'Bad', baseRevision: 3, data: { photos: [{ id: 'x', assetId: 'does-not-exist' }] } });
      assert.equal(unknownAsset.status, 422);
      assert.equal(unknownAsset.data.error.code, 'invalid_asset');
      const foreignAsset = await alice.post('/api/publisher/projects', { clientId, name: 'Bad', baseRevision: 3, data: { photos: [{ id: 'x', assetId: bobPano.id }] } });
      assert.equal(foreignAsset.status, 422);
      assert.equal(foreignAsset.data.error.code, 'invalid_asset');

      const detail = await alice.get(`/api/publisher/projects/${publisherProjectId}`);
      assert.equal(detail.status, 200);
      assert.equal(detail.data.project.revision, 3);
      assert.equal(detail.data.project.data.photos.length, 2);

      // Isolation between users.
      assert.equal((await bob.get(`/api/publisher/projects/${publisherProjectId}`)).status, 404);
      assert.equal((await bob.delete(`/api/publisher/projects/${publisherProjectId}`)).status, 404);
      assert.equal((await bob.get('/api/publisher/projects')).data.projects.length, 0);
      const bobCreate = await bob.post('/api/publisher/projects', { clientId, name: 'Bob project', baseRevision: 0, data: { photos: [] } });
      assert.equal(bobCreate.status, 201);
      assert.equal((await alice.get(`/api/publisher/projects/${publisherProjectId}`)).data.project.name, 'Forced');

      // Asset deletion guard while referenced by a publisher project.
      const guard = await alice.delete(`/api/assets/${publisherAssetId}`);
      assert.equal(guard.status, 409);
      assert.equal(guard.data.error.code, 'asset_in_use');
      assert.equal(guard.data.error.details.publisherProjectId, publisherProjectId);

      assert.equal((await alice.delete(`/api/publisher/projects/${publisherProjectId}`)).status, 204);
      assert.equal((await alice.get(`/api/publisher/projects/${publisherProjectId}`)).status, 404);
      const deletedRemote = await alice.post('/api/publisher/projects', { clientId, name: 'Forced', baseRevision: 3, data: dataTwo });
      assert.equal(deletedRemote.status, 409);
      assert.equal(deletedRemote.data.error.details.current, null);

      assert.equal((await alice.delete(`/api/assets/${publisherAssetId}`)).status, 204);
      assert.equal((await alice.get(`/api/assets/${publisherAssetId}`)).status, 404);
      assert.equal((await alice.get('/api/tours')).data.tours.length, before, 'publisher sync never creates cloud tours');
    });

    await t.test('admin dashboard, featured ordering and moderation', async () => {
      assert.equal((await alice.get('/api/admin/overview')).status, 403);
      assert.equal((await bob.get('/api/admin/overview')).data.error.code, 'forbidden');

      // Add a second public tour so ordering can be observed.
      const second = await alice.post('/api/tours', {
        title: 'Second Public', visibility: 'public', category: 'retail',
        scenes: [{ id: 'a', name: 'A', assetId: alicePanoB.id }],
      });
      assert.equal(second.status, 201);
      const secondId = second.data.tour.id;
      assert.equal((await alice.post(`/api/tours/${secondId}/publish`)).status, 200);

      const overview = await admin.get('/api/admin/overview');
      assert.equal(overview.status, 200);
      assert.ok(overview.data.overview.users >= 3);
      assert.ok(overview.data.overview.tours >= 3);
      assert.ok(overview.data.overview.publishedTours >= 2);
      assert.ok(overview.data.overview.assets >= 5);
      assert.ok(overview.data.overview.assetBytes > 0);
      assert.ok(Array.isArray(overview.data.recentTours));
      assert.ok(Array.isArray(overview.data.recentUsers));

      const search = await admin.get('/api/admin/tours?q=harbour');
      assert.equal(search.status, 200);
      assert.equal(search.data.tours.length, 1);
      assert.equal(search.data.tours[0].slug, 'harbour-light');
      assert.equal(search.data.tours[0].owner.email, 'alice@example.com');

      const newestFirst = await anon.get('/api/explore/tours?sort=newest');
      assert.equal(newestFirst.data.items[0].slug, 'second-public');

      const featured = await admin.patch(`/api/admin/tours/${tourId}`, { featured: true });
      assert.equal(featured.status, 200);
      assert.equal(featured.data.tour.featured, true);
      const trending = await anon.get('/api/explore/tours');
      assert.equal(trending.data.total, 2);
      assert.equal(trending.data.items[0].slug, 'harbour-light', 'featured tours rank first in trending');

      const remove = await admin.delete(`/api/admin/tours/${secondId}`);
      assert.equal(remove.status, 204);
      assert.equal((await anon.get('/api/public/tours/second-public/config')).status, 404);
      assert.equal((await anon.get('/api/explore/tours')).data.total, 1);
      assert.equal((await alice.post(`/api/tours/${tourId}/unpublish`)).status, 200);
      assert.equal((await alice.post(`/api/tours/${tourId}/publish`)).status, 200);

      // Duplicate slugs and bad payloads are rejected consistently.
      const badUpdate = await alice.put(`/api/tours/${tourId}`, { category: 'nonsense' });
      assert.equal(badUpdate.status, 422);
    });
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    instance.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
