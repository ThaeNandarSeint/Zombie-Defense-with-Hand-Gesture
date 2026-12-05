import type { Viewport } from '../engine/Viewport';

/** Deterministic PRNG so the city skyline looks the same every resize. */
function mulberry(seed: number): () => number {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.floor(w));
  c.height = Math.max(1, Math.floor(h));
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('2D canvas unsupported');
  return [c, ctx];
}

/**
 * Static scenery (sky, ruined city, road) – rendered once per resize into an
 * offscreen canvas. Slightly wider than the screen to allow dodge parallax.
 */
export function renderBackground(vp: Viewport): HTMLCanvasElement {
  const { width: W, height: H, dpr } = vp;
  const pad = W * 0.1;
  const [c, ctx] = makeCanvas((W + pad * 2) * dpr, H * dpr);
  ctx.scale(dpr, dpr);
  ctx.translate(pad, 0);
  const rnd = mulberry(42);
  const hy = vp.horizonY;

  // Sky
  const sky = ctx.createLinearGradient(0, 0, 0, hy);
  sky.addColorStop(0, '#05060b');
  sky.addColorStop(0.55, '#170c1c');
  sky.addColorStop(1, '#4a1424');
  ctx.fillStyle = sky;
  ctx.fillRect(-pad, 0, W + pad * 2, hy + 2);

  // Stars
  for (let i = 0; i < 120; i++) {
    ctx.fillStyle = `rgba(255,255,255,${0.15 + rnd() * 0.5})`;
    ctx.fillRect(-pad + rnd() * (W + pad * 2), rnd() * hy * 0.7, 1.2, 1.2);
  }

  // Blood moon
  const mx = W * 0.78;
  const my = H * 0.13;
  const mr = H * 0.075;
  const glow = ctx.createRadialGradient(mx, my, mr * 0.5, mx, my, mr * 4);
  glow.addColorStop(0, 'rgba(255,90,70,0.45)');
  glow.addColorStop(1, 'rgba(255,40,40,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(mx - mr * 4, my - mr * 4, mr * 8, mr * 8);
  ctx.fillStyle = '#f6c3a8';
  ctx.beginPath();
  ctx.arc(mx, my, mr, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(190,90,80,0.45)';
  for (const [dx, dy, r] of [[-0.3, -0.2, 0.22], [0.35, 0.1, 0.16], [-0.05, 0.4, 0.12]]) {
    ctx.beginPath();
    ctx.arc(mx + dx * mr, my + dy * mr, r * mr, 0, Math.PI * 2);
    ctx.fill();
  }

  // Clouds across the moon
  ctx.fillStyle = 'rgba(20,10,22,0.55)';
  for (let i = 0; i < 7; i++) {
    const cx = -pad + rnd() * (W + pad * 2);
    const cy = H * (0.06 + rnd() * 0.2);
    ctx.beginPath();
    ctx.ellipse(cx, cy, W * (0.08 + rnd() * 0.1), H * 0.018, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // City skyline layers
  const layers = [
    { color: '#1c1020', h: 0.22, wmin: 0.04, wmax: 0.08, lit: 0.04 },
    { color: '#120b16', h: 0.16, wmin: 0.05, wmax: 0.11, lit: 0.08 },
  ];
  for (const L of layers) {
    let x = -pad;
    while (x < W + pad) {
      const bw = W * (L.wmin + rnd() * (L.wmax - L.wmin));
      const bh = H * L.h * (0.35 + rnd() * 0.85);
      const top = hy - bh;
      ctx.fillStyle = L.color;
      ctx.beginPath();
      ctx.moveTo(x, hy);
      ctx.lineTo(x, top + rnd() * 10);
      // broken roof line
      const steps = 3 + Math.floor(rnd() * 4);
      for (let s = 1; s <= steps; s++) ctx.lineTo(x + (bw / steps) * s, top + (rnd() < 0.4 ? rnd() * bh * 0.25 : 0));
      ctx.lineTo(x + bw, hy);
      ctx.closePath();
      ctx.fill();
      // windows
      for (let wy = top + 8; wy < hy - 6; wy += 9) {
        for (let wx = x + 4; wx < x + bw - 6; wx += 8) {
          if (rnd() < L.lit) {
            ctx.fillStyle = rnd() < 0.7 ? 'rgba(190,255,120,0.55)' : 'rgba(255,90,90,0.55)';
            ctx.fillRect(wx, wy, 3, 4);
          }
        }
      }
      x += bw + rnd() * 6;
    }
  }

  // Lab building with dome (neon sign drawn dynamically)
  const lx = W * 0.14;
  const lw = W * 0.16;
  const lh = H * 0.15;
  ctx.fillStyle = '#0f1414';
  ctx.fillRect(lx, hy - lh, lw, lh);
  ctx.beginPath();
  ctx.arc(lx + lw / 2, hy - lh, lw * 0.32, Math.PI, 0);
  ctx.fill();
  ctx.fillStyle = 'rgba(74,222,128,0.25)';
  for (let i = 0; i < 5; i++) ctx.fillRect(lx + lw * 0.1 + i * lw * 0.17, hy - lh * 0.6, lw * 0.08, lh * 0.25);

  // Horizon haze
  const haze = ctx.createLinearGradient(0, hy - H * 0.08, 0, hy + H * 0.05);
  haze.addColorStop(0, 'rgba(120,30,50,0)');
  haze.addColorStop(0.6, 'rgba(120,40,60,0.35)');
  haze.addColorStop(1, 'rgba(40,20,30,0)');
  ctx.fillStyle = haze;
  ctx.fillRect(-pad, hy - H * 0.08, W + pad * 2, H * 0.13);

  // Ground
  const ground = ctx.createLinearGradient(0, hy, 0, H);
  ground.addColorStop(0, '#231a20');
  ground.addColorStop(1, '#0e0b0c');
  ctx.fillStyle = ground;
  ctx.fillRect(-pad, hy, W + pad * 2, H - hy);

  // Road (trapezoid built from the projection)
  const roadPts: [number, number][] = [];
  for (const side of [-1, 1]) {
    for (let i = 0; i <= 20; i++) {
      const z = side < 0 ? i / 20 : 1 - i / 20;
      const p = vp.project(side * 1.15, z);
      roadPts.push([p.x, p.y]);
    }
  }
  ctx.fillStyle = '#1b1719';
  ctx.beginPath();
  roadPts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
  ctx.fill();

  // Kerbs
  ctx.strokeStyle = 'rgba(160,140,130,0.25)';
  ctx.lineWidth = 2;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    for (let i = 0; i <= 20; i++) {
      const p = vp.project(side * 1.15, i / 20);
      if (i) ctx.lineTo(p.x, p.y);
      else ctx.moveTo(p.x, p.y);
    }
    ctx.stroke();
  }

  // Centre dashes
  ctx.fillStyle = 'rgba(230,200,90,0.35)';
  for (let z = 0.02; z < 1; z += 0.09) {
    const a = vp.project(0, z);
    const b = vp.project(0, z + 0.04);
    const w = Math.max(1, 6 * a.scale);
    ctx.beginPath();
    ctx.moveTo(a.x - w, a.y);
    ctx.lineTo(a.x + w, a.y);
    ctx.lineTo(b.x + w * 0.8, b.y);
    ctx.lineTo(b.x - w * 0.8, b.y);
    ctx.fill();
  }

  // Cracks + puddles
  ctx.strokeStyle = 'rgba(0,0,0,0.45)';
  ctx.lineWidth = 1.5;
  for (let i = 0; i < 14; i++) {
    const p = vp.project(-1 + rnd() * 2, rnd() * 0.9);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    let x = p.x;
    let y = p.y;
    for (let s = 0; s < 4; s++) {
      x += (rnd() - 0.5) * 40 * p.scale;
      y += (rnd() - 0.3) * 10 * p.scale;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  for (let i = 0; i < 5; i++) {
    const p = vp.project(-0.9 + rnd() * 1.8, 0.1 + rnd() * 0.7);
    ctx.fillStyle = 'rgba(120,40,60,0.18)';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, 60 * p.scale, 8 * p.scale, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Wrecked cars on the sides
  for (const [x, z, color] of [[-1.55, 0.55, '#3a2228'], [1.6, 0.35, '#22303a'], [-1.4, 0.85, '#2c2a1f']] as const) {
    const p = vp.project(x, z);
    const s = p.scale * vp.unit * 0.01;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.scale(s, s);
    ctx.rotate(x < 0 ? -0.08 : 0.06);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(-60, -30, 120, 26, 6);
    ctx.fill();
    ctx.beginPath();
    ctx.roundRect(-35, -50, 65, 24, 8);
    ctx.fill();
    ctx.fillStyle = 'rgba(140,180,200,0.15)';
    ctx.fillRect(-28, -46, 24, 16);
    ctx.fillRect(2, -46, 22, 16);
    ctx.fillStyle = '#0a0a0a';
    ctx.beginPath();
    ctx.arc(-35, -4, 11, 0, Math.PI * 2);
    ctx.arc(38, -4, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Street lamps (light pools drawn dynamically)
  for (const [x, z] of [[-1.3, 0.7], [1.3, 0.55], [-1.3, 0.25]]) {
    const p = vp.project(x, z);
    const h = p.scale * vp.unit * 1.5;
    ctx.strokeStyle = '#0c0a0c';
    ctx.lineWidth = Math.max(2, 5 * p.scale);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(p.x, p.y - h);
    ctx.lineTo(p.x - Math.sign(x) * h * 0.18, p.y - h);
    ctx.stroke();
  }

  return c;
}

/** Sandbag barricade in the foreground – drawn over the zombies' feet. */
export function renderForeground(vp: Viewport): HTMLCanvasElement {
  const { width: W, height: H, dpr } = vp;
  const [c, ctx] = makeCanvas(W * dpr, H * dpr);
  ctx.scale(dpr, dpr);
  const rnd = mulberry(7);
  const base = H;
  const bagW = Math.max(60, W / 16);
  const bagH = bagW * 0.42;
  for (let row = 0; row < 2; row++) {
    const y = base - bagH * (0.55 + row * 0.7);
    for (let x = -bagW / 2 + (row ? bagW / 2 : 0); x < W + bagW; x += bagW * 0.92) {
      // leave a gap in the middle of the top row
      if (row === 1 && Math.abs(x - W / 2) < bagW * 2) continue;
      const g = ctx.createLinearGradient(0, y - bagH / 2, 0, y + bagH / 2);
      const tone = 0.85 + rnd() * 0.3;
      g.addColorStop(0, `rgb(${Math.round(120 * tone)},${Math.round(102 * tone)},${Math.round(72 * tone)})`);
      g.addColorStop(1, `rgb(${Math.round(60 * tone)},${Math.round(48 * tone)},${Math.round(34 * tone)})`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(x, y, bagW * 0.52, bagH * 0.5, (rnd() - 0.5) * 0.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(20,14,8,0.6)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x - bagW * 0.3, y - bagH * 0.15);
      ctx.lineTo(x + bagW * 0.25, y - bagH * 0.1);
      ctx.strokeStyle = 'rgba(255,255,255,0.08)';
      ctx.stroke();
    }
  }
  // Barbed wire
  ctx.strokeStyle = 'rgba(160,160,170,0.55)';
  ctx.lineWidth = 1.2;
  const wy = base - bagH * 1.75;
  ctx.beginPath();
  for (let x = 0; x <= W; x += 10) ctx.lineTo(x, wy + Math.sin(x * 0.05) * 4);
  ctx.stroke();
  for (let x = 0; x < W; x += 34) {
    ctx.beginPath();
    ctx.moveTo(x - 4, wy - 4);
    ctx.lineTo(x + 4, wy + 4);
    ctx.moveTo(x + 4, wy - 4);
    ctx.lineTo(x - 4, wy + 4);
    ctx.stroke();
  }
  // Vignette
  const v = ctx.createRadialGradient(W / 2, H * 0.55, Math.min(W, H) * 0.35, W / 2, H * 0.55, Math.max(W, H) * 0.8);
  v.addColorStop(0, 'rgba(0,0,0,0)');
  v.addColorStop(1, 'rgba(0,0,0,0.6)');
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, W, H);
  return c;
}
