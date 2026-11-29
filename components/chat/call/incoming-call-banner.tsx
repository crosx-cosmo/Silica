'use client';

import * as React from 'react';
import { Phone, PhoneOff, Video, ShieldCheck, Sparkles } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { Avatar } from '@/components/ui/avatar';
import {
  unlockCallAudioOutput,
  type CallSessionDoc,
} from '@/lib/services/call-service';

interface IncomingCallBannerProps {
  incomingCall: CallSessionDoc | null;
  onAccept: (call: CallSessionDoc) => void;
  onDecline: (call: CallSessionDoc) => void;
}

export function IncomingCallBanner({
  incomingCall,
  onAccept,
  onDecline,
}: IncomingCallBannerProps) {
  // Synthesize a clean incoming ringtone using Web Audio API while ringing
  React.useEffect(() => {
    if (!incomingCall) return;

    let audioCtx: AudioContext | null = null;
    let ringTimer: number | null = null;

    const triggerRingChime = () => {
      try {
        const AudioContextClass =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext })
            .webkitAudioContext;
        if (!AudioContextClass) return;

        if (!audioCtx || audioCtx.state === 'closed') {
          audioCtx = new AudioContextClass();
        }
        if (audioCtx.state === 'suspended') {
          void audioCtx.resume();
        }

        const now = audioCtx.currentTime;
        const osc1 = audioCtx.createOscillator();
        const osc2 = audioCtx.createOscillator();
        const gain = audioCtx.createGain();

        osc1.type = 'sine';
        osc2.type = 'triangle';
        osc1.frequency.setValueAtTime(523.25, now); // C5
        osc2.frequency.setValueAtTime(659.25, now); // E5
        osc1.frequency.setValueAtTime(587.33, now + 0.18); // D5
        osc2.frequency.setValueAtTime(783.99, now + 0.18); // G5

        gain.gain.setValueAtTime(0.001, now);
        gain.gain.exponentialRampToValueAtTime(0.095, now + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);

        osc1.connect(gain);
        osc2.connect(gain);
        gain.connect(audioCtx.destination);

        osc1.start(now);
        osc2.start(now);
        osc1.stop(now + 0.48);
        osc2.stop(now + 0.48);
      } catch {
        // Ignore if autoplay blocked prior to user interaction
      }

      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        try {
          navigator.vibrate([220, 100, 220]);
        } catch {
          // Ignore
        }
      }
    };

    triggerRingChime();
    ringTimer = window.setInterval(triggerRingChime, 2100);

    return () => {
      if (ringTimer) window.clearInterval(ringTimer);
      if (audioCtx && audioCtx.state !== 'closed') {
        void audioCtx.close().catch(() => {});
      }
    };
  }, [incomingCall]);

  return (
    <AnimatePresence>
      {incomingCall && (
        <div className="pointer-events-none fixed inset-x-0 top-3 z-[150] flex justify-center px-3 sm:top-5 sm:px-4">
          <motion.div
            key={incomingCall.callId}
            initial={{ opacity: 0, y: -32, scale: 0.92 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -24, scale: 0.94 }}
            transition={{ type: 'spring', stiffness: 460, damping: 28 }}
            role="alertdialog"
            aria-label={`Incoming ${incomingCall.mode} call from ${incomingCall.callerName}`}
            className="pointer-events-auto relative flex w-full max-w-[27.5rem] items-center justify-between gap-3.5 overflow-hidden rounded-[1.75rem] border border-white/35 bg-white/18 p-3.5 text-white shadow-[0_24px_64px_rgba(12,10,28,0.48),inset_0_1px_1.5px_rgba(255,255,255,0.45)] backdrop-blur-2xl backdrop-saturate-180 dark:border-white/20 dark:bg-[#17132B]/45"
          >
            {/* Glassmorphism Frosted Specular Refraction & Flowing Neon Aura Orbs */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-gradient-to-br from-white/25 via-white/5 to-transparent dark:from-white/15 dark:via-transparent"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -left-10 -top-10 h-32 w-32 rounded-full bg-[#A855F7]/35 blur-2xl"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -bottom-10 -right-8 h-32 w-32 rounded-full bg-[#00F0FF]/30 blur-2xl"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-6 top-0 h-[1px] bg-gradient-to-r from-transparent via-white/75 to-transparent"
            />

            {/* Caller Identity + Live Pulsing Glass Ring */}
            <div className="relative z-10 flex items-center gap-3.5 min-w-0">
              <div className="relative shrink-0">
                <span className="absolute -inset-1.5 animate-ping rounded-full bg-gradient-to-r from-[#A855F7]/45 via-[#00F0FF]/45 to-[#10B981]/45 duration-1000" />
                <span className="absolute -inset-0.5 rounded-full bg-gradient-to-tr from-[#FF0055] via-[#00F0FF] to-[#00FF88] opacity-85 blur-[2px]" />
                <div className="relative rounded-full ring-1 ring-white/50">
                  <Avatar
                    size="lg"
                    src={incomingCall.callerAvatar || null}
                    fallbackText={incomingCall.callerName}
                    status="online"
                  />
                </div>
              </div>

              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="inline-flex items-center gap-1 rounded-full border border-white/30 bg-white/18 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white shadow-2xs backdrop-blur-md">
                    {incomingCall.mode === 'video' ? (
                      <>
                        <Video className="h-3 w-3 text-[#5EEAD4]" />
                        <span>Live Video Call</span>
                      </>
                    ) : (
                      <>
                        <Phone className="h-3 w-3 text-[#D9F99D]" />
                        <span>Live Voice Call</span>
                      </>
                    )}
                  </span>
                  <span className="inline-flex items-center gap-0.5 rounded-full border border-emerald-300/35 bg-emerald-500/20 px-1.5 py-0.5 text-[9.5px] font-semibold text-emerald-100 backdrop-blur-md">
                    <Sparkles className="h-2.5 w-2.5" />
                    <span>Real-Time</span>
                  </span>
                </div>

                <h4 className="mt-1 truncate text-[15px] font-extrabold tracking-tight text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.45)]">
                  {incomingCall.callerName}
                </h4>

                <p className="flex items-center gap-1 truncate text-[11px] font-medium text-white/85 drop-shadow-[0_1px_1px_rgba(0,0,0,0.35)]">
                  <ShieldCheck className="h-3 w-3 shrink-0 text-[#5EEAD4]" />
                  <span>
                    {incomingCall.mode === 'video'
                      ? 'Encrypted HD Video • Zero-Delay Ring'
                      : 'Encrypted HD Audio • Zero-Delay Ring'}
                  </span>
                </p>
              </div>
            </div>

            {/* Decline & Accept Glassmorphic Action Buttons */}
            <div className="relative z-10 flex items-center gap-2.5 shrink-0">
              <motion.button
                type="button"
                whileHover={{ scale: 1.08 }}
                whileTap={{ scale: 0.92 }}
                onClick={() => onDecline(incomingCall)}
                className="flex h-11 w-11 items-center justify-center rounded-full border border-white/30 bg-red-500/85 text-white shadow-[0_8px_22px_rgba(239,68,68,0.45),inset_0_1px_1px_rgba(255,255,255,0.4)] backdrop-blur-md transition-colors hover:bg-red-600 cursor-pointer"
                title="Decline Call"
                aria-label="Decline Call"
              >
                <PhoneOff className="h-5 w-5" />
              </motion.button>

              <motion.button
                type="button"
                whileHover={{ scale: 1.08 }}
                whileTap={{ scale: 0.92 }}
                onClick={() => {
                  unlockCallAudioOutput();
                  onAccept(incomingCall);
                }}
                className="flex h-11 items-center gap-1.5 rounded-full border border-white/40 bg-emerald-500/85 px-4 text-xs font-extrabold text-white shadow-[0_8px_24px_rgba(16,185,129,0.5),inset_0_1px_1px_rgba(255,255,255,0.45)] backdrop-blur-md transition-colors hover:bg-emerald-600 cursor-pointer"
                title="Accept Call"
                aria-label="Accept Call"
              >
                {incomingCall.mode === 'video' ? (
                  <Video className="h-4 w-4" />
                ) : (
                  <Phone className="h-4 w-4" />
                )}
                <span>Answer</span>
              </motion.button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
