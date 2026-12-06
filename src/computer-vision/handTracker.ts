import { FilesetResolver, HandLandmarker, type HandLandmarkerResult } from '@mediapipe/tasks-vision';
import type { GestureEvent, GestureFrame, HandSide, Point2, Point3 } from '../types/gesture';
import { CoordinateMapper } from './coordinateMapper';
import { GestureRecognizer, type RawHand, type RecognizerOptions } from './gestureRecognizer';

const WASM_PATH = `${import.meta.env.BASE_URL}mediapipe/wasm`;
const MODEL_URL: string =
  import.meta.env.VITE_HAND_MODEL_URL ??
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

export type TrackerStatus = 'idle' | 'loading' | 'ready' | 'error';

export interface TrackerState {
  status: TrackerStatus;
  message: string;
  error: string | null;
}

export interface CameraResolution {
  width: number;
  height: number;
}

type FrameListener = (frame: GestureFrame) => void;
type FramesListener = (frames: GestureFrame[]) => void;

/** Co-op: each player's aiming region covers this much of the single-player width. */
const COOP_REGION_SCALE = 0.75;

/** Mirrored (screen-oriented) x of a hand's palm, from raw landmarks. */
function palmX(lms: Point3[]): number {
  return 1 - (lms[0].x + lms[5].x + lms[9].x + lms[13].x + lms[17].x) / 5;
}
type EventListener = (event: GestureEvent) => void;
type StateListener = (state: TrackerState) => void;

/** Turns getUserMedia / MediaPipe failures into messages a player can act on. */
export function describeCameraError(err: unknown): string {
  if (err instanceof DOMException) {
    switch (err.name) {
      case 'NotAllowedError':
      case 'SecurityError':
        return 'Camera access was blocked. Allow camera access in your browser’s address bar, then try again.';
      case 'NotFoundError':
      case 'OverconstrainedError':
        return 'No webcam was found. Plug one in (or close apps using it) and try again.';
      case 'NotReadableError':
      case 'AbortError':
        return 'Your webcam is busy in another app (Zoom, Teams, OBS…). Close it and try again.';
    }
  }
  if (!navigator.mediaDevices?.getUserMedia) {
    return 'This browser can’t access a webcam. Use a recent Chrome, Edge, Firefox or Safari over https or localhost.';
  }
  const msg = err instanceof Error ? err.message : String(err);
  return `Hand tracking failed to start: ${msg}`;
}

/**
 * Owns the webcam stream and the MediaPipe Hand Landmarker. Runs on its own
 * loop (driven by new video frames) independently from the game render loop,
 * and publishes frames + discrete gesture events to subscribers.
 */
export class HandTracker {
  readonly video: HTMLVideoElement;
  /** One recognizer + aiming region per player; index 0 is used in single player. */
  readonly recognizers = [new GestureRecognizer(0), new GestureRecognizer(1)];
  readonly mappers = [new CoordinateMapper(), new CoordinateMapper()];

  /** Latest frame per active player. */
  latestFrames: GestureFrame[] = [];
  players: 1 | 2 = 1;
  private calibration: Point2 = { x: 0.5, y: 0.5 };
  state: TrackerState = { status: 'idle', message: '', error: null };

  private landmarker: HandLandmarker | null = null;
  private stream: MediaStream | null = null;
  private running = false;
  private active = false;
  private lastTs = 0;
  private lastVideoTime = -1;
  private rafId = 0;
  private frameListeners = new Set<FramesListener>();
  private eventListeners = new Set<EventListener>();
  private stateListeners = new Set<StateListener>();
  private eventBuffer: GestureEvent[] = [];
  private initPromise: Promise<void> | null = null;

  constructor() {
    this.video = document.createElement('video');
    this.video.playsInline = true;
    this.video.muted = true;
    this.video.autoplay = true;
  }

  get ready(): boolean {
    return this.state.status === 'ready';
  }

  /** Player 1's (or the only player's) latest frame. */
  get latest(): GestureFrame | null {
    return this.latestFrames[0] ?? null;
  }

  get mapper(): CoordinateMapper {
    return this.mappers[0];
  }

