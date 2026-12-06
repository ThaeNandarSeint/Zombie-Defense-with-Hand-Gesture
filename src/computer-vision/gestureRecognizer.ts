import type {
  GestureAction,
  GestureEvent,
  GestureFrame,
  GestureLabel,
  HandFeatures,
  HandSide,
  Point2,
  Point3,
  StaticGesture,
  TrackedHand,
} from '../types/gesture';
import {
  ACTION_COOLDOWN_MS,
  AIM_ANCHOR_BLEND_START,
  AIM_GAP_SPEED_FULL,
  AIM_GAP_SPEED_MIN,
  AIM_MOTION_HOLD_S,
  AIM_FILTER_BETA,
  AIM_RECENTER_MOTION_GAIN,
  AIM_RECENTER_RATE,
  GESTURE_ENTER_ACTION,
  GESTURE_HOLD_MS,
  PINCH_ENTER,
  RELOAD_ARM_MS,
  TIGHT_PINCH_RATIO,
  PINCH_EXIT,
  STATIC_MAX_SPEED,
  SWIPE,
  TWO_HAND_GRACE_MS,
} from '../game/config/gestures';
import { OneEuroFilter, clamp, invLerp, lerp } from '../utils/math';
import { computeFeatures } from './landmarkUtils';
import type { CoordinateMapper } from './coordinateMapper';

export interface RawHand {
  side: HandSide;
  score: number;
  landmarks: Point3[];
}

export interface RecognizerOptions {
  /** 0 = raw/fast, 1 = very smooth. */
  smoothing: number;
  dominantHand: HandSide;
  /**
   * Co-op: aim and act only with the hand carrying this label (the tracker
   * relabels hands per player). The other hand only counts for team gestures.
   */
  ownHand: HandSide | null;
  /** Whether two-hand gestures (ultimate / freeze) fire from this recognizer. */
  teamActions: boolean;
}

interface Sample {
  x: number;
  y: number;
  t: number;
}

interface HandMemory {
  smoothed: Point3[];
  lastSeen: number;
  pinching: boolean;
  palmHistory: Sample[];
}

const STATIC_ACTION_LABELS = new Set<GestureLabel>(['fist', 'open_palm', 'thumbs_up', 'peace', 'both_open', 'both_fist']);

/**
 * Classify a single hand from geometric features (joint angles, reach, normalised
 * distances) – not from naive finger counting.
 */
export function classifyHand(f: HandFeatures, pinching: boolean): StaticGesture {
  const { thumb, index, middle, ring, pinky } = f;
  const othersCurled = middle.curled && ring.curled && pinky.curled;
  const fourCurled = index.curled && othersCurled;

  // Thumb tip pressed against the index tip is a (tight) pinch even if the index
  // finger curls a lot – it must never read as a fist (that caused stray reloads).
  if (f.pinchRatio < TIGHT_PINCH_RATIO) return 'pinch';
  if (pinching && index.extension > 0.22) return 'pinch';

  if (index.extended && middle.extended && ring.extended && pinky.extended && thumb.extension > 0.45) {
    return 'open_palm';
  }

  if (index.extended && middle.extended && ring.curled && pinky.curled && f.indexMiddleSpread > 0.32) {
    return 'peace';
  }

  if (index.extended && middle.extension < 0.5 && ring.extension < 0.45 && pinky.extension < 0.5) {
    return 'point';
  }

  if (fourCurled || (index.extension < 0.45 && othersCurled)) {
    if (f.thumbUpness > 0.7 && (f.thumbTopmost || thumb.extended) && thumb.extension > 0.35) return 'thumbs_up';
    if (!f.thumbTopmost) return 'fist';
  }

  return 'none';
}

export class GestureRecognizer {
  options: RecognizerOptions = { smoothing: 0.5, dominantHand: 'Right', ownHand: null, teamActions: true };

  private memory = new Map<HandSide, HandMemory>();
  private candidate: GestureLabel = 'none';
  private candidateSince = 0;
  private stable: GestureLabel = 'none';
  private lastFired = new Map<GestureAction, number>();
  private suppressUntil = 0;
  /**
   * A reload fist only counts after the aiming hand has visibly opened its index
   * finger (pointing / open palm / peace) since the last shot or reload. That
   * deliberate open → close motion is what separates "reload" from curling up
   * after a pinch or a hand entering the camera already closed.
   */
  private reloadArmed = false;
  private extendedSince: number | null = null;

  private triggerHeld = false;
  private lastTriggerChange = 0;

