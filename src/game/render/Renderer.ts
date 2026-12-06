import { clamp } from '../../utils/math';
import type { GameEngine } from '../engine/GameEngine';
import type { Shooter } from '../entities/Shooter';
import type { Zombie } from '../entities/Zombie';
import type { Pickup } from '../entities/Effects';
import { renderBackground, renderForeground } from './background';
import { drawZombie } from './zombieArt';

const FONT = '"Rubik", system-ui, sans-serif';

export class Renderer {
  private bg: HTMLCanvasElement | null = null;
  private fg: HTMLCanvasElement | null = null;

  constructor(private engine: GameEngine) {}

  invalidate(): void {
    this.bg = null;
    this.fg = null;
  }

  render(ctx: CanvasRenderingContext2D): void {
    const e = this.engine;
    const vp = e.viewport;
    const W = vp.width;
    const H = vp.height;
    if (!this.bg) this.bg = renderBackground(vp);
    if (!this.fg) this.fg = renderForeground(vp);

    ctx.setTransform(vp.dpr, 0, 0, vp.dpr, 0, 0);
    ctx.save();
    if (e.shakeAmount > 0.3) ctx.translate((Math.random() - 0.5) * e.shakeAmount, (Math.random() - 0.5) * e.shakeAmount);

    // Background with slight parallax on dodge
    ctx.drawImage(this.bg, -W * 0.1 + vp.camX * 0.3, 0, this.bg.width / vp.dpr, H);
    this.drawDynamicScenery(ctx);

    // World objects sorted far → near
    const drawables: ({ z: number; zombie: Zombie } | { z: number; pickup: Pickup })[] = [];
    for (const z of e.zombies) drawables.push({ z: z.z, zombie: z });
    for (const p of e.pickups) drawables.push({ z: p.z, pickup: p });
    drawables.sort((a, b) => b.z - a.z);
    for (const d of drawables) {
      if ('zombie' in d) drawZombie(ctx, d.zombie, e.time);
      else this.drawPickup(ctx, d.pickup);
    }
    for (const z of e.zombies) if (z.speech && z.alive) this.drawSpeech(ctx, z);

    this.drawHeads(ctx);
    this.drawParticles(ctx);
    this.drawSpit(ctx);
    this.drawExplosions(ctx);
    this.drawProjectiles(ctx);

    ctx.drawImage(this.fg, 0, 0, W, H);
    for (const s of e.shooters) this.drawGun(ctx, s);
    ctx.restore();

    this.drawOverlays(ctx);
    this.drawFloatTexts(ctx);
    for (const s of e.shooters) this.drawCrosshair(ctx, s);
  }

