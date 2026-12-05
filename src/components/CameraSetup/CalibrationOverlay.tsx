import { motion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import { handTracker } from '../../computer-vision/handTracker';
import { useHandTracking } from '../../hooks/useHandTracking';
import { useGameStore } from '../../stores/gameStore';
import { DEFAULT_SETTINGS, useSettings } from '../../stores/settingsStore';
import type { Point2 } from '../../types/gesture';
import { audio } from '../../utils/audio';

const HOLD_SECONDS = 1.5;
const STILL_RADIUS = 0.03;

/**
 * Recalibration: the player points at the centre of the screen with their index
 * finger and holds still. That camera position becomes the neutral aim point.
 */
export function CalibrationOverlay() {
  const setCalibrating = useGameStore((s) => s.setCalibrating);
  const setSettings = useSettings((s) => s.set);
  const { state, start } = useHandTracking();
  const [progress, setProgress] = useState(0);
  const [pointer, setPointer] = useState<Point2 | null>(null);
  const [done, setDone] = useState(false);
  const doneRef = useRef(false);

  useEffect(() => {
    let samples: { x: number; y: number; t: number }[] = [];
    let prog = 0;
    let lastT = 0;
    return handTracker.onFrame((f) => {
      if (doneRef.current) return;
      const p = f.rawPointer;
      const dt = lastT ? Math.min(0.1, (f.timestamp - lastT) / 1000) : 0;
      lastT = f.timestamp;
      if (!p) {
        samples = [];
        prog = Math.max(0, prog - dt * 2);
        setProgress(prog);
        setPointer(null);
        return;
      }
      samples.push({ ...p, t: f.timestamp });
      samples = samples.filter((s) => f.timestamp - s.t < 400);
      const mx = samples.reduce((a, s) => a + s.x, 0) / samples.length;
      const my = samples.reduce((a, s) => a + s.y, 0) / samples.length;
      const spread = Math.max(...samples.map((s) => Math.hypot(s.x - mx, s.y - my)));
      prog = spread < STILL_RADIUS ? prog + dt / HOLD_SECONDS : Math.max(0, prog - dt * 2);
      setProgress(Math.min(1, prog));
      setPointer(p);
      if (prog >= 1) {
        doneRef.current = true;
        setSettings({ calibration: { x: mx, y: my } });
        setDone(true);
        audio.play('achievement');
        window.setTimeout(() => setCalibrating(false), 900);
      }
    });
  }, [setCalibrating, setSettings]);

  const ring = 2 * Math.PI * 54;
  return (
    <motion.div className="fixed inset-0 z-[60] flex flex-col items-center justify-center bg-black/85 p-6 text-center" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <h2 className="font-horror text-5xl text-toxic text-glow-green">Calibrate aim</h2>
      {state.status !== 'ready' ? (
        <div className="mt-6 space-y-4">
          <p className="text-gray-300">The camera isn’t running yet.</p>
          {state.error && <p className="max-w-md text-blood">{state.error}</p>}
          <button className="btn btn-primary" onClick={() => void start()} disabled={state.status === 'loading'}>
            {state.status === 'loading' ? state.message : '📷 Enable camera'}
          </button>
        </div>
      ) : (
        <>
          <p className="mt-3 max-w-lg text-gray-300">
            Sit comfortably, <b>point your index finger at this target</b> and hold still. That spot becomes the centre of your aim.
          </p>
          <div className="relative mt-8 h-40 w-40">
            <svg viewBox="0 0 120 120" className="absolute inset-0 -rotate-90">
              <circle cx="60" cy="60" r="54" stroke="rgba(255,255,255,0.12)" strokeWidth="8" fill="none" />
              <circle cx="60" cy="60" r="54" stroke={done ? '#4ade80' : '#facc15'} strokeWidth="8" fill="none" strokeDasharray={ring} strokeDashoffset={ring * (1 - progress)} strokeLinecap="round" />
            </svg>
            <div className="absolute inset-0 flex items-center justify-center text-5xl">{done ? '✅' : pointer ? '☝️' : '🫥'}</div>
          </div>
          <p className="mt-4 h-6 font-bold text-toxic">{done ? 'Calibrated! Let’s go.' : pointer ? (progress > 0.05 ? 'Hold it…' : 'Keep your finger still') : 'No hand detected – raise your hand'}</p>
          <div className="mt-4 w-72 overflow-hidden rounded-xl border border-white/10">
            <CameraThumb />
          </div>
        </>
      )}
      <div className="mt-6 flex gap-3">
        <button className="btn btn-ghost" onClick={() => setCalibrating(false)}>
          Cancel
        </button>
        <button
          className="btn btn-ghost"
          onClick={() => {
            setSettings({ calibration: DEFAULT_SETTINGS.calibration });
            setCalibrating(false);
          }}
        >
          Reset to centre
        </button>
      </div>
    </motion.div>
  );
}

function CameraThumb() {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const v = ref.current;
    if (v && handTracker.video.srcObject) {
      v.srcObject = handTracker.video.srcObject;
      void v.play().catch(() => undefined);
    }
  }, []);
  return <video ref={ref} muted playsInline className="block w-full -scale-x-100" />;
}
