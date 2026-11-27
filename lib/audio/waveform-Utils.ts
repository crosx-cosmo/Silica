/**
 * Studio Acoustic Waveform Codec & Deterministic Speech-Cadence Generator
 *
 * Encodes 36 real captured voice amplitude peaks into a compact 36-character base-36
 * signature (`wf-<36_chars>`) embedded in the voice message filename so recipients
 * render the exact acoustic waveform of the recording without schema changes.
 */

export const WAVEFORM_BAR_COUNT = 36;
const MIN_BAR_PERCENT = 14;
const MAX_BAR_PERCENT = 98;

/**
 * Resamples an arbitrary-length array of amplitude percentages (10..100) into
 * `targetCount` smoothly interpolated bars.
 */
export function resampleWaveformBars(
  samples: number[],
  targetCount: number = WAVEFORM_BAR_COUNT
): number[] {
  if (!samples || samples.length === 0) {
    return generateDeterministicSpeechWaveform('default-voice', targetCount);
  }

  if (samples.length === targetCount) {
    return samples.map((v) =>
      Math.max(MIN_BAR_PERCENT, Math.min(MAX_BAR_PERCENT, Math.round(v)))
    );
  }

  const result: number[] = [];
  for (let i = 0; i < targetCount; i++) {
    const pos = (i / Math.max(1, targetCount - 1)) * (samples.length - 1);
    const low = Math.floor(pos);
    const high = Math.min(samples.length - 1, Math.ceil(pos));
    const weight = pos - low;
    const val = samples[low] * (1 - weight) + samples[high] * weight;
    result.push(
      Math.max(MIN_BAR_PERCENT, Math.min(MAX_BAR_PERCENT, Math.round(val)))
    );
  }
  return result;
}

/**
 * Encodes an array of waveform bar percentages into a 36-char base36 token (`0-z`).
 */
export function encodeWaveformSignature(samples: number[]): string {
  const normalized = resampleWaveformBars(samples, WAVEFORM_BAR_COUNT);
  return normalized
    .map((pct) => {
      const clamped = Math.max(MIN_BAR_PERCENT, Math.min(MAX_BAR_PERCENT, pct));
      const ratio = (clamped - MIN_BAR_PERCENT) / (MAX_BAR_PERCENT - MIN_BAR_PERCENT);
      const digit = Math.max(0, Math.min(35, Math.round(ratio * 35)));
      return digit.toString(36);
    })
    .join('');
}

/**
 * Decodes a `wf-<base36>` signature from a voice message filename back into 36 bar heights.
 * Returns null if no valid signature is embedded in the filename.
 */
export function decodeWaveformFromFileName(fileName?: string | null): number[] | null {
  if (!fileName) return null;
  const match = fileName.match(/_wf-([0-9a-z]{16,48})_/i);
  if (!match || !match[1]) return null;

  const code = match[1].toLowerCase();
  const decoded: number[] = [];
  for (let i = 0; i < code.length; i++) {
    const digit = parseInt(code[i], 36);
    if (Number.isNaN(digit)) continue;
    const pct = Math.round(
      MIN_BAR_PERCENT + (digit / 35) * (MAX_BAR_PERCENT - MIN_BAR_PERCENT)
    );
    decoded.push(pct);
  }

  return decoded.length >= 16
    ? resampleWaveformBars(decoded, WAVEFORM_BAR_COUNT)
    : null;
}

/**
 * Generates a realistic, organic speech-cadence 36-bar waveform seeded deterministically
 * from the attachment ID or filename when a legacy voice clip lacks an embedded `wf-` token.
 */
export function generateDeterministicSpeechWaveform(
  seedInput: string,
  barCount: number = WAVEFORM_BAR_COUNT
): number[] {
  let hash = 2166136261;
  const str = seedInput || 'whisper-voice';
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  const bars: number[] = [];
  for (let i = 0; i < barCount; i++) {
    hash ^= i + 0x9e3779b9;
    hash = Math.imul(hash, 2246822507);
    const randA = ((hash >>> 0) % 1000) / 1000;

    // Speech envelope: natural syllable bursts with brief micro-pauses
    const t = i / Math.max(1, barCount - 1);
    const edgeTaper = Math.sin(t * Math.PI);
    const syllableBurst =
      0.55 +
      0.32 * Math.sin(i * 0.95 + (hash & 7)) +
      0.22 * Math.cos(i * 1.75 - ((hash >> 3) & 7));

    const combined =
      MIN_BAR_PERCENT +
      (MAX_BAR_PERCENT - MIN_BAR_PERCENT) *
        Math.max(0.08, Math.min(1, (0.45 * randA + 0.55 * syllableBurst) * (0.35 + 0.65 * edgeTaper)));

    bars.push(Math.round(combined));
  }
  return bars;
}

/**
 * Extracts actual acoustic peak bars from an audio URL using Web Audio API `decodeAudioData`.
 */
export async function extractAudioUrlWaveformPeaks(
  audioUrl: string,
  barCount: number = WAVEFORM_BAR_COUNT
): Promise<number[] | null> {
  if (typeof window === 'undefined' || !audioUrl) return null;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    const response = await fetch(audioUrl);
    if (!response.ok) return null;
    const arrayBuffer = await response.arrayBuffer();

    const ctx = new AudioCtx();
    try {
      const audioBuffer = await ctx.decodeAudioData(arrayBuffer);
      const channelData = audioBuffer.getChannelData(0);
      if (!channelData || channelData.length === 0) return null;

      const blockSize = Math.max(1, Math.floor(channelData.length / barCount));
      const rawPeaks: number[] = [];
      let maxPeak = 0.01;

      for (let i = 0; i < barCount; i++) {
        const start = i * blockSize;
        const end = Math.min(channelData.length, start + blockSize);
        let sumSq = 0;
        let peak = 0;
        for (let j = start; j < end; j++) {
          const sample = Math.abs(channelData[j]);
          if (sample > peak) peak = sample;
          sumSq += sample * sample;
        }
        const rms = Math.sqrt(sumSq / Math.max(1, end - start));
        const blended = peak * 0.6 + rms * 0.4;
        if (blended > maxPeak) maxPeak = blended;
        rawPeaks.push(blended);
      }

      return rawPeaks.map((val) => {
        const normalized = Math.pow(Math.min(1, val / maxPeak), 0.78);
        return Math.round(
          MIN_BAR_PERCENT + normalized * (MAX_BAR_PERCENT - MIN_BAR_PERCENT)
        );
      });
    } finally {
      void ctx.close().catch(() => {});
    }
  } catch {
    return null;
  }
}
