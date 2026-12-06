import { motion } from 'framer-motion';
import { useEffect, useState } from 'react';
import { handTracker } from '../../computer-vision/handTracker';
import { GAME_MODES } from '../../game/config/gameModes';
import { GESTURE_GUIDE } from '../../game/config/gestures';
import { useHandTracking } from '../../hooks/useHandTracking';
import { useGameStore } from '../../stores/gameStore';
import { useSettings } from '../../stores/settingsStore';
import type { GestureAction, GestureLabel } from '../../types/gesture';
import { audio } from '../../utils/audio';
import { Logo } from '../common/Logo';
import { GestureIndicator } from '../GestureIndicator/GestureIndicator';
import { OnlineLobby, useStartGame } from '../Online/OnlineLobby';
import { useNet } from '../../net/session';
import { WebcamPreview } from '../WebcamPreview/WebcamPreview';

const ACTION_TO_LABEL: Partial<Record<GestureAction, GestureLabel>> = {
  shoot_start: 'pinch',
  reload: 'fist',
  shield: 'open_palm',
  grenade: 'thumbs_up',
  switch_weapon: 'peace',
  dodge_left: 'swipe_left',
  dodge_right: 'swipe_right',
  ultimate: 'both_open',
  freeze: 'both_fist',
};

type PlayStyle = 'solo' | 'coop' | 'online';

const PLAY_STYLES: { id: PlayStyle; label: string }[] = [
  { id: 'solo', label: '👤 Solo' },
  { id: 'coop', label: '👥 Co-op (same screen)' },
  { id: 'online', label: '🌐 Online co-op' },
];

/** Solo, local co-op or online co-op. */
function PlayerCountPicker() {
  const style: PlayStyle = useGameStore((s) => (s.online ? 'online' : s.players === 2 ? 'coop' : 'solo'));
  const choose = (id: PlayStyle) => {
    audio.play('click');
    const game = useGameStore.getState();
    game.setPlayers(id === 'coop' ? 2 : 1);
    game.setOnline(id === 'online');
    if (id !== 'online') useNet.getState().leave();
  };
  return (
    <div className="flex gap-1 rounded-xl bg-black/40 p-1 text-sm" role="radiogroup" aria-label="Players">
      {PLAY_STYLES.map((p) => (
        <button
          key={p.id}
          role="radio"
          aria-checked={style === p.id}
          className={`rounded-lg px-3 py-1.5 font-bold transition ${style === p.id ? 'bg-toxic text-black' : 'text-gray-300 hover:text-white'}`}
          onClick={() => choose(p.id)}
        >
          {p.label}
        </button>
      ))}
    </div>
  );
}

