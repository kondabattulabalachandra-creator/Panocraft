/**
 * Seeds Panocraft with demo accounts and public tours so Explore, hosted viewing,
 * password protection and the cloud dashboard can be tried immediately.
 *
 *   npm run seed            # create anything missing (idempotent)
 *   npm run seed -- --force # recreate demo tours and reset the demo admin password
 */
import { loadConfig, loadDotEnv, type Config } from './config.js';
import { openDatabase, type Db } from './db.js';
import { renderDemoPanoramaPng, type ThemeName } from './demo-images.js';
import { storeAsset } from './assets.js';
import { hashPassword, slugify } from './security.js';
import { createTour, deleteTour, getTourBySlug, publishTour, type SceneInput } from './tours.js';
import { createUser, findUserByEmail, type UserRow } from './users.js';

interface PortalSpec {
  yaw: number;
  color: string;
  target?: string;
  label?: string;
}

interface SceneSpec {
  id: string;
  name: string;
  theme: ThemeName;
  sunYaw: number;
  heading: number;
  portals: PortalSpec[];
}

interface TourSpec {
  title: string;
  description: string;
  category: string;
  tags: string[];
  lat: number;
  lng: number;
  scenes: SceneSpec[];
}

const TEAL = '#34c6c0';
const GOLD = '#f0b45a';
const SKY = '#8fb4ff';
const CORAL = '#ff9a76';
const LILAC = '#c8a2ff';
const LIME = '#b7e59a';

const DEMO_TOURS: TourSpec[] = [
  {
    title: 'Lakeside Glass Pavilion',
    description: 'A sunset walkthrough of a glass-walled pavilion on the lake — arrival deck, hall of light and an open terrace lounge.',
    category: 'hospitality', tags: ['lake', 'architecture', 'sunset'], lat: 24.576, lng: 73.683,
    scenes: [
      { id: 'deck', name: 'Arrival deck', theme: 'lagoon', sunYaw: 10, heading: 20, portals: [{ yaw: 62, color: TEAL, target: 'hall', label: 'Enter the glass hall' }] },
      { id: 'hall', name: 'Glass hall', theme: 'amber', sunYaw: -40, heading: 62, portals: [{ yaw: -128, color: GOLD, target: 'deck', label: 'Back to arrival deck' }, { yaw: 48, color: CORAL, target: 'terrace', label: 'To the terrace lounge' }] },
      { id: 'terrace', name: 'Terrace lounge', theme: 'violet', sunYaw: 35, heading: 48, portals: [{ yaw: -84, color: LILAC, target: 'hall', label: 'Back to glass hall' }] },
    ],
  },
  {
    title: 'Design District Showroom',
    description: 'A three-room showroom walkthrough: the gallery entrance leads into a lighting studio and out to a sunlit courtyard.',
    category: 'exhibitions', tags: ['design', 'lighting', 'gallery'], lat: 12.9716, lng: 77.5946,
    scenes: [
      { id: 'entrance', name: 'Gallery entrance', theme: 'graphite', sunYaw: 5, heading: 0, portals: [{ yaw: 42, color: SKY, target: 'studio', label: 'Enter lighting studio' }] },
      { id: 'studio', name: 'Lighting studio', theme: 'amber', sunYaw: 30, heading: 42, portals: [{ yaw: -142, color: GOLD, target: 'entrance', label: 'Back to gallery entrance' }, { yaw: 88, color: CORAL, target: 'courtyard', label: 'Step into the courtyard' }] },
      { id: 'courtyard', name: 'Courtyard', theme: 'terracotta', sunYaw: -15, heading: 88, portals: [{ yaw: -104, color: CORAL, target: 'studio', label: 'Back to lighting studio' }] },
    ],
  },
  {
    title: 'Module 7 — Fabrication Floor',
    description: 'Inside a modern fabrication floor: Bay A, the assembly line and the loading dock, connected for a full walkthrough.',
    category: 'industrial', tags: ['factory', 'robotics', 'engineering'], lat: 18.5204, lng: 73.8567,
    scenes: [
      { id: 'baya', name: 'Bay A', theme: 'foundry', sunYaw: -10, heading: 350, portals: [{ yaw: 70, color: GOLD, target: 'assembly', label: 'Walk to the assembly line' }] },
      { id: 'assembly', name: 'Assembly line', theme: 'graphite', sunYaw: 25, heading: 70, portals: [{ yaw: -118, color: SKY, target: 'baya', label: 'Back to Bay A' }, { yaw: 34, color: SKY, target: 'dock', label: 'To the loading dock' }] },
      { id: 'dock', name: 'Loading dock', theme: 'lagoon', sunYaw: -25, heading: 34, portals: [{ yaw: -92, color: TEAL, target: 'assembly', label: 'Back to assembly line' }] },
    ],
  },
  {
    title: 'Old Town Reading Room',
    description: 'A quiet heritage reading room that opens onto a planted atrium — two connected scenes in warm afternoon light.',
    category: 'education', tags: ['library', 'heritage', 'quiet'], lat: 48.8566, lng: 2.3522,
    scenes: [
      { id: 'reading', name: 'Reading room', theme: 'terracotta', sunYaw: 20, heading: 0, portals: [{ yaw: 58, color: GOLD, target: 'atrium', label: 'Walk to the atrium' }] },
      { id: 'atrium', name: 'Atrium', theme: 'meadow', sunYaw: -30, heading: 58, portals: [{ yaw: -126, color: LIME, target: 'reading', label: 'Back to the reading room' }] },
    ],
  },
];

