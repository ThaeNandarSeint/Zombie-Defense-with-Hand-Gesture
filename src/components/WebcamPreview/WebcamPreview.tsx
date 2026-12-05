import { useEffect, useRef } from 'react';
import { handTracker } from '../../computer-vision/handTracker';
import { HAND_CONNECTIONS } from '../../computer-vision/landmarkUtils';
import { useSettings } from '../../stores/settingsStore';
import type { GestureFrame } from '../../types/gesture';

interface Props {
  className?: string;
  /** Draw the calibrated aiming region. */
  showRegion?: boolean;
}

/**
 * Mirrored webcam view with the 21 hand landmarks drawn on top. Draws directly
 * to a canvas on every tracker frame – no React state involved.
 */
export function WebcamPreview({ className = '', showRegion = false }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const showLandmarks = useSettings((s) => s.showLandmarks);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    const draw = (f: GestureFrame | null) => {
      const v = handTracker.video;
      if (!v.videoWidth) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const cw = canvas.clientWidth;
      const ch = (cw * v.videoHeight) / v.videoWidth;
      if (canvas.width !== Math.round(cw * dpr) || canvas.height !== Math.round(ch * dpr)) {
        canvas.width = Math.round(cw * dpr);
        canvas.height = Math.round(ch * dpr);
        canvas.style.aspectRatio = `${v.videoWidth} / ${v.videoHeight}`;
      }
      const w = cw;
      const h = ch;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.save();
      ctx.translate(w, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(v, 0, 0, w, h);
      ctx.restore();
      ctx.fillStyle = 'rgba(0,0,0,0.15)';
      ctx.fillRect(0, 0, w, h);

      if (showRegion) {
        const m = handTracker.mapper;
        const hx = 0.3 / m.sensitivity;
        const hy = 0.24 / m.sensitivity;
        ctx.setLineDash([6, 6]);
        ctx.strokeStyle = 'rgba(250,204,21,0.8)';
        ctx.lineWidth = 2;
        ctx.strokeRect((m.center.x - hx) * w, (m.center.y - hy) * h, hx * 2 * w, hy * 2 * h);
        ctx.setLineDash([]);
      }

      if (!f || !showLandmarks) return;
      for (const hand of f.hands) {
        const primary = hand === f.primary;
        const color = primary ? '#4ade80' : '#60a5fa';
        const pts = hand.landmarks.map((p) => ({ x: (1 - p.x) * w, y: p.y * h }));
        ctx.strokeStyle = color;
        ctx.lineWidth = 2;
        ctx.beginPath();
        for (const [a, b] of HAND_CONNECTIONS) {
          ctx.moveTo(pts[a].x, pts[a].y);
          ctx.lineTo(pts[b].x, pts[b].y);
        }
        ctx.stroke();
        ctx.fillStyle = '#fff';
        for (let i = 0; i < pts.length; i++) {
          ctx.beginPath();
          ctx.arc(pts[i].x, pts[i].y, i % 4 === 0 && i > 0 ? 3.5 : 2.2, 0, Math.PI * 2);
          ctx.fill();
        }
        if (primary) {
          ctx.strokeStyle = f.triggerHeld ? '#f43f5e' : '#facc15';
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.arc(pts[8].x, pts[8].y, 9, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.font = '700 11px Rubik, sans-serif';
        ctx.fillStyle = color;
        ctx.fillText(`${primary ? 'AIM' : 'AUX'} · ${hand.gesture}`, pts[0].x - 20, pts[0].y + 16);
      }
    };

    draw(handTracker.latest);
    return handTracker.onFrame(draw);
  }, [showLandmarks, showRegion]);

  return <canvas ref={ref} className={`block w-full rounded-xl bg-black ${className}`} style={{ aspectRatio: '4 / 3' }} />;
}
