'use client';

import * as React from 'react';
import { Phone, PhoneOff, Video, Lock } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { Avatar } from '@/components/ui/avatar';
import { unlockCallAudioOutput, type CallSessionDoc } from '@/lib/services/call-service';

interface IncomingCallBannerProps {
  incomingCall: CallSessionDoc | null;
  onAccept: (call: CallSessionDoc) => void;
  onDecline: (call: CallSessionDoc) => void;
}

/**
 * Luxury incoming audio/video call overlay with synthesized Web Audio API ringtone chime.
 */
export function IncomingCallBanner({
  incomingCall,
  onAccept,
  onDecline,
}: IncomingCallBannerProps) {
  const activeCallId = incomingCall?.callId || null;

  // Synthesize a gentle, non-intrusive dual-tone harmonic ringtone loop while ringing
  React.useEffect(() => {
    if (!activeCallId) return;

    let audioCtx: AudioContext | null = null;
    let intervalId: number | null = null;

    const playRingChime = () => {
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext })
            .webkitAudioContext;
        if (!AudioCtx) return;
        if (!audioCtx || audioCtx.state === 'closed') {
          audioCtx = new AudioCtx();
        }
        if (audioCtx.state === 'suspended') {
          void audioCtx.resume().catch(() => {});
        }

        const now = audioCtx.currentTime;
        const notes = [523.25, 659.25, 783.99]; // C5 - E5 - G5 chord chime

        notes.forEach((freq, idx) => {
          if (!audioCtx) return;
          const osc = audioCtx.createOscillator();
          const gain = audioCtx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq, now + idx * 0.12);

          gain.gain.setValueAtTime(0.0001, now + idx * 0.12);
          gain.gain.exponentialRampToValueAtTime(0.06, now + idx * 0.12 + 0.04);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.12 + 0.45);

          osc.connect(gain);
          gain.connect(audioCtx.destination);
          osc.start(now + idx * 0.12);
          osc.stop(now + idx * 0.12 + 0.48);
        });
      } catch {
        // Autoplay restriction before interaction; visual pulse still alerts user
      }
    };

    playRingChime();
    intervalId = window.setInterval(playRingChime, 2600);

    return () => {
      if (intervalId !== null) {
        window.clearInterval(intervalId);
      }
      if (audioCtx && audioCtx.state !== 'closed') {
        void audioCtx.close().catch(() => {});
      }
    };
  }, [activeCallId]);

  return (
    <AnimatePresence>
      {incomingCall && (
        <motion.div
          key={incomingCall.callId}
          initial={{ opacity: 0, y: -24, scale: 0.94 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -20, scale: 0.94 }}
          transition={{ type: 'spring', stiffness: 380, damping: 28 }}
          className="fixed inset-x-0 top-[0.875rem] z-[110] mx-auto flex w-[94%] max-w-[26rem] flex-col gap-[0.875rem] rounded-[1.5rem] border border-[#A855F7]/45 bg-[#12101F]/95 p-[1.125rem] text-white shadow-[0_24px_70px_rgba(168,85,247,0.38)] backdrop-blur-xl"
          role="alertdialog"
          aria-labelledby="incoming-call-title"
          aria-describedby="incoming-call-desc"
        >
          {/* Top E2EE Call Badge */}
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-[0.375rem] rounded-full border border-[#A855F7]/40 bg-[#A855F7]/15 px-[0.6875rem] py-[0.1875rem] text-[0.65rem] font-bold uppercase tracking-wider text-[#E9D5FF]">
              <span className="h-[0.4375rem] w-[0.4375rem] rounded-full bg-[#A855F7] shadow-[0_0_8px_2px_rgba(168,85,247,0.95)] animate-ping" />
              <span>
                Incoming {incomingCall.mode === 'video' ? 'Video' : 'Voice'} Call
              </span>
            </span>

            <span className="inline-flex items-center gap-[0.25rem] text-[0.65rem] font-medium text-[#D9F99D]">
              <Lock className="h-[0.6875rem] w-[0.6875rem]" />
              <span>E2EE WebRTC</span>
            </span>
          </div>

          {/* Caller Identity */}
          <div className="flex items-center gap-[0.875rem]">
            <div className="relative shrink-0">
              <div className="absolute -inset-1.5 rounded-full bg-[#A855F7]/30 blur-sm animate-pulse" />
              <div className="relative rounded-full ring-2 ring-[#A855F7]">
                <Avatar
                  src={incomingCall.callerAvatar || null}
                  fallbackText={incomingCall.callerName}
                  size="lg"
                  status="online"
                  showStatus
                />
              </div>
            </div>

            <div className="min-w-0 flex-1">
              <h3
                id="incoming-call-title"
                className="truncate text-[1rem] font-bold tracking-tight text-white"
              >
                {incomingCall.callerName}
              </h3>
              <p
                id="incoming-call-desc"
                className="truncate text-[0.75rem] text-[#C4BEE0]"
              >
                {incomingCall.mode === 'video'
                  ? 'Requesting encrypted HD video & audio session...'
                  : 'Requesting encrypted HD voice session...'}
              </p>
            </div>
          </div>

          {/* Accept / Decline Buttons */}
          <div className="grid grid-cols-2 gap-[0.625rem]">
            <motion.button
              type="button"
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.96 }}
              onClick={() => onDecline(incomingCall)}
              className="flex h-[2.625rem] items-center justify-center gap-[0.5rem] rounded-[0.875rem] bg-red-500/90 px-[0.875rem] text-[0.8125rem] font-bold text-white shadow-[0_6px_20px_rgba(239,68,68,0.35)] hover:bg-red-600 transition-colors cursor-pointer"
            >
              <PhoneOff className="h-[1rem] w-[1rem]" />
              <span>Decline</span>
            </motion.button>

            <motion.button
              type="button"
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.96 }}
              onClick={() => {
                unlockCallAudioOutput();
                onAccept(incomingCall);
              }}
              className="flex h-[2.625rem] items-center justify-center gap-[0.5rem] rounded-[0.875rem] bg-emerald-500 px-[0.875rem] text-[0.8125rem] font-bold text-white shadow-[0_6px_20px_rgba(16,185,129,0.45)] hover:bg-emerald-600 transition-colors cursor-pointer"
            >
              {incomingCall.mode === 'video' ? (
                <Video className="h-[1rem] w-[1rem]" />
              ) : (
                <Phone className="h-[1rem] w-[1rem]" />
              )}
              <span>Accept</span>
            </motion.button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
