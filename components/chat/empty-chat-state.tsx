'use client';

import * as React from 'react';
import { Shield, Lock, MessageSquarePlus, UserCheck, KeyRound, Sparkles } from 'lucide-react';
import { motion } from 'motion/react';
import { Button } from '@/components/ui/button';

interface EmptyChatStateProps {
  onStartNewChat?: () => void;
  onOpenContacts?: () => void;
}

export function EmptyChatState({ onStartNewChat, onOpenContacts }: EmptyChatStateProps) {
  return (
    <div className="flex h-full w-full flex-col overflow-hidden rounded-[1rem] border border-[#ECEAF7] bg-white shadow-xs dark:border-[#242236] dark:bg-[#13131D]">
      {/* Pastel Lavender-Orchid Top Accent Bar matching Active Chat Header */}
      <div className="flex h-[4rem] items-center justify-between bg-gradient-to-r from-[#FAF9FF] via-[#F2EAFF] to-[#E2C0FA] px-[1.25rem] shrink-0 border-b border-[#EDE6FA] dark:from-[#1B1A2B] dark:via-[#241F3B] dark:to-[#32214A] dark:border-white/8">
        <div className="flex items-center gap-[0.75rem]">
          <motion.div
            whileHover={{ scale: 1.07, rotate: -4 }}
            className="flex h-[2.5rem] w-[2.5rem] items-center justify-center rounded-full bg-[#242235] text-white shadow-xs"
          >
            <Shield className="h-[1.125rem] w-[1.125rem]" strokeWidth={2.2} />
          </motion.div>
          <div className="text-left">
            <p className="text-[0.875rem] font-bold tracking-tight text-[#1D1B2B] dark:text-white">
              Silica Workspace
            </p>
            <p className="text-[0.6875rem] font-medium text-[#665F85] dark:text-[#BDB6DC]">
              End-to-End Private Messaging
            </p>
          </div>
        </div>
      </div>

      {/* Main Geometric Lattice Body */}
      <div className="bg-chat-lattice flex flex-1 flex-col items-center justify-between p-[1.5rem] sm:p-[2.25rem] text-center select-none overflow-y-auto">
        <div />

        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
          className="mx-auto flex max-w-[28rem] flex-col items-center"
        >
          <motion.div
            whileHover={{ scale: 1.06, y: -2 }}
            transition={{ type: 'spring', stiffness: 360, damping: 20 }}
            className="relative mb-[1.25rem] flex h-[4rem] w-[4rem] items-center justify-center rounded-[1rem] bg-gradient-to-br from-[#EFEAFF] to-[#DFD3FF] text-[#4C3EA8] ring-4 ring-white shadow-sm dark:from-[#26223D] dark:to-[#1E1B31] dark:text-[#C5BAFF] dark:ring-[#13131D]"
          >
            <Shield className="h-[2rem] w-[2rem]" strokeWidth={1.9} />
            <div className="absolute -bottom-[0.375rem] -right-[0.375rem] flex h-[1.5rem] w-[1.5rem] items-center justify-center rounded-full bg-[#242235] text-[#D9F99D] shadow-xs">
              <Lock className="h-[0.75rem] w-[0.75rem]" strokeWidth={2.3} />
            </div>
          </motion.div>

          <h2 className="text-[1.25rem] font-bold tracking-tight text-[#1D1B2B] dark:text-white">
            Silica Private &amp; Encrypted Messaging
          </h2>

          <p className="mt-[0.5rem] text-[0.75rem] sm:text-[0.875rem] leading-relaxed text-[#6E6987] dark:text-[#9D98B5]">
            Select an existing conversation from your list or start a new direct 1:1 thread protected by SubtleCrypto AES-256-GCM encryption and strict Row Level Security.
          </p>

          {/* Compact Security Pillars with Hover Micro-Animations */}
          <div className="mt-[1.75rem] grid w-full grid-cols-1 gap-[0.625rem] sm:grid-cols-3 text-left">
            {[
              {
                icon: KeyRound,
                title: 'Zero Leakage',
                desc: 'SubtleCrypto E2EE & participant isolation enforced at the database layer.',
              },
              {
                icon: UserCheck,
                title: 'Direct 1:1 & Calls',
                desc: 'Verified handle discovery with instant real-time sync & encrypted calls.',
              },
              {
                icon: Lock,
                title: 'Media & Archives',
                desc: 'Private R2 media vault plus encrypted JSON & PDF local archival.',
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <motion.div
                  key={item.title}
                  whileHover={{ y: -3, scale: 1.015 }}
                  transition={{ type: 'spring', stiffness: 380, damping: 24 }}
                  className="rounded-[1rem] border border-[#ECEAF7] bg-white/95 p-[0.875rem] shadow-2xs transition-colors hover:border-[#A855F7]/45 dark:border-[#27253B] dark:bg-[#191826]/95 dark:hover:border-[#A855F7]/45"
                >
                  <div className="flex items-center gap-[0.5rem] text-[0.75rem] font-bold text-[#1D1B2B] dark:text-white">
                    <Icon className="h-[0.875rem] w-[0.875rem] text-[#7A68F0]" />
                    <span>{item.title}</span>
                  </div>
                  <p className="mt-[0.25rem] text-[0.6875rem] leading-relaxed text-[#7D7896] dark:text-[#9894B0]">
                    {item.desc}
                  </p>
                </motion.div>
              );
            })}
          </div>

          <div className="mt-[1.75rem] flex flex-wrap items-center justify-center gap-[0.625rem]">
            <motion.div whileHover={{ scale: 1.03 }} whileTap={{ scale: 0.97 }}>
              <Button
                variant="default"
                size="sm"
                onClick={onStartNewChat}
                className="gap-[0.5rem] rounded-full px-[1.25rem] h-[2.25rem] text-[0.75rem] font-semibold"
              >
                <MessageSquarePlus className="h-[1rem] w-[1rem]" />
                <span>Start Conversation</span>
              </Button>
            </motion.div>

            <motion.div whileHover={{ scale: 1.03 }} whileTap={{ scale: 0.97 }}>
              <Button
                variant="outline"
                size="sm"
                onClick={onOpenContacts}
                className="gap-[0.5rem] rounded-full px-[1.25rem] h-[2.25rem] text-[0.75rem] font-semibold"
              >
                <UserCheck className="h-[1rem] w-[1rem]" />
                <span>Browse Contacts</span>
              </Button>
            </motion.div>
          </div>
        </motion.div>

        {/* Luxury Footer Watermark */}
        <motion.footer
          whileHover={{ scale: 1.02 }}
          className="mt-[1.5rem] inline-flex items-center gap-[0.5rem] rounded-full border border-[#E5E0FA] bg-white/85 px-[0.875rem] py-[0.375rem] text-[0.6875rem] font-medium text-[#5E587D] shadow-2xs backdrop-blur-xs dark:border-white/10 dark:bg-[#191828]/85 dark:text-[#BDB7D8]"
        >
          <Sparkles className="h-[0.75rem] w-[0.75rem] text-[#A855F7] dark:text-[#D9F99D]" />
          <span>
            Silica Messenger · Powerd By{' '}
            <strong className="font-bold text-[#1D1B2B] dark:text-white">
              CrosX Dev Studio
            </strong>
          </span>
        </motion.footer>
      </div>
    </div>
  );
}
