import crypto from 'node:crypto';

const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const KEY_LENGTH = 64;

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16);
  const key = crypto.scryptSync(password, salt, KEY_LENGTH, { N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P, maxmem: 64 * 1024 * 1024 });
  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt.toString('hex')}$${key.toString('hex')}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = String(stored || '').split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const N = Number(parts[1]); const r = Number(parts[2]); const p = Number(parts[3]);
  if (![N, r, p].every((n) => Number.isInteger(n) && n > 0)) return false;
  let expected: Buffer;
  try { expected = Buffer.from(parts[5], 'hex'); } catch { return false; }
  if (expected.length === 0) return false;
  let actual: Buffer;
  try {
    actual = crypto.scryptSync(password, Buffer.from(parts[4], 'hex'), expected.length, { N, r, p, maxmem: 128 * 1024 * 1024 });
  } catch { return false; }
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

export function randomToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString('base64url');
}

export function sha256Hex(input: string | Buffer): string {
  return crypto.createHash('sha256').update(input).digest('hex');
}

export function hmac(input: string, secret: string): string {
  return crypto.createHmac('sha256', secret).update(input).digest('base64url');
}

export function signValue(value: string, secret: string): string {
  return `${value}.${hmac(value, secret)}`;
}

/** Returns the verified payload, or null when the signature does not match. */
export function verifySignedValue(signed: string, secret: string): string | null {
  const index = signed.lastIndexOf('.');
  if (index <= 0) return null;
  const value = signed.slice(0, index);
  const signature = signed.slice(index + 1);
  const expected = hmac(value, secret);
  const a = Buffer.from(signature); const b = Buffer.from(expected);
  if (a.length !== b.length) return null;
  return crypto.timingSafeEqual(a, b) ? value : null;
}

export function slugify(input: string, fallback = 'tour'): string {
  const base = String(input || '')
    .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
    .slice(0, 64).replace(/-+$/g, '');
  return base || fallback;
}

export function isStrongEnoughPassword(password: string): boolean {
  return typeof password === 'string' && password.length >= 8 && password.length <= 200 && /[A-Za-z]/.test(password) && /[0-9]/.test(password);
}

export function normalizedEmail(email: string): string {
  return String(email || '').trim().toLowerCase();
}

/** Sliding-window, in-memory rate limiter keyed by caller-supplied bucket strings. */
export class RateLimiter {
  private hits = new Map<string, number[]>();
  private lastSweep = Date.now();

  check(key: string, limit: number, windowMs: number): { allowed: boolean; retryAfterSec: number; remaining: number } {
    const now = Date.now();
    if (now - this.lastSweep > 60_000) {
      this.lastSweep = now;
      for (const [k, list] of this.hits) {
        const kept = list.filter((t) => now - t < windowMs);
        if (kept.length) this.hits.set(k, kept); else this.hits.delete(k);
      }
    }
    const cutoff = now - windowMs;
    const list = (this.hits.get(key) || []).filter((t) => t > cutoff);
    if (list.length >= limit) {
      const retryAfterSec = Math.max(1, Math.ceil((list[0] + windowMs - now) / 1000));
      this.hits.set(key, list);
      return { allowed: false, retryAfterSec, remaining: 0 };
    }
    list.push(now);
    this.hits.set(key, list);
    return { allowed: true, retryAfterSec: 0, remaining: limit - list.length };
  }

  reset(): void {
    this.hits.clear();
  }
}
