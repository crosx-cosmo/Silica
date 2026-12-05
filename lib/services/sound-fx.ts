/**
 * Silica Messenger — Custom Sound Effects (SFX) Engine
 * Zero-asset synthesized Web Audio API audio feedback for core interactions:
 * 1. Message Sent: Soft, crisp bubble-pop (frequency ramp 400Hz -> 800Hz, 80ms)
 * 2. Message Received: Gentle marimba chord notification
 * 3. Outgoing Ringing: Futuristic subtle dual-tone pulse
 * 4. Incoming Call: Melodic ambient ringtone phrase
 * 5. Story Reaction: Playful liquid heart burst pop
 * 6. Biometric/Passkey Unlock: Satisfying tactile mechanical vault-click sound
 * 7. Call Recording Disclosure: Audible chime + voice announcement
 */

import { getNotificationPreferences } from './notification-service';

let sfxAudioContext: AudioContext | null = null;

function getSfxContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sfxAudioContext || sfxAudioContext.state === 'closed') {
    sfxAudioContext = new AudioCtx();
  }
  if (sfxAudioContext.state === 'suspended') {
    void sfxAudioContext.resume().catch(() => {});
  }
  return sfxAudioContext;
}

function isSoundEnabled(force = false): boolean {
  if (force) return true;
  return getNotificationPreferences().soundEnabled;
}

/**
 * 1. Message Sent: Soft, crisp bubble-pop (frequency ramp 400Hz -> 800Hz, 80ms)
 */
export function playMessageSentSfx(force = false): void {
  if (!isSoundEnabled(force)) return;
  try {
    const ctx = getSfxContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(400, now);
    osc.frequency.exponentialRampToValueAtTime(800, now + 0.08);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.095, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.085);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + 0.09);
  } catch {
    // Ignore autoplay restriction
  }
}

/**
 * 2. Message Received: Gentle marimba chord notification
 */
export function playMessageReceivedSfx(force = false): void {
  if (!isSoundEnabled(force)) return;
  try {
    const ctx = getSfxContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    // Warm marimba triad: C5 (523.25), E5 (659.25), G5 (783.99)
    const freqs = [523.25, 659.25, 783.99];
    freqs.forEach((freq, idx) => {
      const start = now + idx * 0.042;
      const osc = ctx.createOscillator();
      const subOsc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);

      subOsc.type = 'triangle';
      subOsc.frequency.setValueAtTime(freq * 2, start);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.085, start + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.32);

      osc.connect(gain);
      subOsc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(start);
      subOsc.start(start);
      osc.stop(start + 0.34);
      subOsc.stop(start + 0.34);
    });
  } catch {
    // Ignore autoplay restriction
  }
}

/**
 * 3. Outgoing Ringing: Futuristic subtle dual-tone pulse
 */
export function playOutgoingRingSfx(force = false): void {
  if (!isSoundEnabled(force)) return;
  try {
    const ctx = getSfxContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const tones = [440, 480];
    tones.forEach((freq) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.045, now + 0.03);
      gain.gain.setValueAtTime(0.045, now + 0.38);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.45);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.46);
    });
  } catch {
    // Ignore
  }
}

/**
 * 4. Incoming Call: Melodic ambient ringtone phrase
 */
export function playIncomingCallSfx(force = false): void {
  if (!isSoundEnabled(force)) return;
  try {
    const ctx = getSfxContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    // Ambient crystalline arpeggio: D5 -> F#5 -> A5 -> D6
    const notes = [587.33, 739.99, 880.0, 1174.66];
    notes.forEach((freq, idx) => {
      const start = now + idx * 0.11;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.08, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.48);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.5);
    });
  } catch {
    // Ignore
  }
}

/**
 * 5. Story Reaction: Playful liquid heart burst pop
 */
export function playStoryReactionSfx(force = false): void {
  if (!isSoundEnabled(force)) return;
  try {
    const ctx = getSfxContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    // Liquid bubble cascade: 320Hz -> 640Hz + sparkle 960Hz -> 1320Hz
    const osc1 = ctx.createOscillator();
    const gain1 = ctx.createGain();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(320, now);
    osc1.frequency.exponentialRampToValueAtTime(720, now + 0.065);
    gain1.gain.setValueAtTime(0.0001, now);
    gain1.gain.exponentialRampToValueAtTime(0.11, now + 0.01);
    gain1.gain.exponentialRampToValueAtTime(0.0001, now + 0.075);
    osc1.connect(gain1);
    gain1.connect(ctx.destination);
    osc1.start(now);
    osc1.stop(now + 0.08);

    const osc2 = ctx.createOscillator();
    const gain2 = ctx.createGain();
    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(880, now + 0.05);
    osc2.frequency.exponentialRampToValueAtTime(1380, now + 0.14);
    gain2.gain.setValueAtTime(0.0001, now + 0.05);
    gain2.gain.exponentialRampToValueAtTime(0.085, now + 0.065);
    gain2.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
    osc2.connect(gain2);
    gain2.connect(ctx.destination);
    osc2.start(now + 0.05);
    osc2.stop(now + 0.17);
  } catch {
    // Ignore
  }
}

