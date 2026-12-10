'use client';

import React, { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  KeyRound,
  Lock,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  X,
} from 'lucide-react';
import {
  generateConversationSafetyFingerprint,
  setConversationSafetyVerified,
  type ConversationSafetyFingerprint,
} from '@/lib/crypto/e2ee-service';
import type { UserProfile } from '@/types/database.types';

interface SafetyNumberModalProps {
  isOpen: boolean;
  onClose: () => void;
  conversationId: string;
  conversationTitle: string;
  participants: string[];
  participantProfiles?: UserProfile[];
  currentUserId: string;
}

export function SafetyNumberModal({
  isOpen,
  onClose,
  conversationId,
  conversationTitle,
  participants,
  participantProfiles = [],
  currentUserId,
}: SafetyNumberModalProps) {
  const [fingerprint, setFingerprint] = useState<ConversationSafetyFingerprint | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [isVerified, setIsVerified] = useState(false);

  const loadFingerprint = async () => {
    if (!conversationId) return;
    setIsLoading(true);
    try {
      const fp = await generateConversationSafetyFingerprint(conversationId, participants);
      setFingerprint(fp);
      setIsVerified(fp.isPeerVerified);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen && conversationId) {
      queueMicrotask(() => {
        void loadFingerprint();
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, conversationId]);

  if (!isOpen) return null;

  const handleCopy = async () => {
    if (!fingerprint) return;
    try {
      await navigator.clipboard.writeText(fingerprint.formattedNumber);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const handleToggleVerified = () => {
    const next = !isVerified;
    setIsVerified(next);
    setConversationSafetyVerified(conversationId, next);
  };

  const getUserDisplayName = (uid: string) => {
    if (uid === currentUserId) return 'You (This Account)';
    const found = participantProfiles.find((p) => p.id === uid);
    return found?.display_name || found?.username || `User ${uid.slice(0, 8)}`;
  };

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/75 p-4 backdrop-blur-md"
      onClick={onClose}
    >
      <div
        className="relative flex max-h-[90dvh] w-full max-w-[30rem] flex-col overflow-hidden rounded-[1.5rem] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-primary)] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-[1rem] font-bold leading-tight">Verify Safety Number</h3>
              <p className="text-[0.75rem] text-[var(--text-muted)]">
                High Security Device Verification • {conversationTitle}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            aria-label="Close safety number modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          <p className="text-[0.8125rem] leading-relaxed text-[var(--text-secondary)]">
            If the 60-digit safety number below matches the number shown on your contact&apos;s
            device, you can be certain your conversation is protected with authentic
            device security keys.
          </p>

          {/* 60-Digit Safety Number Grid */}
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
            <div className="mb-3 flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-[0.6875rem] font-semibold tracking-wider text-emerald-400 uppercase">
                <Lock className="h-3.5 w-3.5" />
                60-Digit Safety Number
              </span>
              <button
                type="button"
                onClick={() => void loadFingerprint()}
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[0.6875rem] font-medium text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
              >
                <RefreshCw className={`h-3 w-3 ${isLoading ? 'animate-spin' : ''}`} />
                Refresh
              </button>
            </div>

            {fingerprint ? (
              <>
                <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4">
                  {fingerprint.blocks.map((block, idx) => (
                    <div
                      key={`${block}_${idx}`}
                      className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] py-2 text-center font-mono text-[0.9375rem] font-bold tracking-widest text-[var(--text-primary)]"
                    >
                      {block}
                    </div>
                  ))}
                </div>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-3 text-[0.75rem]">
                  <span className="font-mono text-[var(--text-muted)]">
                    Security Code: {fingerprint.hexFingerprint}
                  </span>
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 text-[0.75rem] font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)]"
                  >
                    {copied ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        Copy Number
                      </>
                    )}
                  </button>
                </div>
              </>
            ) : (
              <div className="py-8 text-center text-[0.8125rem] text-[var(--text-muted)]">
                Computing device safety number…
              </div>
            )}
          </div>

          {/* Published Participant Device Security Keys */}
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
            <div className="mb-2.5 flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-[0.6875rem] font-semibold tracking-wider text-[var(--text-muted)] uppercase">
                <KeyRound className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
                Verified Participant Devices
              </span>
              <span className="text-[0.6875rem] text-[var(--text-muted)]">
                {fingerprint?.participantDevices.length || 0} device(s)
              </span>
            </div>

            <div className="space-y-2">
              {fingerprint && fingerprint.participantDevices.length > 0 ? (
                fingerprint.participantDevices.map((dev) => {
                  const isThisDevice = dev.deviceId === fingerprint.localDeviceId;
                  return (
                    <div
                      key={`${dev.uid}_${dev.deviceId}`}
                      className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <Smartphone className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]" />
                          <span className="truncate text-[0.8125rem] font-semibold text-[var(--text-primary)]">
                            {getUserDisplayName(dev.uid)}
                          </span>
                          {isThisDevice && (
                            <span className="rounded-md bg-emerald-500/15 px-1.5 py-0.5 text-[0.625rem] font-bold text-emerald-400">
                              This Device
                            </span>
                          )}
                        </div>
                        <p className="truncate font-mono text-[0.6875rem] text-[var(--text-muted)]">
                          ID: {dev.deviceId} • Key: {dev.thumbprint}
                        </p>
                      </div>
                      <span className="shrink-0 rounded-md border border-[var(--border-subtle)] px-2 py-0.5 font-mono text-[0.6875rem] text-[var(--text-secondary)]">
                        Protected
                      </span>
                    </div>
                  );
                })
              ) : (
                <p className="text-[0.75rem] text-[var(--text-muted)]">
                  Waiting for contact devices to connect…
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Footer Verify Action */}
        <div className="flex items-center justify-between gap-3 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] px-5 py-3.5">
          <button
            type="button"
            onClick={handleToggleVerified}
            className={`inline-flex flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-[0.8125rem] font-semibold transition-all ${
              isVerified
                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                : 'bg-[var(--accent-primary)] text-white hover:opacity-95'
            }`}
          >
            <CheckCircle2 className="h-4 w-4" />
            {isVerified ? 'Safety Number Verified' : 'Mark Safety Number as Verified'}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-[var(--border-subtle)] px-4 py-2.5 text-[0.8125rem] font-semibold text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)]"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
