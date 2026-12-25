import { Router } from 'express';
import { z } from 'zod';
import type { AppContext } from '../context.js';
import { enforceRate } from '../context.js';
import { ApiError, asyncRoute, parseWith, requestClientIp, tooManyRequests, unauthorized } from '../http.js';
import { clearSessionCookie, requireAuth, setSessionCookie } from '../middleware.js';
import { isStrongEnoughPassword } from '../security.js';
import {
  SESSION_TTL_MS, createSession, createUser, destroyAllSessionsForUser, destroySession, findUserById,
  publicUser, updateUserName, updateUserPassword, userForSessionToken, userStats, verifyUserCredentials,
} from '../users.js';

const registerSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email address.').max(254),
  name: z.string().trim().min(1, 'Enter your name.').max(80),
  password: z.string().min(1).max(200),
});

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().min(1).max(254),
  password: z.string().min(1).max(200),
});

const updateMeSchema = z.object({ name: z.string().trim().min(1).max(80) });
const changePasswordSchema = z.object({ currentPassword: z.string().min(1).max(200), newPassword: z.string().min(1).max(200) });

export function authRoutes(ctx: AppContext): Router {
  const { db, config } = ctx;
  const router = Router();

  router.post('/register', asyncRoute((req, res) => {
    enforceRate(ctx, `register:${requestClientIp(req)}`, 10, 60 * 60 * 1000, res);
    const input = parseWith(registerSchema, req.body);
    if (!isStrongEnoughPassword(input.password)) {
      throw new ApiError(422, 'weak_password', 'Use at least 8 characters with at least one letter and one number.');
    }
    const user = createUser(db, { email: input.email, name: input.name, password: input.password });
    const session = createSession(db, user.id, req.get('user-agent') || '');
    setSessionCookie(res, config, session.token, SESSION_TTL_MS);
    res.status(201).json({ user: publicUser(user), stats: userStats(db, user.id) });
  }));

  router.post('/login', asyncRoute((req, res) => {
    const input = parseWith(loginSchema, req.body);
    const ip = requestClientIp(req);
    enforceRate(ctx, `login:${ip}`, 40, 10 * 60 * 1000, res);
    enforceRate(ctx, `login:${ip}:${input.email}`, 10, 10 * 60 * 1000, res);
    const user = verifyUserCredentials(db, input.email, input.password);
    if (!user) throw new ApiError(401, 'invalid_credentials', 'That email and password combination is not correct.');
    const session = createSession(db, user.id, req.get('user-agent') || '');
    setSessionCookie(res, config, session.token, SESSION_TTL_MS);
    res.json({ user: publicUser(user), stats: userStats(db, user.id) });
  }));

  router.post('/logout', asyncRoute((req, res) => {
    if (req.sessionTokenHash) destroySession(db, req.sessionTokenHash);
    clearSessionCookie(res, config);
    res.json({ ok: true });
  }));

  router.get('/me', asyncRoute((req, res) => {
    res.json({ user: req.user || null, stats: req.user ? userStats(db, req.user.id) : null });
  }));

  router.patch('/me', requireAuth, asyncRoute((req, res) => {
    const input = parseWith(updateMeSchema, req.body);
    const user = updateUserName(db, req.user!.id, input.name);
    res.json({ user });
  }));

  router.post('/password', requireAuth, asyncRoute((req, res) => {
    const input = parseWith(changePasswordSchema, req.body);
    if (!isStrongEnoughPassword(input.newPassword)) {
      throw new ApiError(422, 'weak_password', 'Use at least 8 characters with at least one letter and one number.');
    }
    const row = findUserById(db, req.user!.id);
    if (!row) throw new ApiError(404, 'not_found', 'Account not found.');
    const verified = verifyUserCredentials(db, row.email, input.currentPassword);
    if (!verified) throw new ApiError(400, 'invalid_password', 'Your current password is not correct.');
    updateUserPassword(db, row.id, input.newPassword);
    destroyAllSessionsForUser(db, row.id);
    const session = createSession(db, row.id, req.get('user-agent') || '');
    setSessionCookie(res, config, session.token, SESSION_TTL_MS);
    res.json({ ok: true });
  }));

  return router;
}

export { userForSessionToken };
