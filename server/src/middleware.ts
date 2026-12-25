import type { NextFunction, Request, Response } from 'express';
import type { Config } from './config.js';
import type { Db } from './db.js';
import { forbidden, parseCookies, unauthorized } from './http.js';
import { userForSessionToken, type PublicUser } from './users.js';

export const SESSION_COOKIE = 'pc_session';

export function setSessionCookie(res: Response, config: Config, token: string, maxAgeMs: number): void {
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: config.cookieSameSite,
    secure: config.cookieSecure,
    path: '/',
    maxAge: maxAgeMs,
  });
}

export function clearSessionCookie(res: Response, config: Config): void {
  res.clearCookie(SESSION_COOKIE, { httpOnly: true, sameSite: config.cookieSameSite, secure: config.cookieSecure, path: '/' });
}

export function sessionTokenFromRequest(req: Request): string {
  const cookies = parseCookies(req.headers.cookie);
  return cookies[SESSION_COOKIE] || '';
}

export function attachUser(db: Db) {
  return (req: Request, _res: Response, next: NextFunction) => {
    const token = sessionTokenFromRequest(req);
    if (token) {
      const session = userForSessionToken(db, token);
      if (session) {
        req.user = session.user;
        req.sessionTokenHash = session.tokenHash;
      }
    }
    next();
  };
}

export function requireAuth(req: Request, _res: Response, next: NextFunction): void {
  if (!req.user) return next(unauthorized());
  next();
}

export function requireAdmin(req: Request, _res: Response, next: NextFunction): void {
  if (!req.user) return next(unauthorized());
  if (req.user.role !== 'admin') return next(forbidden('Administrator access is required.'));
  next();
}

export type { PublicUser };
