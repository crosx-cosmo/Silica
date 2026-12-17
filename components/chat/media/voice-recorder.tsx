'use client';

import * as React from 'react';
import {
  Mic,
  Square,
  Play,
  Pause,
  Trash2,
  Send,
  Loader2,
  RotateCcw,
  Radio,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  encodeWaveformSignature,
  resampleWaveformBars,
  WAVEFORM_BAR_COUNT,
} from '@/lib/audio/waveform-Utils';

interface VoiceRecorderProps {
  onSend?: (file: File, durationSec: number) => Promise<void> | void;
  onSendVoiceMessage?: (file: File) => Promise<void> | void;
  onCancel: () => void;
  isUploading?: boolean;
  isSending?: boolean;
}

const DEFAULT_IDLE_WAVEFORM: number[] = Array.from(
  { length: WAVEFORM_BAR_COUNT },
  (_, i) => Math.round(24 + 14 * Math.sin(i * 0.45))
);
const PLAYBACK_SPEEDS = [1, 1.25, 1.5, 2] as const;

export function VoiceRecorder({
  onSend,
  onSendVoiceMessage,
  onCancel,
  isUploading = false,
  isSending = false,
}: VoiceRecorderProps) {
  const effectiveIsSending = Boolean(isUploading || isSending);
  const [status, setStatus] = React.useState<'recording' | 'recorded' | 'error'>(
    'recording'
  );
  const [duration, setDuration] = React.useState(0);
  const [audioBlob, setAudioBlob] = React.useState<Blob | null>(null);
  const [audioUrl, setAudioUrl] = React.useState<string | null>(null);
  const [isPlaying, setIsPlaying] = React.useState(false);
  const [playbackTime, setPlaybackTime] = React.useState(0);
  const [playbackRate, setPlaybackRate] = React.useState<number>(1);
  const [livePeakLevel, setLivePeakLevel] = React.useState<number>(28);
  const [hoverProgress, setHoverProgress] = React.useState<number | null>(null);
  const [waveform, setWaveform] = React.useState<number[]>(DEFAULT_IDLE_WAVEFORM);
  const [recordedPeaks, setRecordedPeaks] = React.useState<number[]>(
    DEFAULT_IDLE_WAVEFORM
  );

  const mediaRecorderRef = React.useRef<MediaRecorder | null>(null);
  const audioChunksRef = React.useRef<Blob[]>([]);
  const timerRef = React.useRef<number | null>(null);
  const audioRef = React.useRef<HTMLAudioElement | null>(null);
  const streamRef = React.useRef<MediaStream | null>(null);
  const analyzerRef = React.useRef<AnalyserNode | null>(null);
  const audioContextRef = React.useRef<AudioContext | null>(null);
  const animationFrameRef = React.useRef<number | null>(null);
  const isMountedRef = React.useRef<boolean>(true);
  const recordedHistoryRef = React.useRef<number[]>([]);
  const scrubberTrackRef = React.useRef<HTMLDivElement | null>(null);
  const isDraggingScrubberRef = React.useRef<boolean>(false);
  const sendOnStopRef = React.useRef<boolean>(false);
  const durationRef = React.useRef<number>(0);
  const waveformRef = React.useRef<number[]>(DEFAULT_IDLE_WAVEFORM);

  const cleanupRecording = React.useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (animationFrameRef.current !== null) {
      window.cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = null;
    }
    if (
      mediaRecorderRef.current &&
      mediaRecorderRef.current.state !== 'inactive'
    ) {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // Ignore stop errors during unmount
      }
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (
      audioContextRef.current &&
      audioContextRef.current.state !== 'closed'
    ) {
      audioContextRef.current.close().catch(() => {});
      audioContextRef.current = null;
    }
  }, []);

  const dispatchAudioBlob = React.useCallback(
    async (
      blobToSend: Blob,
      peaksToEncode: number[],
      rawDurationSeconds: number
    ) => {
      if (effectiveIsSending) return;

      const ext = blobToSend.type.includes('mp4')
        ? 'm4a'
        : blobToSend.type.includes('ogg')
        ? 'ogg'
        : 'webm';
      const safeDuration = Math.max(1, Math.round(rawDurationSeconds));
      const waveformSignature = encodeWaveformSignature(peaksToEncode);
      const fileName = `voice_message_${safeDuration}s_wf-${waveformSignature}_${Date.now()}.${ext}`;
      const file = new File([blobToSend], fileName, {
        type: blobToSend.type.split(';')[0] || 'audio/webm',
      });

      if (onSend) {
        await onSend(file, safeDuration);
      } else if (onSendVoiceMessage) {
        await onSendVoiceMessage(file);
      }
    },
    [effectiveIsSending, onSend, onSendVoiceMessage]
  );

  const startRecording = React.useCallback(async () => {
    try {
      cleanupRecording();
      recordedHistoryRef.current = [];

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });

      if (!isMountedRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      streamRef.current = stream;

      // Studio Web Audio API dual frequency + time-domain RMS analyzer
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext })
            .webkitAudioContext;
        const audioCtx = new AudioCtx();
        const source = audioCtx.createMediaStreamSource(stream);
        const analyzer = audioCtx.createAnalyser();
        analyzer.fftSize = 128;
        analyzer.smoothingTimeConstant = 0.76;
        source.connect(analyzer);

        audioContextRef.current = audioCtx;
        analyzerRef.current = analyzer;

        const freqData = new Uint8Array(analyzer.frequencyBinCount);
        const timeData = new Uint8Array(analyzer.fftSize);
        let frameCounter = 0;

        const updateStudioWaveform = () => {
          if (!analyzerRef.current || !isMountedRef.current) return;
          analyzerRef.current.getByteFrequencyData(freqData);
          analyzerRef.current.getByteTimeDomainData(timeData);

          // Compute RMS envelope from time domain
          let sumSq = 0;
          for (let i = 0; i < timeData.length; i++) {
            const centered = (timeData[i] - 128) / 128;
            sumSq += centered * centered;
          }
          const rms = Math.sqrt(sumSq / timeData.length);
          const rmsBoost = Math.min(1, rms * 3.4);

          const bars: number[] = [];
          for (let i = 0; i < WAVEFORM_BAR_COUNT; i++) {
            // Mirror-weighted frequency bin sampling for vocal harmonics (85 Hz - 6 kHz)
            const binIdx = Math.min(
              freqData.length - 1,
              Math.floor((i / WAVEFORM_BAR_COUNT) * (freqData.length * 0.72))
            );
            const freqNorm = freqData[binIdx] / 255;
            const blended = Math.min(
              1,
              freqNorm * 0.68 + rmsBoost * 0.42 + Math.sin(i * 0.6 + frameCounter * 0.12) * 0.04
            );
            const heightPct = Math.max(
              15,
              Math.min(98, Math.round(15 + Math.pow(Math.max(0, blended), 0.85) * 83))
            );
            bars.push(heightPct);
          }

          const peakVal = Math.max(...bars);
          const nextBars = bars.map((target, idx) =>
            Math.round((waveformRef.current[idx] ?? 24) * 0.35 + target * 0.65)
          );
          waveformRef.current = nextBars;

          frameCounter += 1;
          if (frameCounter % 3 === 0) {
            setLivePeakLevel(peakVal);
            setWaveform(nextBars);
          }
          if (frameCounter % 4 === 0) {
            recordedHistoryRef.current.push(
              Math.max(16, Math.min(96, Math.round(rmsBoost * 75 + peakVal * 0.25)))
            );
          }

          animationFrameRef.current =
            window.requestAnimationFrame(updateStudioWaveform);
        };

        updateStudioWaveform();
      } catch {
        // Fallback if Web Audio API is blocked
      }

      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : MediaRecorder.isTypeSupported('audio/mp4')
        ? 'audio/mp4'
        : 'audio/ogg';

      const mediaRecorder = new MediaRecorder(stream, { mimeType });
      mediaRecorderRef.current = mediaRecorder;
      audioChunksRef.current = [];

      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      mediaRecorder.onstop = () => {
        if (!isMountedRef.current) return;
        const blob = new Blob(audioChunksRef.current, { type: mimeType });
        const url = URL.createObjectURL(blob);
        const capturedBars =
          recordedHistoryRef.current.length >= 6
            ? resampleWaveformBars(
                recordedHistoryRef.current,
                WAVEFORM_BAR_COUNT
              )
            : resampleWaveformBars(waveformRef.current, WAVEFORM_BAR_COUNT);

        setRecordedPeaks(capturedBars);
        setAudioBlob(blob);
        setAudioUrl((prevUrl) => {
          if (prevUrl) URL.revokeObjectURL(prevUrl);
          return url;
        });
        setStatus('recorded');

        if (sendOnStopRef.current) {
          sendOnStopRef.current = false;
          void dispatchAudioBlob(blob, capturedBars, durationRef.current);
        }
      };

      mediaRecorder.start(100);
      setStatus('recording');
      setDuration(0);
      durationRef.current = 0;

      timerRef.current = window.setInterval(() => {
        setDuration((prev) => {
          const next = prev + 1;
          durationRef.current = next;
          return next;
        });
      }, 1000);
    } catch (err) {
      console.error('Failed to start voice recording:', err);
      if (isMountedRef.current) {
        toast.error('Could not access microphone. Please check permissions.');
        setStatus('error');
      }
    }
  }, [cleanupRecording, dispatchAudioBlob]);

  React.useEffect(() => {
    isMountedRef.current = true;
    const initTimer = window.setTimeout(() => {
      void startRecording();
    }, 0);
    return () => {
      window.clearTimeout(initTimer);
      isMountedRef.current = false;
      cleanupRecording();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  React.useEffect(() => {
    return () => {
      if (audioUrl) {
        URL.revokeObjectURL(audioUrl);
      }
    };
  }, [audioUrl]);

  const stopRecording = () => {
    if (
      mediaRecorderRef.current &&
      mediaRecorderRef.current.state === 'recording'
    ) {
      mediaRecorderRef.current.stop();
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
      if (animationFrameRef.current !== null) {
        window.cancelAnimationFrame(animationFrameRef.current);
        animationFrameRef.current = null;
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
      }
      if (
        audioContextRef.current &&
        audioContextRef.current.state !== 'closed'
      ) {
        audioContextRef.current.close().catch(() => {});
        audioContextRef.current = null;
      }
    }
  };

  const handleRestartRecording = () => {
    if (audioRef.current) {
      audioRef.current.pause();
    }
    setIsPlaying(false);
    setPlaybackTime(0);
    setAudioBlob(null);
    void startRecording();
  };

  const togglePlayback = () => {
    if (!audioRef.current) return;
    if (isPlaying) {
      audioRef.current.pause();
      setIsPlaying(false);
    } else {
      audioRef.current.playbackRate = playbackRate;
      audioRef.current
        .play()
        .then(() => {
          setIsPlaying(true);
        })
        .catch(() => {
          toast.error('Unable to play audio preview');
        });
    }
  };

  const cyclePlaybackRate = () => {
    const idx = PLAYBACK_SPEEDS.indexOf(
      playbackRate as (typeof PLAYBACK_SPEEDS)[number]
    );
    const nextRate = PLAYBACK_SPEEDS[(idx + 1) % PLAYBACK_SPEEDS.length];
    setPlaybackRate(nextRate);
    if (audioRef.current) {
      audioRef.current.playbackRate = nextRate;
    }
  };

  const seekToClientX = React.useCallback(
    (clientX: number) => {
      const track = scrubberTrackRef.current;
      const audioEl = audioRef.current;
      if (!track || !audioEl) return;
      const rect = track.getBoundingClientRect();
      if (rect.width <= 0) return;
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      const totalDur =
        audioEl.duration &&
        !Number.isNaN(audioEl.duration) &&
        Number.isFinite(audioEl.duration)
          ? audioEl.duration
          : Math.max(1, duration);
      const nextTime = ratio * totalDur;
      audioEl.currentTime = nextTime;
      setPlaybackTime(nextTime);
    },
    [duration]
  );

  const handlePointerDownScrubber = (
    e: React.PointerEvent<HTMLDivElement>
  ) => {
    isDraggingScrubberRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    seekToClientX(e.clientX);
  };

  const handlePointerMoveScrubber = (
    e: React.PointerEvent<HTMLDivElement>
  ) => {
    const track = scrubberTrackRef.current;
    if (track) {
      const rect = track.getBoundingClientRect();
      if (rect.width > 0) {
        setHoverProgress(
          Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width))
        );
      }
    }
    if (isDraggingScrubberRef.current) {
      seekToClientX(e.clientX);
    }
  };

  const handlePointerUpScrubber = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isDraggingScrubberRef.current) {
      isDraggingScrubberRef.current = false;
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore
      }
    }
  };

  const handleSend = async () => {
    if (effectiveIsSending) return;
    if (status === 'recording') {
      sendOnStopRef.current = true;
      stopRecording();
      return;
    }
    if (!audioBlob) return;
    await dispatchAudioBlob(audioBlob, recordedPeaks, duration);
  };

  const formatTime = (seconds: number) => {
    const safeSec = Math.max(0, Math.floor(seconds));
    const mins = Math.floor(safeSec / 60);
    const secs = safeSec % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const totalDuration = Math.max(1, duration);
  const progressPercent = Math.min(100, (playbackTime / totalDuration) * 100);

  if (status === 'error') {
    return (
      <div className="flex w-full items-center justify-between gap-[0.75rem] rounded-[1rem] border border-red-200/80 bg-red-50/90 px-[0.875rem] py-[0.625rem] dark:border-red-900/50 dark:bg-red-950/30">
        <div className="flex items-center gap-[0.5rem] text-[0.75rem] font-medium text-red-600 dark:text-red-400">
          <Mic className="h-[1rem] w-[1rem] shrink-0" />
          <span>Microphone access required to record voice messages.</span>
        </div>
        <div className="flex items-center gap-[0.5rem]">
          <button
            type="button"
            onClick={() => void startRecording()}
            className="rounded-[0.5rem] bg-red-600 px-[0.625rem] py-[0.25rem] text-[0.72rem] font-semibold text-white hover:bg-red-700 transition-colors"
          >
            Retry
          </button>
          <button
            type="button"
            onClick={onCancel}
            className="rounded-[0.5rem] px-[0.625rem] py-[0.25rem] text-[0.72rem] font-semibold text-red-600 hover:bg-red-100 dark:text-red-400 dark:hover:bg-red-900/40 transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex w-full flex-wrap sm:flex-nowrap items-center justify-between gap-[0.625rem] rounded-[1.125rem] border border-[#E2DCFA] bg-gradient-to-r from-[#F9F7FF] via-[#F4F1FD] to-[#F8F6FF] px-[0.875rem] py-[0.55rem] shadow-xs dark:border-[#322E4A] dark:from-[#1B192B] dark:via-[#221F35] dark:to-[#1B192B] reading:border-[#D8C8AE] reading:from-[#F5ECDC] reading:via-[#EFE3CE] reading:to-[#F5ECDC]">
      {/* Hidden Audio Element for Playback */}
      {audioUrl && (
        <audio
          ref={audioRef}
          src={audioUrl}
          onTimeUpdate={() => {
            if (audioRef.current && !isDraggingScrubberRef.current) {
              setPlaybackTime(audioRef.current.currentTime);
            }
          }}
          onLoadedMetadata={() => {
            if (
              audioRef.current &&
              audioRef.current.duration &&
              !Number.isNaN(audioRef.current.duration) &&
              Number.isFinite(audioRef.current.duration)
            ) {
              setDuration(Math.max(1, Math.round(audioRef.current.duration)));
            }
          }}
          onEnded={() => {
            setIsPlaying(false);
            setPlaybackTime(0);
          }}
          className="hidden"
        />
      )}

      {/* Left Column: Status Badge / Play Control & Precision Timer */}
      <div className="flex items-center gap-[0.625rem] shrink-0">
        {status === 'recording' ? (
          <div className="flex items-center gap-[0.5rem] rounded-full border border-red-500/25 bg-red-500/10 px-[0.625rem] py-[0.25rem]">
            <span className="relative flex h-[0.55rem] w-[0.55rem]">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-400 opacity-75" />
              <span className="relative inline-flex h-[0.55rem] w-[0.55rem] rounded-full bg-red-500" />
            </span>
            <span className="font-mono text-[0.76rem] font-bold tabular-nums text-red-600 dark:text-red-400">
              {formatTime(duration)}
            </span>
          </div>
        ) : (
          <div className="flex items-center gap-[0.5rem]">
            <button
              type="button"
              onClick={togglePlayback}
              className="flex h-[2.15rem] w-[2.15rem] shrink-0 items-center justify-center rounded-full bg-[#35314C] text-[#D9F99D] hover:bg-[#232133] dark:bg-[#D9F99D] dark:text-[#1A2E05] dark:hover:bg-[#CCF584] reading:bg-[#5E4325] reading:text-[#FFF8EC] transition-all shadow-xs active:scale-95"
              title={isPlaying ? 'Pause preview' : 'Play preview'}
              aria-label={isPlaying ? 'Pause preview' : 'Play preview'}
            >
              {isPlaying ? (
                <Pause className="h-[0.95rem] w-[0.95rem] fill-current" />
              ) : (
                <Play className="h-[0.95rem] w-[0.95rem] translate-x-[0.0625rem] fill-current" />
              )}
            </button>
            <div className="flex flex-col">
              <span className="font-mono text-[0.74rem] font-bold tabular-nums text-[#232133] dark:text-[#F4F3FA] reading:text-[#3A2B1C] leading-tight">
                {formatTime(isPlaying ? playbackTime : duration)}
              </span>
              <span className="text-[0.6rem] font-medium text-[#7D7896] dark:text-[#9D98B5] reading:text-[#7D6952] leading-tight">
                Studio Wave
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Center Column: High-Density 36-Bar Symmetrical Studio Acoustic Waveform */}
      <div className="flex flex-1 items-center justify-center min-w-[9rem] px-[0.25rem]">
        {status === 'recording' ? (
          <div className="flex w-full items-center gap-[0.5rem]">
            <div
              className="relative flex h-[2.25rem] w-full items-center justify-between gap-[0.14rem] rounded-[0.75rem] bg-[#EAE5FC]/65 px-[0.625rem] py-[0.25rem] dark:bg-[#141220]/75 reading:bg-[#E7D8C0]/70 overflow-hidden"
              aria-label="Live studio acoustic voice waveform"
            >
              {/* Subtle Center Acoustic Zero-Crossing Axis Line */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-[0.5rem] top-1/2 h-[1px] -translate-y-1/2 bg-[#7A68F0]/15 dark:bg-[#D9F99D]/15"
              />
              {waveform.map((height, index) => {
                const isPeakBar = height >= 74;
                return (
                  <div
                    key={index}
                    style={{ height: `${Math.max(16, height)}%` }}
                    className={`flex-1 max-w-[0.22rem] rounded-full transition-all duration-75 ${
                      isPeakBar
                        ? 'bg-gradient-to-t from-[#7A68F0] via-[#9D8DF8] to-[#D9F99D] dark:from-[#9F8FEF] dark:via-[#C8F284] dark:to-[#D9F99D] shadow-[0_0_6px_rgba(122,104,240,0.45)]'
                        : 'bg-[#6E5CE6]/85 dark:bg-[#D9F99D]/80 reading:bg-[#6E4F2C]/85'
                    }`}
                  />
                );
              })}
            </div>

            <span
              className="hidden md:inline-flex items-center gap-[0.25rem] shrink-0 rounded-full border border-[#D8D1F8] bg-white/80 px-[0.5rem] py-[0.15rem] font-mono text-[0.62rem] font-semibold text-[#5E50B8] dark:border-[#35304F] dark:bg-[#171524] dark:text-[#D9F99D]"
              title="Live input acoustic peak level"
            >
              <Radio className="h-[0.65rem] w-[0.65rem] animate-pulse" />
              <span>{livePeakLevel}%</span>
            </span>
          </div>
        ) : (
          <div className="flex w-full items-center gap-[0.5rem]">
            <div
              ref={scrubberTrackRef}
              onPointerDown={handlePointerDownScrubber}
              onPointerMove={handlePointerMoveScrubber}
              onPointerUp={handlePointerUpScrubber}
              onPointerLeave={() => setHoverProgress(null)}
              role="slider"
              tabIndex={0}
              aria-label="Scrub recorded voice waveform"
              aria-valuemin={0}
              aria-valuemax={totalDuration}
              aria-valuenow={Math.round(playbackTime)}
              className="group/scrub relative flex h-[2.25rem] w-full cursor-pointer items-center justify-between gap-[0.14rem] rounded-[0.75rem] bg-[#EAE5FC]/65 px-[0.625rem] py-[0.25rem] dark:bg-[#141220]/75 reading:bg-[#E7D8C0]/70 select-none touch-none"
            >
              {/* Center Zero-Crossing Hairline */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-[0.5rem] top-1/2 h-[1px] -translate-y-1/2 bg-[#7A68F0]/15 dark:bg-[#D9F99D]/15"
              />

              {/* Hover Time Tooltip */}
              {hoverProgress !== null && (
                <div
                  style={{ left: `${Math.max(8, Math.min(92, hoverProgress * 100))}%` }}
                  className="pointer-events-none absolute -top-[1.35rem] -translate-x-1/2 rounded bg-[#232133] px-[0.35rem] py-[0.08rem] font-mono text-[0.58rem] font-semibold text-[#D9F99D] shadow-xs"
                >
                  {formatTime(hoverProgress * totalDuration)}
                </div>
              )}

              {/* Floating Playhead Cursor Line */}
              <div
                aria-hidden="true"
                style={{ left: `calc(0.625rem + ${(progressPercent / 100) * 88}%)` }}
                className="pointer-events-none absolute top-[0.25rem] bottom-[0.25rem] w-[2px] rounded-full bg-[#4E3EC8] dark:bg-[#D9F99D] reading:bg-[#5E4325] transition-all duration-75"
              />

              {recordedPeaks.map((height, index) => {
                const barThreshold =
                  ((index + 0.5) / recordedPeaks.length) * 100;
                const isPlayed = progressPercent >= barThreshold;
                const isHoverPassed =
                  hoverProgress !== null &&
                  hoverProgress * 100 >= barThreshold;

                return (
                  <div
                    key={index}
                    style={{ height: `${Math.max(16, height)}%` }}
                    className={`flex-1 max-w-[0.22rem] rounded-full transition-all duration-100 ${
                      isPlayed
                        ? 'bg-gradient-to-t from-[#4E3EC8] to-[#7C6BF2] dark:from-[#A3E635] dark:to-[#D9F99D] reading:from-[#5E4325] reading:to-[#8C6538] scale-y-105'
                        : isHoverPassed
                        ? 'bg-[#7A68F0]/55 dark:bg-[#D9F99D]/50 reading:bg-[#6E4F2C]/55'
                        : 'bg-[#C4BCE8] dark:bg-[#3A3654] reading:bg-[#CBB99D]'
                    }`}
                  />
                );
              })}
            </div>

            {/* Playback Speed Pill */}
            <button
              type="button"
              onClick={cyclePlaybackRate}
              className="shrink-0 rounded-full border border-[#D7D1F3] bg-white/85 px-[0.45rem] py-[0.18rem] font-mono text-[0.62rem] font-bold text-[#35314C] hover:border-[#7A68F0] dark:border-[#393456] dark:bg-[#171524] dark:text-[#D9F99D] reading:border-[#C8B698] reading:bg-[#FAF3E6] reading:text-[#4C361E] transition-colors"
              title="Change preview playback speed"
            >
              {playbackRate}x
            </button>
          </div>
        )}
      </div>

      {/* Right Column: Action Controls */}
      <div className="flex items-center gap-[0.375rem] shrink-0">
        {status === 'recording' ? (
          <button
            type="button"
            onClick={stopRecording}
            className="flex h-[2.1rem] items-center gap-[0.35rem] rounded-full bg-red-500 px-[0.75rem] text-[0.72rem] font-semibold text-white hover:bg-red-600 transition-all shadow-xs active:scale-95"
            title="Stop recording & preview waveform"
            aria-label="Stop recording"
          >
            <Square className="h-[0.75rem] w-[0.75rem] fill-current" />
            <span className="hidden sm:inline">Stop</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={handleRestartRecording}
            disabled={effectiveIsSending}
            className="flex h-[2.1rem] w-[2.1rem] items-center justify-center rounded-full text-[#7D7896] hover:bg-black/5 hover:text-[#232133] dark:text-[#9D98B5] dark:hover:bg-white/10 dark:hover:text-white transition-colors disabled:opacity-50"
            title="Re-record voice message"
            aria-label="Re-record voice message"
          >
            <RotateCcw className="h-[0.95rem] w-[0.95rem]" />
          </button>
        )}

        <button
          type="button"
          onClick={onCancel}
          disabled={effectiveIsSending}
          className="flex h-[2.1rem] w-[2.1rem] items-center justify-center rounded-full text-[#7D7896] hover:bg-red-50 hover:text-red-600 dark:text-[#9D98B5] dark:hover:bg-red-950/50 dark:hover:text-red-400 transition-colors disabled:opacity-50"
          title="Discard voice recording"
          aria-label="Discard voice recording"
        >
          <Trash2 className="h-[0.95rem] w-[0.95rem]" />
        </button>

        {(status === 'recording' || status === 'recorded') && (
          <button
            type="button"
            onClick={() => void handleSend()}
            disabled={effectiveIsSending}
            className="flex h-[2.15rem] items-center gap-[0.375rem] rounded-full bg-[#D9F99D] px-[0.875rem] text-[0.75rem] font-bold text-[#1A2E05] hover:bg-[#CCF584] transition-all shadow-xs disabled:opacity-50 active:scale-95 cursor-pointer"
            title="Send encrypted voice message"
            aria-label="Send encrypted voice message"
          >
            {effectiveIsSending ? (
              <Loader2 className="h-[0.95rem] w-[0.95rem] animate-spin" />
            ) : (
              <>
                <Send className="h-[0.875rem] w-[0.875rem]" />
                <span>Send</span>
              </>
            )}
          </button>
        )}
      </div>
    </div>
  );
}
