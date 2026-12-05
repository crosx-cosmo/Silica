/**
 * Silica Messenger — Adaptive Device Tier Detection for Photorealistic Eagle Flight
 * Classifies devices into 'high' | 'mid' | 'low' during browser idle time (never blocking first paint)
 * and caches the result in localStorage. Automatically downgrades tier if 3D flight drops < 30 FPS.
 */

export type EagleDeviceTier = 'high' | 'mid' | 'low';

export interface EagleTierDiagnostics {
  tier: EagleDeviceTier;
  hasWebGL2: boolean;
  isSoftwareRenderer: boolean;
  rendererName: string;
  deviceMemoryGb: number | null;
  hardwareConcurrency: number;
  effectiveType: string;
  saveData: boolean;
  measuredFps: number;
  downgradedReason?: string;
}

const TIER_STORAGE_KEY = 'silica_eagle_device_tier_v1';
const TIER_DIAG_STORAGE_KEY = 'silica_eagle_device_tier_diag_v1';

let cachedDiagnostics: EagleTierDiagnostics | null = null;
let detectionPromise: Promise<EagleTierDiagnostics> | null = null;

interface NetworkInformationLike {
  effectiveType?: string;
  saveData?: boolean;
}

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function probeWebGL2(): {
  hasWebGL2: boolean;
  isSoftwareRenderer: boolean;
  rendererName: string;
} {
  if (typeof document === 'undefined') {
    return { hasWebGL2: false, isSoftwareRenderer: true, rendererName: 'SSR' };
  }
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2', {
      powerPreference: 'high-performance',
    });
    if (!gl) {
      return { hasWebGL2: false, isSoftwareRenderer: true, rendererName: 'No WebGL2' };
    }
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const rendererName = String(gl.getParameter(param) || 'WebGL2 GPU');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    const isSoftwareRenderer =
      /SwiftShader|llvmpipe|softpipe|Software|Basic Render|Microsoft Basic/i.test(
        rendererName
      );
    return {
      hasWebGL2: true,
      isSoftwareRenderer,
      rendererName,
    };
  } catch {
    return { hasWebGL2: false, isSoftwareRenderer: true, rendererName: 'WebGL Probe Error' };
  }
}

/**
 * Runs an invisible ~900ms requestAnimationFrame frame-rate benchmark during idle time.
 */
function measureFrameRate(durationMs = 900): Promise<number> {
  if (typeof window === 'undefined' || typeof window.requestAnimationFrame !== 'function') {
    return Promise.resolve(30);
  }
  if (document.visibilityState === 'hidden') {
    return Promise.resolve(60);
  }
  return new Promise((resolve) => {
    let frames = 0;
    let startTime = 0;
    let rafId = 0;

    const step = (now: number) => {
      if (startTime === 0) {
        startTime = now;
      } else {
        frames++;
      }
      const elapsed = now - startTime;
      if (elapsed >= durationMs) {
        const fps = Math.round((frames * 1000) / Math.max(1, elapsed));
        resolve(fps);
        return;
      }
      rafId = window.requestAnimationFrame(step);
    };

    rafId = window.requestAnimationFrame(step);
    window.setTimeout(() => {
      window.cancelAnimationFrame(rafId);
      if (startTime > 0 && frames > 0) {
        const elapsed = performance.now() - startTime;
        resolve(Math.round((frames * 1000) / Math.max(1, elapsed)));
      } else {
        resolve(45);
      }
    }, durationMs + 250);
  });
}

export function getCachedEagleTierDiagnostics(): EagleTierDiagnostics | null {
  if (cachedDiagnostics) return cachedDiagnostics;
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(TIER_DIAG_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as EagleTierDiagnostics;
      if (parsed && (parsed.tier === 'high' || parsed.tier === 'mid' || parsed.tier === 'low')) {
        const normalizedTier: EagleDeviceTier = parsed.tier === 'low' ? 'mid' : parsed.tier;
        const normalized: EagleTierDiagnostics = { ...parsed, tier: normalizedTier };
        cachedDiagnostics = normalized;
        return normalized;
      }
    }
  } catch {
    // Ignore storage read errors
  }
  return null;
}

export function getCachedEagleDeviceTier(): EagleDeviceTier {
  const diag = getCachedEagleTierDiagnostics();
  if (diag) return diag.tier;
  if (typeof window !== 'undefined') {
    try {
      const saved = window.localStorage.getItem(TIER_STORAGE_KEY);
      if (saved === 'high' || saved === 'mid') {
        return saved;
      }
      if (saved === 'low') {
        return 'mid';
      }
    } catch {
      // Ignore
    }
  }
  return 'mid';
}

