/**
 * Silica Messenger — Real-Time Sound & Chrome Browser Notification Engine (Desktop & Mobile Mode)
 * Synthesizes harmonic notification chimes via the Web Audio API and dispatches real-time
 * Chrome Browser notifications (using ServiceWorkerRegistration.showNotification for Mobile Chrome
 * and window.Notification fallback for Desktop) for both Incoming Messages and Incoming Audio/Video Calls.
 */

export type NotificationSoundId =
  | 'silica-crystal'
  | 'velvet-pulse'
  | 'aurora-drop'
  | 'cyber-spark'
  | 'zen-bell';

export interface NotificationSoundOption {
  id: NotificationSoundId;
  label: string;
  description: string;
}

export const NOTIFICATION_SOUNDS: NotificationSoundOption[] = [
  {
    id: 'silica-crystal',
    label: 'Silica Crystal',
    description: 'Bright dual-harmonic glass chime (Default)',
  },
  {
    id: 'velvet-pulse',
    label: 'Velvet Pulse',
    description: 'Warm, deep low-frequency soft marimba knock',
  },
  {
    id: 'aurora-drop',
    label: 'Aurora Drop',
    description: 'Airy ascending triad shimmer',
  },
  {
    id: 'cyber-spark',
    label: 'Cyber Spark',
    description: 'Crisp futuristic micro-synth blip',
  },
  {
    id: 'zen-bell',
    label: 'Zen Bell',
    description: 'Calm resonant meditation harmonic',
  },
];

const STORAGE_KEY = 'whisper_notification_prefs_v1';

export interface NotificationPreferences {
  soundEnabled: boolean;
  desktopEnabled: boolean;
  soundId: NotificationSoundId;
}

const DEFAULT_PREFS: NotificationPreferences = {
  soundEnabled: true,
  desktopEnabled: true,
  soundId: 'silica-crystal',
};

let cachedPrefs: NotificationPreferences = DEFAULT_PREFS;
let hasHydratedPrefs = false;
const listeners = new Set<() => void>();

let swRegistrationPromise: Promise<ServiceWorkerRegistration | null> | null = null;
let autoPermissionBound = false;
const notificationSelectCallbacks = new Map<string, (conversationId: string) => void>();

export function ensureNotificationServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return Promise.resolve(null);
  }
  if (!swRegistrationPromise) {
    swRegistrationPromise = navigator.serviceWorker
      .register('/sw.js', { scope: '/' })
      .then((reg) => reg)
      .catch(() => null);

    navigator.serviceWorker.addEventListener('message', (event) => {
      if (event.origin && event.origin !== window.location.origin) {
        return;
      }
      const payload = event.data;
      if (
        payload &&
        payload.type === 'SILICA_NOTIFICATION_CLICK' &&
        typeof payload.conversationId === 'string' &&
        payload.conversationId.length <= 128
      ) {
        const cb = notificationSelectCallbacks.get(payload.conversationId);
        if (cb) {
          cb(payload.conversationId);
        }
      }
    });
  }
  return swRegistrationPromise;
}

/**
 * Automatically binds a one-time user-gesture listener so Chrome Mobile & Desktop
 * grant Notification permission smoothly if permission is still 'default'.
 */
export function initChromeRealtimeNotifications(): void {
  if (typeof window === 'undefined') return;
  void ensureNotificationServiceWorker();

  if (autoPermissionBound) return;
  autoPermissionBound = true;

  const requestOnFirstGesture = () => {
    if ('Notification' in window && window.Notification.permission === 'default') {
      window.Notification.requestPermission()
        .then((perm) => {
          if (perm === 'granted') {
            saveNotificationPreferences({ desktopEnabled: true });
          }
        })
        .catch(() => {});
    }
    window.removeEventListener('pointerdown', requestOnFirstGesture);
    window.removeEventListener('keydown', requestOnFirstGesture);
  };

  if ('Notification' in window && window.Notification.permission === 'default') {
    window.addEventListener('pointerdown', requestOnFirstGesture, { passive: true, once: true });
    window.addEventListener('keydown', requestOnFirstGesture, { passive: true, once: true });
  }
}

function hydratePrefs(): NotificationPreferences {
  if (typeof window === 'undefined') return DEFAULT_PREFS;
  if (hasHydratedPrefs) return cachedPrefs;
  hasHydratedPrefs = true;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      cachedPrefs = DEFAULT_PREFS;
      return cachedPrefs;
    }
    const parsed = JSON.parse(raw) as Partial<NotificationPreferences>;
    const validSoundId = NOTIFICATION_SOUNDS.some((s) => s.id === parsed.soundId)
      ? (parsed.soundId as NotificationSoundId)
      : DEFAULT_PREFS.soundId;
    cachedPrefs = {
      soundEnabled:
        typeof parsed.soundEnabled === 'boolean' ? parsed.soundEnabled : DEFAULT_PREFS.soundEnabled,
      desktopEnabled:
        typeof parsed.desktopEnabled === 'boolean'
          ? parsed.desktopEnabled
          : DEFAULT_PREFS.desktopEnabled,
      soundId: validSoundId,
    };
    return cachedPrefs;
  } catch {
    cachedPrefs = DEFAULT_PREFS;
    return cachedPrefs;
  }
}

