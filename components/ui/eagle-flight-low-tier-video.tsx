'use client';

import * as React from 'react';
import {
  playEagleLandingCry,
  playEagleTakeoffCry,
  playEagleWingWhoosh,
} from '@/lib/services/eagle-audio';

export interface EagleFlightLowTierVideoProps {
  getLogoRect: () => DOMRect | null;
  onFlightStarted?: () => void;
  onLandingFadeInLogo?: () => void;
  onFlightComplete: () => void;
  onFallback: () => void;
}

// Perch coordinates inside the 640x360 pre-rendered video frame (84, 76)
const PERCH_NORM_X = 84 / 640;
const PERCH_NORM_Y = 76 / 360;

let checkedVideoAvailability = false;
let hasStaticEagleVideoOnDisk = false;

function probeStaticVideoOnce(): void {
  if (checkedVideoAvailability || typeof window === 'undefined') return;
  checkedVideoAvailability = true;
  fetch('/videos/eagle-flight.webm', { method: 'HEAD' })
    .then((res) => {
      if (res.ok && res.headers.get('content-type')?.includes('video')) {
        hasStaticEagleVideoOnDisk = true;
      }
    })
    .catch(() => {});
}

/**
 * Draws a single 480p 30fps frame of the articulated Golden/Bald Eagle flight onto a 2D Canvas
 * with zero WebGL overhead and zero latency for LOW-tier devices.
 */