function saveTierDiagnostics(diag: EagleTierDiagnostics): void {
  cachedDiagnostics = diag;
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(TIER_STORAGE_KEY, diag.tier);
    window.localStorage.setItem(TIER_DIAG_STORAGE_KEY, JSON.stringify(diag));
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Permanently downgrades the device to the mid tier when a 3D flight drops below ~30 FPS
 * or encounters a runtime WebGL error.
 */
export function downgradeEagleDeviceTier(reason = 'Frame rate dropped below 30 FPS'): EagleDeviceTier {
  const nextTier: EagleDeviceTier = 'mid';

  const existing = getCachedEagleTierDiagnostics();
  const updated: EagleTierDiagnostics = existing
    ? { ...existing, tier: nextTier, downgradedReason: reason }
    : {
        tier: nextTier,
        hasWebGL2: true,
        isSoftwareRenderer: false,
        rendererName: 'Auto-Downgraded GPU',
        deviceMemoryGb: null,
        hardwareConcurrency:
          typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 4 : 4,
        effectiveType: '4g',
        saveData: false,
        measuredFps: 30,
        downgradedReason: reason,
      };

  saveTierDiagnostics(updated);
  return nextTier;
}

/**
 * Allows manual tier override from Settings -> About -> Credits / Diagnostics.
 */
export function setEagleDeviceTierOverride(tier: EagleDeviceTier): EagleTierDiagnostics {
  const safeTier: EagleDeviceTier = tier === 'low' ? 'mid' : tier;
  const existing = getCachedEagleTierDiagnostics() || {
    tier: safeTier,
    hasWebGL2: true,
    isSoftwareRenderer: false,
    rendererName: 'Manual Tier Override',
    deviceMemoryGb: 8,
    hardwareConcurrency: 8,
    effectiveType: '4g',
    saveData: false,
    measuredFps: 60,
  };
  const updated: EagleTierDiagnostics = {
    ...existing,
    tier: safeTier,
    downgradedReason: undefined,
  };
  saveTierDiagnostics(updated);
  return updated;
}

/**
 * Runs device tier detection once in idle time and caches the result in localStorage.
 */
export async function detectEagleDeviceTierInIdle(
  onReady?: (diag: EagleTierDiagnostics) => void
): Promise<EagleTierDiagnostics> {
  const existing = getCachedEagleTierDiagnostics();
  if (existing) {
    onReady?.(existing);
    return existing;
  }

  if (detectionPromise) {
    const res = await detectionPromise;
    onReady?.(res);
    return res;
  }

  detectionPromise = new Promise<EagleTierDiagnostics>((resolve) => {
    const runProbe = async () => {
      const nav = typeof navigator !== 'undefined' ? navigator : undefined;
      const deviceMemoryGb =
        nav && 'deviceMemory' in nav && typeof nav.deviceMemory === 'number'
          ? nav.deviceMemory
          : null;
      const hardwareConcurrency = nav?.hardwareConcurrency || 4;
      const conn =
        nav && 'connection' in nav
          ? (nav.connection as NetworkInformationLike | undefined)
          : undefined;
      const effectiveType = (conn?.effectiveType || '4g').toLowerCase();
      const saveData = Boolean(conn?.saveData);

      const { hasWebGL2, isSoftwareRenderer, rendererName } = probeWebGL2();
      const measuredFps = await measureFrameRate(900);

      const isSlowNetwork =
        saveData ||
        effectiveType === 'slow-2g' ||
        effectiveType === '2g' ||
        effectiveType === '3g';

      let tier: EagleDeviceTier = 'mid';

      if (
        hasWebGL2 &&
        !isSoftwareRenderer &&
        (deviceMemoryGb !== null ? deviceMemoryGb >= 6 : hardwareConcurrency >= 6) &&
        hardwareConcurrency >= 4 &&
        !isSlowNetwork &&
        measuredFps >= 50
      ) {
        tier = 'high';
      } else {
        tier = 'mid';
      }

      const diag: EagleTierDiagnostics = {
        tier,
        hasWebGL2,
        isSoftwareRenderer,
        rendererName,
        deviceMemoryGb,
        hardwareConcurrency,
        effectiveType,
        saveData,
        measuredFps,
      };

      saveTierDiagnostics(diag);
      resolve(diag);
    };

    if (typeof window !== 'undefined') {
      if (typeof window.requestIdleCallback === 'function') {
        window.requestIdleCallback(() => void runProbe(), { timeout: 2500 });
      } else {
        globalThis.setTimeout(() => void runProbe(), 1200);
      }
    } else {
      void runProbe();
    }
  });

  const finalDiag = await detectionPromise;
  onReady?.(finalDiag);
  return finalDiag;
}
