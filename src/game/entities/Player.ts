export class Player {
  maxHealth = 100;
  health = 100;
  hurtTimer = 0;
  dodgeTimer = 0;
  dodgeDir = 0;

  get alive(): boolean {
    return this.health > 0;
  }

  heal(amount: number): number {
    const before = this.health;
    this.health = Math.min(this.maxHealth, this.health + amount);
    return this.health - before;
  }

  update(dt: number): void {
    this.hurtTimer = Math.max(0, this.hurtTimer - dt);
    this.dodgeTimer = Math.max(0, this.dodgeTimer - dt);
  }
}