  private aimFilterX = new OneEuroFilter(1.4, AIM_FILTER_BETA);
  private aimFilterY = new OneEuroFilter(1.4, AIM_FILTER_BETA);
  /** Aim point in mirrored camera space, tracked incrementally (see step 7). */
  private aimRaw: Point2 | null = null;
  private prevTip: Point2 | null = null;
  private prevAnchor: Point2 | null = null;
  private prevPinchRatio: number | null = null;
  /** Anchor weight driven by how fast the thumb–index gap is changing. */
  private motionBlend = 0;
  private lastTime = 0;
  private fpsEma = 0;

  constructor(readonly player = 0) {}

  setOptions(opts: Partial<RecognizerOptions>): void {
    this.options = { ...this.options, ...opts };
    // Higher smoothing → lower min cut-off frequency on the aim filter.
    const minCutoff = lerp(4.0, 0.8, this.options.smoothing);
    this.aimFilterX.minCutoff = minCutoff;
    this.aimFilterY.minCutoff = minCutoff;
  }

  reset(): void {
    this.memory.clear();
    this.candidate = 'none';
    this.stable = 'none';
    this.triggerHeld = false;
    this.aimFilterX.reset();
    this.aimFilterY.reset();
    this.resetAim();
    this.reloadArmed = false;
    this.extendedSince = null;
  }

  private resetAim(): void {
    this.aimRaw = null;
    this.prevTip = null;
    this.prevAnchor = null;
    this.prevPinchRatio = null;
    this.motionBlend = 0;
  }

