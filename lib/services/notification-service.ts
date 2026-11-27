export type NotificationSoundId =
  | 'whisper-bell'
  | 'crystal-drop'
  | 'warm-marimba'
  | 'gentle-pulse'
  | 'velvet-chord'
  | 'mint-pop';

export interface NotificationSoundOption {
  id: NotificationSoundId;
  label: string;
  description: string;
}

export const NOTIFICATION_SOUNDS: NotificationSoundOption[] = [
  { id: 'whisper-bell', label: 'Silica Bell', description: 'Warm airy two-note chime' },
  { id: 'crystal-drop', label: 'Crystal Drop', description: 'Soft glassy water droplet' },
  { id: 'warm-marimba', label: 'Warm Marimba', description: 'Gentle wooden three-note triad' },
  { id: 'gentle-pulse', label: 'Gentle Pulse', description: 'Muted velvet low-tone pulse' },
  { id: 'velvet-chord', label: 'Velvet Chord', description: 'Dreamy pastel shimmer chord' },
  { id: 'mint-pop', label: 'Mint Pop', description: 'Crisp modern silica pop' },
];

const VALID_SOUND_IDS = new Set<string>(NOTIFICATION_SOUNDS.map((s) => s.id));

export interface NotificationPreferences {
  soundEnabled: boolean;
  soundId: NotificationSoundId;
  desktopEnabled: boolean;
}

const STORAGE_KEY = 'whisper_notification_prefs_v1';
const DEFAULT_PREFS: NotificationPreferences = {
  soundEnabled: true,
  soundId: 'whisper-bell',
  desktopEnabled: false,
};

let cachedRaw: string | null = null;
let cachedSnapshot: NotificationPreferences = DEFAULT_PREFS;
const listeners = new Set<() => void>();

function emitChange(): void {
  listeners.forEach((listener) => listener());
}

export function getServerNotificationPreferencesSnapshot(): NotificationPreferences {
  return DEFAULT_PREFS;
}

export function getNotificationPreferencesSnapshot(): NotificationPreferences {
  if (typeof window === 'undefined') return DEFAULT_PREFS;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === cachedRaw) return cachedSnapshot;
    cachedRaw = raw;
    if (!raw) {
      cachedSnapshot = DEFAULT_PREFS;
      return cachedSnapshot;
    }
    const parsed = JSON.parse(raw) as Partial<NotificationPreferences>;
    cachedSnapshot = {
      soundEnabled:
        typeof parsed.soundEnabled === 'boolean' ? parsed.soundEnabled : DEFAULT_PREFS.soundEnabled,
      soundId:
        typeof parsed.soundId === 'string' && VALID_SOUND_IDS.has(parsed.soundId)
          ? (parsed.soundId as NotificationSoundId)
          : DEFAULT_PREFS.soundId,
      desktopEnabled:
        typeof parsed.desktopEnabled === 'boolean'
          ? parsed.desktopEnabled
          : DEFAULT_PREFS.desktopEnabled,
    };
    return cachedSnapshot;
  } catch {
    return DEFAULT_PREFS;
  }
}

export function subscribeNotificationPreferences(listener: () => void): () => void {
  listeners.add(listener);
  if (typeof window !== 'undefined') {
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) emitChange();
    };
    window.addEventListener('storage', onStorage);
    return () => {
      listeners.delete(listener);
      window.removeEventListener('storage', onStorage);
    };
  }
  return () => listeners.delete(listener);
}

export function saveNotificationPreferences(
  partial: Partial<NotificationPreferences>
): NotificationPreferences {
  const current = getNotificationPreferencesSnapshot();
  const next: NotificationPreferences = {
    soundEnabled:
      typeof partial.soundEnabled === 'boolean' ? partial.soundEnabled : current.soundEnabled,
    soundId:
      partial.soundId && VALID_SOUND_IDS.has(partial.soundId) ? partial.soundId : current.soundId,
    desktopEnabled:
      typeof partial.desktopEnabled === 'boolean' ? partial.desktopEnabled : current.desktopEnabled,
  };

  if (typeof window !== 'undefined') {
    try {
      const serialized = JSON.stringify(next);
      window.localStorage.setItem(STORAGE_KEY, serialized);
      cachedRaw = serialized;
    } catch {
      // Ignore storage errors
    }
  }
  cachedSnapshot = next;
  emitChange();
  return next;
}

export function getDesktopNotificationPermission(): NotificationPermission | 'unsupported' {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  return window.Notification.permission;
}

export async function requestDesktopNotificationPermission(): Promise<
  NotificationPermission | 'unsupported'
> {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  if (window.Notification.permission !== 'default') return window.Notification.permission;
  try {
    return await window.Notification.requestPermission();
  } catch {
    return 'denied';
  }
}

interface ToneSpec {
  type: OscillatorType;
  frequency: number;
  endFrequency?: number;
  startOffset: number;
  duration: number;
  peakGain: number;
  lowpassHz?: number;
}

