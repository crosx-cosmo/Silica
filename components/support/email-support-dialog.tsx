'use client';

import * as React from 'react';
import {
  Send,
  Copy,
  Check,
  ShieldCheck,
  Sparkles,
  ExternalLink,
  AlertCircle,
  HelpCircle,
  Video,
  KeyRound,
  Lock,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { Dialog } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { SilicaLogo } from '@/components/ui/silica-logo';
import { useAuth } from '@/hooks/use-auth';
import { useTheme } from '@/components/theme-provider';
import { toast } from 'sonner';

export interface EmailSupportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

type SupportCategory =
  | 'calling'
  | 'verification'
  | 'e2ee_passkey'
  | 'face_filters'
  | 'general';

type SupportPriority = 'Normal' | 'High' | 'Urgent';

const SUPPORT_EMAIL_PRIMARY = 'contact@crosx.in';

const CATEGORIES: Array<{
  id: SupportCategory;
  label: string;
  defaultSubject: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: 'calling',
    label: 'Audio & Video Call',
    defaultSubject: '[Silica Call Support] Audio / Video Call Assistance',
    icon: Video,
  },
  {
    id: 'verification',
    label: 'Account & Email Auth',
    defaultSubject: '[Silica Account] Handle / Email Verification Support',
    icon: KeyRound,
  },
  {
    id: 'e2ee_passkey',
    label: 'High Security & Passkeys',
    defaultSubject: '[Silica Security] Biometric Vault / Security Inquiry',
    icon: Lock,
  },
  {
    id: 'face_filters',
    label: 'AR Face Filters',
    defaultSubject: '[Silica AR Studio] Video Call Face Filters Feedback',
    icon: Sparkles,
  },
  {
    id: 'general',
    label: 'General / Bug Report',
    defaultSubject: '[Silica Support] General Assistance & Feedback',
    icon: HelpCircle,
  },
];

export function EmailSupportDialog({ open, onOpenChange }: EmailSupportDialogProps) {
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Contact Support"
      description="Direct encrypted email support with the Silica & CrosX Dev Studio engineering team."
      className="max-w-md w-full max-h-[90vh] overflow-y-auto rounded-3xl p-6"
    >
      {open && <EmailSupportForm onClose={() => onOpenChange(false)} />}
    </Dialog>
  );
}