export function CameraSetup() {
  const mode = GAME_MODES[useGameStore((s) => s.mode)];
  const coop = useGameStore((s) => s.players === 2);
  const online = useGameStore((s) => s.online);
  const goToMenu = useGameStore((s) => s.goToMenu);
  const { begin, disabled, label } = useStartGame();
  const setCalibrating = useGameStore((s) => s.setCalibrating);
  const sensitivity = useSettings((s) => s.sensitivity);
  const setSettings = useSettings((s) => s.set);
  const { state, start } = useHandTracking();
  const [seen, setSeen] = useState<Set<GestureLabel>>(new Set());

  // Gesture practice checklist: tick each gesture as it is recognised.
  useEffect(() => {
    const mark = (l: GestureLabel) =>
      setSeen((prev) => {
        if (prev.has(l)) return prev;
        audio.play('click');
        return new Set(prev).add(l);
      });
    const offFrame = handTracker.onFrames((frames) => {
      if (frames.some((f) => f.label === 'point')) mark('point');
    });
    const offGesture = handTracker.onGesture((e) => {
      const l = ACTION_TO_LABEL[e.action];
      if (l) mark(l);
    });
    return () => {
      offFrame();
      offGesture();
    };
  }, []);

  const ready = state.status === 'ready';

  return (
    <div className="relative flex h-full w-full flex-col overflow-y-auto bg-[radial-gradient(ellipse_at_top,#1a2a1d_0%,#07090a_60%)] p-6">
      <div className="mb-4 flex items-center justify-between">
        <button className="btn btn-ghost" onClick={goToMenu}>
          ← Menu
        </button>
        <div className="flex flex-col items-center gap-2">
          <Logo small />
          <PlayerCountPicker />
        </div>
        <div className="text-right">
          <div className="text-xs uppercase tracking-widest text-gray-500">Mode</div>
          <div className="text-xl font-extrabold" style={{ color: mode.accent }}>
            {mode.emoji} {mode.name}
          </div>
        </div>
      </div>

      {online && (
        <div className="mb-4">
          <OnlineLobby />
        </div>
      )}

      {!ready ? (
        <div className="mx-auto mt-6 grid w-full max-w-4xl grid-cols-1 gap-6 md:grid-cols-2">
          <motion.div className="panel flex flex-col gap-4 p-6" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>
            <div className="text-5xl">📷✋</div>
            <h2 className="text-2xl font-extrabold text-white">Play with your hands</h2>
            <p className="text-gray-400">
              We’ll use your webcam and an on-device AI (MediaPipe) to track 21 points on each hand. Nothing is uploaded.
            </p>
            {coop && (
              <p className="rounded-lg border border-sky-400/30 bg-sky-400/10 p-3 text-sm text-sky-100">
                👥 Co-op: stand side by side and each raise <b>one</b> hand – <b className="text-toxic">P1 on the left</b>,{' '}
                <b className="text-sky-300">P2 on the right</b>.
              </p>
            )}
            {state.status === 'loading' && (
              <div className="flex items-center gap-3 text-toxic">
                <span className="h-5 w-5 animate-spin rounded-full border-2 border-toxic border-t-transparent" />
                {state.message}
              </div>
            )}
            {state.status === 'error' && <div className="rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-200">{state.error}</div>}
            <button className="btn btn-primary mt-auto py-3 text-lg" onClick={() => void start()} disabled={state.status === 'loading'}>
              {state.status === 'error' ? '↻ Try again' : state.status === 'loading' ? 'Starting…' : 'Enable webcam'}
            </button>
          </motion.div>
          <motion.div className="panel flex flex-col gap-4 p-6" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.08 }}>
            <div className="text-5xl">🖱️⌨️</div>
            <h2 className="text-2xl font-extrabold text-white">Mouse & keyboard</h2>
            {coop ? (
              <>
                <p className="text-gray-400">Share one keyboard: P1 takes the mouse, P2 the arrow keys. Abilities are shared by the team.</p>
                <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm text-gray-400">
                  <b className="text-toxic">P1</b>
                  <b className="text-sky-300">P2</b>
                  <span>Mouse aim · Click/Space shoot</span>
                  <span>Arrows aim · Enter shoot</span>
                  <span>R reload · Q / 1-3 weapons</span>
                  <span>Right Shift reload · / or 8-0 weapons</span>
                  <span>E shield · G grenade</span>
                  <span>. (period) grenade</span>
                  <span>A / D dodge · F freeze · X ultimate</span>
                  <span>Esc pause</span>
                </div>
              </>
            ) : (
              <>
                <p className="text-gray-400">No webcam? Aim with the mouse, click or Space to shoot. Great for testing and accessibility.</p>
                <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm text-gray-400">
                  <span>R reload</span>
                  <span>E shield</span>
                  <span>G grenade</span>
                  <span>Q / 1-3 weapons</span>
                  <span>A / D dodge</span>
                  <span>F freeze</span>
                  <span>X ultimate</span>
                  <span>Esc pause</span>
                </div>
              </>
            )}
            <button className="btn btn-ghost mt-auto py-3 text-lg" onClick={() => begin('keyboard')} disabled={disabled('keyboard')}>
              {label('keyboard', 'Play with mouse & keyboard')}
            </button>
          </motion.div>
        </div>
      ) : (
        <div className="mx-auto grid w-full max-w-6xl grid-cols-1 gap-6 lg:grid-cols-[1.4fr_1fr]">
          <div className="flex flex-col gap-3">
            <div className="relative">
              <WebcamPreview showRegion />
              <div className="absolute left-3 top-3 flex gap-2">
                {coop ? (
                  <>
                    <GestureIndicator compact player={0} />
                    <GestureIndicator compact player={1} />
                  </>
                ) : (
                  <GestureIndicator compact />
                )}
              </div>
            </div>
            {coop ? (
              <p className="text-sm text-gray-400">
                Each player has their own box: <span className="text-toxic">P1 on the left</span>, <span className="text-sky-300">P2 on the right</span>. Keep one hand each
                inside your box. Team moves: both show an open palm 🙌 for the ultimate, both make a fist ✊✊ to freeze.
              </p>
            ) : (
              <p className="text-sm text-gray-400">
                The <span className="text-yellow-300">yellow box</span> is your aiming area – moving your fingertip inside it covers the whole screen. Green skeleton = aiming hand.
              </p>
            )}
          </div>

          <div className="flex flex-col gap-4">
            <div className="panel p-4">
              <div className="mb-2 flex items-center justify-between">
                <h3 className="font-extrabold text-white">Practice the gestures</h3>
                <span className="text-sm text-toxic">
                  {seen.size}/{GESTURE_GUIDE.length}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {GESTURE_GUIDE.map((g) => {
                  const ok = seen.has(g.id);
                  return (
                    <motion.div
                      key={g.id}
                      className={`flex items-center gap-2 rounded-lg border px-2 py-1.5 text-sm ${ok ? 'border-green-500/50 bg-green-500/15 text-white' : 'border-white/10 bg-white/5 text-gray-400'}`}
                      animate={ok ? { scale: [1, 1.08, 1] } : {}}
                    >
                      <span className="text-xl">{g.emoji}</span>
                      <span className="flex-1 leading-tight">
                        <b>{g.action}</b>
                        <br />
                        <span className="text-xs opacity-70">{g.name}</span>
                      </span>
                      {ok && <span>✅</span>}
                    </motion.div>
                  );
                })}
              </div>
            </div>

            <div className="panel space-y-3 p-4">
              <div className="flex items-center justify-between">
                <span className="font-bold text-white">Aim sensitivity</span>
                <span className="text-toxic">{sensitivity.toFixed(1)}x</span>
              </div>
              <input type="range" min={0.5} max={2} step={0.1} value={sensitivity} onChange={(e) => setSettings({ sensitivity: Number(e.target.value) })} className="w-full" />
              <button className="btn btn-ghost w-full" onClick={() => setCalibrating(true)}>
                🎯 Calibrate aim centre
              </button>
            </div>

            <button className="btn btn-primary py-4 text-2xl" onClick={() => begin('gesture')} disabled={disabled('gesture')}>
              {label('gesture', `START ${coop ? 'CO-OP ' : ''}${mode.name.toUpperCase()}`)}
            </button>
            <button className="text-sm text-gray-500 underline hover:text-gray-300 disabled:no-underline disabled:opacity-50" onClick={() => begin('keyboard')} disabled={disabled('keyboard')}>
              {online ? label('keyboard', 'Use mouse & keyboard instead') : 'Use mouse & keyboard instead'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
