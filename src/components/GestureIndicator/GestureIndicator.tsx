import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useState } from 'react';
import { handTracker } from '../../computer-vision/handTracker';
import { LABEL_DISPLAY } from '../../game/config/gestures';
import { PLAYER_STYLES } from '../../game/config/controls';
import { useTrackerValue } from '../../hooks/useHandTracking';
import type { GestureAction } from '../../types/gesture';

const ACTION_TEXT: Partial<Record<GestureAction, string>> = {
  reload: '✊ Reload',
  shield: '✋ Shield',
  grenade: '👍 Grenade',
  switch_weapon: '✌️ Switch',
  dodge_left: '👈 Dodge',
  dodge_right: '👉 Dodge',
  ultimate: '🙌 ULTIMATE',
  freeze: '✊✊ Freeze',
};

const PLAYER_COLORS = PLAYER_STYLES.map((p) => p.color);

/**
 * Shows the live gesture and flashes whenever a gesture action is recognised.
 * Pass `player` in co-op to show one player's hand (the heading then names them).
 */
export function GestureIndicator({ compact = false, player }: { compact?: boolean; player?: number }) {
  const index = player ?? 0;
  const label = useTrackerValue((f) => f?.label ?? 'none', index);
  const hands = useTrackerValue((f) => (player === undefined ? f?.hands.length ?? 0 : f?.primary ? 1 : 0), index);
  const [flash, setFlash] = useState<{ id: number; text: string } | null>(null);

  useEffect(() => {
    let id = 0;
    let timer = 0;
    const off = handTracker.onGesture((e) => {
      if (e.player !== index) return;
      const text = ACTION_TEXT[e.action];
      if (!text) return;
      setFlash({ id: ++id, text });
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setFlash(null), 900);
    });
    return () => {
      off();
      window.clearTimeout(timer);
    };
  }, [index]);

  const d = LABEL_DISPLAY[label];
  return (
    <div className={`panel flex items-center gap-3 ${compact ? 'px-3 py-2' : 'px-4 py-3'}`}>
      <motion.div key={label} initial={{ scale: 0.5, rotate: -20 }} animate={{ scale: 1, rotate: 0 }} className={compact ? 'text-2xl' : 'text-4xl'}>
        {hands ? d.emoji : '🫥'}
      </motion.div>
      <div className="min-w-[7rem]">
        {player === undefined ? (
          <div className="text-[10px] font-semibold uppercase tracking-widest text-gray-500">Gesture</div>
        ) : (
          <div className="text-[10px] font-bold uppercase tracking-widest" style={{ color: PLAYER_COLORS[index] }}>
            P{index + 1} gesture
          </div>
        )}
        <div className={`font-extrabold ${label === 'pinch' ? 'text-blood' : 'text-toxic'}`}>{hands ? d.text : 'No hand seen'}</div>
        {player === undefined && (
          <div className="text-[10px] text-gray-500">
            {hands} hand{hands === 1 ? '' : 's'} tracked
          </div>
        )}
      </div>
      <AnimatePresence>
        {flash && (
          <motion.div
            key={flash.id}
            className="rounded-lg bg-toxic px-2 py-1 text-sm font-extrabold text-black"
            initial={{ opacity: 0, scale: 0.6, x: -10 }}
            animate={{ opacity: 1, scale: 1, x: 0 }}
            exit={{ opacity: 0, scale: 0.8 }}
          >
            {flash.text}!
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
