import { motion } from 'framer-motion';

export function Logo({ small }: { small?: boolean }) {
  return (
    <div className={`relative select-none ${small ? '' : 'py-2'}`}>
      <motion.h1
        className={`font-horror leading-none tracking-wider ${small ? 'text-4xl' : 'text-7xl md:text-8xl'}`}
        initial={{ opacity: 0, y: -20, rotate: -2 }}
        animate={{ opacity: 1, y: 0, rotate: 0 }}
        transition={{ type: 'spring', stiffness: 120, damping: 12 }}
      >
        <span className="text-toxic text-glow-green animate-flicker">ZOMBIE</span>
        <br />
        <span className="text-blood text-glow-red">DEFENSE</span>
      </motion.h1>
      {!small && (
        <div className="pointer-events-none absolute left-[8%] top-[48%] flex gap-6" aria-hidden>
          {[34, 52, 24, 44, 30].map((h, i) => (
            <span
              key={i}
              className="block w-1.5 origin-top rounded-b-full bg-gradient-to-b from-green-400 to-green-700/0"
              style={{ height: h, animation: `drip ${2 + i * 0.4}s ease-in ${i * 0.3}s infinite` }}
            />
          ))}
        </div>
      )}
    </div>
  );
}
