import { config } from './config.js';
import { purgeExpiredSessions } from './auth/sessions.js';
import { migrate } from './db/migrate.js';
import { pool } from './db/pool.js';
import { createApp } from './app.js';
import { attachMultiplayer } from './multiplayer.js';

async function main() {
  const applied = await migrate();
  if (applied.length) console.log(`[db] applied migrations: ${applied.join(', ')}`);

  const server = createApp().listen(config.port, () => {
    console.log(`[api] listening on http://localhost:${config.port}`);
  });
  // Online co-op relay (WebSocket upgrades on /api/mp).
  attachMultiplayer(server, { trustProxy: !!process.env.TRUST_PROXY });

  const purge = setInterval(() => purgeExpiredSessions().catch((e) => console.error('[sessions] purge failed', e)), 60 * 60 * 1000);
  purge.unref();

  const shutdown = () => {
    server.close(() => void pool.end());
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('[api] failed to start:', err instanceof Error ? err.message : err);
  process.exit(1);
});