function drawLowTierEagleFrame(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  t: number
): void {
  ctx.clearRect(0, 0, width, height);

  const perchX = width * PERCH_NORM_X;
  const perchY = height * PERCH_NORM_Y;
  const loopT = Math.sin(t * Math.PI);

  const cx =
    perchX +
    Math.sin(t * Math.PI) * (width * 0.61) +
    Math.sin(t * Math.PI * 2) * (width * 0.13);
  const cy =
    perchY +
    Math.sin(t * Math.PI) * (height * 0.4) -
    Math.sin(t * Math.PI * 2) * (height * 0.16);

  const scale = (width / 640) * (0.64 + loopT * 0.76);

  let wingCycle = 0;
  if (t < 0.25) {
    wingCycle = Math.sin(t * Math.PI * 22);
  } else if (t < 0.76) {
    const slowFlap = Math.exp(-Math.pow((t - 0.5) / 0.08, 2));
    wingCycle = 0.22 + slowFlap * Math.sin((t - 0.42) * Math.PI * 16) * 0.75;
  } else {
    wingCycle = Math.sin(t * Math.PI * 18) * 0.88;
  }

  const bankAngle = Math.cos(t * Math.PI * 2) * 0.34 * loopT;
  const span = 65 * scale;
  const wingLift = -wingCycle * 29 * scale;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Fanned snowy white tail feathers (7 individual rectrices)
  for (let f = -3; f <= 3; f++) {
    const fanSpread = f * (t > 0.75 ? 4.2 : 2.8) * scale;
    ctx.strokeStyle = f % 2 === 0 ? '#F4F0E6' : '#E6DFD1';
    ctx.lineWidth = Math.max(1.5, 4.2 * scale);
    ctx.beginPath();
    ctx.moveTo(cx - Math.cos(bankAngle) * 14 * scale, cy + 10 * scale);
    ctx.lineTo(
      cx - Math.cos(bankAngle) * 34 * scale + fanSpread,
      cy + 27 * scale + Math.abs(f) * 1.2 * scale
    );
    ctx.stroke();
  }

  // Left & Right articulated wings (humerus -> ulna -> 7 slotted primary feathers)
  for (const sign of [-1, 1] as const) {
    const elbowX = cx + sign * span * 0.46;
    const elbowY = cy + wingLift * 0.48 + sign * bankAngle * 14 * scale;
    const wristX = cx + sign * span * 0.86;
    const wristY = cy + wingLift * 0.92 + sign * bankAngle * 24 * scale;

    // Trailing secondary feathers fan
    ctx.strokeStyle = '#261B12';
    ctx.lineWidth = Math.max(1.4, 4.4 * scale);
    for (let s = 0; s < 5; s++) {
      const sf = (s + 0.5) / 5;
      const sx = cx + (wristX - cx) * sf * 0.88;
      const sy = cy + (wristY - cy) * sf * 0.88;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx - sign * 3 * scale, sy + 16 * scale);
      ctx.stroke();
    }

    // Inner wing mantle (golden-umber)
    ctx.strokeStyle = '#4A321F';
    ctx.lineWidth = Math.max(2, 14 * scale);
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(elbowX, elbowY);
    ctx.stroke();

    // Mid wing coverts (warm bronze accent)
    ctx.strokeStyle = '#6B482B';
    ctx.lineWidth = Math.max(1.5, 10 * scale);
    ctx.beginPath();
    ctx.moveTo(elbowX, elbowY);
    ctx.lineTo(wristX, wristY);
    ctx.stroke();

    // 7 Slotted primary flight feathers at wingtip
    ctx.strokeStyle = '#1E150F';
    ctx.lineWidth = Math.max(1, 3.4 * scale);
    for (let p = 0; p < 7; p++) {
      const pf = p / 6;
      const tipX = wristX + sign * (22 - pf * 10) * scale;
      const tipY =
        wristY + (wingLift * 0.36 - (1 - pf) * 9 * scale) + pf * 12 * scale;
      ctx.beginPath();
      ctx.moveTo(wristX, wristY);
      ctx.lineTo(tipX, tipY);
      ctx.stroke();
    }
  }

  // Muscular torso (dark golden-umber chest)
  ctx.strokeStyle = '#422D1B';
  ctx.lineWidth = Math.max(3, 17 * scale);
  ctx.beginPath();
  ctx.moveTo(cx, cy - 8 * scale);
  ctx.lineTo(cx, cy + 14 * scale);
  ctx.stroke();

  // Snowy white head + fierce golden eye + articulated calling beak
  const headX = cx + Math.sin(bankAngle) * 6 * scale;
  const headY = cy - 16 * scale;
  ctx.fillStyle = '#F7F3EB';
  ctx.beginPath();
  ctx.arc(headX, headY, Math.max(2, 7.8 * scale), 0, Math.PI * 2);
  ctx.fill();

  // Upper hooked golden beak
  ctx.strokeStyle = '#F2B628';
  ctx.lineWidth = Math.max(1.4, 3.8 * scale);
  ctx.beginPath();
  ctx.moveTo(headX, headY - 1 * scale);
  ctx.lineTo(headX + 9 * scale, headY + 1.5 * scale);
  ctx.stroke();

  // Lower jaw opens during take-off & landing cries
  const isCalling = t < 0.24 || (t > 0.75 && t < 0.9);
  ctx.lineWidth = Math.max(1.1, 2.6 * scale);
  ctx.beginPath();
  ctx.moveTo(headX, headY + 1 * scale);
  ctx.lineTo(
    headX + 7.5 * scale,
    headY + (isCalling ? 5.2 : 2.4) * scale
  );
  ctx.stroke();

  // Amber-gold raptor eye glint
  ctx.fillStyle = '#F59E0B';
  ctx.beginPath();
  ctx.arc(
    headX + 2.5 * scale,
    headY - 1.5 * scale,
    Math.max(1, 1.8 * scale),
    0,
    Math.PI * 2
  );
  ctx.fill();

  // Golden talons extended forward on landing flare (t > 0.76)
  if (t > 0.76) {
    const flareAmt = (t - 0.76) / 0.24;
    ctx.strokeStyle = '#ECAF28';
    ctx.lineWidth = Math.max(1.2, 3.2 * scale);
    for (const sign of [-1, 1] as const) {
      ctx.beginPath();
      ctx.moveTo(cx + sign * 5 * scale, cy + 12 * scale);
      ctx.lineTo(
        cx + sign * 8.5 * scale,
        cy + (12 + flareAmt * 15) * scale
      );
      ctx.stroke();
    }
  }

  ctx.restore();
}

