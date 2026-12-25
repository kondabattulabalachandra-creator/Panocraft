import type { NextFunction, Request, Response } from 'express';
import { ZodError, type ZodType } from 'zod';

export class ApiError extends Error {
  status: number;
  code: string;
  details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

/** Domain errors can pass a specific code inside their details object: { code: 'slug_taken', suggested }. */
function errorWithDetails(status: number, fallbackCode: string, message: string, details?: unknown): ApiError {
  if (details && typeof details === 'object' && !Array.isArray(details)) {
    const record = details as Record<string, unknown>;
    const code = typeof record.code === 'string' && record.code ? record.code : fallbackCode;
    const { code: _code, ...rest } = record;
    return new ApiError(status, code, message, Object.keys(rest).length > 0 ? rest : undefined);
  }
  return new ApiError(status, fallbackCode, message, details);
}

export const badRequest = (message: string, details?: unknown) => new ApiError(400, 'bad_request', message, details);
export const unauthorized = (message = 'Sign in to continue.') => new ApiError(401, 'unauthorized', message);
export const forbidden = (message = 'You do not have access to this resource.') => new ApiError(403, 'forbidden', message);
export const notFound = (message = 'Not found.') => new ApiError(404, 'not_found', message);
export const conflict = (message: string, details?: unknown) => errorWithDetails(409, 'conflict', message, details);
export const unprocessable = (message: string, details?: unknown) => errorWithDetails(422, 'unprocessable', message, details);
export const payloadTooLarge = (message = 'The uploaded file is too large.') => new ApiError(413, 'payload_too_large', message);
export const tooManyRequests = (message: string, retryAfterSec: number) => new ApiError(429, 'rate_limited', message, { retryAfterSec });

export function parseWith<T>(schema: ZodType<T>, data: unknown, message = 'The request contains invalid data.'): T {
  const result = schema.safeParse(data);
  if (result.success) return result.data;
  const issues = result.error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message }));
  throw unprocessable(message, issues);
}

export function errorPayload(error: unknown): { status: number; body: { error: { code: string; message: string; details?: unknown }; requestId?: string } } {
  if (error instanceof ApiError) {
    return { status: error.status, body: { error: { code: error.code, message: error.message, ...(error.details === undefined ? {} : { details: error.details }) } } };
  }
  if (error instanceof ZodError) {
    return { status: 422, body: { error: { code: 'unprocessable', message: 'The request contains invalid data.', details: error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })) } } };
  }
  // multer surfaces its own error codes.
  const maybe = error as { code?: string; message?: string; type?: string };
  if (maybe?.code === 'LIMIT_FILE_SIZE') return errorPayload(payloadTooLarge());
  if (maybe?.code === 'LIMIT_FILE_COUNT' || maybe?.code === 'LIMIT_UNEXPECTED_FILE') return errorPayload(badRequest('Unexpected file upload. Send exactly one file in the "file" field.'));
  return { status: 500, body: { error: { code: 'internal_error', message: 'Something went wrong on our side. Please try again.' } } };
}

export function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq < 0) continue;
    const key = part.slice(0, eq).trim();
    if (!key) continue;
    const raw = part.slice(eq + 1).trim();
    try { out[key] = decodeURIComponent(raw); } catch { out[key] = raw; }
  }
  return out;
}

export function requestClientIp(req: Request): string {
  return String(req.ip || req.socket.remoteAddress || 'unknown');
}

export function asyncRoute(handler: (req: Request, res: Response, next: NextFunction) => Promise<unknown> | unknown) {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve().then(() => handler(req, res, next)).catch(next);
  };
}
