import type { Zombie } from '../entities/Zombie';
import type { Viewport } from '../engine/Viewport';
import type { Costume } from '../../types/zombie';
import { clamp } from '../../utils/math';
import { darken, lighten, mixHex } from './color';

const FOG = '#1c1622';

export interface ZombiePose {
  walkPhase: number;
  bob: number;
  sway: number;
  bodyW: number;
  headR: number;
  headY: number;
}

/**
 * Pose shared by rendering and hit-testing so hitboxes always match the art.
 * All values are in "zombie units": the zombie is ~100 units tall, feet at 0.
 */
export function zombiePose(z: Zombie, time: number): ZombiePose {
  const t = z.animTime;
  const walking = z.state === 'walk' && z.frozen <= 0;
  const cadence = z.type === 'fast' ? 11 : z.type === 'tank' ? 4 : z.type === 'boss' ? 3.5 : 6.5;
  const walkPhase = walking ? t * cadence : 0;
  let bob = walking ? Math.abs(Math.sin(walkPhase)) * 2.5 : Math.sin(t * 2) * 0.8;
  let sway = walking ? Math.sin(walkPhase * 0.5) * 2 : 0;
  if (z.frozen > 0) {
    bob = 0;
    sway = 0;
  } else if (z.state === 'dance') {
    bob = Math.abs(Math.sin(time * 8)) * 6;
    sway = Math.sin(time * 4) * 9;
  } else if (z.state === 'laugh') {
    sway = Math.sin(time * 35) * 1.5;
    bob = Math.abs(Math.sin(time * 18)) * 2;
  } else if (z.boss?.action === 'roar') {
    sway = Math.sin(time * 30) * 2;
  }
  const bodyW = z.type === 'tank' ? 44 : z.type === 'fast' ? 24 : z.type === 'boss' ? 40 : z.type === 'exploding' ? 36 : 30;
  const headR = z.type === 'tank' ? 13 : z.type === 'boss' ? 16 : 14;
  return { walkPhase, bob, sway, bodyW, headR, headY: -88 + (z.type === 'fast' ? 6 : 0) };
}

