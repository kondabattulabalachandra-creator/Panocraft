import type { Request } from 'express';
import type { Config } from './config.js';
import type { Db } from './db.js';
import { tooManyRequests } from './http.js';
import type { RateLimiter } from './security.js';

export interface AppContext {
  db: Db;
  config: Config;
  limiter: RateLimiter;
}

/** Absolute origin used for share links. Uses PANOCRAFT_PUBLIC_URL when configured, else the request host. */
export function baseUrl(req: Request, config: Config): string {
  if (config.publicUrl) return config.publicUrl;
  return `${req.protocol}://${req.get('host')}`;
}

export function enforceRate(ctx: AppContext, key: string, limit: number, windowMs: number, retryAfterRes?: { setHeader(name: string, value: string): unknown }): void {
  const result = ctx.limiter.check(key, limit, windowMs);
  if (result.allowed) return;
  retryAfterRes?.setHeader('Retry-After', String(result.retryAfterSec));
  throw tooManyRequests('Too many requests. Please wait a moment and try again.', result.retryAfterSec);
}