  /**
   * Single player, or local co-op: two people share the camera, the hand on the
   * left of the (mirrored) picture belongs to player 1 and the right one to player 2.
   */
  setPlayers(players: 1 | 2): void {
    if (players === this.players) return;
    this.players = players;
    const coop = players === 2;
    this.recognizers[0].setOptions({ ownHand: coop ? 'Left' : null, teamActions: true });
    this.recognizers[1].setOptions({ ownHand: 'Right', teamActions: false });
    this.recognizers.forEach((r) => r.reset());
    this.latestFrames = [];
    this.applyRegions();
  }

  private applyRegions(): void {
    const [m1, m2] = this.mappers;
    if (this.players === 1) {
      m1.regionScale = 1;
      m1.setCalibration(this.calibration);
      return;
    }
    // Calibration only sets the height in co-op; each player gets their own half.
    for (const [m, x] of [[m1, 0.25], [m2, 0.75]] as const) {
      m.regionScale = COOP_REGION_SCALE;
      m.setCalibration({ x, y: this.calibration.y });
    }
  }

  /** Load the model and open the camera (idempotent). */
  init(resolution: CameraResolution): Promise<void> {
    if (this.ready) return Promise.resolve();
    if (this.initPromise) return this.initPromise;
    this.initPromise = this.doInit(resolution).finally(() => {
      this.initPromise = null;
    });
    return this.initPromise;
  }

  private async doInit(resolution: CameraResolution): Promise<void> {
    try {
      this.setState({ status: 'loading', message: 'Waking up the hand-tracking AI…', error: null });
      const modelPromise = this.landmarker ? Promise.resolve(this.landmarker) : this.loadModel();
      this.setState({ status: 'loading', message: 'Asking for webcam permission…', error: null });
      await this.openCamera(resolution);
      this.setState({ status: 'loading', message: 'Loading hand landmark model…', error: null });
      this.landmarker = await modelPromise;
      this.setState({ status: 'ready', message: 'Hand tracking ready', error: null });
      this.startLoop();
    } catch (err) {
      this.stopCamera();
      this.setState({ status: 'error', message: '', error: describeCameraError(err) });
      throw err;
    }
  }

