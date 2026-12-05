import type { AbilityHud, AbilityId } from '../../types/game';

const ABILITY_UI: { id: AbilityId; emoji: string; name: string; gesture: string; key: string }[] = [
  { id: 'shield', emoji: '🛡️', name: 'Shield', gesture: '✋', key: 'E' },
  { id: 'grenade', emoji: '💣', name: 'Grenade', gesture: '👍', key: 'G' },
  { id: 'freeze', emoji: '🧊', name: 'Freeze', gesture: '✊✊', key: 'F' },
  { id: 'dodge', emoji: '💨', name: 'Dodge', gesture: '👈👉', key: 'A/D' },
  { id: 'ultimate', emoji: '☢️', name: 'Ultimate', gesture: '🙌', key: 'X' },
];

export function AbilityBar({ abilities, ultimateCharge, showKeys }: { abilities: Record<AbilityId, AbilityHud>; ultimateCharge: number; showKeys: boolean }) {
  return (
    <div className="panel flex gap-2 px-3 py-2">
      {ABILITY_UI.map((a) => {
        const st = abilities[a.id];
        const ready = st.cooldown <= 0;
        const pct = a.id === 'ultimate' ? ultimateCharge / 100 : 1 - st.cooldown;
        const ring = a.id === 'ultimate' ? '#f43f5e' : '#4ade80';
        return (
          <div key={a.id} className="flex w-14 flex-col items-center" title={`${a.name} – ${a.gesture} / ${a.key}`}>
            <div
              className={`relative flex h-12 w-12 items-center justify-center rounded-full ${st.active ? 'animate-pulse' : ''}`}
              style={{ background: `conic-gradient(${ready ? ring : 'rgba(255,255,255,0.35)'} ${pct * 360}deg, rgba(255,255,255,0.06) 0)` }}
            >
              <div className={`flex h-10 w-10 items-center justify-center rounded-full bg-black/80 text-xl ${ready ? '' : 'opacity-50 grayscale'}`}>{a.emoji}</div>
              {ready && a.id === 'ultimate' && <span className="absolute inset-0 animate-ping rounded-full border-2 border-blood" />}
            </div>
            <span className="mt-0.5 text-[10px] font-bold text-gray-300">{showKeys ? a.key : a.gesture}</span>
          </div>
        );
      })}
    </div>
  );
}
