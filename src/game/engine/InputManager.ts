import type { HandTracker } from '../../computer-vision/handTracker';
import type { WeaponId } from '../../types/game';
import type { GestureAction, GestureLabel } from '../../types/gesture';
import { clamp } from '../../utils/math';

export type InputAction = GestureAction | { switchTo: WeaponId };

const KEY_ACTIONS: Record<string, GestureAction> = {
  KeyR: 'reload',
  KeyE: 'shield',
  KeyG: 'grenade',
  KeyQ: 'switch_weapon',
  KeyA: 'dodge_left',
  KeyD: 'dodge_right',
  KeyF: 'freeze',
  KeyX: 'ultimate',
};

const WEAPON_KEYS: Record<string, WeaponId> = { Digit1: 'pistol', Digit2: 'shotgun', Digit3: 'machine_gun' };

function isEditable(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && (target.isContentEditable || target.matches('input, textarea, select'));
}

/**
 * Merges webcam gestures with the mouse/keyboard fallback into a single input
 * stream for the engine: a normalised aim point, trigger state and an ordered
 * queue of discrete actions.
 */
export class InputManager {
  aim = { x: 0.5, y: 0.5 };
  handVisible = false;
  gestureLabel: GestureLabel = 'none';
  private lastHandTime = 0;
  /** Latest hand aim from the tracker + its velocity, for inter-frame prediction. */
  private handAim = { x: 0.5, y: 0.5 };
  private handVel = { x: 0, y: 0 };
  private frameInterval = 33;
  private queue: InputAction[] = [];
  private keysDown = new Set<string>();
  private cleanup: (() => void)[] = [];
  private element: HTMLElement | null = null;

  attach(element: HTMLElement, tracker: HandTracker | null): void {
    this.element = element;
    const onMove = (e: MouseEvent) => {
      if (this.handVisible) return; // the hand owns the crosshair while visible
      const r = element.getBoundingClientRect();
      this.aim = { x: clamp((e.clientX - r.left) / r.width, 0, 1), y: clamp((e.clientY - r.top) / r.height, 0, 1) };
    };
    const onDown = (e: MouseEvent) => {
      if (e.button !== 0) return;
      onMove(e);
      this.queue.push('shoot_start');
    };
    const onUp = (e: MouseEvent) => {
      if (e.button === 0) this.queue.push('shoot_end');
    };
    const onKeyDown = (e: KeyboardEvent) => {
      // Let text fields (e.g. the sign-in form over the game-over screen) keep their keys.
      if (e.repeat || isEditable(e.target)) return;
      this.keysDown.add(e.code);
      if (e.code === 'Space') {
        e.preventDefault();
        this.queue.push('shoot_start');
      } else if (KEY_ACTIONS[e.code]) this.queue.push(KEY_ACTIONS[e.code]);
      else if (WEAPON_KEYS[e.code]) this.queue.push({ switchTo: WEAPON_KEYS[e.code] });
      if (e.code.startsWith('Arrow')) e.preventDefault();
    };
    const onKeyUp = (e: KeyboardEvent) => {
      this.keysDown.delete(e.code);
      if (e.code === 'Space') this.queue.push('shoot_end');
    };
    const onBlur = () => {
      this.keysDown.clear();
      this.queue.push('shoot_end');
    };

    element.addEventListener('mousemove', onMove);
    element.addEventListener('mousedown', onDown);
    window.addEventListener('mouseup', onUp);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    this.cleanup.push(() => {
      element.removeEventListener('mousemove', onMove);
      element.removeEventListener('mousedown', onDown);
      window.removeEventListener('mouseup', onUp);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    });

    if (tracker) {
      this.cleanup.push(
        tracker.onFrame((f) => {
          this.gestureLabel = f.label;
          if (f.aim) {
            const now = performance.now();
            const gap = now - this.lastHandTime;
            if (this.handVisible && gap > 0 && gap < 150) {
              this.frameInterval += (gap - this.frameInterval) * 0.1;
              const vx = (f.aim.x - this.handAim.x) / (gap / 1000);
              const vy = (f.aim.y - this.handAim.y) / (gap / 1000);
              this.handVel = { x: this.handVel.x + (vx - this.handVel.x) * 0.6, y: this.handVel.y + (vy - this.handVel.y) * 0.6 };
            } else {
              this.handVel = { x: 0, y: 0 };
            }
            this.handAim = f.aim;
            this.aim = f.aim;
            this.lastHandTime = now;
            this.handVisible = true;
          }
        }),
        tracker.onGesture((e) => this.queue.push(e.action)),
      );
    }
  }

  detach(): void {
    this.cleanup.forEach((fn) => fn());
    this.cleanup = [];
    this.element = null;
  }

  /** Arrow-key aiming, hand-visibility timeout and inter-frame aim prediction. */
  update(dt: number): void {
    const sinceHand = performance.now() - this.lastHandTime;
    if (this.handVisible && sinceHand > 400) {
      this.handVisible = false;
      this.gestureLabel = 'none';
    }
    if (this.handVisible) {
      // The camera delivers ~30 frames/s but we render at 60+: keep the
      // crosshair moving along its current velocity for up to one camera frame.
      // Ignored when nearly still so tracker noise isn't amplified.
      const speed = Math.hypot(this.handVel.x, this.handVel.y);
      const lead = speed > 0.08 ? Math.min(sinceHand, this.frameInterval) / 1000 : 0;
      this.aim = {
        x: clamp(this.handAim.x + this.handVel.x * lead, 0, 1),
        y: clamp(this.handAim.y + this.handVel.y * lead, 0, 1),
      };
    }
    let dx = 0;
    let dy = 0;
    if (this.keysDown.has('ArrowLeft')) dx -= 1;
    if (this.keysDown.has('ArrowRight')) dx += 1;
    if (this.keysDown.has('ArrowUp')) dy -= 1;
    if (this.keysDown.has('ArrowDown')) dy += 1;
    if (dx || dy) {
      this.aim = { x: clamp(this.aim.x + dx * dt * 0.8, 0, 1), y: clamp(this.aim.y + dy * dt * 0.8, 0, 1) };
    }
  }

  drain(): InputAction[] {
    if (!this.queue.length) return [];
    const q = this.queue;
    this.queue = [];
    return q;
  }

  clear(): void {
    this.queue = [];
  }

  get target(): HTMLElement | null {
    return this.element;
  }
}
