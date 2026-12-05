import { useEffect, useRef } from 'react';
import { ZOMBIES, COSTUMES } from '../../game/config/zombies';
import { Viewport } from '../../game/engine/Viewport';
import { Zombie } from '../../game/entities/Zombie';
import { renderBackground, renderForeground } from '../../game/render/background';
import { drawZombie, updateHitbox } from '../../game/render/zombieArt';
import type { ZombieType } from '../../types/zombie';
import { pick, rand } from '../../utils/math';

/** Animated attract-mode scene: a slow parade of silly zombies. */
export function MenuBackground() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const vp = new Viewport();
    let bg: HTMLCanvasElement | null = null;
    let fg: HTMLCanvasElement | null = null;
    const resize = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const r = canvas.getBoundingClientRect();
      canvas.width = r.width * dpr;
      canvas.height = r.height * dpr;
      vp.resize(r.width, r.height, dpr);
      bg = renderBackground(vp);
      fg = renderForeground(vp);
    };
    resize();
    window.addEventListener('resize', resize);

    const types: ZombieType[] = ['normal', 'normal', 'fast', 'tank', 'exploding'];
    const make = (z: number) => {
      const zb = new Zombie(ZOMBIES[pick(types)], rand(-1.2, 1.2), z);
      if (Math.random() < 0.5) zb.costume = pick(COSTUMES);
      zb.sunglasses = Math.random() < 0.3;
      zb.speed *= 0.6;
      return zb;
    };
    let zombies = Array.from({ length: 7 }, (_, i) => make(0.3 + i * 0.1));
    let last = performance.now();
    let time = 0;
    let raf = 0;
    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      time += dt;
      for (const z of zombies) {
        z.animTime += dt;
        z.stateTime += dt;
        if (z.state === 'walk') {
          z.z -= z.speed * dt;
          z.x += (z.targetX + Math.sin(z.animTime * z.wobbleFreq) * z.wobbleAmp - z.x) * dt * 0.8;
          if (Math.random() < dt * 0.08) z.setState(Math.random() < 0.6 ? 'dance' : 'wave', 2.5);
        } else if (z.stateTime > z.stateDuration) z.setState('walk');
      }
      zombies = zombies.map((z) => (z.z < 0.18 ? make(1.05) : z));
      zombies.sort((a, b) => b.z - a.z);
      ctx.setTransform(vp.dpr, 0, 0, vp.dpr, 0, 0);
      if (bg) ctx.drawImage(bg, -vp.width * 0.1, 0, bg.width / vp.dpr, vp.height);
      for (const z of zombies) {
        updateHitbox(z, vp, time);
        drawZombie(ctx, z, time);
      }
      if (fg) ctx.drawImage(fg, 0, 0, vp.width, vp.height);
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
    };
  }, []);

  return <canvas ref={ref} className="absolute inset-0 h-full w-full" aria-hidden />;
}
