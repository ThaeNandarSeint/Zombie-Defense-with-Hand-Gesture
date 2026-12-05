# 🧟 Zombie Defense – AI Hand Gesture Survival

A browser zombie shooter you control with your **hands**. Your webcam feeds Google MediaPipe Hand Landmarker
(running fully on-device), and a custom gesture recognizer turns 21 hand landmarks into aiming, shooting,
reloading and special abilities.

## Run it

```bash
npm install      # also copies the MediaPipe WASM runtime into public/mediapipe
npm run dev      # http://localhost:5173
npm run build    # production build in dist/
```

Webcam access needs **https or localhost** and a recent Chrome / Edge / Firefox / Safari.
The hand model (~7.5 MB) is fetched from Google's model CDN on first load; to self-host it, download
`hand_landmarker.task` into `public/models/` and set `VITE_HAND_MODEL_URL=/models/hand_landmarker.task`.

## Controls

| Gesture | Action | Keyboard fallback |
|---|---|---|
| ☝️ Index finger pointing | Aim | Mouse / arrow keys |
| 🤏 Thumb + index pinch | Shoot (hold = full auto) | Click / Space |
| ✊ Fist | Reload | R |
| ✋ Open palm (held still) | Shield | E |
| 👍 Thumbs up | Grenade at crosshair | G |
| ✌️ Peace sign | Switch weapon | Q, 1/2/3 |
| 👈 👉 Fast open-hand swipe | Dodge left / right | A / D |
| ✊✊ Both fists | Freeze all zombies | F |
| 🙌 Both hands open | Ultimate explosion (when charged) | X |
| | Pause | Esc / P |

## Modes
- **Survival** – endless waves, boss every 5th wave.
- **Time Attack** – 60 seconds, unlimited ammo, combo bonuses.
- **Boss Battle** – three bosses, each with 3 phases (acid spit you can shoot down, minion summons, enraged charge).

## How the computer vision works
1. `handTracker.ts` opens the webcam and runs `HandLandmarker.detectForVideo` once per **new video frame**
   (`requestVideoFrameCallback`) – a loop separate from the game's `requestAnimationFrame` loop.
2. `gestureRecognizer.ts` smooths landmarks, then `landmarkUtils.ts` derives aspect-corrected features:
   PIP/DIP joint angles + fingertip reach per finger, normalised pinch distance, finger spread,
   thumb direction and whether the thumb tip is the highest point of the hand.
3. Gestures must stay stable for a per-gesture hold time and the palm must be still; actions fire on
   **transitions** only, with per-action cooldowns. Pinch uses hysteresis; two-hand gestures get a grace
   window so they don't trigger single-hand actions first. Swipes come from palm movement history.
4. The aim point is the index fingertip, filtered with a One Euro filter and mapped through a calibrated
   region (`coordinateMapper.ts`). Aim is tracked incrementally: while the thumb approaches, closes or
   opens, the crosshair follows the index/middle knuckles instead of the fingertip (the knuckles don't move
   when you pinch), so pinching to shoot doesn't knock your aim off target.

## Architecture
- `src/computer-vision/` – tracking, recognition, feature maths, coordinate mapping
- `src/game/engine/` – `GameEngine`, `GameLoop`, `InputManager`, `CollisionManager`, `SpawnManager`, `Viewport`
- `src/game/systems/` – weapons, health, score, waves, abilities, boss AI, achievements
- `src/game/render/` – procedural canvas art (zombies, city, effects)
- `src/components/` – React UI (menu, setup/calibration, HUD, pause, game over, settings)
- `src/stores/` – Zustand (game UI state + persisted settings)

The engine owns all per-frame state; React only receives a HUD snapshot ~10×/s and only when it changes.

## Assets
All art is drawn procedurally on canvas and every sound effect is synthesised in code at startup
(`src/utils/audio.ts`) and played through Howler.js – no third-party assets.
