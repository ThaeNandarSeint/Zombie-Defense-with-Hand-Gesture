export type HandSide = 'Left' | 'Right';

export interface Point2 {
  x: number;
  y: number;
}

export interface Point3 extends Point2 {
  z: number;
}

/** Gestures that can be recognised from a single hand. */
export type StaticGesture = 'none' | 'point' | 'pinch' | 'fist' | 'open_palm' | 'thumbs_up' | 'peace';

/** The combined label shown to the player (single hand or two-hand gestures). */
export type GestureLabel = StaticGesture | 'both_open' | 'both_fist' | 'swipe_left' | 'swipe_right';

/** Discrete actions emitted by the gesture recogniser (edge triggered, cooled down). */
export type GestureAction =
  | 'shoot_start'
  | 'shoot_end'
  | 'reload'
  | 'shield'
  | 'grenade'
  | 'switch_weapon'
  | 'dodge_left'
  | 'dodge_right'
  | 'ultimate'
  | 'freeze';

export interface FingerState {
  /** 0 = fully curled, 1 = fully straight (from joint angles + reach). */
  extension: number;
  extended: boolean;
  curled: boolean;
}

export interface HandFeatures {
  thumb: FingerState;
  index: FingerState;
  middle: FingerState;
  ring: FingerState;
  pinky: FingerState;
  /** Wrist → middle MCP length, used to normalise every distance. */
  handSize: number;
  /** Thumb tip ↔ index tip distance divided by hand size. */
  pinchRatio: number;
  /** Index tip ↔ middle tip spread divided by hand size. */
  indexMiddleSpread: number;
  /** How "upward" the thumb points (1 = straight up in image space). */
  thumbUpness: number;
  /** Thumb tip is clearly above every other landmark (thumbs-up silhouette). */
  thumbTopmost: boolean;
  /** Mirrored (screen-oriented) palm centre in camera space, 0..1. */
  palmCenter: Point2;
}

export interface TrackedHand {
  side: HandSide;
  score: number;
  /** Smoothed landmarks in raw camera normalised coordinates (not mirrored). */
  landmarks: Point3[];
  features: HandFeatures;
  gesture: StaticGesture;
}

export interface GestureFrame {
  /** Which player this frame belongs to (always 0 in single player). */
  player: number;
  timestamp: number;
  hands: TrackedHand[];
  primary: TrackedHand | null;
  /** Instantaneous combined label. */
  label: GestureLabel;
  /** Label after the stability filter (what actions are based on). */
  stableLabel: GestureLabel;
  /** Aim point in normalised screen coordinates (0..1), null when no hand. */
  aim: Point2 | null;
  /** Raw (mirrored) index tip in camera space, used for calibration. */
  rawPointer: Point2 | null;
  triggerHeld: boolean;
  fps: number;
}

export interface GestureEvent {
  /** Which player performed the gesture (always 0 in single player). */
  player: number;
  action: GestureAction;
  time: number;
}