export function getNotificationPreferences(): NotificationPreferences {
  return hydratePrefs();
}

export function getNotificationPreferencesSnapshot(): NotificationPreferences {
  return hydratePrefs();
}

export function getServerNotificationPreferencesSnapshot(): NotificationPreferences {
  return DEFAULT_PREFS;
}

export function subscribeNotificationPreferences(callback: () => void): () => void {
  listeners.add(callback);
  return () => {
    listeners.delete(callback);
  };
}

export function saveNotificationPreferences(
  patch: Partial<NotificationPreferences>
): NotificationPreferences {
  const current = hydratePrefs();
  const next: NotificationPreferences = {
    ...current,
    ...patch,
  };
  cachedPrefs = next;
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  }
  listeners.forEach((fn) => fn());
  return next;
}

let sharedAudioContext: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioContext || sharedAudioContext.state === 'closed') {
    sharedAudioContext = new AudioCtx();
  }
  return sharedAudioContext;
}

export function playIncomingMessageChime(overrideSoundId?: NotificationSoundId): void {
  const prefs = hydratePrefs();
  if (!overrideSoundId && !prefs.soundEnabled) return;

  const soundToPlay = overrideSoundId || prefs.soundId || 'silica-crystal';

  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    if (ctx.state === 'suspended') {
      void ctx.resume();
    }

    const now = ctx.currentTime;

    if (soundToPlay === 'velvet-pulse') {
      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const gain1 = ctx.createGain();
      const gain2 = ctx.createGain();

      osc1.type = 'sine';
      osc1.frequency.setValueAtTime(329.63, now); // E4
      gain1.gain.setValueAtTime(0.0001, now);
      gain1.gain.exponentialRampToValueAtTime(0.11, now + 0.012);
      gain1.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);

      osc2.type = 'triangle';
      osc2.frequency.setValueAtTime(440.0, now + 0.07); // A4
      gain2.gain.setValueAtTime(0.0001, now + 0.07);
      gain2.gain.exponentialRampToValueAtTime(0.09, now + 0.088);
      gain2.gain.exponentialRampToValueAtTime(0.0001, now + 0.36);

      osc1.connect(gain1);
      gain1.connect(ctx.destination);
      osc2.connect(gain2);
      gain2.connect(ctx.destination);

      osc1.start(now);
      osc1.stop(now + 0.25);
      osc2.start(now + 0.07);
      osc2.stop(now + 0.37);
      return;
    }

    if (soundToPlay === 'aurora-drop') {
      const notes = [523.25, 659.25, 783.99]; // C5 -> E5 -> G5
      notes.forEach((freq, idx) => {
        const start = now + idx * 0.055;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(0.075, start + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.32);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + 0.34);
      });
      return;
    }

    if (soundToPlay === 'cyber-spark') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(740, now);
      osc.frequency.exponentialRampToValueAtTime(1480, now + 0.09);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.08, now + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.2);
      return;
    }

    if (soundToPlay === 'zen-bell') {
      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const gain = ctx.createGain();
      osc1.type = 'sine';
      osc2.type = 'sine';
      osc1.frequency.setValueAtTime(528, now);
      osc2.frequency.setValueAtTime(1056, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.085, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.65);
      osc1.connect(gain);
      osc2.connect(gain);
      gain.connect(ctx.destination);
      osc1.start(now);
      osc2.start(now);
      osc1.stop(now + 0.67);
      osc2.stop(now + 0.67);
      return;
    }

    // Default: 'silica-crystal' (D5 -> A5)
    const osc1 = ctx.createOscillator();
    const gain1 = ctx.createGain();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(587.33, now);
    gain1.gain.setValueAtTime(0.0001, now);
    gain1.gain.exponentialRampToValueAtTime(0.09, now + 0.018);
    gain1.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
    osc1.connect(gain1);
    gain1.connect(ctx.destination);
    osc1.start(now);
    osc1.stop(now + 0.29);

    const osc2 = ctx.createOscillator();
    const gain2 = ctx.createGain();
    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(880, now + 0.065);
    gain2.gain.setValueAtTime(0.0001, now + 0.065);
    gain2.gain.exponentialRampToValueAtTime(0.075, now + 0.085);
    gain2.gain.exponentialRampToValueAtTime(0.0001, now + 0.44);
    osc2.connect(gain2);
    gain2.connect(ctx.destination);
    osc2.start(now + 0.065);
    osc2.stop(now + 0.45);
  } catch {
    // Ignore audio play restriction if user hasn't interacted with the page yet
  }
}