function hexToRgb(hex: string): [number, number, number] {
  const value = hex.replace('#', '');
  return [parseInt(value.slice(0, 2), 16), parseInt(value.slice(2, 4), 16), parseInt(value.slice(4, 6), 16)];
}

function seedTour(db: Db, config: Config, owner: UserRow, spec: TourSpec, baseUrl: string, force: boolean): 'created' | 'skipped' {
  const slug = slugify(spec.title);
  const existing = getTourBySlug(db, slug);
  if (existing) {
    if (!force) return 'skipped';
    deleteTour(db, config, existing.owner_id, existing.id);
  }
  const scenes: SceneInput[] = [];
  for (const [index, scene] of spec.scenes.entries()) {
    const started = Date.now();
    const png = renderDemoPanoramaPng({
      theme: scene.theme, sunYaw: scene.sunYaw, seed: index + 1,
      portals: scene.portals.map((portal) => ({ yaw: portal.yaw, color: hexToRgb(portal.color) })),
    });
    const asset = storeAsset(db, config, { ownerId: owner.id, buffer: png, filename: `${slug}-${scene.id}.png`, kind: 'panorama' });
    const hotspots = scene.portals.filter((portal) => portal.target).map((portal, hotspotIndex) => ({
      id: `${scene.id}-portal-${hotspotIndex}`, label: portal.label || 'Continue', targetSceneId: portal.target,
      pitch: -3, yaw: portal.yaw, action: 'navigate', icon: 'arrow', tint: '#e0c45d',
    }));
    scenes.push({
      id: scene.id, name: scene.name, assetId: asset.id, heading: scene.heading,
      latitude: spec.lat + (index - 1) * 0.00012, longitude: spec.lng + (index - 1) * 0.0002, hotspots,
    });
    console.log(`  · rendered ${scene.name} (${asset.width}×${asset.height}, ${(asset.bytes / 1024).toFixed(0)} KB, ${Date.now() - started} ms)`);
  }
  const tour = createTour(db, config, owner.id, {
    title: spec.title, description: spec.description, category: spec.category, tags: spec.tags,
    visibility: 'public', scenes, settings: { startSceneId: spec.scenes[0]!.id, showControls: true },
  }, baseUrl);
  publishTour(db, config, owner.id, tour.id, baseUrl);
  console.log(`  ✓ published "${spec.title}" (${tour.slug}) with ${scenes.length} scenes`);
  return 'created';
}

loadDotEnv();
const config = loadConfig();
const db = openDatabase(config.dbFile);
const force = process.argv.includes('--force');
const email = (process.env.PANOCRAFT_SEED_EMAIL || 'admin@panocraft.local').toLowerCase();
const password = process.env.PANOCRAFT_SEED_PASSWORD || 'PanocraftDemo1';
const name = process.env.PANOCRAFT_SEED_NAME || 'Panocraft Studio';
const baseUrl = (config.publicUrl || `http://localhost:${config.port}`).replace(/\/+$/, '');

let owner = findUserByEmail(db, email);
let ownerWasCreated = false;
if (!owner) {
  owner = createUser(db, { email, name, password, role: 'admin' });
  ownerWasCreated = true;
} else {
  db.prepare(`UPDATE users SET role = 'admin' WHERE id = ?`).run(owner.id);
  if (force) {
    db.prepare('UPDATE users SET password_hash = ?, name = ?, updated_at = ? WHERE id = ?').run(hashPassword(password), name, Date.now(), owner.id);
  }
}

console.log(`Panocraft seed — data directory: ${config.dataDir}`);
console.log(`Demo account: ${email}${ownerWasCreated ? ' (created)' : force ? ' (password reset)' : ' (existing)'}`);
console.log('');

let created = 0; let skipped = 0;
for (const spec of DEMO_TOURS) {
  console.log(`▸ ${spec.title}`);
  const result = seedTour(db, config, owner, spec, baseUrl, force);
  if (result === 'created') created++; else { skipped++; console.log('  already seeded — use "--force" to recreate'); }
}

const counts = db.prepare(`SELECT COUNT(*) AS tours, SUM(CASE WHEN status = 'published' THEN 1 ELSE 0 END) AS published FROM tours`).get() as { tours: number; published: number };
console.log('');
console.log(`Done. ${created} tour(s) created, ${skipped} skipped. Database now has ${counts.tours} tour(s), ${counts.published} published.`);
if (created > 0 || ownerWasCreated) {
  console.log(`Sign in at ${baseUrl}/Panocraft/#/tours with ${email}${ownerWasCreated || force ? ` / ${password}` : ' (existing password unchanged)'}`);
} else {
  console.log('Everything was already seeded. Demo tours: ' + DEMO_TOURS.map((t) => `${baseUrl}/t/${slugify(t.title)}`).join('  '));
}
db.close();
