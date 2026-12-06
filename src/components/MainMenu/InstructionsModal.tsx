import { GESTURE_GUIDE } from '../../game/config/gestures';
import { WEAPONS, WEAPON_ORDER } from '../../game/config/weapons';
import { Modal } from '../common/Modal';

export function InstructionsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Modal open={open} onClose={onClose} title="How to play" wide>
      <div className="space-y-6">
        <section>
          <h3 className="mb-3 text-lg font-bold text-white">Hand gestures</h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {GESTURE_GUIDE.map((g) => (
              <div key={g.id} className="flex gap-3 rounded-xl border border-white/10 bg-white/5 p-3">
                <div className="flex h-12 w-14 shrink-0 items-center justify-center text-3xl">{g.emoji}</div>
                <div className="min-w-0">
                  <div className="font-bold text-white">
                    {g.name} <span className="text-toxic">→ {g.action}</span>
                  </div>
                  <div className="text-sm text-gray-400">{g.tip}</div>
                  <div className="mt-1 text-xs text-gray-500">Keyboard: {g.keys}</div>
                </div>
              </div>
            ))}
          </div>
        </section>
        <section>
          <h3 className="mb-3 text-lg font-bold text-white">Weapons</h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {WEAPON_ORDER.map((id) => {
              const w = WEAPONS[id];
              return (
                <div key={id} className="rounded-xl border border-white/10 bg-white/5 p-3 text-sm">
                  <div className="text-lg font-bold text-white">
                    {w.emoji} {w.name}
                  </div>
                  <div className="text-gray-400">
                    {w.magSize}-round mag · {w.automatic ? 'full auto (hold pinch)' : 'semi auto'} · {Number.isFinite(w.reserve) ? 'limited ammo' : 'infinite spare mags'}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
        <section className="grid grid-cols-1 gap-3 text-sm text-gray-300 sm:grid-cols-2">
          <div className="rounded-xl border border-white/10 bg-white/5 p-3">
            <b className="text-white">Tips for good tracking</b>
            <ul className="mt-1 list-disc space-y-1 pl-5 text-gray-400">
              <li>Sit ~60cm from the camera, hand at chest height.</li>
              <li>Light your hand from the front; avoid bright windows behind you.</li>
              <li>Hold gestures for a split second – each needs to be stable to fire.</li>
              <li>Recalibrate from Settings if the crosshair can’t reach the edges.</li>
            </ul>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/5 p-3">
            <b className="text-white">Scoring</b>
            <ul className="mt-1 list-disc space-y-1 pl-5 text-gray-400">
              <li>Shambler 100 · Sprinter 150 · Boomer 200 · Chonker 250 · Boss 1000+</li>
              <li>Headshots +75 and double damage. Shoot the pickups to collect them.</li>
              <li>Chain kills for a combo multiplier up to x4.</li>
              <li>Shoot the boss’s acid spit out of the air!</li>
            </ul>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/5 p-3 sm:col-span-2">
            <b className="text-white">👥 Co-op (2 players)</b>
            <ul className="mt-1 list-disc space-y-1 pl-5 text-gray-400">
              <li>Pick Co-op on the setup screen. Webcam: stand side by side, one hand each – P1 left, P2 right. Keyboard: P1 mouse, P2 arrows + Enter.</li>
              <li>Each player has their own crosshair, gun and ammo; health, combo and abilities are shared by the team.</li>
              <li>Team moves: both open palms 🙌 = ultimate, both fists ✊✊ = freeze.</li>
              <li>The horde is bigger and tougher. Co-op scores are ranked on this device, with an MVP each run.</li>
            </ul>
          </div>
        </section>
      </div>
    </Modal>
  );
}
