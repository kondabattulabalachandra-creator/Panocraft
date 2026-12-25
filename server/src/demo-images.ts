import zlib from 'node:zlib';

/* ------------------------------------------------------------------ */
/* Minimal PNG encoder (RGBA, 8-bit, no interlace) built on node:zlib. */
/* ------------------------------------------------------------------ */

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buffer: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buffer.length; i++) c = CRC_TABLE[(c ^ buffer[i]!) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const typeBuffer = Buffer.from(type, 'latin1');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])), 0);
  return Buffer.concat([length, typeBuffer, data, crc]);
}

export function encodePng(width: number, height: number, rgba: Uint8Array): Buffer {
  if (rgba.length !== width * height * 4) throw new Error('RGBA buffer size does not match width × height.');
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  const source = Buffer.from(rgba.buffer, rgba.byteOffset, rgba.byteLength);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // filter type: none
    source.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8; header[9] = 6; header[10] = 0; header[11] = 0; header[12] = 0;
  const idat = zlib.deflateSync(raw, { level: 6 });
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', header),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

/* ------------------------------------------------------------------ */
/* Stylized equirectangular panorama painter for demo/seed content.    */
/* ------------------------------------------------------------------ */

type Rgb = [number, number, number];

export interface PortalSpec {
  /** Compass yaw in degrees where the landmark sits. 0 = centre of the image, positive to the right. */
  yaw: number;
  color: Rgb;
}

export type ThemeName = 'lagoon' | 'amber' | 'graphite' | 'terracotta' | 'violet' | 'meadow' | 'foundry';

interface Theme {
  top: Rgb; horizon: Rgb; groundFar: Rgb; groundNear: Rgb; ridge: Rgb; portal: Rgb;
}

const THEMES: Record<ThemeName, Theme> = {
  lagoon: { top: [8, 28, 54], horizon: [250, 176, 104], groundFar: [42, 84, 92], groundNear: [7, 20, 28], ridge: [22, 42, 58], portal: [52, 198, 192] },
  amber: { top: [46, 28, 62], horizon: [255, 170, 92], groundFar: [110, 74, 62], groundNear: [24, 14, 16], ridge: [72, 42, 58], portal: [240, 186, 92] },
  graphite: { top: [10, 18, 34], horizon: [92, 128, 168], groundFar: [42, 54, 72], groundNear: [8, 12, 20], ridge: [24, 34, 52], portal: [118, 176, 255] },
  terracotta: { top: [58, 34, 44], horizon: [255, 190, 130], groundFar: [128, 86, 64], groundNear: [30, 18, 14], ridge: [88, 56, 56], portal: [255, 148, 110] },
  violet: { top: [22, 16, 54], horizon: [214, 150, 196], groundFar: [76, 62, 104], groundNear: [16, 12, 30], ridge: [44, 34, 82], portal: [204, 160, 255] },
  meadow: { top: [34, 86, 128], horizon: [206, 228, 196], groundFar: [72, 112, 78], groundNear: [14, 32, 22], ridge: [46, 78, 78], portal: [186, 232, 156] },
  foundry: { top: [12, 26, 36], horizon: [126, 170, 178], groundFar: [58, 78, 86], groundNear: [10, 16, 20], ridge: [28, 48, 58], portal: [246, 170, 86] },
};

export interface PanoramaOptions {
  theme: ThemeName;
  width?: number;
  height?: number;
  sunYaw?: number;
  portals?: PortalSpec[];
  /** Deterministic seed for cloud and ridge phases. */
  seed?: number;
}

const clamp = (value: number, min = 0, max = 1) => Math.max(min, Math.min(max, value));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const mixRgb = (a: Rgb, b: Rgb, t: number): Rgb => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];

