export type ExplosionKind = 'fire' | 'ice' | 'ultimate' | 'acid' | 'shield';

export class Explosion {
  t = 0;

  constructor(
    public x: number,
    public y: number,
    public radius: number,
    public kind: ExplosionKind,
    public duration = 0.7,
  ) {}

  get progress(): number {
    return Math.min(1, this.t / this.duration);
  }

  get done(): boolean {
    return this.t >= this.duration;
  }
}
