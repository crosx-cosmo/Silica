'use client';

import * as React from 'react';
import { Lock, MessageSquarePlus, UserCheck, KeyRound, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { SilicaLogo } from '@/components/ui/silica-logo';

interface EmptyChatStateProps {
  onStartNewChat?: () => void;
  onOpenContacts?: () => void;
}

const SECURITY_PILLARS = [
  {
    icon: KeyRound,
    title: 'Zero Leakage',
    desc: 'High Security protection & strict participant privacy enforced at every step.',
  },
  {
    icon: UserCheck,
    title: 'Direct 1:1 & Calls',
    desc: 'Verified handle discovery with instant real-time sync & high quality calls.',
  },
  {
    icon: Lock,
    title: 'Media & Archives',
    desc: 'Private cloud media vault plus protected JSON & PDF local backups.',
  },
] as const;

export const EmptyChatState = React.memo(function EmptyChatState({
  onStartNewChat,
  onOpenContacts,
}: EmptyChatStateProps) {
  return (
    <div className="flex h-full w-full flex-col overflow-hidden rounded-2xl border border-[#ECEAF7] bg-white shadow-xs dark:border-[#242236] dark:bg-[#13131D]">
      {/* Pastel Lavender-Orchid Top Accent Bar matching Active Chat Header height (h-[4rem]) */}
      <div className="flex h-[4rem] shrink-0 items-center justify-between border-b border-[#EDE6FA] bg-gradient-to-r from-[#FAF9FF] via-[#F2EAFF] to-[#E2C0FA] px-5 dark:border-white/8 dark:from-[#1B1A2B] dark:via-[#241F3B] dark:to-[#32214A]">
        <div className="flex items-center gap-3">
          <SilicaLogo size="md" />
          <div className="text-left">
            <p className="text-sm font-bold tracking-tight text-[#1D1B2B] dark:text-white">
              Silica Workspace
            </p>
            <p className="text-[0.6875rem] font-medium text-[#665F85] dark:text-[#BDB6DC]">
              High Security Private Messaging
            </p>
          </div>
        </div>
      </div>

      {/* Main Geometric Lattice Body */}
      <div className="bg-chat-lattice flex flex-1 flex-col items-center justify-between overflow-y-auto p-6 sm:p-8 text-center select-none">
        <div aria-hidden="true" />

        <div className="mx-auto flex max-w-[30rem] flex-col items-center">
          <div className="relative mb-5 inline-flex items-center justify-center">
            <SilicaLogo size="hero" />
          </div>

          <h2 className="text-xl font-bold tracking-tight text-[#1D1B2B] dark:text-white">
            Silica Private &amp; Protected Messaging
          </h2>

          <p className="mt-2 max-w-[26rem] text-xs sm:text-sm leading-relaxed text-[#6E6987] dark:text-[#9D98B5]">
            Select an existing conversation from your list or start a new direct 1:1 thread protected by High Security message locks and strict access controls.
          </p>

          {/* Equal-height Security Pillars */}
          <div className="mt-6 grid w-full grid-cols-1 gap-2.5 sm:grid-cols-3 text-left">
            {SECURITY_PILLARS.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="flex flex-col justify-between rounded-2xl border border-[#ECEAF7] bg-white/95 p-3.5 shadow-2xs transition-colors duration-150 hover:border-[#A855F7]/45 dark:border-[#27253B] dark:bg-[#191826]/95 dark:hover:border-[#A855F7]/45"
                >
                  <div className="flex items-center gap-2 text-xs font-bold text-[#1D1B2B] dark:text-white">
                    <Icon className="h-3.5 w-3.5 shrink-0 text-[#7A68F0]" />
                    <span>{item.title}</span>
                  </div>
                  <p className="mt-1.5 text-[0.6875rem] leading-relaxed text-[#7D7896] dark:text-[#9894B0]">
                    {item.desc}
                  </p>
                </div>
              );
            })}
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
            <Button
              variant="default"
              size="sm"
              onClick={onStartNewChat}
              className="gap-2 rounded-full px-5 h-9 text-xs font-semibold"
            >
              <MessageSquarePlus className="h-4 w-4" />
              <span>Start Conversation</span>
            </Button>

            <Button
              variant="outline"
              size="sm"
              onClick={onOpenContacts}
              className="gap-2 rounded-full px-5 h-9 text-xs font-semibold"
            >
              <UserCheck className="h-4 w-4" />
              <span>Browse Contacts</span>
            </Button>
          </div>
        </div>

        {/* Luxury Footer Watermark */}
        <footer className="mt-6 inline-flex items-center gap-2 rounded-full border border-[#E5E0FA] bg-white/85 px-3.5 py-1.5 text-[0.6875rem] font-medium text-[#5E587D] shadow-2xs backdrop-blur-xs dark:border-white/10 dark:bg-[#191828]/85 dark:text-[#BDB7D8]">
          <Sparkles className="h-3 w-3 text-[#A855F7] dark:text-[#D9F99D]" />
          <span>
            Silica Messenger · Powerd By{' '}
            <strong className="font-bold text-[#1D1B2B] dark:text-white">
              CrosX Dev Studio
            </strong>
          </span>
        </footer>
      </div>
    </div>
  );
});