  process(raws: RawHand[], t: number, aspect: number, mapper: CoordinateMapper, out: GestureEvent[]): GestureFrame {
    const dt = this.lastTime ? Math.min(0.2, (t - this.lastTime) / 1000) : 1 / 30;
    if (this.lastTime) this.fpsEma = lerp(this.fpsEma || 1 / dt, 1 / Math.max(dt, 1e-3), 0.1);
    this.lastTime = t;

    // ---- 1. Smooth landmarks + extract features per hand -------------------
    const alpha = lerp(0.9, 0.35, this.options.smoothing);
    const hands: TrackedHand[] = [];
    const rawBySide = new Map<HandSide, Point3[]>();
    const seenSides = new Set<HandSide>();
    for (const raw of raws) {
      // If MediaPipe labels both hands the same, keep them apart.
      let side = raw.side;
      if (seenSides.has(side)) side = side === 'Left' ? 'Right' : 'Left';
      seenSides.add(side);

      let mem = this.memory.get(side);
      if (!mem || t - mem.lastSeen > 250) {
        mem = { smoothed: raw.landmarks.map((p) => ({ ...p })), lastSeen: t, pinching: false, palmHistory: [] };
        this.memory.set(side, mem);
      } else {
        for (let i = 0; i < raw.landmarks.length; i++) {
          const s = mem.smoothed[i];
          const r = raw.landmarks[i];
          s.x += (r.x - s.x) * alpha;
          s.y += (r.y - s.y) * alpha;
          s.z += (r.z - s.z) * alpha;
        }
      }
      mem.lastSeen = t;

      const features = computeFeatures(mem.smoothed, aspect);
      // Pinch hysteresis prevents flicker around the threshold.
      mem.pinching = mem.pinching ? features.pinchRatio < PINCH_EXIT : features.pinchRatio < PINCH_ENTER;
      const gesture = classifyHand(features, mem.pinching);

      mem.palmHistory.push({ x: features.palmCenter.x, y: features.palmCenter.y, t });
      while (mem.palmHistory.length && t - mem.palmHistory[0].t > 500) mem.palmHistory.shift();

      rawBySide.set(side, raw.landmarks);
      hands.push({ side, score: raw.score, landmarks: mem.smoothed, features, gesture });
    }

    // ---- 2. Choose the aiming (primary) hand by screen position ------------
    let primary: TrackedHand | null = null;
    let secondary: TrackedHand | null = null;
    if (this.options.ownHand) {
      primary = hands.find((h) => h.side === this.options.ownHand) ?? null;
      secondary = hands.find((h) => h !== primary) ?? null;
    } else if (hands.length === 1) primary = hands[0];
    else if (hands.length >= 2) {
      const [a, b] = hands;
      const aRight = a.features.palmCenter.x > b.features.palmCenter.x;
      const wantRight = this.options.dominantHand === 'Right';
      primary = aRight === wantRight ? a : b;
      secondary = primary === a ? b : a;
    }

    // ---- 2b. Reload arming ---------------------------------------------------
    const primaryPinching = primary ? !!this.memory.get(primary.side)?.pinching : false;
    if (primary && primary.features.index.extended && !primaryPinching && primary.gesture !== 'pinch') {
      this.extendedSince ??= t;
      if (t - this.extendedSince >= RELOAD_ARM_MS) this.reloadArmed = true;
    } else {
      this.extendedSince = null;
    }
    if (!primary) this.reloadArmed = false;

    // ---- 3. Combined label (two-hand gestures take priority) ---------------
    let label: GestureLabel = primary ? primary.gesture : 'none';
    if (primary && secondary) {
      if (primary.gesture === 'open_palm' && secondary.gesture === 'open_palm') label = 'both_open';
      else if (primary.gesture === 'fist' && secondary.gesture === 'fist') label = 'both_fist';
    }

    // ---- 4. Swipe detection (dynamic gesture from movement history) --------
    let swipe: GestureLabel | null = null;
    if (t >= this.suppressUntil) {
      for (const h of hands) {
        if (this.options.ownHand && h !== primary) continue; // co-op: only your own hand dodges
        const mem = this.memory.get(h.side);
        if (!mem) continue;
        const f = h.features;
        const openish = [f.index, f.middle, f.ring, f.pinky].filter((s) => s.extension > 0.55).length >= 3;
        if (!openish) continue;
        const hist = mem.palmHistory;
        const now = hist[hist.length - 1];
        const old = hist.find((s) => now.t - s.t <= SWIPE.windowMs);
        if (!old || old === now) continue;
        const dx = now.x - old.x;
        const dy = now.y - old.y;
        if (Math.abs(dx) > SWIPE.minDx && Math.abs(dx) > Math.abs(dy) * SWIPE.ratio) {
          swipe = dx < 0 ? 'swipe_left' : 'swipe_right';
          mem.palmHistory = [];
          break;
        }
      }
    }
    if (swipe) {
      const action: GestureAction = swipe === 'swipe_left' ? 'dodge_left' : 'dodge_right';
      this.fire(action, t, out);
      this.suppressUntil = t + SWIPE.suppressMs;
      this.stable = swipe;
      this.candidate = swipe;
      this.candidateSince = t;
      label = swipe;
    }

    // ---- 5. Stability filter + transition-based actions --------------------
    if (!swipe) {
      if (label !== this.candidate) {
        this.candidate = label;
        this.candidateSince = t;
      }
      let hold = GESTURE_HOLD_MS[label];
      if (secondary && (label === 'fist' || label === 'open_palm')) hold = Math.max(hold, TWO_HAND_GRACE_MS);
      const held = t - this.candidateSince >= hold;
      const speed = primary ? this.palmSpeed(primary.side, t) : 0;
      const stillEnough = !STATIC_ACTION_LABELS.has(label) || speed < STATIC_MAX_SPEED;
      if (held && stillEnough && this.candidate !== this.stable) {
        this.stable = this.candidate;
        const action = GESTURE_ENTER_ACTION[this.stable];
        const blocked = action === 'reload' && (!this.reloadArmed || this.triggerHeld);
        if (action === 'reload' && !blocked) this.reloadArmed = false;
        if (action && !blocked && t >= this.suppressUntil) {
          const team = this.stable === 'both_open' || this.stable === 'both_fist';
          // In co-op both players' recognizers see a team gesture; only one fires it.
          const fired = team && !this.options.teamActions ? true : this.fire(action, t, out);
          if (fired && team) {
            // Lowering two hands shouldn't also trigger a single-hand shield/reload.
            this.suppressUntil = t + 700;
          }
        }
      }
    }

    // ---- 6. Trigger (pinch) – edge detected, debounced ---------------------
    const primaryMem = primary ? this.memory.get(primary.side) : undefined;
    // Enter needs a real pinch pose; once held, only the hysteresis decides when it ends,
    // so the classifier briefly flipping to fist/none mid-pinch can't cause double shots.
    const pinchNow =
      !!primary && !!primaryMem?.pinching && (this.triggerHeld || primary.gesture === 'pinch');
    if (pinchNow !== this.triggerHeld && t - this.lastTriggerChange > 45) {
      this.triggerHeld = pinchNow;
      this.lastTriggerChange = t;
      if (pinchNow) {
        this.fire('shoot_start', t, out);
        this.reloadArmed = false;
      }
      else out.push({ player: this.player, action: 'shoot_end', time: t });
    }

    // ---- 7. Aim --------------------------------------------------------------
    // Pinching bends the index finger, so the fingertip moves even when the hand
    // doesn't. We track aim incrementally: each frame the crosshair moves by the
    // fingertip's motion when pointing, and by the knuckles' motion (which barely
    // change when you pinch) as the thumb approaches. The blend follows the
    // thumb–index distance, so it starts *before* the trigger fires. A gentle pull
    // keeps the crosshair glued to the fingertip whenever you are not pinching.
    let aim: Point2 | null = null;
    let rawPointer: Point2 | null = null;
    if (primary && primaryMem) {
      // Aim from the raw landmarks: the One Euro filter below is the only smoothing
      // stage, so we don't stack two lagging filters.
      const lm = rawBySide.get(primary.side) ?? primary.landmarks;
      const sm = primary.landmarks;
      const tip = { x: 1 - lm[8].x, y: lm[8].y };
      const anchor = { x: 1 - (lm[5].x + lm[9].x) / 2, y: (lm[5].y + lm[9].y) / 2 };
      rawPointer = tip;
      const ratio = primary.features.pinchRatio;
      // The thumb moving relative to the index knuckle means a pinch is starting or
      // ending. (Pivoting the pointing finger to aim doesn't move the thumb, so it
      // keeps pure fingertip aiming.) Uses the same raw landmarks as the aim so it
      // reacts in the very frame the fingertip starts to move; the hand-size
      // normaliser comes from smoothed landmarks to stay stable.
      const thumbGap = Math.hypot(lm[4].x - lm[5].x, lm[4].y - lm[5].y) / Math.max(1e-4, Math.hypot(sm[0].x - sm[9].x, sm[0].y - sm[9].y));
      const gapSpeed = this.prevPinchRatio === null || dt <= 0 ? 0 : Math.abs(thumbGap - this.prevPinchRatio) / dt;
      this.prevPinchRatio = thumbGap;
      this.motionBlend = Math.max(this.motionBlend * Math.exp(-dt / AIM_MOTION_HOLD_S), invLerp(AIM_GAP_SPEED_MIN, AIM_GAP_SPEED_FULL, gapSpeed));
      const w = primaryMem.pinching
        ? 1
        : Math.max(invLerp(AIM_ANCHOR_BLEND_START, PINCH_ENTER, ratio), this.motionBlend);

      if (!this.aimRaw || !this.prevTip || !this.prevAnchor) {
        this.aimRaw = { ...tip };
      } else {
        const tdx = tip.x - this.prevTip.x;
        const tdy = tip.y - this.prevTip.y;
        this.aimRaw.x += lerp(tdx, anchor.x - this.prevAnchor.x, w);
        this.aimRaw.y += lerp(tdy, anchor.y - this.prevAnchor.y, w);
        // Re-attach to the fingertip: slowly when the hand is still (invisible),
        // quickly while it moves (absorbed into the motion).
        const tipSpeed = Math.hypot(tdx, tdy) / Math.max(dt, 1e-3);
        const rate = AIM_RECENTER_RATE + AIM_RECENTER_MOTION_GAIN * tipSpeed;
        const pull = (1 - w) * Math.min(1, dt * rate);
        this.aimRaw.x += (tip.x - this.aimRaw.x) * pull;
        this.aimRaw.y += (tip.y - this.aimRaw.y) * pull;
      }
      this.prevTip = tip;
      this.prevAnchor = anchor;

      const fx = this.aimFilterX.filter(this.aimRaw.x, t);
      const fy = this.aimFilterY.filter(this.aimRaw.y, t);
      aim = mapper.map({ x: fx, y: fy });
      // Don't let the incremental aim wander far outside the mapped area.
      const ex = mapper.map({ x: this.aimRaw.x, y: this.aimRaw.y });
      if (ex.x <= 0 || ex.x >= 1) this.aimRaw.x = clamp(this.aimRaw.x, 0, 1);
    } else {
      this.aimFilterX.reset();
      this.aimFilterY.reset();
      this.resetAim();
    }

    return {
      player: this.player,
      timestamp: t,
      hands,
      primary,
      label,
      stableLabel: this.stable,
      aim,
      rawPointer,
      triggerHeld: this.triggerHeld,
      fps: this.fpsEma,
    };
  }

  private fire(action: GestureAction, t: number, out: GestureEvent[]): boolean {
    const last = this.lastFired.get(action) ?? -Infinity;
    if (t - last < ACTION_COOLDOWN_MS[action]) return false;
    this.lastFired.set(action, t);
    out.push({ player: this.player, action, time: t });
    return true;
  }

  /** Palm speed in camera widths per second over the last ~150ms. */
  private palmSpeed(side: HandSide, t: number): number {
    const hist = this.memory.get(side)?.palmHistory;
    if (!hist || hist.length < 2) return 0;
    const now = hist[hist.length - 1];
    const old = hist.find((s) => t - s.t <= 150) ?? hist[0];
    const dt = (now.t - old.t) / 1000;
    if (dt <= 0) return 0;
    return Math.hypot(now.x - old.x, now.y - old.y) / dt;
  }

}
