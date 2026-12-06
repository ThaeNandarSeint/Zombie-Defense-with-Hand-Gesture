import { existsSync } from 'node:fs';

// Load .env from the project root if present (Node >= 20.12).
if (existsSync('.env')) process.loadEnvFile('.env');

function int(name: string, fallback: number): number {
  const raw = process.env[name];
  const n = raw ? Number.parseInt(raw, 10) : fallback;
  if (!Number.isFinite(n)) throw new Error(`${name} must be an integer`);
  return n;
}

export const config = {
  databaseUrl: process.env.DATABASE_URL ?? 'postgres://localhost:5432/zombie_defense',
  port: int('PORT', 3001),
  cookieSecure: process.env.COOKIE_SECURE === 'true',
  isProduction: process.env.NODE_ENV === 'production',
  sessionTtlDays: int('SESSION_TTL_DAYS', 30),
} as const;
