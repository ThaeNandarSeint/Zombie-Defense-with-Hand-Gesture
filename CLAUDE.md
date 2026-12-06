# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

Browser zombie shooter controlled by webcam hand gestures (MediaPipe Hand Landmarker, on-device) with a mouse/keyboard fallback. React 19 + Vite + Tailwind v4 + Zustand frontend in `src/`; optional Express 5 + PostgreSQL API in `server/` for accounts and a global leaderboard. The game is fully playable without the API (scores then stay in localStorage).

## Commands

```bash
npm install            # postinstall copies the MediaPipe WASM runtime into public/mediapipe (gitignored)
npm run dev            # Vite on :5173; proxies /api to :3001 (API_PORT overrides)
npm run build          # tsc (frontend) + vite build -> dist/
npm run typecheck      # typechecks BOTH frontend and server — use this to verify changes
npm run server:dev     # tsx watch on the API (:3001); runs pending migrations on start
npm run db:migrate     # apply migrations without starting the server
npm run server:build && npm run server:start   # production; API also serves dist/ on one origin
```

There is no test suite or linter configured. API needs Postgres (`createdb zombie_defense`, `cp .env.example .env`).

## Architecture

### Engine vs. React boundary
`GameEngine` (`src/game/engine/GameEngine.ts`) is an imperative class that owns **all** per-frame state (entities, systems, renderer) and runs its own `requestAnimationFrame` loop via `GameLoop`. React never re-renders per frame. `useGameEngine` (`src/hooks/useGameState.ts`) creates the engine for a canvas and bridges its low-frequency `EngineCallbacks` (`onHud`, `onMessage`, `onBanner`, `onAchievement`, `onGameOver`) into `useGameStore`. HUD snapshots are pushed ~10×/s and only when changed. Keep this split: new gameplay state belongs in the engine/systems, and only what the UI must display goes into `HudSnapshot`.

The engine is recreated when `runId`, `mode`, or `controlMode` in the game store change — bump `runId` to restart a run.

### Input pipeline (two independent loops)
1. `handTracker` (singleton, `src/computer-vision/handTracker.ts`) runs `detectForVideo` once per new video frame via `requestVideoFrameCallback` — separate from the game's rAF loop.
2. `gestureRecognizer.ts` smooths landmarks; `landmarkUtils.ts` computes features (joint angles, pinch distance, spread, thumb direction). Gestures require a per-gesture stable hold time and a still palm; actions fire on **transitions** only, with cooldowns. Pinch uses hysteresis; two-hand gestures have a grace window so single-hand actions don't fire first.
3. Aim = index fingertip through a One Euro filter and the calibrated region in `coordinateMapper.ts`. While pinching, aim follows the index/middle knuckles so shooting doesn't jolt the crosshair.
4. `InputManager` merges gesture output with keyboard/mouse into one stream (normalised aim, trigger state, ordered action queue) and predicts hand aim between video frames. The engine only reads from `InputManager`; `tracker` is `null` in keyboard mode.

**Local co-op** (`gameStore.players === 2`): the engine holds one `Shooter` per player (`entities/Shooter.ts`: own `InputManager`, `WeaponSystem`, crosshair, tally); health, abilities, combo and team score stay shared. `handTracker.setPlayers(2)` splits hands by mirrored x (left = P1), runs one recognizer + mapper per player and tags frames/events with `player`; only P1's recognizer fires the two-hand team gestures. Keyboard layouts per player are in `config/controls.ts`, co-op scaling in `COOP` (`config/gameModes.ts`). Co-op runs skip the online leaderboard and use a separate local high-score table.

**Online co-op** (`src/net/`, `server/src/multiplayer.ts`): host-authoritative. The host's `GameEngine` simulates both players; `NetHost` feeds the guest's input into P2 (`InputManager.applyRemote`) and streams 20 Hz snapshots plus one-shot effects (`FxEvent`s captured by the engine's `emit`/`floatText`/`addExplosion`/`addHead`/`addProjectile`/`shake`, `audio.tap`, achievement attempts). On the guest, `GameEngine.update` delegates to `NetGuest`, which applies snapshots, replays effects and runs only `updateMirror` (no gameplay). New visual effects must go through those engine helpers or the guest won't see them; new state the renderer reads must be added to `SnapshotMessage`. Online canvases are locked to 16:9 so screen-space values only need scaling. The server is a dumb relay: it pairs two WebSockets on `/api/mp` by room code (same-origin, per-IP, size and rate limits) and forwards messages verbatim. Bump `PROTOCOL_VERSION` when the wire format changes; mismatched clients aren't paired. Online games never pause.

Gesture thresholds/hold times live in `src/game/config/gestures.ts`; weapons, zombies, modes/difficulty/abilities, achievements and message text are also data-driven in `src/game/config/`.

### Game structure
- `engine/` — loop, input, collisions, spawning, `Viewport` (pseudo-3D: entities have `x`/`z` depth)
- `systems/` — weapons, health, score, waves, abilities, boss AI (3 phases), achievements; instantiated and orchestrated by `GameEngine`
- `render/` — all art is procedural canvas drawing (no image assets); `zombieArt.ts` also defines hitboxes (`updateHitbox`)
- `src/utils/audio.ts` — all SFX are synthesised in code at startup and played through Howler

### Persistence & online scores
- Local: `src/utils/storage.ts` (high scores, achievements); settings persisted via Zustand in `settingsStore`.
- Online: on game over, `submitOnlineScore` (`src/utils/onlineScores.ts`) posts if signed in, tagging results with `runId` so a stale response can't land on a newer game-over screen. `authStore` status `'offline'` means the API is unreachable and online features are skipped.
- `src/api/client.ts` is the typed fetch client; request bodies are validated server-side with zod (`server/src/validate.ts`).

### Server
- `server/` is a separate TS project (`module: NodeNext`) — **relative imports must use `.js` extensions**.
- `config.ts` loads `.env` from the project root via `process.loadEnvFile`.
- Every non-GET `/api` request must be `Content-Type: application/json` (`requireJson` CSRF guard); sessions are httpOnly cookies holding a random token, only its SHA-256 stored in DB.
- Migrations: add numbered `server/src/db/migrations/NNN_name.sql` files; `migrate.ts` applies unapplied ones in name order, each in a transaction, under an advisory lock. `server:build` copies the SQL files into `server/dist`.
- Leaderboard returns best run per player; server only sanity-checks stats (scores are client-computed) and rate-limits submissions.

## Notes
- Webcam requires https or localhost. Hand model loads from Google's CDN unless `VITE_HAND_MODEL_URL` points at a self-hosted `public/models/hand_landmarker.task`.
- `.claude/launch.json` defines the dev launch config (`npm run dev`, port 5173).
