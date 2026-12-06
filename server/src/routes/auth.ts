import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { DUMMY_HASH_PROMISE, hashPassword, verifyPassword } from '../auth/password.js';
import { createSession, deleteSession, SESSION_COOKIE, sessionCookieOptions } from '../auth/sessions.js';
import { pool } from '../db/pool.js';
import { parse } from '../validate.js';

const username = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9_]{3,20}$/, 'Username must be 3–20 letters, numbers or underscores');
const password = z.string().min(8, 'Password must be at least 8 characters').max(128, 'Password is too long');

const credentials = z.object({ username, password });

// Brute-force protection: 20 attempts per IP per 15 minutes across login + register.
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many attempts. Try again in a few minutes.' },
});

export const authRouter = Router();

authRouter.post('/register', authLimiter, async (req, res) => {
  const body = parse(credentials, req.body, res);
  if (!body) return;
  const hash = await hashPassword(body.password);
  try {
    const { rows } = await pool.query<{ id: number; username: string }>(
      'INSERT INTO users (username, password_hash) VALUES ($1, $2) RETURNING id, username',
      [body.username, hash],
    );
    const user = rows[0]!;
    res.cookie(SESSION_COOKIE, await createSession(user.id), sessionCookieOptions());
    res.status(201).json({ user });
  } catch (err) {
    if ((err as { code?: string }).code === '23505') {
      res.status(409).json({ error: 'That username is taken.' });
      return;
    }
    throw err;
  }
});

authRouter.post('/login', authLimiter, async (req, res) => {
  // Looser schema on login so a bad-format username just gets the generic error.
  const body = parse(z.object({ username: z.string().trim().max(64), password: z.string().max(128) }), req.body, res);
  if (!body) return;
  const { rows } = await pool.query<{ id: number; username: string; password_hash: string }>(
    'SELECT id, username, password_hash FROM users WHERE lower(username) = lower($1)',
    [body.username],
  );
  const row = rows[0];
  // Always run scrypt so response time doesn't reveal whether the username exists.
  const ok = await verifyPassword(body.password, row?.password_hash ?? (await DUMMY_HASH_PROMISE));
  if (!row || !ok) {
    res.status(401).json({ error: 'Wrong username or password.' });
    return;
  }
  res.cookie(SESSION_COOKIE, await createSession(row.id), sessionCookieOptions());
  res.json({ user: { id: row.id, username: row.username } });
});

authRouter.post('/logout', async (req, res) => {
  const token: unknown = req.cookies?.[SESSION_COOKIE];
  if (typeof token === 'string') await deleteSession(token);
  const { maxAge: _ignored, ...opts } = sessionCookieOptions();
  res.clearCookie(SESSION_COOKIE, opts);
  res.status(204).end();
});

authRouter.get('/me', (req, res) => {
  res.json({ user: req.user ?? null });
});