function EmailSupportForm({ onClose }: { onClose: () => void }) {
  const { user, profile } = useAuth();
  const { resolvedTheme } = useTheme();

  const [category, setCategory] = React.useState<SupportCategory>('calling');
  const [priority, setPriority] = React.useState<SupportPriority>('Normal');
  const [subject, setSubject] = React.useState(CATEGORIES[0].defaultSubject);
  const [message, setMessage] = React.useState('');
  const [includeDiagnostics, setIncludeDiagnostics] = React.useState(true);
  const [copiedEmail, setCopiedEmail] = React.useState(false);
  const [dispatchedState, setDispatchedState] = React.useState<'idle' | 'sent'>('idle');
  const [ticketId] = React.useState(() =>
    `SIL-${Date.now().toString(36).toUpperCase().slice(-6)}`
  );

  const handleSelectCategory = (cat: (typeof CATEGORIES)[number]) => {
    setCategory(cat.id);
    setSubject(cat.defaultSubject);
  };

  const formattedEmailBody = React.useMemo(() => {
    const senderHandle = profile?.username ? `@${profile.username}` : 'Unassigned';
    const senderName = profile?.display_name || user?.displayName || 'Silica User';
    const senderEmail = user?.email || 'Authenticated User';

    const lines = [
      `Silica Support Ticket: ${ticketId}`,
      `Support Channel: ${SUPPORT_EMAIL_PRIMARY}`,
      `Priority: ${priority}`,
      `Category: ${CATEGORIES.find((c) => c.id === category)?.label || category}`,
      `Sender: ${senderName} (${senderHandle})`,
      `Registered Email: ${senderEmail}`,
      '--------------------------------------------------',
      '',
      message.trim() || '[Please describe your issue or feedback here]',
      '',
    ];

    if (includeDiagnostics) {
      const ua = typeof navigator !== 'undefined' ? navigator.userAgent : 'Web Client';
      lines.push(
        '--------------------------------------------------',
        'Client Environment Diagnostics (Read-Only):',
        `• Theme Mode: ${resolvedTheme}`,
        `• User UID: ${user?.id || 'N/A'}`,
        `• Read Receipts Enabled: ${profile?.read_receipts_enabled !== false ? 'Yes' : 'No'}`,
        `• Browser / OS: ${ua}`,
        `• Timestamp (UTC): ${new Date().toISOString()}`
      );
    }

    return lines.join('\n');
  }, [
    ticketId,
    priority,
    category,
    profile?.username,
    profile?.display_name,
    profile?.read_receipts_enabled,
    user?.displayName,
    user?.email,
    user?.id,
    message,
    includeDiagnostics,
    resolvedTheme,
  ]);

  const buildMailtoHref = () => {
    const cleanSub = `${subject.trim()} [${ticketId}]`;
    return `mailto:${SUPPORT_EMAIL_PRIMARY}?subject=${encodeURIComponent(
      cleanSub
    )}&body=${encodeURIComponent(formattedEmailBody)}`;
  };

  const buildGmailComposeHref = () => {
    const cleanSub = `${subject.trim()} [${ticketId}]`;
    return `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(
      SUPPORT_EMAIL_PRIMARY
    )}&su=${encodeURIComponent(cleanSub)}&body=${encodeURIComponent(
      formattedEmailBody
    )}`;
  };

  const handleDispatchDefaultEmail = (e: React.FormEvent) => {
    e.preventDefault();
    if (!message.trim()) {
      toast.error('Please enter a brief description of your request before sending.');
      return;
    }

    const link = document.createElement('a');
    link.href = buildMailtoHref();
    link.rel = 'noopener noreferrer';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    setDispatchedState('sent');
    toast.success(`Email Support Ticket ${ticketId} prepared for ${SUPPORT_EMAIL_PRIMARY}!`);
  };

  const handleCopyFullSupportEmail = async () => {
    try {
      const fullPayload = `To: ${SUPPORT_EMAIL_PRIMARY}\nSubject: ${subject.trim()} [${ticketId}]\n\n${formattedEmailBody}`;
      await navigator.clipboard.writeText(fullPayload);
      setCopiedEmail(true);
      toast.success(`Support email (${SUPPORT_EMAIL_PRIMARY}) & diagnostic ticket copied!`);
      window.setTimeout(() => setCopiedEmail(false), 2400);
    } catch {
      toast.error('Failed to copy email content.');
    }
  };

  return (
    <div className="space-y-4 text-left">
      {/* Clean Mascot Header Card (Zero Overlapping Pill Over Bird Logo) */}
      <div className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-gradient-to-r from-violet-50/90 via-indigo-50/70 to-violet-50/90 p-3.5 dark:border-slate-800 dark:from-slate-900 dark:via-slate-800/80 dark:to-slate-900">
        <div className="flex items-center gap-3 min-w-0">
          <SilicaLogo size="md" />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-extrabold tracking-tight text-slate-900 dark:text-white truncate">
                {SUPPORT_EMAIL_PRIMARY}
              </span>
              <span className="font-mono text-[0.625rem] font-semibold text-violet-600 dark:text-violet-300">
                #{ticketId}
              </span>
            </div>
            <p className="mt-0.5 text-[0.6875rem] text-slate-500 dark:text-slate-400 truncate">
              Replies sent to {user?.email || 'your verified email'}
            </p>
          </div>
        </div>

        <motion.button
          type="button"
          whileHover={{ scale: 1.04 }}
          whileTap={{ scale: 0.95 }}
          onClick={() => void handleCopyFullSupportEmail()}
          className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-xl border border-violet-200 bg-white px-2.5 text-[0.6875rem] font-semibold text-violet-700 shadow-2xs hover:bg-violet-50 dark:border-slate-700 dark:bg-slate-800 dark:text-violet-200 cursor-pointer"
          title="Copy email address & ticket payload"
        >
          {copiedEmail ? (
            <>
              <Check className="h-3.5 w-3.5 text-emerald-500" />
              <span>Copied</span>
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" />
              <span>Copy</span>
            </>
          )}
        </motion.button>
      </div>

      {/* 1. Select Support Topic — Balanced 2-Column Grid of Pill Buttons */}
      <div className="space-y-2">
        <label className="block text-[0.6875rem] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          1. Select Support Topic
        </label>
        <div className="grid grid-cols-2 gap-2">
          {CATEGORIES.map((cat, idx) => {
            const Icon = cat.icon;
            const isSelected = category === cat.id;
            const isLastOdd = CATEGORIES.length % 2 === 1 && idx === CATEGORIES.length - 1;
            return (
              <motion.button
                key={cat.id}
                type="button"
                whileHover={{ y: -1 }}
                whileTap={{ scale: 0.97 }}
                onClick={() => handleSelectCategory(cat)}
                className={`flex items-center justify-center gap-2 rounded-full border px-3 py-2.5 text-xs font-semibold transition-all cursor-pointer ${
                  isLastOdd ? 'col-span-2' : ''
                } ${
                  isSelected
                    ? 'border-violet-600 bg-gradient-to-r from-violet-600 to-indigo-600 text-white shadow-sm'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-violet-300 hover:bg-violet-50/50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-slate-700'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{cat.label}</span>
              </motion.button>
            );
          })}
        </div>
      </div>

      {/* Ticket Priority Level */}
      <div className="flex items-center justify-between gap-2 rounded-2xl border border-slate-200/80 bg-slate-50/80 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-900/70">
        <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
          Ticket Priority
        </span>
        <div className="inline-flex items-center gap-1 rounded-full bg-slate-200/80 p-0.5 dark:bg-slate-800">
          {(['Normal', 'High', 'Urgent'] as SupportPriority[]).map((level) => {
            const active = priority === level;
            return (
              <button
                key={level}
                type="button"
                onClick={() => setPriority(level)}
                className={`rounded-full px-3 py-1 text-[0.6875rem] font-semibold transition-all cursor-pointer ${
                  active
                    ? level === 'Urgent'
                      ? 'bg-red-600 text-white shadow-2xs'
                      : 'bg-violet-600 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                {level}
              </button>
            );
          })}
        </div>
      </div>

      {/* Email Form */}
      <form onSubmit={handleDispatchDefaultEmail} className="space-y-3.5">
        <div className="space-y-1.5">
          <label
            htmlFor="support-email-subject"
            className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
          >
            Email Subject
          </label>
          <Input
            id="support-email-subject"
            type="text"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            required
            className="h-10 rounded-xl text-xs"
          />
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label
              htmlFor="support-email-message"
              className="text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              Message to Support Engineering Team
            </label>
            <span className="font-mono text-[0.6875rem] font-medium text-slate-400 dark:text-slate-500">
              {message.length}/1500
            </span>
          </div>
          <textarea
            id="support-email-message"
            rows={4}
            maxLength={1500}
            placeholder="Describe what happened, steps to reproduce, or your account question..."
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            required
            className="w-full resize-none rounded-2xl border border-slate-200 bg-slate-50/70 p-3 text-xs leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-violet-500 focus:bg-white focus:outline-none dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-violet-400"
          />
        </div>

        {/* Diagnostics toggle */}
        <label className="flex items-center justify-between gap-2 rounded-2xl border border-slate-200/80 bg-slate-50/70 px-3.5 py-2.5 text-xs cursor-pointer dark:border-slate-800 dark:bg-slate-900/70">
          <span className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
            <ShieldCheck className="h-4 w-4 shrink-0 text-violet-600 dark:text-violet-400" />
            <span>Attach non-sensitive session diagnostics</span>
          </span>
          <input
            type="checkbox"
            checked={includeDiagnostics}
            onChange={(e) => setIncludeDiagnostics(e.target.checked)}
            className="h-4 w-4 accent-violet-600 rounded cursor-pointer"
          />
        </label>

        <AnimatePresence>
          {dispatchedState === 'sent' && (
            <motion.div
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              className="flex items-start gap-2.5 rounded-2xl border border-emerald-300/80 bg-emerald-50/90 p-3 text-xs text-emerald-900 dark:border-emerald-800/60 dark:bg-emerald-950/50 dark:text-emerald-200"
            >
              <Check className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400 mt-0.5" />
              <div className="space-y-0.5">
                <p className="font-bold">
                  Ticket #{ticketId} Prepared
                </p>
                <p className="text-[0.6875rem] opacity-90">
                  If your mail client did not open automatically, tap <strong>Gmail Web</strong> or <strong>Copy</strong> above to email <span className="font-mono underline">{SUPPORT_EMAIL_PRIMARY}</span>.
                </p>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Footer Dispatch Buttons */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/80 dark:border-slate-800">
          <a
            href={buildGmailComposeHref()}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => {
              if (!message.trim()) {
                e.preventDefault();
                toast.error('Please enter your support message first.');
                return;
              }
              setDispatchedState('sent');
              toast.success('Opening pre-filled support ticket in Gmail Web...');
            }}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-violet-200 bg-violet-50/80 px-3.5 text-xs font-semibold text-violet-700 hover:bg-violet-100 dark:border-slate-700 dark:bg-slate-800 dark:text-violet-300 dark:hover:bg-slate-700 transition-colors"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            <span>Gmail Web</span>
          </a>

          <div className="flex items-center gap-2 ml-auto">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onClose}
              className="h-10 rounded-xl px-3.5 text-xs"
            >
              Close
            </Button>
            <Button
              type="submit"
              size="sm"
              className="h-10 gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 px-4 text-xs font-semibold text-white shadow-sm hover:opacity-95 cursor-pointer"
            >
              <Send className="h-3.5 w-3.5" />
              <span>Send Email</span>
            </Button>
          </div>
        </div>
      </form>

      <div className="flex items-center gap-1.5 text-[0.65625rem] text-slate-500 dark:text-slate-400">
        <AlertCircle className="h-3.5 w-3.5 shrink-0 text-violet-600 dark:text-violet-400" />
        <span>
          Direct human engineering support via {SUPPORT_EMAIL_PRIMARY}.
        </span>
      </div>
    </div>
  );
}
