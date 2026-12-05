import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Difficulty } from '../game/config/gameModes';
import type { HandSide, Point2 } from '../types/gesture';

export type CameraResolutionId = '320x240' | '640x480' | '1280x720';

export const RESOLUTIONS: Record<CameraResolutionId, { width: number; height: number; label: string }> = {
  '320x240': { width: 320, height: 240, label: 'Low (fastest)' },
  '640x480': { width: 640, height: 480, label: 'Medium (recommended)' },
  '1280x720': { width: 1280, height: 720, label: 'HD (needs a fast computer)' },
};

export interface SettingsValues {
  sensitivity: number;
  smoothing: number;
  dominantHand: HandSide;
  volume: number;
  showLandmarks: boolean;
  showWebcam: boolean;
  cameraResolution: CameraResolutionId;
  difficulty: Difficulty;
  calibration: Point2;
}

interface SettingsState extends SettingsValues {
  set: (patch: Partial<SettingsValues>) => void;
  reset: () => void;
}

export const DEFAULT_SETTINGS: SettingsValues = {
  sensitivity: 1,
  smoothing: 0.5,
  dominantHand: 'Right',
  volume: 0.7,
  showLandmarks: true,
  showWebcam: true,
  cameraResolution: '640x480',
  difficulty: 'normal',
  calibration: { x: 0.5, y: 0.5 },
};

export const useSettings = create<SettingsState>()(
  persist(
    (set) => ({
      ...DEFAULT_SETTINGS,
      set: (patch) => set(patch),
      reset: () => set(DEFAULT_SETTINGS),
    }),
    { name: 'zd.settings.v1' },
  ),
);