/** Project a zombie and compute its screen-space hit boxes from the current pose. */
export function updateHitbox(z: Zombie, vp: Viewport, time: number): void {
  const pose = zombiePose(z, time);
  const pr = vp.project(z.x, z.z);
  const k = (pr.scale * vp.unit * z.size) / 100;
  const hb = z.hitbox;
  hb.scale = pr.scale;
  hb.footX = pr.x;
  hb.footY = pr.y;
  hb.headX = pr.x + pose.sway * k;
  hb.headY = pr.y + (pose.headY - pose.bob) * k;
  hb.headR = pose.headR * 1.05 * k;
  hb.bodyX = pr.x + pose.sway * k;
  hb.bodyW = (pose.bodyW + 10) * k;
  hb.bodyH = 76 * k;
  hb.bodyY = pr.y - hb.bodyH;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

export function drawZombie(ctx: CanvasRenderingContext2D, z: Zombie, time: number): void {
  const hb = z.hitbox;
  const k = hb.scale > 0 ? (hb.bodyH / 76) : 0;
  if (k <= 0) return;
  const pose = zombiePose(z, time);
  const fog = clamp((z.z - 0.2) / 0.9, 0, 0.7);
  const flash = z.hitFlash > 0;
  const frozen = z.frozen > 0;
  const col = (c: string): string => (flash ? '#ffffff' : frozen ? mixHex(c, '#a5e8ff', 0.55) : mixHex(c, FOG, fog));

  ctx.save();
  ctx.translate(hb.footX, hb.footY);
  ctx.scale(k, k);

  // Ground shadow
  ctx.fillStyle = 'rgba(0,0,0,0.38)';
  ctx.beginPath();
  ctx.ellipse(0, 0, pose.bodyW * 0.8, 5, 0, 0, Math.PI * 2);
  ctx.fill();

  if (z.state === 'dying') {
    const fall = Math.min(1, z.deathTime / 0.45);
    const e = 1 - Math.pow(1 - fall, 3);
    ctx.rotate(z.deathDir * e * 1.45);
    ctx.globalAlpha = z.deathTime > 0.85 ? Math.max(0, 1 - (z.deathTime - 0.85) / 0.55) : 1;
  }

  const { walkPhase, bob, sway, bodyW: w } = pose;
  const t = time;

  // ---- Legs ----
  const legL = Math.max(0, Math.sin(walkPhase)) * 7;
  const legR = Math.max(0, -Math.sin(walkPhase)) * 7;
  const danceKick = z.state === 'dance' ? Math.max(0, Math.sin(t * 8)) * 10 : 0;
  ctx.lineCap = 'round';
  ctx.strokeStyle = col(z.pants);
  ctx.lineWidth = z.type === 'tank' || z.type === 'boss' ? 13 : 9;
  ctx.beginPath();
  ctx.moveTo(-w * 0.25, -32);
  ctx.lineTo(-w * 0.28 - danceKick, -legL - 2);
  ctx.moveTo(w * 0.25, -32);
  ctx.lineTo(w * 0.28, -legR - 2);
  ctx.stroke();
  ctx.fillStyle = col('#1d1b1a');
  ctx.beginPath();
  ctx.ellipse(-w * 0.28 - danceKick, -legL, 7, 3.5, 0, 0, Math.PI * 2);
  ctx.ellipse(w * 0.28, -legR, 7, 3.5, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.translate(sway, -bob);

  // ---- Torso ----
  roundRect(ctx, -w / 2, -75, w, 46, 8);
  ctx.fillStyle = col(z.shirt);
  ctx.fill();
  // torn hem
  ctx.fillStyle = col(darken(z.shirt, 0.35));
  ctx.beginPath();
  ctx.moveTo(-w / 2, -33);
  for (let i = 0; i <= 6; i++) ctx.lineTo(-w / 2 + (w / 6) * i, i % 2 ? -27 : -33);
  ctx.lineTo(w / 2, -33);
  ctx.fill();
  // stains / rips
  ctx.fillStyle = col('#5a1f1a');
  ctx.beginPath();
  ctx.ellipse(w * 0.15, -52, 5, 4, 0.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = col(z.skin);
  ctx.beginPath();
  ctx.ellipse(-w * 0.2, -45, 3.5, 2.5, 0, 0, Math.PI * 2);
  ctx.fill();

  if (z.type === 'exploding') {
    const pulse = 0.6 + 0.4 * Math.sin(t * (z.hp < z.maxHp ? 16 : 7));
    const g = ctx.createRadialGradient(0, -50, 2, 0, -50, w * 0.6);
    g.addColorStop(0, `rgba(255,240,120,${0.9 * pulse})`);
    g.addColorStop(0.5, `rgba(255,120,30,${0.6 * pulse})`);
    g.addColorStop(1, 'rgba(255,60,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(0, -50, w * 0.55, 18, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = col('#ffb347');
    for (const [px, py, pr] of [[-8, -56, 3], [7, -47, 4], [2, -60, 2.5], [-4, -42, 2]] as const) {
      ctx.beginPath();
      ctx.arc(px, py, pr, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  if (z.costume === 'tutu') drawTutu(ctx, w, col);
  if (z.costume === 'bow_tie') drawBowTie(ctx, col);

  // ---- Arms ----
  drawArms(ctx, z, w, t, walkPhase, col);

  // ---- Head ----
  const headY = pose.headY;
  const r = pose.headR;
  if (z.headPopped) {
    ctx.fillStyle = col('#2f5a1e');
    ctx.beginPath();
    ctx.ellipse(0, -76, 7, 3, 0, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.save();
    ctx.translate(0, headY);
    ctx.rotate(Math.sin(z.animTime * 1.3 + z.id) * 0.13 + (z.state === 'dance' ? Math.sin(t * 8) * 0.2 : 0));
    // neck
    ctx.fillStyle = col(darken(z.skin, 0.2));
    ctx.fillRect(-4, r - 4, 8, 8);
    // skull
    ctx.fillStyle = col(z.skin);
    ctx.beginPath();
    ctx.ellipse(0, 0, r, r * 1.05, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.45)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    // rot patches
    ctx.fillStyle = col(darken(z.skin, 0.25));
    ctx.beginPath();
    ctx.ellipse(-r * 0.45, -r * 0.4, r * 0.25, r * 0.18, 0.5, 0, Math.PI * 2);
    ctx.ellipse(r * 0.5, r * 0.35, r * 0.15, r * 0.12, 0, 0, Math.PI * 2);
    ctx.fill();
    if (z.id % 3 === 0 && z.costume === 'none') {
      ctx.fillStyle = col('#f2a2b8');
      ctx.beginPath();
      ctx.ellipse(r * 0.2, -r * 0.8, r * 0.5, r * 0.3, 0.2, Math.PI, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = col('#c46a86');
      ctx.beginPath();
      ctx.arc(r * 0.1, -r * 0.85, r * 0.18, Math.PI, Math.PI * 1.8);
      ctx.stroke();
    }

    // eyes
    const eyeGlow = frozen ? '#7dd3fc' : z.isBoss ? '#ff2d55' : '#ff3b30';
    if (z.sunglasses) {
      ctx.fillStyle = '#0b0b0f';
      roundRect(ctx, -r * 0.85, -r * 0.35, r * 0.75, r * 0.45, 3);
      ctx.fill();
      roundRect(ctx, r * 0.08, -r * 0.35, r * 0.75, r * 0.45, 3);
      ctx.fill();
      ctx.fillRect(-r * 0.12, -r * 0.3, r * 0.24, 2);
      ctx.strokeStyle = 'rgba(255,255,255,0.6)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(-r * 0.7, -r * 0.25);
      ctx.lineTo(-r * 0.45, -r * 0.05);
      ctx.moveTo(r * 0.25, -r * 0.25);
      ctx.lineTo(r * 0.5, -r * 0.05);
      ctx.stroke();
    } else {
      const wob = Math.sin(t * 3 + z.id) * 0.8;
      ctx.fillStyle = col('#f4f1de');
      ctx.beginPath();
      ctx.arc(-r * 0.38, -r * 0.12, r * 0.28, 0, Math.PI * 2);
      ctx.arc(r * 0.38, -r * 0.18, r * 0.36, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = flash ? '#ffffff' : eyeGlow;
      ctx.shadowColor = eyeGlow;
      ctx.shadowBlur = z.isBoss ? 10 : 6;
      ctx.beginPath();
      ctx.arc(-r * 0.36 + wob, -r * 0.1, r * 0.12, 0, Math.PI * 2);
      ctx.arc(r * 0.4 - wob, -r * 0.16, r * 0.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
    }
    // mouth
    const open = z.state === 'laugh' ? 0.5 + 0.5 * Math.abs(Math.sin(t * 18)) : z.attackAnim > 0 ? 1 : z.boss?.action === 'roar' || z.boss?.action === 'spit' ? 1 : 0.35;
    ctx.fillStyle = '#2a0d0d';
    ctx.beginPath();
    ctx.ellipse(0, r * 0.5, r * 0.42, r * 0.12 + r * 0.25 * open, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#efe9d0';
    for (let i = -2; i <= 2; i++) {
      if (i === 1) continue; // missing tooth, naturally
      ctx.fillRect(i * r * 0.16 - 1.2, r * 0.5 - r * 0.12 - r * 0.25 * open + 0.5, 2.4, 2.6);
    }
    // stitches
    ctx.strokeStyle = 'rgba(30,20,20,0.6)';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(-r * 0.9, r * 0.1);
    ctx.lineTo(-r * 0.55, r * 0.35);
    for (let i = 0; i < 3; i++) {
      const sx = -r * 0.85 + i * r * 0.12;
      const sy = r * 0.13 + i * r * 0.08;
      ctx.moveTo(sx - 1.5, sy + 1.5);
      ctx.lineTo(sx + 1.5, sy - 1.5);
    }
    ctx.stroke();

    drawCostume(ctx, z.costume, r, t, col);
    ctx.restore();
  }

  // ---- Frozen ice block ----
  if (frozen) {
    ctx.fillStyle = 'rgba(165,232,255,0.32)';
    ctx.strokeStyle = 'rgba(225,248,255,0.85)';
    ctx.lineWidth = 1.5;
    roundRect(ctx, -w / 2 - 10, headY - r - 12, w + 20, -headY + r + 14, 5);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-w / 2 - 4, headY - r - 4);
    ctx.lineTo(-w / 2 + 6, headY + 10);
    ctx.moveTo(w / 2 + 2, -40);
    ctx.lineTo(w / 2 - 8, -20);
    ctx.stroke();
  }

  ctx.restore();

  // Health bar for tanks & damaged zombies (bosses use the HUD bar).
  if (!z.isBoss && z.alive && (z.type === 'tank' || z.hp < z.maxHp)) {
    const bw = Math.max(26, 40 * k);
    const bh = Math.max(3, 5 * k);
    const bx = hb.headX - bw / 2;
    const by = hb.headY - hb.headR - 14 * k - (z.costume !== 'none' ? 12 * k : 0);
    const pct = clamp(z.hp / z.maxHp, 0, 1);
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(bx - 1, by - 1, bw + 2, bh + 2);
    ctx.fillStyle = pct > 0.5 ? '#4ade80' : pct > 0.25 ? '#facc15' : '#ef4444';
    ctx.fillRect(bx, by, bw * pct, bh);
  }
}

function drawArms(ctx: CanvasRenderingContext2D, z: Zombie, w: number, t: number, walkPhase: number, col: (c: string) => string): void {
  const sx = w / 2 - 2;
  const sy = -68;
  let lh: [number, number] = [-(w / 2 + 8), -58 + Math.sin(walkPhase + 1) * 3];
  let rh: [number, number] = [w / 2 + 8, -60 + Math.sin(walkPhase) * 3];

  if (z.frozen > 0) {
    // frozen mid-pose
  } else if (z.state === 'wave') {
    rh = [w / 2 + 14 + Math.sin(t * 14) * 6, -104];
  } else if (z.state === 'dance') {
    const s = Math.sin(t * 4) > 0;
    lh = s ? [-(w / 2 + 14), -102] : [-(w / 2 + 6), -45];
    rh = s ? [w / 2 + 6, -45] : [w / 2 + 14, -102];
  } else if (z.state === 'laugh') {
    lh = [-8, -46];
    rh = [8, -44];
  } else if (z.attackAnim > 0 || z.boss?.action === 'charge') {
    const a = z.boss?.action === 'charge' ? 0.6 + 0.4 * Math.sin(t * 20) : Math.sin(z.attackAnim * Math.PI);
    lh = [-(w / 2 + 8) + a * 16, -60 - a * 26];
    rh = [w / 2 + 8 - a * 16, -60 - a * 26];
  } else if (z.boss?.action === 'roar' || z.boss?.action === 'summon') {
    lh = [-(w / 2 + 18), -100];
    rh = [w / 2 + 18, -100];
  }

  ctx.lineCap = 'round';
  const big = z.type === 'tank' || z.type === 'boss';
  for (const [side, hand] of [[-1, lh], [1, rh]] as const) {
    ctx.strokeStyle = col(z.shirt);
    ctx.lineWidth = big ? 12 : 8;
    const mx = side * sx + (hand[0] - side * sx) * 0.45;
    const my = sy + (hand[1] - sy) * 0.45;
    ctx.beginPath();
    ctx.moveTo(side * sx, sy);
    ctx.lineTo(mx, my);
    ctx.stroke();
    ctx.strokeStyle = col(z.skin);
    ctx.lineWidth = big ? 10 : 6.5;
    ctx.beginPath();
    ctx.moveTo(mx, my);
    ctx.lineTo(hand[0], hand[1]);
    ctx.stroke();
    ctx.fillStyle = col(lighten(z.skin, 0.05));
    ctx.beginPath();
    ctx.arc(hand[0], hand[1], big ? 7 : 5, 0, Math.PI * 2);
    ctx.fill();
    // claws
    ctx.strokeStyle = col(darken(z.skin, 0.3));
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let f = -1; f <= 1; f++) {
      ctx.moveTo(hand[0] + f * 2.5, hand[1] - 3);
      ctx.lineTo(hand[0] + f * 3.5, hand[1] - 8);
    }
    ctx.stroke();
  }
}

function drawTutu(ctx: CanvasRenderingContext2D, w: number, col: (c: string) => string): void {
  ctx.fillStyle = col('#f9a8d4');
  ctx.beginPath();
  ctx.moveTo(-w / 2 - 2, -36);
  for (let i = 0; i <= 8; i++) ctx.lineTo(-w / 2 - 8 + ((w + 16) / 8) * i, i % 2 ? -22 : -28);
  ctx.lineTo(w / 2 + 2, -36);
  ctx.closePath();
  ctx.fill();
}

function drawBowTie(ctx: CanvasRenderingContext2D, col: (c: string) => string): void {
  ctx.fillStyle = col('#e11d48');
  ctx.beginPath();
  ctx.moveTo(0, -72);
  ctx.lineTo(-8, -77);
  ctx.lineTo(-8, -67);
  ctx.closePath();
  ctx.moveTo(0, -72);
  ctx.lineTo(8, -77);
  ctx.lineTo(8, -67);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, -72, 2, 0, Math.PI * 2);
  ctx.fill();
}

function drawCostume(ctx: CanvasRenderingContext2D, c: Costume, r: number, t: number, col: (c: string) => string): void {
  switch (c) {
    case 'party_hat': {
      ctx.save();
      ctx.rotate(-0.25);
      ctx.fillStyle = col('#a855f7');
      ctx.beginPath();
      ctx.moveTo(-r * 0.6, -r * 0.8);
      ctx.lineTo(r * 0.6, -r * 0.8);
      ctx.lineTo(0, -r * 2.4);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = col('#facc15');
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-r * 0.4, -r * 1.2);
      ctx.lineTo(r * 0.35, -r * 1.3);
      ctx.moveTo(-r * 0.2, -r * 1.7);
      ctx.lineTo(r * 0.2, -r * 1.75);
      ctx.stroke();
      ctx.fillStyle = col('#facc15');
      ctx.beginPath();
      ctx.arc(0, -r * 2.45, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      break;
    }
    case 'traffic_cone': {
      ctx.fillStyle = col('#f97316');
      ctx.beginPath();
      ctx.moveTo(-r * 0.85, -r * 0.7);
      ctx.lineTo(r * 0.85, -r * 0.7);
      ctx.lineTo(r * 0.15, -r * 2.5);
      ctx.lineTo(-r * 0.15, -r * 2.5);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = col('#f8fafc');
      ctx.fillRect(-r * 0.55, -r * 1.45, r * 1.1, r * 0.3);
      ctx.fillStyle = col('#ea580c');
      ctx.fillRect(-r * 1.05, -r * 0.78, r * 2.1, r * 0.22);
      break;
    }
    case 'chef_hat': {
      ctx.fillStyle = col('#f8fafc');
      ctx.fillRect(-r * 0.7, -r * 1.35, r * 1.4, r * 0.6);
      ctx.beginPath();
      ctx.arc(-r * 0.45, -r * 1.55, r * 0.5, 0, Math.PI * 2);
      ctx.arc(r * 0.45, -r * 1.55, r * 0.5, 0, Math.PI * 2);
      ctx.arc(0, -r * 1.85, r * 0.6, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'headphones': {
      ctx.strokeStyle = col('#111827');
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, -r * 0.1, r * 1.1, Math.PI * 1.1, Math.PI * 1.9);
      ctx.stroke();
      ctx.fillStyle = col('#ef4444');
      roundRect(ctx, -r * 1.25, -r * 0.4, r * 0.4, r * 0.7, 3);
      ctx.fill();
      roundRect(ctx, r * 0.85, -r * 0.4, r * 0.4, r * 0.7, 3);
      ctx.fill();
      break;
    }
    case 'propeller': {
      ctx.fillStyle = col('#ef4444');
      ctx.beginPath();
      ctx.arc(0, -r * 0.6, r * 0.85, Math.PI, Math.PI * 1.5);
      ctx.lineTo(0, -r * 0.6);
      ctx.fill();
      ctx.fillStyle = col('#3b82f6');
      ctx.beginPath();
      ctx.arc(0, -r * 0.6, r * 0.85, Math.PI * 1.5, Math.PI * 2);
      ctx.lineTo(0, -r * 0.6);
      ctx.fill();
      ctx.fillStyle = col('#facc15');
      ctx.fillRect(-1, -r * 1.75, 2, r * 0.3);
      const a = Math.cos(t * 25);
      ctx.fillStyle = col('#22c55e');
      ctx.beginPath();
      ctx.ellipse(0, -r * 1.78, r * 0.9 * Math.abs(a) + 1, 2, 0, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'crown': {
      ctx.fillStyle = col('#facc15');
      ctx.beginPath();
      ctx.moveTo(-r * 0.75, -r * 0.75);
      ctx.lineTo(-r * 0.85, -r * 1.6);
      ctx.lineTo(-r * 0.4, -r * 1.15);
      ctx.lineTo(0, -r * 1.75);
      ctx.lineTo(r * 0.4, -r * 1.15);
      ctx.lineTo(r * 0.85, -r * 1.6);
      ctx.lineTo(r * 0.75, -r * 0.75);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = col('#e11d48');
      ctx.beginPath();
      ctx.arc(0, -r * 1.05, 2.2, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    default:
      break;
  }
}
