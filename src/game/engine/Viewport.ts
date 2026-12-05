import { clamp } from '../../utils/math';

export interface Projected {
  x: number;
  y: number;
  scale: number;
}

/**
 * Pseudo-3D projection: zombies live on a ground plane with lateral position x
 * (≈ -1.4 … 1.4) and depth z (1 = horizon, 0 = the player's barricade).
 */
export class Viewport {
  width = 1280;
  height = 720;
  dpr = 1;
  /** Horizontal camera offset in pixels (used by the dodge move). */
  camX = 0;

  get horizonY(): number {
    return this.height * 0.4;
  }

  get groundBottom(): number {
    return this.height * 0.97;
  }

  /** Base pixel height of a size-1 zombie at scale 1. */
  get unit(): number {
    return Math.min(this.height * 0.5, this.width * 0.34);
  }

  resize(w: number, h: number, dpr: number): void {
    this.width = w;
    this.height = h;
    this.dpr = dpr;
  }

  private laneWidth(p: number): number {
    return Math.min(this.width, this.height * 1.9) * 0.42 * (0.2 + 0.8 * p);
  }

  project(x: number, z: number): Projected {
    const p = clamp(1 - z, -0.2, 1.1);
    const pp = Math.max(0, p);
    return {
      x: this.width / 2 + this.camX * (0.25 + 0.75 * pp) + x * this.laneWidth(pp),
      y: this.horizonY + (this.groundBottom - this.horizonY) * pp,
      scale: 0.15 + 0.9 * Math.pow(pp, 1.7),
    };
  }

  /** Inverse projection of a screen point onto the ground plane. */
  groundToWorld(sx: number, sy: number): { x: number; z: number } {
    const t = clamp((sy - this.horizonY) / (this.groundBottom - this.horizonY), 0, 1);
    const p = t;
    const x = (sx - this.width / 2 - this.camX * (0.25 + 0.75 * p)) / Math.max(1, this.laneWidth(p));
    return { x, z: clamp(1 - p, 0, 1) };
  }
}
