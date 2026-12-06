'use client';

import * as React from 'react';
import { Phone, PhoneOff, Video, ShieldCheck, Sparkles } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { Avatar } from '@/components/ui/avatar';
import {
  unlockCallAudioOutput,
  type CallSessionDoc,
} from '@/lib/services/call-service';
import { playIncomingCallSfx, playCallDisconnectSfx } from '@/lib/services/sound-fx';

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
  React.useEffect(() => {
    if (!incomingCall) return;

    const triggerRingChime = () => {
      playIncomingCallSfx();
      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        try {
          navigator.vibrate([220, 100, 220]);
        } catch {
          // Ignore vibration permission blocks
        }
      }
    };

    triggerRingChime();
    const ringTimer = window.setInterval(triggerRingChime, 2100);
    return () => window.clearInterval(ringTimer);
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
            className="pointer-events-auto relative flex w-full max-w-[29rem] items-center justify-between gap-3.5 overflow-hidden rounded-[1.85rem] border border-white/30 bg-[#110E22]/90 p-4 text-white shadow-[0_28px_72px_rgba(6,5,18,0.78),0_0_0_1px_rgba(255,255,255,0.14),inset_0_1px_2px_rgba(255,255,255,0.38)] backdrop-blur-3xl backdrop-saturate-200 dark:border-white/25 dark:bg-[#0D0A1C]/92"
          >
            {/* High-Contrast Luxury Glassmorphism Specular Layers & Neon Aura Orbs */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-gradient-to-br from-[#6D5CE7]/28 via-[#15112A]/60 to-[#090714]/85"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -left-10 -top-10 h-36 w-36 rounded-full bg-[#A855F7]/40 blur-2xl"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -bottom-10 -right-8 h-36 w-36 rounded-full bg-[#00F0FF]/35 blur-2xl"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-6 top-0 h-[1.5px] bg-gradient-to-r from-transparent via-white/90 to-transparent"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-10 bottom-0 h-[1px] bg-gradient-to-r from-transparent via-[#00F0FF]/55 to-transparent"
            />

            {/* Caller Identity + Live Pulsing Glass Ring */}
            <div className="relative z-10 flex items-center gap-3.5 min-w-0">
              <div className="relative shrink-0">
                <span className="absolute -inset-1.5 animate-ping rounded-full bg-gradient-to-r from-[#A855F7]/55 via-[#00F0FF]/55 to-[#10B981]/55 duration-1000" />
                <span className="absolute -inset-0.5 rounded-full bg-gradient-to-tr from-[#FF0055] via-[#00F0FF] to-[#00FF88] opacity-95 blur-[1.5px]" />
                <div className="relative rounded-full ring-2 ring-white/80 shadow-md">
                  <Avatar
                    size="lg"
                    src={incomingCall.callerAvatar || null}
                    fallbackText={incomingCall.callerName}
                    status="online"
                  />
                </div>
              </div>

              <div className="min-w-0 space-y-0.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="inline-flex items-center gap-1 rounded-full border border-white/35 bg-white/18 px-2.5 py-0.5 text-[0.625rem] font-extrabold uppercase tracking-wider text-white shadow-xs backdrop-blur-md">
                    {incomingCall.mode === 'video' ? (
                      <>
                        <Video className="h-3 w-3 text-[#2DD4BF]" />
                        <span className="text-white">Live HD Video</span>
                      </>
                    ) : (
                      <>
                        <Phone className="h-3 w-3 text-[#D9F99D]" />
                        <span className="text-white">Live HD Voice</span>
                      </>
                    )}
                  </span>
                  <span className="inline-flex items-center gap-0.5 rounded-full border border-emerald-300/50 bg-emerald-500/30 px-2 py-0.5 text-[0.59375rem] font-extrabold text-emerald-100 shadow-2xs backdrop-blur-md">
                    <Sparkles className="h-2.5 w-2.5 text-emerald-200" />
                    <span>Encrypted</span>
                  </span>
                </div>

                <h4 className="truncate text-[1rem] font-black tracking-tight text-white [text-shadow:0_2px_8px_rgba(0,0,0,0.75)]">
                  {incomingCall.callerName}
                </h4>

                <p className="flex items-center gap-1 truncate text-[0.71875rem] font-semibold text-[#E8E4FF] [text-shadow:0_1px_4px_rgba(0,0,0,0.7)]">
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#2DD4BF]" />
                  <span>
                    {incomingCall.mode === 'video'
                      ? 'incoming 1080p video call • verify & answer'
                      : 'incoming studio voice call • verify & answer'}
                  </span>
                </p>
              </div>
            </div>

            {/* Decline & Accept Glassmorphic Action Buttons */}
            <div className="relative z-10 flex items-center gap-2.5 shrink-0">
              <motion.button
                type="button"
                whileHover={{ scale: 1.07 }}
                whileTap={{ scale: 0.92 }}
                onClick={() => {
                  playCallDisconnectSfx(true);
                  onDecline(incomingCall);
                }}
                className="flex h-11 w-11 items-center justify-center rounded-full border border-red-300/45 bg-gradient-to-b from-red-500 to-red-600 text-white shadow-[0_10px_24px_rgba(239,68,68,0.55),inset_0_1px_1px_rgba(255,255,255,0.45)] transition-all hover:from-red-600 hover:to-red-700 cursor-pointer"
                title="Decline Call"
                aria-label="Decline Call"
              >
                <PhoneOff className="h-5 w-5" />
              </motion.button>

              <motion.button
                type="button"
                whileHover={{ scale: 1.06 }}
                whileTap={{ scale: 0.92 }}
                onClick={() => {
                  unlockCallAudioOutput();
                  onAccept(incomingCall);
                }}
                className="flex h-11 items-center gap-1.5 rounded-full border border-emerald-200/55 bg-gradient-to-b from-emerald-400 via-emerald-500 to-emerald-600 px-4 text-xs font-black tracking-wide text-white shadow-[0_10px_26px_rgba(16,185,129,0.6),inset_0_1px_1.5px_rgba(255,255,255,0.55)] transition-all hover:from-emerald-500 hover:to-emerald-700 cursor-pointer"
                title="Accept Call"
                aria-label="Accept Call"
              >
                {incomingCall.mode === 'video' ? (
                  <Video className="h-4 w-4 fill-white/20" />
                ) : (
                  <Phone className="h-4 w-4 fill-white/20" />
                )}
                <span className="[text-shadow:0_1px_2px_rgba(0,0,0,0.4)]">Answer</span>
              </motion.button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
