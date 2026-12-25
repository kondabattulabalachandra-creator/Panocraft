import crypto from 'node:crypto';
import type { Db } from './db.js';
import { nowMs } from './db.js';
import { ApiError, conflict, notFound } from './http.js';
import { hashPassword, normalizedEmail, randomToken, sha256Hex, verifyPassword } from './security.js';

export interface UserRow {
  id: string;
  email: string;
  name: string;
  password_hash: string;
  role: 'user' | 'admin';
  created_at: number;
  updated_at: number;
}

export interface PublicUser {
  id: string;
  email: string;
  name: string;
  role: 'user' | 'admin';
  createdAt: number;
}

export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export function publicUser(row: UserRow): PublicUser {
  return { id: row.id, email: row.email, name: row.name, role: row.role, createdAt: row.created_at };
}

export function findUserByEmail(db: Db, email: string): UserRow | undefined {
  return db.prepare('SELECT * FROM users WHERE email = ?').get(normalizedEmail(email)) as UserRow | undefined;
}

export function findUserById(db: Db, id: string): UserRow | undefined {
  return db.prepare('SELECT * FROM users WHERE id = ?').get(id) as UserRow | undefined;
}

export function createUser(db: Db, input: { email: string; name: string; password: string; role?: 'user' | 'admin' }): UserRow {
  const email = normalizedEmail(input.email);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) throw new ApiError(422, 'invalid_email', 'Enter a valid email address.');
  const name = input.name.trim();
  if (name.length < 1 || name.length > 80) throw new ApiError(422, 'invalid_name', 'Name must be between 1 and 80 characters.');
  if (findUserByEmail(db, email)) throw conflict('An account with this email already exists.');
  const id = crypto.randomUUID();
  const now = nowMs();
  db.prepare('INSERT INTO users (id, email, name, password_hash, role, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(id, email, name, hashPassword(input.password), input.role === 'admin' ? 'admin' : 'user', now, now);
  return findUserById(db, id)!;
}

export function verifyUserCredentials(db: Db, email: string, password: string): UserRow | null {
  const row = findUserByEmail(db, email);
  if (!row) {
    // Equalize work for unknown emails so response timing does not reveal accounts.
    hashPassword('invalid-password-placeholder');
    return null;
  }
  return verifyPassword(password, row.password_hash) ? row : null;
}

export function createSession(db: Db, userId: string, userAgent = ''): { token: string; expiresAt: number } {
  const token = randomToken(32);
  const now = nowMs();
  const expiresAt = now + SESSION_TTL_MS;
  db.prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at, user_agent) VALUES (?, ?, ?, ?, ?)')
    .run(sha256Hex(token), userId, now, expiresAt, String(userAgent || '').slice(0, 300));
  return { token, expiresAt };
}

export function userForSessionToken(db: Db, token: string): { user: PublicUser; tokenHash: string } | null {
  if (!token || token.length < 20) return null;
  const tokenHash = sha256Hex(token);
  const row = db.prepare(`SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?`)
    .get(tokenHash, nowMs()) as UserRow | undefined;
  if (!row) return null;
  return { user: publicUser(row), tokenHash };
}

export function destroySession(db: Db, tokenHash: string): void {
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
}

export function destroyAllSessionsForUser(db: Db, userId: string, exceptTokenHash?: string): void {
  if (exceptTokenHash) db.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?').run(userId, exceptTokenHash);
  else db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
}

export function pruneExpiredSessions(db: Db): void {
  db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(nowMs());
}

export function updateUserPassword(db: Db, userId: string, password: string): void {
  db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?').run(hashPassword(password), nowMs(), userId);
}

export function updateUserName(db: Db, userId: string, name: string): PublicUser {
  const trimmed = name.trim();
  if (trimmed.length < 1 || trimmed.length > 80) throw new ApiError(422, 'invalid_name', 'Name must be between 1 and 80 characters.');
  db.prepare('UPDATE users SET name = ?, updated_at = ? WHERE id = ?').run(trimmed, nowMs(), userId);
  const row = findUserById(db, userId);
  if (!row) throw notFound('Account not found.');
  return publicUser(row);
}

export function userStats(db: Db, userId: string): { tours: number; published: number; totalViews: number } {
  const row = db.prepare(`SELECT COUNT(*) AS tours, SUM(CASE WHEN status = 'published' THEN 1 ELSE 0 END) AS published, COALESCE(SUM(view_count), 0) AS totalViews FROM tours WHERE owner_id = ?`)
    .get(userId) as { tours: number; published: number | null; totalViews: number };
  return { tours: Number(row?.tours || 0), published: Number(row?.published || 0), totalViews: Number(row?.totalViews || 0) };
}