export async function requestDesktopNotificationPermission(): Promise<
  NotificationPermission | 'unsupported'
> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  void ensureNotificationServiceWorker();
  if (window.Notification.permission === 'granted') {
    return 'granted';
  }
  try {
    const result = await window.Notification.requestPermission();
    return result;
  } catch {
    return window.Notification.permission;
  }
}

async function dispatchChromeBrowserNotification(params: {
  title: string;
  body: string;
  tag: string;
  conversationId: string;
  callId?: string;
  requireInteraction?: boolean;
  vibrate?: number[];
  onSelect?: (conversationId: string) => void;
}): Promise<void> {
  if (typeof window === 'undefined' || !('Notification' in window)) return;

  if (params.onSelect && params.conversationId) {
    notificationSelectCallbacks.set(params.conversationId, params.onSelect);
  }

  if (window.Notification.permission !== 'granted') {
    return;
  }

  const iconUrl = '/assets/silica-logo.png?v=r2-logo-transparent';

  // 1. First try ServiceWorkerRegistration.showNotification (Required for Chrome on Android / Mobile Mode!)
  try {
    const reg =
      (await ensureNotificationServiceWorker()) ||
      (await navigator.serviceWorker?.getRegistration?.());
    if (reg && typeof reg.showNotification === 'function') {
      await reg.showNotification(params.title, {
        body: params.body,
        icon: iconUrl,
        badge: iconUrl,
        tag: params.tag,
        requireInteraction: Boolean(params.requireInteraction),
        silent: false,
        data: {
          conversationId: params.conversationId,
          callId: params.callId || null,
        },
        ...(params.vibrate ? { vibrate: params.vibrate } : {}),
      } as NotificationOptions);
      return;
    }
  } catch {
    // Fall back to standard Desktop window.Notification constructor
  }

  // 2. Fallback to Desktop window.Notification constructor
  try {
    const notif = new window.Notification(params.title, {
      body: params.body,
      icon: iconUrl,
      badge: iconUrl,
      tag: params.tag,
      requireInteraction: Boolean(params.requireInteraction),
      silent: false,
    });

    notif.onclick = () => {
      window.focus();
      notif.close();
      params.onSelect?.(params.conversationId);
    };
  } catch {
    // Ignore on mobile browsers where Notification constructor requires SW
  }
}

/**
 * Fires a real-time Chrome Browser notification (Mobile & Desktop) + chime for an incoming message.
 */
export function notifyIncomingMessage(params: {
  title: string;
  body: string;
  conversationId: string;
  isMuted?: boolean;
  isActiveAndVisible?: boolean;
  onSelect?: (conversationId: string) => void;
}): void {
  if (params.isMuted) return;

  const prefs = hydratePrefs();

  if (prefs.soundEnabled) {
    playIncomingMessageChime();
  }

  if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
    try {
      navigator.vibrate([120, 60, 120]);
    } catch {
      // Ignore if vibration blocked
    }
  }

  // Always dispatch real-time Chrome Browser notification when desktopEnabled is true
  // (works in both Desktop and Mobile Chrome mode)
  if (prefs.desktopEnabled) {
    void dispatchChromeBrowserNotification({
      title: params.title,
      body: params.body.slice(0, 160),
      tag: `silica-msg-${params.conversationId}-${Date.now()}`,
      conversationId: params.conversationId,
      vibrate: [180, 80, 180],
      onSelect: params.onSelect,
    });
  }
}

/**
 * Fires an instant real-time Chrome Browser notification (Mobile & Desktop) for an incoming Audio or Video Call.
 */
export function notifyIncomingCall(params: {
  callerName: string;
  mode: 'audio' | 'video';
  conversationId: string;
  callId: string;
  onSelect?: (conversationId: string) => void;
}): void {
  const prefs = hydratePrefs();
  if (!prefs.desktopEnabled) return;

  const callTypeLabel = params.mode === 'video' ? 'Incoming Video Call' : 'Incoming Voice Call';

  if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
    try {
      navigator.vibrate([300, 140, 300, 140, 300]);
    } catch {
      // Ignore
    }
  }

  void dispatchChromeBrowserNotification({
    title: `${params.callerName} • ${callTypeLabel}`,
    body: `Tap to answer ${params.callerName}'s encrypted ${params.mode} call on Silica`,
    tag: `silica-call-${params.callId}`,
    conversationId: params.conversationId,
    callId: params.callId,
    requireInteraction: true,
    vibrate: [300, 140, 300, 140, 300],
    onSelect: params.onSelect,
  });
}
