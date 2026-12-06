import { useCallback, useEffect, useState } from 'react';
import { handTracker, type TrackerState } from '../computer-vision/handTracker';
import { useGameStore } from '../stores/gameStore';
import { RESOLUTIONS, useSettings } from '../stores/settingsStore';
import type { GestureFrame } from '../types/gesture';

/** Tracker lifecycle state + an init function. */
export function useHandTracking(): { state: TrackerState; start: () => Promise<boolean> } {
  const [state, setState] = useState<TrackerState>(handTracker.state);
  useEffect(() => handTracker.onState(setState), []);

  const start = useCallback(async () => {
    const res = RESOLUTIONS[useSettings.getState().cameraResolution];
    try {
      await handTracker.init(res);
      return true;
    } catch {
      return false;
    }
  }, []);

  return { state, start };
}

/** Keeps the tracker configured from persisted settings. Mount once at the app root. */
export function useTrackerSettingsSync(): void {
  useEffect(() => {
    const apply = () => {
      const s = useSettings.getState();
      handTracker.configure({
        smoothing: s.smoothing,
        dominantHand: s.dominantHand,
        sensitivity: s.sensitivity,
        calibration: s.calibration,
      });
    };
    apply();
    let prevRes = useSettings.getState().cameraResolution;
    const offSettings = useSettings.subscribe((s) => {
      apply();
      if (s.cameraResolution !== prevRes) {
        prevRes = s.cameraResolution;
        void handTracker.changeResolution(RESOLUTIONS[s.cameraResolution]);
      }
    });
    // Solo / co-op decides how hands are split between players.
    handTracker.setPlayers(useGameStore.getState().players);
    const offGame = useGameStore.subscribe((s) => handTracker.setPlayers(s.players));
    return () => {
      offSettings();
      offGame();
    };
  }, []);
}

/**
 * Subscribe to tracker frames but only re-render when the selected value
 * changes (frames arrive at camera rate – we never push them all into React).
 */
export function useTrackerValue<T>(select: (f: GestureFrame | null) => T, player = 0): T {
  const [value, setValue] = useState<T>(() => select(handTracker.latestFrames[player] ?? null));
  useEffect(
    () =>
      handTracker.onFrames((frames) => {
        const next = select(frames[player] ?? null);
        setValue((prev) => (Object.is(prev, next) ? prev : next));
      }),
    [player],
  );
  return value;
}
