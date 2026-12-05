import type { GestureAction, GestureLabel } from '../../types/gesture';

/** How long (ms) a label must be held before it becomes "stable" and can fire an action. */
export const GESTURE_HOLD_MS: Record<GestureLabel, number> = {
  none: 90,
  point: 60,
  pinch: 0,
  fist: 220,
  open_palm: 300,
  thumbs_up: 260,
  peace: 230,
  both_open: 320,
  both_fist: 320,
  swipe_left: 0,
  swipe_right: 0,
};

/** When a second hand is visible single-hand fist/palm wait this long, giving the other hand time to match. */
export const TWO_HAND_GRACE_MS = 330;

/** Minimum time between two firings of the same gesture action. */
export const ACTION_COOLDOWN_MS: Record<GestureAction, number> = {
  shoot_start: 70,
  shoot_end: 0,
  reload: 900,
  shield: 1200,
  grenade: 1200,
  switch_weapon: 650,
  dodge_left: 700,
  dodge_right: 700,
  ultimate: 1500,
  freeze: 1500,
};

/** Which action fires when the stable label *enters* a gesture. */
export const GESTURE_ENTER_ACTION: Partial<Record<GestureLabel, GestureAction>> = {
  fist: 'reload',
  open_palm: 'shield',
  thumbs_up: 'grenade',
  peace: 'switch_weapon',
  both_open: 'ultimate',
  both_fist: 'freeze',
};

/** Pinch hysteresis (thumb–index distance / hand size). */
export const PINCH_ENTER = 0.3;
export const PINCH_EXIT = 0.44;
/** Below this the thumb is on the index tip: always a pinch, never a fist. */
export const TIGHT_PINCH_RATIO = 0.2;
/** Index finger must be visibly extended this long (since the last shot/reload) before a fist reloads. */
export const RELOAD_ARM_MS = 30;

/** Static action gestures only fire if the palm moves slower than this (frame widths per second). */
export const STATIC_MAX_SPEED = 0.85;

export const SWIPE = {
  windowMs: 280,
  /** Minimum horizontal travel as a fraction of camera width. */
  minDx: 0.2,
  /** Horizontal travel must dominate vertical travel by this factor. */
  ratio: 1.8,
  /** Block other actions after a swipe. */
  suppressMs: 500,
};

/**
 * Pinch-stable aiming: as the thumb–index distance drops from this ratio to
 * PINCH_ENTER, aim tracking shifts from the fingertip to the index/middle knuckles.
 */
export const AIM_ANCHOR_BLEND_START = 0.5;
/** How quickly (per second) the crosshair re-centres on the fingertip when not pinching… */
export const AIM_RECENTER_RATE = 3;
/** …plus this much extra per (camera widths / s) of fingertip speed. */
export const AIM_RECENTER_MOTION_GAIN = 60;
/** One Euro filter speed coefficient: higher = less lag on fast moves. */
export const AIM_FILTER_BETA = 30;
/** Thumb-to-index-knuckle gap speed (hand sizes / s) where knuckle tracking starts / fully takes over. */
export const AIM_GAP_SPEED_MIN = 0.8;
export const AIM_GAP_SPEED_FULL = 1.5;
/** How long knuckle tracking lingers after the gap stops changing. */
export const AIM_MOTION_HOLD_S = 0.25;

export interface GestureGuideEntry {
  id: GestureLabel;
  emoji: string;
  name: string;
  action: string;
  tip: string;
  keys: string;
}

export const GESTURE_GUIDE: GestureGuideEntry[] = [
  { id: 'point', emoji: '☝️', name: 'Point', action: 'Aim', tip: 'Point your index finger. The crosshair follows the fingertip.', keys: 'Mouse / Arrow keys' },
  { id: 'pinch', emoji: '🤏', name: 'Pinch', action: 'Shoot', tip: 'Tap thumb to index tip. Hold the pinch for full-auto with the machine gun.', keys: 'Click / Space' },
  { id: 'fist', emoji: '✊', name: 'Fist', action: 'Reload', tip: 'From an open or pointing hand, close it into a fist for a moment.', keys: 'R' },
  { id: 'open_palm', emoji: '✋', name: 'Open palm', action: 'Shield', tip: 'Show a still, open palm to raise a shield.', keys: 'E' },
  { id: 'thumbs_up', emoji: '👍', name: 'Thumbs up', action: 'Grenade', tip: 'Thumbs up throws a grenade at the crosshair.', keys: 'G' },
  { id: 'peace', emoji: '✌️', name: 'Peace sign', action: 'Switch weapon', tip: 'Index + middle finger spread apart.', keys: 'Q / 1 2 3' },
  { id: 'swipe_left', emoji: '👈', name: 'Swipe left', action: 'Dodge left', tip: 'Quickly sweep an open hand to the left.', keys: 'A' },
  { id: 'swipe_right', emoji: '👉', name: 'Swipe right', action: 'Dodge right', tip: 'Quickly sweep an open hand to the right.', keys: 'D' },
  { id: 'both_fist', emoji: '✊✊', name: 'Two fists', action: 'Freeze', tip: 'Show both fists to freeze every zombie.', keys: 'F' },
  { id: 'both_open', emoji: '🙌', name: 'Both hands open', action: 'Ultimate', tip: 'Raise both open hands when the ultimate meter is full.', keys: 'X' },
];

export const LABEL_DISPLAY: Record<GestureLabel, { emoji: string; text: string }> = {
  none: { emoji: '·', text: 'No gesture' },
  point: { emoji: '☝️', text: 'Aiming' },
  pinch: { emoji: '🤏', text: 'Fire!' },
  fist: { emoji: '✊', text: 'Reload' },
  open_palm: { emoji: '✋', text: 'Shield' },
  thumbs_up: { emoji: '👍', text: 'Grenade' },
  peace: { emoji: '✌️', text: 'Switch weapon' },
  both_open: { emoji: '🙌', text: 'ULTIMATE' },
  both_fist: { emoji: '✊✊', text: 'Freeze' },
  swipe_left: { emoji: '👈', text: 'Dodge left' },
  swipe_right: { emoji: '👉', text: 'Dodge right' },
};
