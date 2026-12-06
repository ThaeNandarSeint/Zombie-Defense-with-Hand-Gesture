import type { Point2 } from '../types/gesture';
import { clamp } from '../utils/math';

/**
 * Maps a mirrored camera-space point (0..1) to normalised screen space (0..1).
 * A comfortable sub-rectangle of the camera frame, centred on the calibrated
 * neutral position, is stretched to fill the whole screen so players don't need
 * to reach the edge of the camera's field of view.
 */
export class CoordinateMapper {
  center: Point2 = { x: 0.5, y: 0.5 };
  sensitivity = 1;
  /** Horizontal size of the region relative to single player (co-op players each get half the frame). */
  regionScale = 1;
  /** Half-extent of the camera region that maps to the full screen at sensitivity 1. */
  private readonly baseHalfX = 0.3;
  private readonly baseHalfY = 0.24;

  get halfX(): number {
    return (this.baseHalfX * this.regionScale) / this.sensitivity;
  }

  get halfY(): number {
    return this.baseHalfY / this.sensitivity;
  }

  map(p: Point2): Point2 {
    return {
      x: clamp(0.5 + ((p.x - this.center.x) / this.halfX) * 0.5, 0, 1),
      y: clamp(0.5 + ((p.y - this.center.y) / this.halfY) * 0.5, 0, 1),
    };
  }

  setCalibration(center: Point2): void {
    // Keep the centre away from the extreme edges so the full screen stays reachable.
    this.center = { x: clamp(center.x, 0.25, 0.75), y: clamp(center.y, 0.25, 0.75) };
  }
}