  // ---------------------------------------------------------------------------
  private drawDynamicScenery(ctx: CanvasRenderingContext2D): void {
    const e = this.engine;
    const vp = e.viewport;
    const W = vp.width;
    const H = vp.height;
    const t = e.time + performance.now() / 1000;
    const shift = vp.camX * 0.3;

    // Flickering neon lab sign
    const flicker = Math.sin(t * 23) > -0.85 && !(Math.floor(t * 3) % 11 === 0) ? 1 : 0.15;
    ctx.save();
    ctx.font = `800 ${Math.round(H * 0.026)}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.shadowColor = '#4ade80';
    ctx.shadowBlur = 18 * flicker;
    ctx.fillStyle = `rgba(134,239,172,${0.25 + 0.75 * flicker})`;
    ctx.fillText('BIO-LAB', W * 0.22 + shift, vp.horizonY - H * 0.16);
    ctx.shadowColor = '#f43f5e';
    ctx.fillStyle = `rgba(251,113,133,${0.3 + 0.7 * (Math.sin(t * 2) > 0 ? 1 : 0.4)})`;
    ctx.font = `800 ${Math.round(H * 0.018)}px ${FONT}`;
    ctx.fillText('OPEN 24/7', W * 0.62 + shift, vp.horizonY - H * 0.09);
    ctx.restore();

    // Lamp light pools (one flickers)
    for (const [x, z, i] of [[-1.3, 0.7, 0], [1.3, 0.55, 1], [-1.3, 0.25, 2]] as const) {
      const p = vp.project(x, z);
      const on = i === 1 ? (Math.sin(t * 17) > 0.2 || Math.sin(t * 3) > 0 ? 1 : 0.2) : 1;
      const h = p.scale * vp.unit * 1.5;
      const lx = p.x - Math.sign(x) * h * 0.18;
      const g = ctx.createRadialGradient(lx, p.y - h, 2, lx, p.y, h * 0.9);
      g.addColorStop(0, `rgba(255,220,150,${0.35 * on})`);
      g.addColorStop(1, 'rgba(255,200,120,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(lx, p.y - h);
      ctx.lineTo(lx - h * 0.5, p.y + 6);
      ctx.lineTo(lx + h * 0.5, p.y + 6);
      ctx.fill();
    }

    // Burning barrel
    const bp = vp.project(1.35, 0.15);
    const bs = bp.scale * vp.unit * 0.01;
    ctx.save();
    ctx.translate(bp.x, bp.y);
    ctx.scale(bs, bs);
    ctx.fillStyle = '#3b2a22';
    ctx.fillRect(-14, -36, 28, 36);
    ctx.strokeStyle = '#5a4033';
    ctx.lineWidth = 2;
    ctx.strokeRect(-14, -30, 28, 6);
    for (let i = 0; i < 4; i++) {
      const fh = 20 + Math.sin(t * 9 + i * 1.7) * 8;
      const fx = -9 + i * 6;
      const g = ctx.createLinearGradient(0, -36 - fh, 0, -36);
      g.addColorStop(0, 'rgba(255,200,60,0)');
      g.addColorStop(1, 'rgba(255,120,30,0.9)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(fx - 5, -36);
      ctx.quadraticCurveTo(fx + Math.sin(t * 7 + i) * 4, -36 - fh, fx + 5, -36);
      ctx.fill();
    }
    const glow = ctx.createRadialGradient(0, -40, 4, 0, -40, 80);
    glow.addColorStop(0, 'rgba(255,140,40,0.35)');
    glow.addColorStop(1, 'rgba(255,100,20,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(-80, -120, 160, 160);
    ctx.restore();

    // Drifting ground fog
    ctx.save();
    for (let i = 0; i < 4; i++) {
      const fx = ((t * (8 + i * 3) + i * 400) % (W + 600)) - 300;
      const fy = vp.horizonY + H * (0.06 + i * 0.1);
      const g = ctx.createRadialGradient(fx, fy, 10, fx, fy, W * 0.25);
      g.addColorStop(0, 'rgba(150,130,160,0.10)');
      g.addColorStop(1, 'rgba(150,130,160,0)');
      ctx.fillStyle = g;
      ctx.fillRect(fx - W * 0.25, fy - H * 0.1, W * 0.5, H * 0.2);
    }
    ctx.restore();
  }

  private drawPickup(ctx: CanvasRenderingContext2D, p: Pickup): void {
    const t = this.engine.time;
    if (p.life < 2 && Math.floor(t * 8) % 2 === 0) return;
    const r = p.screenR;
    ctx.save();
    ctx.translate(p.screenX, p.screenY);
    const pulse = 0.5 + 0.5 * Math.sin(t * 6);
    ctx.strokeStyle = p.kind === 'ammo' ? `rgba(250,204,21,${0.4 + pulse * 0.5})` : `rgba(74,222,128,${0.4 + pulse * 0.5})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, r * (1.2 + pulse * 0.2), 0, Math.PI * 2);
    ctx.stroke();
    if (p.kind === 'ammo') {
      ctx.fillStyle = '#4d5a2a';
      ctx.fillRect(-r * 0.9, -r * 0.6, r * 1.8, r * 1.2);
      ctx.fillStyle = '#facc15';
      ctx.font = `800 ${Math.max(8, r * 0.5)}px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('AMMO', 0, 0);
    } else {
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(-r * 0.8, -r * 0.6, r * 1.6, r * 1.2);
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(-r * 0.15, -r * 0.45, r * 0.3, r * 0.9);
      ctx.fillRect(-r * 0.45, -r * 0.15, r * 0.9, r * 0.3);
    }
    ctx.restore();
  }

  private drawSpeech(ctx: CanvasRenderingContext2D, z: Zombie): void {
    const s = z.speech;
    if (!s) return;
    const hb = z.hitbox;
    const size = clamp(12 + hb.scale * 10, 12, 26) * (z.isBoss ? 1.3 : 1);
    const appear = Math.min(1, s.time / 0.12);
    const fade = s.time > s.duration - 0.25 ? Math.max(0, (s.duration - s.time) / 0.25) : 1;
    ctx.save();
    ctx.globalAlpha = fade;
    ctx.font = `800 ${size}px ${FONT}`;
    const w = ctx.measureText(s.text).width + size;
    const h = size * 1.6;
    const x = hb.headX + hb.headR * 0.8;
    const y = hb.headY - hb.headR * 2.4 - h;
    ctx.translate(x, y + h);
    ctx.scale(appear, appear);
    ctx.fillStyle = '#fffbea';
    ctx.strokeStyle = '#111';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(0, -h, w, h, h / 2.5);
    ctx.moveTo(size * 0.4, 0);
    ctx.lineTo(-size * 0.2, size * 0.6);
    ctx.lineTo(size * 1.1, -1);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#111';
    ctx.textBaseline = 'middle';
    ctx.fillText(s.text, size / 2, -h / 2);
    ctx.restore();
  }

  private drawHeads(ctx: CanvasRenderingContext2D): void {
    for (const h of this.engine.heads) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, h.life);
      ctx.translate(h.x, h.y);
      ctx.rotate(h.rot);
      ctx.fillStyle = h.skin;
      ctx.beginPath();
      ctx.arc(0, 0, h.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.5)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      // X_X eyes
      ctx.strokeStyle = '#1a1a1a';
      ctx.lineWidth = Math.max(1.5, h.r * 0.12);
      for (const ex of [-0.38, 0.38]) {
        ctx.beginPath();
        ctx.moveTo(h.r * (ex - 0.15), -h.r * 0.3);
        ctx.lineTo(h.r * (ex + 0.15), -h.r * 0.02);
        ctx.moveTo(h.r * (ex + 0.15), -h.r * 0.3);
        ctx.lineTo(h.r * (ex - 0.15), -h.r * 0.02);
        ctx.stroke();
      }
      if (h.sunglasses) {
        ctx.fillStyle = '#000';
        ctx.fillRect(-h.r * 0.8, -h.r * 0.4, h.r * 1.6, h.r * 0.35);
      }
      ctx.fillStyle = '#2a0d0d';
      ctx.beginPath();
      ctx.ellipse(0, h.r * 0.45, h.r * 0.35, h.r * 0.2, 0, 0, Math.PI * 2);
      ctx.fill();
      // tongue
      ctx.fillStyle = '#f472b6';
      ctx.beginPath();
      ctx.ellipse(h.r * 0.12, h.r * 0.62, h.r * 0.12, h.r * 0.18, 0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  private drawParticles(ctx: CanvasRenderingContext2D): void {
    for (const p of this.engine.particles) {
      const a = clamp(p.life / p.maxLife, 0, 1);
      ctx.globalAlpha = p.kind === 'blood' ? Math.min(1, a * 2) : a;
      ctx.fillStyle = p.color;
      switch (p.kind) {
        case 'spark':
        case 'ember':
          ctx.fillRect(p.x, p.y, p.size, p.size);
          break;
        case 'smoke': {
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * (1.8 - a), 0, Math.PI * 2);
          ctx.fill();
          break;
        }
        case 'ice':
        case 'confetti':
        case 'debris':
        case 'shell': {
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
          ctx.restore();
          break;
        }
        default: {
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    ctx.globalAlpha = 1;
  }

  private drawSpit(ctx: CanvasRenderingContext2D): void {
    for (const s of this.engine.enemyProjectiles) {
      if (s.dead) continue;
      const g = ctx.createRadialGradient(s.x - s.radius * 0.3, s.y - s.radius * 0.3, s.radius * 0.1, s.x, s.y, s.radius);
      g.addColorStop(0, '#eaff9a');
      g.addColorStop(0.5, '#84cc16');
      g.addColorStop(1, 'rgba(54,83,20,0.7)');
      ctx.fillStyle = g;
      ctx.shadowColor = '#a3e635';
      ctx.shadowBlur = 18;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
      // Warning ring so players know to shoot it
      ctx.strokeStyle = `rgba(250,204,21,${0.5 + 0.5 * Math.sin(this.engine.time * 20)})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.radius + 6, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  private drawExplosions(ctx: CanvasRenderingContext2D): void {
    for (const ex of this.engine.explosions) {
      const p = ex.progress;
      const r = ex.radius * (0.3 + 0.7 * Math.pow(p, 0.5));
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      if (ex.kind === 'fire' || ex.kind === 'ultimate') {
        const g = ctx.createRadialGradient(ex.x, ex.y, 0, ex.x, ex.y, r);
        const a = 1 - p;
        g.addColorStop(0, `rgba(255,255,220,${a})`);
        g.addColorStop(0.35, `rgba(255,190,60,${a * 0.9})`);
        g.addColorStop(0.7, `rgba(255,80,20,${a * 0.6})`);
        g.addColorStop(1, 'rgba(120,20,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(ex.x, ex.y, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = `rgba(255,230,180,${(1 - p) * 0.8})`;
        ctx.lineWidth = 4 * (1 - p) + 1;
        ctx.beginPath();
        ctx.arc(ex.x, ex.y, r * 1.2, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        const color = ex.kind === 'ice' ? '165,232,255' : ex.kind === 'acid' ? '163,230,53' : '56,189,248';
        ctx.strokeStyle = `rgba(${color},${1 - p})`;
        ctx.lineWidth = 6 * (1 - p) + 1;
        ctx.beginPath();
        ctx.arc(ex.x, ex.y, r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = `rgba(${color},${(1 - p) * 0.25})`;
        ctx.fill();
      }
      ctx.restore();
    }
  }

  private drawProjectiles(ctx: CanvasRenderingContext2D): void {
    const H = this.engine.viewport.height;
    for (const pr of this.engine.projectiles) {
      const p = pr.progress;
      if (pr.kind === 'bullet') {
        const x = pr.fromX + (pr.toX - pr.fromX) * p;
        const y = pr.fromY + (pr.toY - pr.fromY) * p;
        const tail = Math.max(0, p - 0.35);
        const tx = pr.fromX + (pr.toX - pr.fromX) * tail;
        const ty = pr.fromY + (pr.toY - pr.fromY) * tail;
        const g = ctx.createLinearGradient(tx, ty, x, y);
        g.addColorStop(0, 'rgba(255,230,150,0)');
        g.addColorStop(1, 'rgba(255,250,210,0.95)');
        ctx.strokeStyle = g;
        ctx.lineWidth = pr.weapon === 'shotgun' ? 2 : 3;
        ctx.beginPath();
        ctx.moveTo(tx, ty);
        ctx.lineTo(x, y);
        ctx.stroke();
      } else {
        const x = pr.fromX + (pr.toX - pr.fromX) * p;
        const y = pr.fromY + (pr.toY - pr.fromY) * p - Math.sin(Math.PI * p) * H * 0.25;
        const r = H * 0.022 * (1 - p * 0.6);
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(p * 12);
        ctx.fillStyle = '#3f6212';
        ctx.beginPath();
        ctx.ellipse(0, 0, r, r * 1.2, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#a3a3a3';
        ctx.fillRect(-r * 0.3, -r * 1.5, r * 0.6, r * 0.5);
        ctx.restore();
      }
    }
  }

  private drawGun(ctx: CanvasRenderingContext2D, shooter: Shooter): void {
    const e = this.engine;
    const vp = e.viewport;
    const W = vp.width;
    const H = vp.height;
    const w = shooter.weapons;
    const aim = shooter.aim;
    // Solo: one gun right of centre. Co-op: one gun per player, on their side.
    const home = e.coop ? (shooter.index === 0 ? 0.3 : 0.7) : 0.6;
    const baseX = W * home + (aim.x - W / 2) * 0.12;
    const baseY = H * 1.04;
    const reloadP = w.reloadProgress;
    const dip = reloadP !== null ? Math.sin(Math.PI * reloadP) * H * 0.18 : 0;
    const switchDip = w.switchAnim * H * 0.25;
    const recoil = w.recoil * H * (w.current === 'shotgun' ? 0.06 : 0.03);
    let angle = Math.atan2(aim.x - baseX, baseY - aim.y);
    angle = clamp(angle, -0.9, 0.9);
    if (reloadP !== null) angle += Math.sin(Math.PI * reloadP) * 0.6;
    const len = H * (w.current === 'shotgun' ? 0.36 : w.current === 'machine_gun' ? 0.34 : 0.27);
    const s = H / 900;

    ctx.save();
    ctx.translate(baseX, baseY + dip + switchDip + recoil);
    ctx.rotate(angle);
    shooter.muzzle = {
      x: baseX + Math.sin(angle) * len,
      y: baseY + dip + switchDip + recoil - Math.cos(angle) * len,
    };

    // Sleeve + hand
    ctx.fillStyle = shooter.style.sleeve;
    ctx.beginPath();
    ctx.roundRect(-40 * s, -10 * s, 80 * s, 140 * s, 20 * s);
    ctx.fill();
    ctx.fillStyle = '#d6a97c';
    ctx.beginPath();
    ctx.ellipse(0, -20 * s, 34 * s, 30 * s, 0, 0, Math.PI * 2);
    ctx.fill();

    if (w.current === 'pistol') {
      ctx.fillStyle = '#2a2e35';
      ctx.beginPath();
      ctx.moveTo(-16 * s, -30 * s);
      ctx.lineTo(16 * s, -30 * s);
      ctx.lineTo(11 * s, -len);
      ctx.lineTo(-11 * s, -len);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#454b55';
      ctx.fillRect(-4 * s, -len, 8 * s, len - 40 * s);
      ctx.fillStyle = '#a3e635';
      ctx.fillRect(-2 * s, -len - 5 * s, 4 * s, 6 * s);
    } else if (w.current === 'shotgun') {
      ctx.fillStyle = '#7a4a26';
      ctx.beginPath();
      ctx.roundRect(-20 * s, -len * 0.55, 40 * s, len * 0.3, 6 * s);
      ctx.fill();
      ctx.fillStyle = '#25282e';
      ctx.fillRect(-17 * s, -len, 16 * s, len - 30 * s);
      ctx.fillRect(1 * s, -len, 16 * s, len - 30 * s);
      ctx.fillStyle = '#0a0a0a';
      ctx.beginPath();
      ctx.arc(-9 * s, -len, 6 * s, 0, Math.PI * 2);
      ctx.arc(9 * s, -len, 6 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#8b5a2b';
      ctx.fillRect(-20 * s, -len * 0.5, 40 * s, 5 * s);
    } else {
      ctx.fillStyle = '#1f2329';
      ctx.beginPath();
      ctx.roundRect(-22 * s, -len * 0.6, 44 * s, len * 0.6 - 20 * s, 8 * s);
      ctx.fill();
      ctx.fillStyle = '#353b44';
      ctx.fillRect(-9 * s, -len, 18 * s, len * 0.45);
      ctx.fillStyle = '#0f1114';
      for (let i = 0; i < 5; i++) ctx.fillRect(-5 * s, -len + (12 + i * 16) * s, 10 * s, 6 * s);
      ctx.fillStyle = '#b08d3c';
      ctx.beginPath();
      ctx.arc(30 * s, -len * 0.35, 22 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#8a6d2c';
      ctx.beginPath();
      ctx.arc(30 * s, -len * 0.35, 10 * s, 0, Math.PI * 2);
      ctx.fill();
    }

    // Thumb over the grip
    ctx.fillStyle = '#c8986b';
    ctx.beginPath();
    ctx.ellipse(-20 * s, -38 * s, 10 * s, 18 * s, 0.4, 0, Math.PI * 2);
    ctx.fill();

    if (w.muzzleFlash > 0) {
      ctx.translate(0, -len - 6 * s);
      ctx.globalCompositeOperation = 'lighter';
      const fr = (w.current === 'shotgun' ? 70 : 45) * s;
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, fr);
      g.addColorStop(0, 'rgba(255,255,230,1)');
      g.addColorStop(0.4, 'rgba(255,200,80,0.9)');
      g.addColorStop(1, 'rgba(255,100,20,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        const rr = i % 2 ? fr * 0.45 : fr;
        ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr - fr * 0.3);
      }
      ctx.fill();
    }
    ctx.restore();
  }

  private drawOverlays(ctx: CanvasRenderingContext2D): void {
    const e = this.engine;
    const W = e.viewport.width;
    const H = e.viewport.height;
    const t = e.time;

    if (e.abilities.shieldActive) {
      const blink = e.abilities.shieldTime < 1 && Math.floor(t * 10) % 2 === 0;
      if (!blink) {
        ctx.save();
        const pulse = 0.5 + 0.5 * Math.sin(t * 5);
        ctx.strokeStyle = `rgba(56,189,248,${0.55 + 0.3 * pulse})`;
        ctx.lineWidth = 4;
        ctx.shadowColor = '#38bdf8';
        ctx.shadowBlur = 25;
        ctx.beginPath();
        ctx.ellipse(W / 2, H * 1.25, W * 0.75, H * 0.78, 0, Math.PI, Math.PI * 2);
        ctx.stroke();
        ctx.shadowBlur = 0;
        ctx.fillStyle = `rgba(56,189,248,${0.06 + 0.04 * pulse})`;
        ctx.fill();
        // hex shimmer
        ctx.strokeStyle = `rgba(125,211,252,${0.12 + 0.08 * pulse})`;
        ctx.lineWidth = 1;
        const hs = 40;
        for (let y = H * 0.5; y < H; y += hs * 0.87) {
          for (let x = 0; x < W; x += hs * 1.5) {
            const ox = (Math.round(y / (hs * 0.87)) % 2) * hs * 0.75;
            ctx.beginPath();
            for (let i = 0; i < 6; i++) {
              const a = (i / 6) * Math.PI * 2;
              ctx.lineTo(x + ox + Math.cos(a) * hs * 0.5, y + Math.sin(a) * hs * 0.5);
            }
            ctx.closePath();
            ctx.stroke();
          }
        }
        ctx.restore();
      }
    }

    if (e.abilities.freezeActive) {
      const a = Math.min(1, e.abilities.freezeTime) * 0.55;
      const g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.75);
      g.addColorStop(0, 'rgba(165,232,255,0)');
      g.addColorStop(1, `rgba(200,240,255,${a})`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    }

    const lowHp = e.player.health / e.player.maxHealth < 0.3 && e.player.alive;
    const hurt = e.player.hurtTimer / 0.45;
    const redA = Math.max(hurt * 0.55, lowHp ? 0.18 + 0.14 * Math.sin(t * 6) : 0, e.over && !e.victory ? 0.5 : 0);
    if (redA > 0.01) {
      const g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.25, W / 2, H / 2, Math.max(W, H) * 0.7);
      g.addColorStop(0, 'rgba(180,0,20,0)');
      g.addColorStop(1, `rgba(180,0,20,${redA})`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    }
    if (hurt > 0.3) {
      // claw marks
      ctx.strokeStyle = `rgba(140,0,10,${hurt * 0.7})`;
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.moveTo(W * 0.15 + i * 30, H * 0.25 + i * 10);
        ctx.lineTo(W * 0.32 + i * 30, H * 0.55 + i * 10);
        ctx.stroke();
      }
    }

    if (e.acidSplat > 0) {
      ctx.fillStyle = `rgba(132,204,22,${Math.min(0.5, e.acidSplat * 0.4)})`;
      for (let i = 0; i < 7; i++) {
        const x = ((i * 397) % 100) / 100 * W;
        const y = ((i * 173) % 60) / 100 * H + H * 0.1;
        ctx.beginPath();
        ctx.arc(x, y + (1.5 - e.acidSplat) * 40, 30 + (i % 3) * 15, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    if (e.player.dodgeTimer > 0) {
      ctx.strokeStyle = 'rgba(255,255,255,0.12)';
      ctx.lineWidth = 2;
      for (let i = 0; i < 18; i++) {
        const y = ((i * 131) % 100) / 100 * H;
        const x = ((i * 71 + t * 3000) % W);
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x - e.player.dodgeDir * 160, y);
        ctx.stroke();
      }
    }

    if (e.flash > 0) {
      ctx.fillStyle = `rgba(255,250,235,${Math.min(1, e.flash)})`;
      ctx.fillRect(0, 0, W, H);
    }
  }

  private drawFloatTexts(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    for (const f of this.engine.floatTexts) {
      const a = clamp(f.life / f.maxLife, 0, 1);
      const pop = 1 + Math.max(0, (f.maxLife - f.life) < 0.12 ? (0.12 - (f.maxLife - f.life)) * 4 : 0);
      ctx.globalAlpha = Math.min(1, a * 2);
      ctx.font = `800 ${Math.round(f.size * pop)}px ${FONT}`;
      ctx.strokeStyle = 'rgba(0,0,0,0.85)';
      ctx.lineWidth = Math.max(3, f.size / 6);
      ctx.strokeText(f.text, f.x, f.y);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y);
    }
    ctx.restore();
  }

  private drawCrosshair(ctx: CanvasRenderingContext2D, s: Shooter): void {
    const e = this.engine;
    const { x, y } = s.aim;
    const t = e.time;
    const onTarget = !!s.aimTarget;
    const visible = s.input.handVisible || !s.usesGestures;
    const fireKick = s.weapons.recoil * 8;
    const r = 18 + fireKick;
    const color = !visible ? 'rgba(160,160,160,0.6)' : onTarget ? (s.aimTargetHead ? '#fde047' : '#f43f5e') : s.style.color;

    ctx.save();
    ctx.translate(x, y);
    ctx.shadowColor = color;
    ctx.shadowBlur = 12;
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.5;
    if (!visible) ctx.setLineDash([4, 6]);
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + (onTarget ? t * 2 : 0);
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * (r + 4), Math.sin(a) * (r + 4));
      ctx.lineTo(Math.cos(a) * (r + 12), Math.sin(a) * (r + 12));
      ctx.stroke();
    }
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(0, 0, 2.5, 0, Math.PI * 2);
    ctx.fill();

    if (e.coop) {
      // Player tag so both players can tell their crosshairs apart.
      ctx.shadowBlur = 0;
      ctx.font = `800 12px ${FONT}`;
      ctx.textAlign = 'left';
      ctx.fillStyle = s.style.color;
      ctx.fillText(s.style.name, r + 6, -r - 2);
    }

    const rp = s.weapons.reloadProgress;
    if (rp !== null) {
      ctx.strokeStyle = '#facc15';
      ctx.shadowColor = '#facc15';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, 0, r + 18, -Math.PI / 2, -Math.PI / 2 + rp * Math.PI * 2);
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.font = `800 13px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.fillStyle = '#facc15';
      ctx.fillText('RELOADING', 0, r + 38);
    }

    if (s.hitMarker > 0) {
      ctx.shadowBlur = 0;
      ctx.strokeStyle = s.hitMarkerHead ? '#fde047' : '#ffffff';
      ctx.lineWidth = 3;
      const m = 8 + (0.15 - s.hitMarker) * 30;
      for (const [sx, sy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        ctx.beginPath();
        ctx.moveTo(sx * m * 0.5, sy * m * 0.5);
        ctx.lineTo(sx * m, sy * m);
        ctx.stroke();
      }
    }

    if (!visible) {
      ctx.shadowBlur = 0;
      ctx.font = `700 13px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(220,220,220,0.85)';
      ctx.fillText('Show your hand ✋', 0, -r - 16);
    }
    ctx.restore();
  }
}