  private async loadModel(): Promise<HandLandmarker> {
    const fileset = await FilesetResolver.forVisionTasks(WASM_PATH);
    const create = (delegate: 'GPU' | 'CPU') =>
      HandLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: MODEL_URL, delegate },
        runningMode: 'VIDEO',
        numHands: 2,
        minHandDetectionConfidence: 0.6,
        minHandPresenceConfidence: 0.55,
        minTrackingConfidence: 0.5,
      });
    try {
      return await create('GPU');
    } catch {
      return create('CPU');
    }
  }

  private async openCamera(res: CameraResolution): Promise<void> {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('getUserMedia unavailable');
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: res.width }, height: { ideal: res.height }, facingMode: 'user', frameRate: { ideal: 60, max: 60 } },
        audio: false,
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'OverconstrainedError') {
        this.stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      } else throw err;
    }
    this.video.srcObject = this.stream;
    await this.video.play();
    if (!this.video.videoWidth) {
      await new Promise<void>((resolve) => this.video.addEventListener('loadeddata', () => resolve(), { once: true }));
    }
  }

  /** Switch camera resolution while running. */
  async changeResolution(res: CameraResolution): Promise<void> {
    if (!this.ready) return;
    this.stopLoop();
    this.stopCamera();
    try {
      await this.openCamera(res);
      this.startLoop();
    } catch (err) {
      this.setState({ status: 'error', message: '', error: describeCameraError(err) });
    }
  }

  /** Only run inference while it is needed (calibration / gameplay). */
  setActive(active: boolean): void {
    this.active = active;
    if (!active) {
      this.recognizers.forEach((r) => r.reset());
      this.latestFrames = [];
    }
  }

  configure(opts: Partial<Pick<RecognizerOptions, 'smoothing' | 'dominantHand'>> & { sensitivity?: number; calibration?: Point2 }): void {
    const { sensitivity, calibration, ...recognizerOpts } = opts;
    this.recognizers.forEach((r) => r.setOptions(recognizerOpts));
    if (sensitivity !== undefined) this.mappers.forEach((m) => (m.sensitivity = sensitivity));
    if (calibration) this.calibration = calibration;
    this.applyRegions();
  }

  /** Player 1's (or the only player's) frames. */
  onFrame(fn: FrameListener): () => void {
    return this.onFrames((frames) => {
      if (frames[0]) fn(frames[0]);
    });
  }

  /** Every active player's frame, indexed by player, once per video frame. */
  onFrames(fn: FramesListener): () => void {
    this.frameListeners.add(fn);
    return () => this.frameListeners.delete(fn);
  }

  onGesture(fn: EventListener): () => void {
    this.eventListeners.add(fn);
    return () => this.eventListeners.delete(fn);
  }

  onState(fn: StateListener): () => void {
    this.stateListeners.add(fn);
    fn(this.state);
    return () => this.stateListeners.delete(fn);
  }

  private setState(s: TrackerState): void {
    this.state = s;
    this.stateListeners.forEach((fn) => fn(s));
  }

  private startLoop(): void {
    if (this.running) return;
    this.running = true;
    const v = this.video;
    const hasRvfc = 'requestVideoFrameCallback' in v;
    const step = () => {
      if (!this.running) return;
      this.tick();
      if (hasRvfc) v.requestVideoFrameCallback(step);
      else this.rafId = requestAnimationFrame(step);
    };
    if (hasRvfc) v.requestVideoFrameCallback(step);
    else this.rafId = requestAnimationFrame(step);
  }

  private stopLoop(): void {
    this.running = false;
    cancelAnimationFrame(this.rafId);
  }

  private tick(): void {
    if (!this.active || !this.landmarker || this.video.readyState < 2) return;
    if (this.video.currentTime === this.lastVideoTime) return;
    this.lastVideoTime = this.video.currentTime;

    // MediaPipe requires strictly increasing timestamps.
    let ts = performance.now();
    if (ts <= this.lastTs) ts = this.lastTs + 1;
    this.lastTs = ts;

    let result: HandLandmarkerResult;
    try {
      result = this.landmarker.detectForVideo(this.video, ts);
    } catch {
      return;
    }

    const raws: RawHand[] = result.landmarks.map((lms, i) => {
      const cat = result.handedness[i]?.[0];
      return {
        side: (cat?.categoryName === 'Left' ? 'Left' : 'Right') as HandSide,
        score: cat?.score ?? 0,
        landmarks: lms.map((p) => ({ x: p.x, y: p.y, z: p.z })),
      };
    });

    const aspect = this.video.videoWidth / Math.max(1, this.video.videoHeight);
    this.eventBuffer.length = 0;
    let frames: GestureFrame[];
    if (this.players === 1) {
      frames = [this.recognizers[0].process(raws, ts, aspect, this.mappers[0], this.eventBuffer)];
    } else {
      const assigned = this.assignHands(raws);
      frames = this.recognizers.map((r, i) => r.process(assigned, ts, aspect, this.mappers[i], this.eventBuffer));
    }
    this.latestFrames = frames;
    this.frameListeners.forEach((fn) => fn(frames));
    for (const e of this.eventBuffer) this.eventListeners.forEach((fn) => fn(e));
  }

  /**
   * Co-op: label hands by player instead of by handedness (two people may both
   * raise a right hand). Left of the mirrored picture = player 1 ('Left').
   */
  private assignHands(raws: RawHand[]): RawHand[] {
    if (raws.length === 0) return raws;
    if (raws.length === 1) return [{ ...raws[0], side: palmX(raws[0].landmarks) < 0.5 ? 'Left' : 'Right' }];
    const [a, b] = [...raws].sort((p, q) => palmX(p.landmarks) - palmX(q.landmarks));
    return [
      { ...a, side: 'Left' },
      { ...b, side: 'Right' },
    ];
  }

  private stopCamera(): void {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.video.srcObject = null;
  }

  shutdown(): void {
    this.stopLoop();
    this.stopCamera();
    this.setState({ status: 'idle', message: '', error: null });
  }
}

export const handTracker = new HandTracker();
