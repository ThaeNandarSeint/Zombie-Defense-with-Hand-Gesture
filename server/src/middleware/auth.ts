import type { NextFunction, Request, Response } from 'express';
import { findSessionUser, SESSION_COOKIE, type SessionUser } from '../auth/sessions.js';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: SessionUser;
    }
  }
}

/** Attaches req.user when a valid session cookie is present. Never rejects. */
export async function loadUser(req: Request, _res: Response, next: NextFunction): Promise<void> {
  const token: unknown = req.cookies?.[SESSION_COOKIE];
  if (typeof token === 'string' && token.length > 0 && token.length < 100) {
    req.user = (await findSessionUser(token)) ?? undefined;
  }
  next();
}

export function requireUser(req: Request, res: Response, next: NextFunction): void {
  if (!req.user) {
    res.status(401).json({ error: 'You need to sign in first.' });
    return;
  }
  next();
}

/**
 * CSRF guard: state-changing requests must be JSON. Browsers can't send a cross-site
 * application/json request without a CORS preflight, which this API never approves.
 */
export function requireJson(req: Request, res: Response, next: NextFunction): void {
  if (req.method !== 'GET' && req.method !== 'HEAD' && !req.is('application/json')) {
    res.status(415).json({ error: 'Requests must use Content-Type: application/json.' });
    return;
  }
  next();
}