export function EagleFlightLowTierVideo({
  getLogoRect,
  onFlightStarted,
  onLandingFadeInLogo,
  onFlightComplete,
  onFallback,
}: EagleFlightLowTierVideoProps) {
  const videoRef = React.useRef<HTMLVideoElement | null>(null);
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const [useCanvasStream, setUseCanvasStream] = React.useState(
    () => !hasStaticEagleVideoOnDisk
  );

  React.useEffect(() => {
    probeStaticVideoOnce();
  }, []);

  const updatePlacement = React.useCallback(() => {
    if (typeof window === 'undefined') return;
    const rect = getLogoRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    const targetW = Math.min(Math.max(460, vw * 0.86), 920);
    const targetH = targetW * (360 / 640);

    const logoCx = rect ? rect.left + rect.width * 0.5 : 56;
    const logoCy = rect ? rect.top + rect.height * 0.5 : 44;

    const left = `${Math.round(logoCx - targetW * PERCH_NORM_X)}px`;
    const top = `${Math.round(logoCy - targetH * PERCH_NORM_Y)}px`;
    const width = `${Math.round(targetW)}px`;
    const height = `${Math.round(targetH)}px`;
    const maxWidth = `${Math.max(vw * 1.15, 640)}px`;
    const maxHeight = `${Math.max(vh * 1.15, 360)}px`;

    for (const el of [videoRef.current, canvasRef.current]) {
      if (el) {
        el.style.left = left;
        el.style.top = top;
        el.style.width = width;
        el.style.height = height;
        el.style.maxWidth = maxWidth;
        el.style.maxHeight = maxHeight;
      }
    }
  }, [getLogoRect]);

  React.useEffect(() => {
    updatePlacement();
    window.addEventListener('resize', updatePlacement);
    window.addEventListener('orientationchange', updatePlacement);
    return () => {
      window.removeEventListener('resize', updatePlacement);
      window.removeEventListener('orientationchange', updatePlacement);
    };
  }, [updatePlacement, useCanvasStream]);

  // 1. Primary path when /videos/eagle-flight.webm is present on disk
  React.useEffect(() => {
    if (useCanvasStream) return;
    const videoEl = videoRef.current;
    if (!videoEl) return;

    let completed = false;
    let started = false;
    let fadeInTriggered = false;
    const soundTimers: number[] = [];

    const failTimeout = window.setTimeout(() => {
      if (!started && !completed) {
        completed = true;
        setUseCanvasStream(true);
      }
    }, 350);

    const handlePlaying = () => {
      if (started || completed) return;
      started = true;
      window.clearTimeout(failTimeout);
      onFlightStarted?.();
      playEagleTakeoffCry(-0.35);
      soundTimers.push(
        window.setTimeout(() => playEagleWingWhoosh(0.98, 1.05, -0.3), 50),
        window.setTimeout(() => playEagleWingWhoosh(0.88, 1.02, -0.05), 320),
        window.setTimeout(() => playEagleWingWhoosh(0.78, 0.98, 0.25), 610),
        window.setTimeout(() => playEagleLandingCry(-0.25), 3050),
        window.setTimeout(() => playEagleWingWhoosh(0.75, 1.05, -0.25), 3150)
      );
    };

    const handleTimeUpdate = () => {
      if (completed || !videoEl.duration) return;
      if (
        !fadeInTriggered &&
        videoEl.currentTime >= Math.max(0.2, videoEl.duration - 0.22)
      ) {
        fadeInTriggered = true;
        onLandingFadeInLogo?.();
      }
    };

    const handleEnded = () => {
      if (completed) return;
      completed = true;
      window.clearTimeout(failTimeout);
      if (!fadeInTriggered) {
        onLandingFadeInLogo?.();
      }
      onFlightComplete();
    };

    const handleSwitchToCanvas = () => {
      if (completed || started) return;
      completed = true;
      window.clearTimeout(failTimeout);
      setUseCanvasStream(true);
    };

    videoEl.addEventListener('playing', handlePlaying);
    videoEl.addEventListener('timeupdate', handleTimeUpdate);
    videoEl.addEventListener('ended', handleEnded);
    videoEl.addEventListener('error', handleSwitchToCanvas);

    const sources = videoEl.querySelectorAll('source');
    const lastSource = sources[sources.length - 1];
    if (lastSource) {
      lastSource.addEventListener('error', handleSwitchToCanvas);
    }

    void videoEl.play().catch(() => {
      handleSwitchToCanvas();
    });

    return () => {
      completed = true;
      window.clearTimeout(failTimeout);
      soundTimers.forEach((id) => window.clearTimeout(id));
      videoEl.removeEventListener('playing', handlePlaying);
      videoEl.removeEventListener('timeupdate', handleTimeUpdate);
      videoEl.removeEventListener('ended', handleEnded);
      videoEl.removeEventListener('error', handleSwitchToCanvas);
      if (lastSource) {
        lastSource.removeEventListener('error', handleSwitchToCanvas);
      }
      try {
        videoEl.pause();
      } catch {
        // Ignore
      }
    };
  }, [
    onFlightComplete,
    onFlightStarted,
    onLandingFadeInLogo,
    useCanvasStream,
  ]);

  // 2. Zero-latency 30fps 2D Canvas playback when static video files aren't on disk yet
  React.useEffect(() => {
    if (!useCanvasStream) return;
    const canvas = canvasRef.current;
    if (!canvas) {
      onFallback();
      return;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      onFallback();
      return;
    }

    updatePlacement();
    onFlightStarted?.();
    playEagleTakeoffCry(-0.35);

    const soundTimers: number[] = [
      window.setTimeout(() => playEagleWingWhoosh(0.98, 1.05, -0.3), 50),
      window.setTimeout(() => playEagleWingWhoosh(0.88, 1.02, -0.05), 320),
      window.setTimeout(() => playEagleWingWhoosh(0.78, 0.98, 0.25), 610),
      window.setTimeout(() => playEagleLandingCry(-0.25), 3050),
      window.setTimeout(() => playEagleWingWhoosh(0.75, 1.05, -0.25), 3150),
    ];

    const durationMs = 4000;
    const frameIntervalMs = 1000 / 30;
    const startTime = performance.now();
    let lastDrawTime = -999;
    let fadeInTriggered = false;
    let rafId = 0;

    const step = (now: number) => {
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / durationMs);

      if (now - lastDrawTime >= frameIntervalMs || t >= 1) {
        lastDrawTime = now;
        drawLowTierEagleFrame(ctx, canvas.width, canvas.height, t);
      }

      if (t >= 0.94 && !fadeInTriggered) {
        fadeInTriggered = true;
        onLandingFadeInLogo?.();
      }

      if (t >= 1) {
        onFlightComplete();
        return;
      }
      rafId = window.requestAnimationFrame(step);
    };

    // Draw frame 0 synchronously for zero visual delay
    drawLowTierEagleFrame(ctx, canvas.width, canvas.height, 0);
    rafId = window.requestAnimationFrame(step);

    return () => {
      window.cancelAnimationFrame(rafId);
      soundTimers.forEach((id) => window.clearTimeout(id));
    };
  }, [
    onFallback,
    onFlightComplete,
    onFlightStarted,
    onLandingFadeInLogo,
    updatePlacement,
    useCanvasStream,
  ]);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[9999] overflow-hidden"
    >
      {!useCanvasStream ? (
        <video
          ref={videoRef}
          muted
          playsInline
          preload="auto"
          className="pointer-events-none fixed left-0 top-0 object-contain"
        >
          <source
            src="/videos/eagle-flight.webm"
            type="video/webm; codecs=vp9"
          />
          <source src="/videos/eagle-flight.webm" type="video/webm" />
          <source
            src="/videos/eagle-flight-hevc.mp4"
            type='video/mp4; codecs="hvc1"'
          />
          <source src="/videos/eagle-flight-hevc.mp4" type="video/mp4" />
        </video>
      ) : (
        <canvas
          ref={canvasRef}
          width={640}
          height={360}
          className="pointer-events-none fixed left-0 top-0 object-contain"
        />
      )}
    </div>
  );
}
