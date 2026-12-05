export type ParticleKind = 'blood' | 'spark' | 'ice' | 'smoke' | 'confetti' | 'debris' | 'ember' | 'shell';

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
  gravity: number;
  kind: ParticleKind;
  rot: number;
  vr: number;
  groundY: number;
}

export interface FloatText {
  x: number;
  y: number;
  text: string;
  color: string;
  size: number;
  life: number;
  maxLife: number;
  vy: number;
}

export type PickupKind = 'ammo' | 'medkit';

export interface Pickup {
  kind: PickupKind;
  x: number;
  z: number;
  life: number;
  screenX: number;
  screenY: number;
  screenR: number;
}

/** Flying head after a headshot – exaggerated, spinning, bouncing. */
export interface FlyingHead {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vr: number;
  r: number;
  skin: string;
  life: number;
  sunglasses: boolean;
}
