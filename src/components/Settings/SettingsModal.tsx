import type { ReactNode } from 'react';
import type { Difficulty } from '../../game/config/gameModes';
import { useGameStore } from '../../stores/gameStore';
import { RESOLUTIONS, useSettings, type CameraResolutionId } from '../../stores/settingsStore';
import { clearProgress } from '../../utils/storage';
import { Modal } from '../common/Modal';

function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-white/5 py-3">
      <div>
        <div className="font-bold text-white">{label}</div>
        {hint && <div className="text-xs text-gray-500">{hint}</div>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

function Toggle({ value, onChange }: { value: boolean; onChange: (v: boolean) => void }) {
  return (
    <button role="switch" aria-checked={value} onClick={() => onChange(!value)} className={`relative h-7 w-12 rounded-full transition ${value ? 'bg-green-500' : 'bg-white/15'}`}>
      <span className={`absolute top-1 h-5 w-5 rounded-full bg-white transition-all ${value ? 'left-6' : 'left-1'}`} />
    </button>
  );
}

function Segmented<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="flex rounded-lg bg-white/5 p-0.5">
      {options.map((o) => (
        <button key={o.value} onClick={() => onChange(o.value)} className={`rounded-md px-3 py-1 text-sm font-bold ${value === o.value ? 'bg-green-500 text-black' : 'text-gray-300'}`}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function SettingsModal() {
  const open = useGameStore((s) => s.settingsOpen);
  const setOpen = useGameStore((s) => s.setSettingsOpen);
  const setCalibrating = useGameStore((s) => s.setCalibrating);
  const s = useSettings();

  return (
    <Modal open={open} onClose={() => setOpen(false)} title="Settings">
      <h3 className="text-xs font-bold uppercase tracking-widest text-toxic">Hand tracking</h3>
      <Row label="Aim sensitivity" hint="Higher = less hand movement to cross the screen">
        <div className="flex items-center gap-2">
          <input type="range" min={0.5} max={2} step={0.1} value={s.sensitivity} onChange={(e) => s.set({ sensitivity: Number(e.target.value) })} />
          <span className="w-10 text-right text-sm tabular-nums">{s.sensitivity.toFixed(1)}x</span>
        </div>
      </Row>
      <Row label="Smoothing" hint="Reduce crosshair shake (more = slightly more lag)">
        <div className="flex items-center gap-2">
          <input type="range" min={0} max={1} step={0.05} value={s.smoothing} onChange={(e) => s.set({ smoothing: Number(e.target.value) })} />
          <span className="w-10 text-right text-sm tabular-nums">{Math.round(s.smoothing * 100)}%</span>
        </div>
      </Row>
      <Row label="Aiming hand" hint="Used when both hands are visible">
        <Segmented value={s.dominantHand} options={[{ value: 'Left', label: 'Left' }, { value: 'Right', label: 'Right' }]} onChange={(v) => s.set({ dominantHand: v })} />
      </Row>
      <Row label="Camera resolution">
        <select className="rounded-lg bg-white/10 px-2 py-1 text-sm" value={s.cameraResolution} onChange={(e) => s.set({ cameraResolution: e.target.value as CameraResolutionId })}>
          {(Object.keys(RESOLUTIONS) as CameraResolutionId[]).map((id) => (
            <option key={id} value={id} className="bg-gray-900">
              {id} – {RESOLUTIONS[id].label}
            </option>
          ))}
        </select>
      </Row>
      <Row label="Webcam preview in game">
        <Toggle value={s.showWebcam} onChange={(v) => s.set({ showWebcam: v })} />
      </Row>
      <Row label="Show hand landmarks">
        <Toggle value={s.showLandmarks} onChange={(v) => s.set({ showLandmarks: v })} />
      </Row>
      <Row label="Aim calibration" hint={`Centre at ${Math.round(s.calibration.x * 100)}%, ${Math.round(s.calibration.y * 100)}%`}>
        <button
          className="btn btn-ghost px-3 py-1.5 text-sm"
          onClick={() => {
            setOpen(false);
            setCalibrating(true);
          }}
        >
          🎯 Recalibrate
        </button>
      </Row>

      <h3 className="mt-5 text-xs font-bold uppercase tracking-widest text-toxic">Game</h3>
      <Row label="Difficulty" hint="Applies to the next game">
        <Segmented<Difficulty>
          value={s.difficulty}
          options={[
            { value: 'easy', label: 'Easy' },
            { value: 'normal', label: 'Normal' },
            { value: 'hard', label: 'Hard' },
          ]}
          onChange={(v) => s.set({ difficulty: v })}
        />
      </Row>
      <Row label="Volume">
        <div className="flex items-center gap-2">
          <input type="range" min={0} max={1} step={0.05} value={s.volume} onChange={(e) => s.set({ volume: Number(e.target.value) })} />
          <span className="w-10 text-right text-sm tabular-nums">{Math.round(s.volume * 100)}%</span>
        </div>
      </Row>

      <div className="mt-6 flex flex-wrap gap-3">
        <button className="btn btn-ghost text-sm" onClick={s.reset}>
          Reset settings
        </button>
        <button
          className="btn btn-ghost text-sm text-red-300"
          onClick={() => {
            if (window.confirm('Delete the high scores and achievements saved on this device? Your online leaderboard scores are kept. This cannot be undone.')) clearProgress();
          }}
        >
          Clear local scores & achievements
        </button>
      </div>
    </Modal>
  );
}
