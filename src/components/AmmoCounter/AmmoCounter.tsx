import { motion } from 'framer-motion';
import { WEAPONS, WEAPON_ORDER } from '../../game/config/weapons';
import type { WeaponId } from '../../types/game';

interface Props {
  weapon: WeaponId;
  ammo: number;
  magSize: number;
  reserve: number;
  infinite: boolean;
  reloadProgress: number | null;
  /** Co-op: whose gun this is. */
  owner?: { name: string; color: string; kills: number };
}

export function AmmoCounter({ weapon, ammo, magSize, reserve, infinite, reloadProgress, owner }: Props) {
  const w = WEAPONS[weapon];
  const low = !infinite && ammo <= Math.ceil(magSize * 0.25);
  const pips = Math.min(magSize, 40);
  return (
    <div className="panel w-64 px-4 py-3" style={owner ? { borderLeft: `4px solid ${owner.color}` } : undefined}>
      {owner && (
        <div className="mb-1 flex justify-between text-[10px] font-bold uppercase tracking-widest">
          <span style={{ color: owner.color }}>{owner.name}</span>
          <span className="text-gray-400">{owner.kills} kills</span>
        </div>
      )}
      <div className="flex items-center justify-between">
        <motion.div key={weapon} initial={{ x: 20, opacity: 0 }} animate={{ x: 0, opacity: 1 }} className="font-extrabold text-white">
          {w.emoji} {w.name}
        </motion.div>
        <div className="flex gap-1">
          {WEAPON_ORDER.map((id) => (
            <span key={id} className={`h-1.5 w-4 rounded-full ${id === weapon ? 'bg-toxic' : 'bg-white/15'}`} />
          ))}
        </div>
      </div>
      <div className="mt-1 flex items-end gap-2">
        <span className={`text-4xl font-extrabold tabular-nums ${low ? 'text-blood' : 'text-white'}`}>{infinite ? '∞' : ammo}</span>
        <span className="pb-1 text-gray-400">/ {infinite ? '∞' : reserve < 0 ? '∞' : reserve}</span>
        {low && ammo === 0 && <span className="pb-1.5 text-xs font-bold text-blood">✊ RELOAD!</span>}
      </div>
      <div className="mt-1 flex flex-wrap gap-[2px]">
        {Array.from({ length: pips }, (_, i) => (
          <span key={i} className={`h-2.5 rounded-sm ${pips > 20 ? 'w-1' : 'w-1.5'} ${infinite || i < ammo ? 'bg-yellow-300' : 'bg-white/10'}`} />
        ))}
      </div>
      {reloadProgress !== null && (
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
          <div className="h-full bg-yellow-300 transition-[width] duration-100" style={{ width: `${reloadProgress * 100}%` }} />
        </div>
      )}
    </div>
  );
}
