import { motion } from 'framer-motion';

export function HealthBar({ health, max }: { health: number; max: number }) {
  const pct = Math.max(0, Math.min(1, health / max));
  const color = pct > 0.6 ? 'from-green-400 to-green-600' : pct > 0.3 ? 'from-yellow-300 to-orange-500' : 'from-red-400 to-red-700';
  return (
    <div className="panel flex items-center gap-3 px-3 py-2">
      <motion.span className="text-2xl" animate={pct < 0.3 ? { scale: [1, 1.25, 1] } : { scale: 1 }} transition={{ repeat: pct < 0.3 ? Infinity : 0, duration: 0.7 }}>
        {pct > 0.3 ? '❤️' : '💔'}
      </motion.span>
      <div className="w-44">
        <div className="mb-1 flex justify-between text-xs font-bold">
          <span className="uppercase tracking-widest text-gray-400">Health</span>
          <span className="text-white">
            {health}/{max}
          </span>
        </div>
        <div className="h-3 overflow-hidden rounded-full bg-white/10">
          <motion.div className={`h-full rounded-full bg-gradient-to-r ${color}`} animate={{ width: `${pct * 100}%` }} transition={{ type: 'spring', stiffness: 200, damping: 25 }} />
        </div>
      </div>
    </div>
  );
}