const CHIME_SEQUENCES: Record<NotificationSoundId, ToneSpec[]> = {
  'crystal-drop': [
    { type: 'sine', frequency: 1046.5, endFrequency: 1174.66, startOffset: 0, duration: 0.16, peakGain: 0.08 },
    { type: 'sine', frequency: 1567.98, startOffset: 0.09, duration: 0.32, peakGain: 0.065 },
  ],
  'warm-marimba': [
    { type: 'triangle', frequency: 587.33, startOffset: 0, duration: 0.14, peakGain: 0.085, lowpassHz: 1800 },
    { type: 'triangle', frequency: 739.99, startOffset: 0.075, duration: 0.16, peakGain: 0.08, lowpassHz: 1800 },
    { type: 'sine', frequency: 880.0, startOffset: 0.15, duration: 0.28, peakGain: 0.075 },
  ],
  'gentle-pulse': [
    { type: 'sine', frequency: 440.0, startOffset: 0, duration: 0.22, peakGain: 0.09, lowpassHz: 900 },
    { type: 'sine', frequency: 659.25, startOffset: 0.11, duration: 0.34, peakGain: 0.07, lowpassHz: 1100 },
  ],
  'velvet-chord': [
    { type: 'sine', frequency: 698.46, startOffset: 0, duration: 0.45, peakGain: 0.055 },
    { type: 'triangle', frequency: 880.0, startOffset: 0.03, duration: 0.45, peakGain: 0.045, lowpassHz: 1600 },
    { type: 'sine', frequency: 1046.5, startOffset: 0.06, duration: 0.48, peakGain: 0.045 },
  ],
  'mint-pop': [
    { type: 'sine', frequency: 783.99, endFrequency: 987.77, startOffset: 0, duration: 0.09, peakGain: 0.085 },
    { type: 'sine', frequency: 1318.51, startOffset: 0.065, duration: 0.2, peakGain: 0.065 },
  ],
  'whisper-bell': [
    { type: 'sine', frequency: 659.25, startOffset: 0, duration: 0.24, peakGain: 0.095 },
    { type: 'triangle', frequency: 987.77, startOffset: 0.085, duration: 0.38, peakGain: 0.07, lowpassHz: 2400 },
  ],
};

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx) sharedAudioCtx = new AudioCtx();
  return sharedAudioCtx;
}

function scheduleTone(ctx: AudioContext, spec: ToneSpec): void {
  const startTime = ctx.currentTime + spec.startOffset;
  const endTime = startTime + spec.duration;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = spec.type;
  osc.frequency.setValueAtTime(spec.frequency, startTime);
  if (spec.endFrequency) osc.frequency.exponentialRampToValueAtTime(spec.endFrequency, endTime);

  gain.gain.setValueAtTime(0.0001, startTime);
  gain.gain.exponentialRampToValueAtTime(spec.peakGain, startTime + 0.018);
  gain.gain.exponentialRampToValueAtTime(0.0001, endTime);

  if (spec.lowpassHz) {
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(spec.lowpassHz, startTime);
    osc.connect(filter);
    filter.connect(gain);
  } else {
    osc.connect(gain);
  }

  gain.connect(ctx.destination);
  osc.start(startTime);
  osc.stop(endTime + 0.02);
}

export function playIncomingMessageChime(soundIdOverride?: NotificationSoundId): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const soundId = soundIdOverride || getNotificationPreferencesSnapshot().soundId;
    const sequence = CHIME_SEQUENCES[soundId] || CHIME_SEQUENCES['whisper-bell'];
    const trigger = () => sequence.forEach((tone) => scheduleTone(ctx, tone));

    if (ctx.state === 'suspended') {
      void ctx.resume().then(trigger).catch(() => {});
    } else {
      trigger();
    }
  } catch {
    // Gracefully ignore audio errors on restricted devices
  }
}

export interface IncomingNotificationPayload {
  title: string;
  body: string;
  conversationId: string;
  isMuted?: boolean;
  isActiveAndVisible: boolean;
  onSelect?: (conversationId: string) => void;
}

export function notifyIncomingMessage({
  title,
  body,
  conversationId,
  isMuted = false,
  isActiveAndVisible,
  onSelect,
}: IncomingNotificationPayload): void {
  if (isMuted) return;
  const prefs = getNotificationPreferencesSnapshot();

  if (prefs.soundEnabled && !isActiveAndVisible) {
    playIncomingMessageChime(prefs.soundId);
  }

  if (
    prefs.desktopEnabled &&
    typeof window !== 'undefined' &&
    'Notification' in window &&
    window.Notification.permission === 'granted' &&
    (document.visibilityState !== 'visible' || !isActiveAndVisible)
  ) {
    try {
      const notification = new window.Notification(title, {
        body: body.slice(0, 140),
        tag: `whisper-${conversationId}`,
        silent: true,
      });
      notification.onclick = () => {
        window.focus();
        onSelect?.(conversationId);
        notification.close();
      };
    } catch {
      // Ignore if environment disallows Notification constructor
    }
  }
}
