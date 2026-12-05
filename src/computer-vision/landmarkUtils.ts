import type { FingerState, HandFeatures, Point3 } from '../types/gesture';
import { clamp, invLerp } from '../utils/math';

/** MediaPipe hand landmark indices. */
export const LM = {
  WRIST: 0,
  THUMB: [1, 2, 3, 4],
  INDEX: [5, 6, 7, 8],
  MIDDLE: [9, 10, 11, 12],
  RING: [13, 14, 15, 16],
  PINKY: [17, 18, 19, 20],
} as const;

export const HAND_CONNECTIONS: ReadonlyArray<readonly [number, number]> = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [0, 17], [17, 18], [18, 19], [19, 20],
];

/**
 * Landmarks are normalised separately on x and y, so we rescale x and z by the
 * camera aspect ratio to get geometrically meaningful distances and angles.
 */
export function toMetric(lms: Point3[], aspect: number): Point3[] {
  return lms.map((p) => ({ x: p.x * aspect, y: p.y, z: p.z * aspect }));
}

export function dist3(a: Point3, b: Point3): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

/** Angle ABC in degrees (180 = straight line). */
export function jointAngle(a: Point3, b: Point3, c: Point3): number {
  const v1x = a.x - b.x, v1y = a.y - b.y, v1z = a.z - b.z;
  const v2x = c.x - b.x, v2y = c.y - b.y, v2z = c.z - b.z;
  const dot = v1x * v2x + v1y * v2y + v1z * v2z;
  const m = Math.hypot(v1x, v1y, v1z) * Math.hypot(v2x, v2y, v2z);
  if (m < 1e-9) return 180;
  return (Math.acos(clamp(dot / m, -1, 1)) * 180) / Math.PI;
}

function fingerState(m: Point3[], chain: readonly number[]): FingerState {
  const [mcp, pip, dip, tip] = chain.map((i) => m[i]);
  const wrist = m[LM.WRIST];
  // Joint straightness: average of PIP and DIP joint angles.
  const straightness = (jointAngle(mcp, pip, dip) + jointAngle(pip, dip, tip)) / 2;
  // Reach: how far the tip is from the wrist compared to the PIP joint.
  const reach = dist3(wrist, tip) / Math.max(1e-6, dist3(wrist, pip));
  const extension = 0.55 * invLerp(105, 165, straightness) + 0.45 * invLerp(0.95, 1.35, reach);
  return { extension, extended: extension > 0.62, curled: extension < 0.4 };
}

function thumbState(m: Point3[], handSize: number): FingerState {
  const [cmc, mcp, ip, tip] = LM.THUMB.map((i) => m[i]);
  const straightness = (jointAngle(cmc, mcp, ip) + jointAngle(mcp, ip, tip)) / 2;
  // A folded thumb tucks its tip next to the index/middle knuckles.
  const away = Math.min(dist3(tip, m[LM.INDEX[0]]), dist3(tip, m[LM.MIDDLE[1]])) / handSize;
  const extension = 0.5 * invLerp(130, 170, straightness) + 0.5 * invLerp(0.35, 0.75, away);
  return { extension, extended: extension > 0.6, curled: extension < 0.4 };
}

export function computeFeatures(raw: Point3[], aspect: number): HandFeatures {
  const m = toMetric(raw, aspect);
  const handSize = Math.max(1e-4, dist3(m[LM.WRIST], m[LM.MIDDLE[0]]));
  const thumbTip = m[LM.THUMB[3]];
  const thumbBase = m[LM.THUMB[1]];
  const tlen = Math.max(1e-6, Math.hypot(thumbTip.x - thumbBase.x, thumbTip.y - thumbBase.y));
  // Image y grows downward, so "up" is negative dy.
  const thumbUpness = (thumbBase.y - thumbTip.y) / tlen;

  let minOtherY = Infinity;
  for (let i = 0; i < m.length; i++) if (i !== 3 && i !== 4) minOtherY = Math.min(minOtherY, m[i].y);
  const thumbTopmost = thumbTip.y < minOtherY - 0.15 * handSize;

  const palmIdx = [0, 5, 9, 13, 17];
  let px = 0;
  let py = 0;
  for (const i of palmIdx) {
    px += raw[i].x;
    py += raw[i].y;
  }

  return {
    thumb: thumbState(m, handSize),
    index: fingerState(m, LM.INDEX),
    middle: fingerState(m, LM.MIDDLE),
    ring: fingerState(m, LM.RING),
    pinky: fingerState(m, LM.PINKY),
    handSize,
    pinchRatio: dist3(m[LM.THUMB[3]], m[LM.INDEX[3]]) / handSize,
    indexMiddleSpread: dist3(m[LM.INDEX[3]], m[LM.MIDDLE[3]]) / handSize,
    thumbUpness,
    thumbTopmost,
    palmCenter: { x: 1 - px / palmIdx.length, y: py / palmIdx.length },
  };
}