/**
 * 6. Biometric/Passkey Unlock: Satisfying tactile mechanical vault-click sound
 */
export function playBiometricUnlockSfx(force = false): void {
  if (!isSoundEnabled(force)) return;
  try {
    const ctx = getSfxContext();
    if (!ctx) return;

    const now = ctx.currentTime;

    // Mechanical low latch thud
    const latchOsc = ctx.createOscillator();
    const latchGain = ctx.createGain();
    latchOsc.type = 'triangle';
    latchOsc.frequency.setValueAtTime(190, now);
    latchOsc.frequency.exponentialRampToValueAtTime(75, now + 0.045);
    latchGain.gain.setValueAtTime(0.14, now);
    latchGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.05);
    latchOsc.connect(latchGain);
    latchGain.connect(ctx.destination);
    latchOsc.start(now);
    latchOsc.stop(now + 0.055);

    // Metallic precision vault tumblers (two rapid micro-clicks + harmonic confirmation)
    const clickOsc = ctx.createOscillator();
    const clickGain = ctx.createGain();
    clickOsc.type = 'sine';
    clickOsc.frequency.setValueAtTime(1180, now + 0.045);
    clickOsc.frequency.setValueAtTime(1560, now + 0.085);
    clickGain.gain.setValueAtTime(0.0001, now + 0.045);
    clickGain.gain.exponentialRampToValueAtTime(0.09, now + 0.052);
    clickGain.gain.exponentialRampToValueAtTime(0.015, now + 0.08);
    clickGain.gain.exponentialRampToValueAtTime(0.095, now + 0.092);
    clickGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);
    clickOsc.connect(clickGain);
    clickGain.connect(ctx.destination);
    clickOsc.start(now + 0.045);
    clickOsc.stop(now + 0.25);
  } catch {
    // Ignore
  }
}

/**
 * 7. Mandatory Call Recording Disclosure Announcement
 * Plays an unmistakable alert tone and speaks "This call is now being recorded" or "Recording stopped"
 */
export function announceCallRecordingState(isRecording: boolean): void {
  try {
    const ctx = getSfxContext();
    if (ctx) {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      if (isRecording) {
        osc.frequency.setValueAtTime(660, now);
        osc.frequency.setValueAtTime(880, now + 0.12);
      } else {
        osc.frequency.setValueAtTime(880, now);
        osc.frequency.setValueAtTime(587.33, now + 0.12);
      }
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.12, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.3);
    }
  } catch {
    // Ignore audio context restriction
  }

  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(
        isRecording ? 'This call is now being recorded' : 'Recording stopped'
      );
      utterance.rate = 1.0;
      utterance.pitch = 1.0;
      utterance.volume = 1.0;
      window.speechSynthesis.speak(utterance);
    } catch {
      // Ignore speech synthesis fallback errors
    }
  }
}

/**
 * 8. Call Cut / Disconnect Tone
 * Plays a crisp, unmistakable dual-step telecommunication call-end / hangup cadence
 * (480Hz + 620Hz disconnect pulse dropping cleanly to a 340Hz release tone)
 */
export function playCallDisconnectSfx(force = true): void {
  if (!isSoundEnabled(force)) return;
  try {
    const ctx = getSfxContext();
    if (!ctx) return;

    const now = ctx.currentTime;

    // Pulse 1: Dual-frequency telecom disconnect chord (480Hz + 620Hz)
    [480, 620].forEach((freq) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.085, now + 0.015);
      gain.gain.setValueAtTime(0.085, now + 0.13);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.165);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.175);
    });

    // Pulse 2: Lower disconnect confirmation drop (340Hz + 440Hz)
    const secondStart = now + 0.19;
    [340, 440].forEach((freq) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, secondStart);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.88, secondStart + 0.22);

      gain.gain.setValueAtTime(0.0001, secondStart);
      gain.gain.exponentialRampToValueAtTime(0.095, secondStart + 0.015);
      gain.gain.setValueAtTime(0.085, secondStart + 0.16);
      gain.gain.exponentialRampToValueAtTime(0.0001, secondStart + 0.25);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(secondStart);
      osc.stop(secondStart + 0.26);
    });
  } catch {
    // Ignore audio context restriction
  }
}

