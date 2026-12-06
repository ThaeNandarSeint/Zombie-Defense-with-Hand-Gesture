import { createHash, randomBytes } from 'node:crypto';
import type { CookieOptions } from 'express';
import { config } from '../config.js';
import { pool } from '../db/pool.js';

export const SESSION_COOKIE = 'zd_session';

export interface SessionUser {
  id: number;
  username: string;
}

const sha256 = (token: string) => createHash('sha256').update(token).digest();

export function sessionCookieOptions(): CookieOptions {
  return {
    httpOnly: true,
    secure: config.cookieSecure,
    sameSite: 'lax',
    path: '/',
    maxAge: config.sessionTtlDays * 24 * 60 * 60 * 1000,
  };
}

/** Creates a session and returns the raw token for the cookie (only its hash is stored). */
export async function createSession(userId: number): Promise<string> {
  const token = randomBytes(32).toString('base64url');
  await pool.query(
    `INSERT INTO sessions (token_hash, user_id, expires_at)
     VALUES ($1, $2, now() + make_interval(days => $3))`,
    [sha256(token), userId, config.sessionTtlDays],
  );
  return token;
}

export async function findSessionUser(token: string): Promise<SessionUser | null> {
  const { rows } = await pool.query<SessionUser>(
    `SELECT u.id, u.username
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = $1 AND s.expires_at > now()`,
    [sha256(token)],
  );
  return rows[0] ?? null;
}

export async function deleteSession(token: string): Promise<void> {
  await pool.query('DELETE FROM sessions WHERE token_hash = $1', [sha256(token)]);
}

export async function purgeExpiredSessions(): Promise<number> {
  const { rowCount } = await pool.query('DELETE FROM sessions WHERE expires_at <= now()');
  return rowCount ?? 0;
}
