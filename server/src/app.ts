import cookieParser from 'cookie-parser';
import express, { type ErrorRequestHandler } from 'express';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { pool } from './db/pool.js';
import { loadUser, requireJson } from './middleware/auth.js';
import { authRouter } from './routes/auth.js';
import { scoresRouter } from './routes/scores.js';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  // Behind a reverse proxy in production, trust its X-Forwarded-For so rate limits see real IPs.
  app.set('trust proxy', process.env.TRUST_PROXY ?? 'loopback');

  const api = express.Router();
  api.use(express.json({ limit: '10kb' }));
  api.use(cookieParser());
  api.use(requireJson);
  api.use(loadUser);
  api.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  api.get('/health', async (_req, res) => {
    await pool.query('SELECT 1');
    res.json({ ok: true });
  });
  api.use('/auth', authRouter);
  api.use(scoresRouter);
  api.use((_req, res) => {
    res.status(404).json({ error: 'Not found' });
  });
  app.use('/api', api);

  // In production, serve the built game (npm run build) from the same origin.
  const dist = path.resolve('dist');
  if (existsSync(path.join(dist, 'index.html'))) {
    app.use(express.static(dist, { index: false }));
    app.get(/^(?!\/api\/).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));
  }

  const onError: ErrorRequestHandler = (err, _req, res, _next) => {
    if ((err as { type?: string }).type === 'entity.parse.failed') {
      res.status(400).json({ error: 'Malformed JSON' });
      return;
    }
    console.error('[api]', err);
    res.status(500).json({ error: 'Something went wrong on our side.' });
  };
  app.use(onError);
  return app;
}
