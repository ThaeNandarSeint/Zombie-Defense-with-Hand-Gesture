export type ZombieType = 'normal' | 'fast' | 'tank' | 'exploding' | 'boss';

export type ZombieState = 'walk' | 'dance' | 'wave' | 'laugh' | 'attack' | 'dying' | 'dead';

export type Costume = 'none' | 'party_hat' | 'traffic_cone' | 'chef_hat' | 'bow_tie' | 'tutu' | 'crown' | 'headphones' | 'propeller';

export interface ZombieConfig {
  type: ZombieType;
  name: string;
  hp: number;
  /** Depth units per second (the arena is 1 unit deep). */
  speed: number;
  damage: number;
  attackInterval: number;
  points: number;
  /** Visual size multiplier. */
  size: number;
  skin: string;
  shirt: string;
  pants: string;
}

export interface BossDefinition {
  name: string;
  title: string;
  hp: number;
  skin: string;
  shirt: string;
  costume: Costume;
  hitLines: string[];
}

/** Screen-space hit boxes calculated during projection each frame. */
export interface ZombieHitbox {
  headX: number;
  headY: number;
  headR: number;
  bodyX: number;
  bodyY: number;
  bodyW: number;
  bodyH: number;
  footX: number;
  footY: number;
  scale: number;
}