export function renderPanorama(options: PanoramaOptions): Uint8Array {
  const width = options.width ?? 3072;
  const height = options.height ?? 1536;
  const theme = THEMES[options.theme];
  const pixels = new Uint8Array(width * height * 4);
  const horizon = Math.floor(height * 0.52);
  const seed = options.seed ?? 1;
  const sunYaw = options.sunYaw ?? 15;
  const sunX = (((sunYaw / 360 + 0.5) % 1 + 1) % 1) * width;
  const sunRadius = height * 0.042;
  const sunY = horizon - height * 0.17;

  const put = (x: number, y: number, r: number, g: number, b: number, alpha = 1) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return;
    const index = (y * width + x) * 4;
    if (alpha >= 1) { pixels[index] = r; pixels[index + 1] = g; pixels[index + 2] = b; pixels[index + 3] = 255; return; }
    pixels[index] = mix(pixels[index]!, r, alpha);
    pixels[index + 1] = mix(pixels[index + 1]!, g, alpha);
    pixels[index + 2] = mix(pixels[index + 2]!, b, alpha);
    pixels[index + 3] = 255;
  };

  // Pass 1: sky, sun, haze, ground.
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let dx = x - sunX;
      if (dx > width / 2) dx -= width; else if (dx < -width / 2) dx += width;
      if (y < horizon) {
        const t = y / horizon;
        let color = mixRgb(theme.top, theme.horizon, Math.pow(t, 2.1));
        // Sun glow
        const glow = Math.exp(-Math.pow(dx / (width * 0.075), 2)) * Math.exp(-Math.pow((horizon - y) / (height * 0.24), 2));
        color = mixRgb(color, [255, 232, 190], glow * 0.72);
        // Sun disc
        const disc = Math.hypot(dx, y - sunY);
        if (disc < sunRadius * 1.6) {
          const edge = clamp(1 - (disc - sunRadius) / (sunRadius * 0.6));
          color = mixRgb(color, [255, 244, 214], edge * edge);
        }
        // Soft cloud bands
        const band = Math.sin(x * 0.0045 + seed * 1.7 + Math.sin(y * 0.02 + seed) * 1.4) * 0.5 + 0.5;
        const altitude = clamp(1 - Math.abs(y - horizon * 0.42) / (horizon * 0.34));
        const clouds = clamp((band - 0.62) * 3.2) * altitude * 0.38;
        if (clouds > 0.01) color = mixRgb(color, [255, 226, 206], clouds);
        put(x, y, color[0], color[1], color[2]);
      } else {
        const t = (y - horizon) / Math.max(1, height - horizon - 1);
        let color = mixRgb(theme.groundFar, theme.groundNear, Math.pow(t, 0.62));
        // Warm reflection column below the sun
        const reflection = Math.exp(-Math.pow(dx / (width * 0.05), 2)) * Math.pow(1 - t, 2.2) * 0.5;
        color = mixRgb(color, [255, 196, 128], reflection);
        // Subtle horizontal ground sheen
        const sheen = Math.exp(-Math.pow((1 - t) * 16, 2)) * 0.22;
        color = mixRgb(color, theme.horizon, sheen);
        put(x, y, color[0], color[1], color[2]);
      }
    }
  }

  // Pass 2: distant ridges (wrapped across the seam).
  for (let ridgeIndex = 0; ridgeIndex < 2; ridgeIndex++) {
    const frequency = ridgeIndex === 0 ? 0.0026 : 0.0052;
    const amplitude = height * (ridgeIndex === 0 ? 0.075 : 0.045);
    const phase = seed * (ridgeIndex + 1) * 0.9;
    const ridgeColor = mixRgb(theme.ridge, theme.horizon, ridgeIndex === 0 ? 0.28 : 0.1);
    for (let x = 0; x < width; x++) {
      const ridgeHeight = amplitude * (0.45 + 0.35 * Math.sin(x * frequency + phase) + 0.2 * Math.sin(x * frequency * 2.7 + phase * 2.1) + 0.12 * Math.sin(x * frequency * 6.3 + phase * 0.7));
      const top = Math.max(0, Math.floor(horizon - ridgeHeight));
      for (let y = top; y < horizon; y++) {
        const a = clamp((y - top) / 6) * 0.88;
        put(x, y, ridgeColor[0], ridgeColor[1], ridgeColor[2], a);
      }
    }
  }

  // Pass 3: horizon haze line.
  for (let x = 0; x < width; x++) {
    for (let dy = -3; dy <= 5; dy++) {
      const a = Math.exp(-Math.pow(dy / 2.6, 2)) * 0.32;
      put(x, horizon + dy, theme.horizon[0], theme.horizon[1], theme.horizon[2], a);
    }
  }

  // Pass 4: portals (landmarks) — tall arch-shaped doorways.
  for (const portal of options.portals ?? []) {
    const centerX = ((((portal.yaw / 360 + 0.5) % 1) + 1) % 1) * width;
    const portalWidth = width * 0.052;
    const portalHeight = height * 0.36;
    const baseY = horizon + height * 0.055;
    const topY = baseY - portalHeight;
    const half = portalWidth / 2;
    const capHeight = half * 1.15;

    for (let xOff = -Math.ceil(half + 10); xOff <= Math.ceil(half + 10); xOff++) {
      const x = ((Math.round(centerX + xOff) % width) + width) % width;
      for (let y = Math.floor(topY - 12); y <= Math.ceil(baseY + 14); y++) {
        if (y < 0 || y >= height) continue;
        // Inside-shape mask (with rounded arch top)
        let halfWidthAtY: number;
        if (y <= topY + capHeight) {
          const k = clamp((y - topY) / capHeight);
          halfWidthAtY = half * Math.sqrt(Math.max(0, 1 - Math.pow(1 - k, 2)));
        } else {
          halfWidthAtY = half;
        }
        const inside = Math.abs(xOff) <= halfWidthAtY;
        const frame = inside && Math.abs(xOff) > halfWidthAtY - Math.max(3, portalWidth * 0.09);
        // Ambient halo around portal
        const haloDist = Math.abs(xOff) - halfWidthAtY;
        if (!inside && haloDist > 0 && haloDist < 10 && y > topY && y < baseY) {
          const haloAlpha = (1 - haloDist / 10) * 0.22;
          put(x, y, portal.color[0], portal.color[1], portal.color[2], haloAlpha);
          continue;
        }
        if (!inside) continue;
        // Vertical frame body
        if (y > baseY) {
          // Ground glow beneath the doorway
          const glowAlpha = clamp(1 - Math.abs(y - baseY) / 14) * clamp(1 - Math.abs(xOff) / (half + 4)) * 0.28;
          if (glowAlpha > 0) put(x, y, portal.color[0], portal.color[1], portal.color[2], glowAlpha);
          continue;
        }
        if (frame) {
          const shade = 0.72 + 0.28 * Math.sin((xOff + half) * 0.7);
          put(x, y, portal.color[0] * shade, portal.color[1] * shade, portal.color[2] * shade, 0.97);
        } else {
          // Interior: deep gradient glowing toward the floor, with a lighter inner panel.
          const ty = clamp((y - topY) / (portalHeight + 0.001));
          const innerBase: Rgb = [Math.max(4, portal.color[0] * 0.1), Math.max(4, portal.color[1] * 0.1), Math.max(6, portal.color[2] * 0.12)];
          let inner = mixRgb(innerBase, portal.color, 0.1 + 0.38 * ty * ty);
          const panel = Math.abs(xOff) < halfWidthAtY - portalWidth * 0.2 && y > topY + capHeight * 0.75 && y < baseY - portalHeight * 0.16;
          if (panel) inner = mixRgb(inner, portal.color, 0.14);
          // horizontal bar across the middle of the doorway
          if (Math.abs(y - (topY + portalHeight * 0.52)) < 2 && Math.abs(xOff) < half - 5) inner = mixRgb(inner, [250, 246, 236], 0.35);
          put(x, y, inner[0], inner[1], inner[2], 0.97);
        }
      }
    }
  }

  // Pass 5: railing dots along the horizon ring for depth (small decorative pylons).
  for (let i = 0; i < 36; i++) {
    const yaw = -170 + i * (340 / 35);
    const x = ((((yaw / 360 + 0.5) % 1) + 1) % 1) * width;
    const postHeight = height * 0.022;
    for (let dy = 0; dy < postHeight; dy++) {
      const a = 0.5 * (1 - dy / postHeight);
      const shade = mixRgb(theme.portal, theme.ridge, 0.35);
      put(Math.round(x), horizon + 4 + Math.round(dy), shade[0], shade[1], shade[2], a);
      put(Math.round(x) + 1, horizon + 4 + Math.round(dy), shade[0], shade[1], shade[2], a * 0.7);
    }
  }

  // Pass 6: soft vignette at the zenith and nadir for a finished look.
  for (let y = 0; y < height; y++) {
    const topFade = clamp(1 - y / (height * 0.09));
    const bottomFade = clamp(1 - (height - 1 - y) / (height * 0.1));
    const fade = Math.max(topFade, bottomFade) * 0.42;
    if (fade <= 0.005) continue;
    for (let x = 0; x < width; x++) put(x, y, 2, 4, 6, fade);
  }

  return pixels;
}

export function renderDemoPanoramaPng(options: PanoramaOptions): Buffer {
  const width = options.width ?? 3072;
  const height = options.height ?? 1536;
  return encodePng(width, height, renderPanorama({ ...options, width, height }));
}
