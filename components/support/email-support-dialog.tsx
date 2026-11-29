'use client';

import * as React from 'react';
import {
  Mail,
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
    label: 'E2EE & Passkeys',
    defaultSubject: '[Silica Security] Biometric Vault / E2EE Inquiry',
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
      title="Contact Support (Email Only)"
      description="Direct encrypted email support channel with the Silica & CrosX Dev Studio engineering team (contact@crosx.in)."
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

    // Trigger native email client via anchor click (works safely inside iframes without window.open)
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
    <div className="space-y-4 max-h-[76dvh] overflow-y-auto pr-1 text-left">
      {/* Top Email-Only Channel Banner with Silica Logo */}
      <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#E5E0FA] bg-gradient-to-r from-[#F6F3FF] via-[#EFEAFF] to-[#F8F6FF] p-3.5 dark:border-[#2E2A4A] dark:from-[#1B192E] dark:via-[#231F3A] dark:to-[#181628] reading:border-[#DFCDAE] reading:from-[#F7EFE0] reading:via-[#EFE2CA] reading:to-[#F7EFE0]">
        <div className="flex items-center gap-3 min-w-0">
          <SilicaLogo size="md" />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="inline-flex items-center gap-1 rounded-full bg-[#6D5CE7] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white dark:bg-[#D9F99D] dark:text-[#141320]">
                <Mail className="h-2.5 w-2.5" />
                <span>Email-Only Support</span>
              </span>
              <span className="font-mono text-[10.5px] font-semibold text-[#6D5CE7] dark:text-[#C5BAFF]">
                #{ticketId}
              </span>
            </div>
            <p className="mt-1 text-xs font-bold text-[#1D1B2B] dark:text-white truncate">
              {SUPPORT_EMAIL_PRIMARY}
            </p>
            <p className="text-[10.5px] text-[#6E698A] dark:text-[#9F9AB8] truncate">
              Replies sent directly to your verified email ({user?.email || 'account email'})
            </p>
          </div>
        </div>

        <motion.button
          type="button"
          whileHover={{ scale: 1.05 }}
          whileTap={{ scale: 0.94 }}
          onClick={() => void handleCopyFullSupportEmail()}
          className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-xl border border-[#D8D0FA] bg-white px-2.5 text-[11px] font-semibold text-[#4E3EC8] shadow-2xs hover:bg-[#F3F0FF] dark:border-[#393458] dark:bg-[#151423] dark:text-[#D9F99D] cursor-pointer"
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
              <span>Copy Email</span>
            </>
          )}
        </motion.button>
      </div>

      {/* Category Pills */}
      <div className="space-y-1.5">
        <label className="text-[11px] font-bold uppercase tracking-wider text-[#6E698A] dark:text-[#A49FC0]">
          1. Select Support Topic
        </label>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
          {CATEGORIES.map((cat) => {
            const Icon = cat.icon;
            const isSelected = category === cat.id;
            return (
              <motion.button
                key={cat.id}
                type="button"
                whileHover={{ y: -1, scale: 1.01 }}
                whileTap={{ scale: 0.96 }}
                onClick={() => handleSelectCategory(cat)}
                className={`flex items-center gap-2 rounded-xl border px-2.5 py-2 text-left text-xs font-semibold transition-all cursor-pointer ${
                  isSelected
                    ? 'border-[#6D5CE7] bg-[#F2EEFF] text-[#2B2266] ring-1 ring-[#6D5CE7]/25 dark:border-[#D9F99D] dark:bg-[#262240] dark:text-[#D9F99D]'
                    : 'border-[#E6E3F4] bg-white text-[#5A5573] hover:border-[#CFC8F4] dark:border-[#29263E] dark:bg-[#171625] dark:text-[#B4B0CC]'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{cat.label}</span>
              </motion.button>
            );
          })}
        </div>
      </div>

      {/* Priority Selector */}
      <div className="flex items-center justify-between gap-2 rounded-xl border border-[#ECEAF7] bg-[#FAF9FF] px-3 py-2 dark:border-[#26243A] dark:bg-[#171625]">
        <span className="text-xs font-semibold text-[#4B4470] dark:text-[#CFC9EC]">
          Ticket Priority Level
        </span>
        <div className="inline-flex items-center gap-1 rounded-lg bg-[#ECE9F8] p-0.5 dark:bg-[#232036]">
          {(['Normal', 'High', 'Urgent'] as SupportPriority[]).map((level) => {
            const active = priority === level;
            return (
              <motion.button
                key={level}
                type="button"
                whileTap={{ scale: 0.94 }}
                onClick={() => setPriority(level)}
                className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                  active
                    ? level === 'Urgent'
                      ? 'bg-red-600 text-white shadow-2xs'
                      : 'bg-[#6D5CE7] text-white dark:bg-[#D9F99D] dark:text-[#141320] shadow-2xs'
                    : 'text-[#6A6587] hover:text-[#1D1B2B] dark:text-[#9D98B8] dark:hover:text-white'
                }`}
              >
                {level}
              </motion.button>
            );
          })}
        </div>
      </div>

      {/* Email Form */}
      <form onSubmit={handleDispatchDefaultEmail} className="space-y-3">
        <div className="space-y-1">
          <label
            htmlFor="support-email-subject"
            className="text-xs font-semibold text-[#3C3856] dark:text-[#D5D1EA]"
          >
            Email Subject
          </label>
          <Input
            id="support-email-subject"
            type="text"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            required
            className="text-xs h-9"
          />
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <label
              htmlFor="support-email-message"
              className="text-xs font-semibold text-[#3C3856] dark:text-[#D5D1EA]"
            >
              Message to Support Engineering Team
            </label>
            <span className="font-mono text-[10px] text-[#8E89A6]">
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
            className="w-full resize-none rounded-xl border border-[#E4E0F5] bg-[#FAF9FF] p-3 text-xs text-[#1D1B2B] placeholder:text-[#9D98B5] focus:border-[#7A68F0] focus:bg-white focus:outline-none dark:border-[#2C2944] dark:bg-[#151422] dark:text-white dark:focus:border-[#D9F99D]"
          />
        </div>

        {/* Diagnostics toggle */}
        <label className="flex items-center justify-between gap-2 rounded-xl border border-[#ECEAF7] bg-[#FAF9FF] px-3 py-2 text-xs cursor-pointer dark:border-[#26243A] dark:bg-[#171625]">
          <span className="flex items-center gap-2 text-[#5A5573] dark:text-[#B8B3D1]">
            <ShieldCheck className="h-4 w-4 text-[#6D5CE7] dark:text-[#D9F99D]" />
            <span>Attach non-sensitive session &amp; network diagnostics</span>
          </span>
          <input
            type="checkbox"
            checked={includeDiagnostics}
            onChange={(e) => setIncludeDiagnostics(e.target.checked)}
            className="h-4 w-4 accent-[#6D5CE7] rounded cursor-pointer"
          />
        </label>

        <AnimatePresence>
          {dispatchedState === 'sent' && (
            <motion.div
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              className="flex items-start gap-2.5 rounded-xl border border-emerald-300/80 bg-emerald-50/90 p-3 text-xs text-emerald-900 dark:border-emerald-800/60 dark:bg-emerald-950/50 dark:text-emerald-200"
            >
              <Check className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400 mt-0.5" />
              <div className="space-y-0.5">
                <p className="font-bold">
                  Email Ticket #{ticketId} Ready in Your Mail Client
                </p>
                <p className="text-[11px] opacity-90">
                  If your browser did not automatically launch your default mail app, click{' '}
                  <strong>Open in Gmail Web</strong> or <strong>Copy Email</strong> above to send directly to{' '}
                  <span className="font-mono underline">{SUPPORT_EMAIL_PRIMARY}</span>.
                </p>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Footer Dispatch Buttons */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#ECEAF7] dark:border-[#26243A]">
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
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#DFD9F7] bg-[#F6F4FF] px-3 text-xs font-semibold text-[#4E3EC8] hover:bg-[#EAE4FF] dark:border-[#342F50] dark:bg-[#221F36] dark:text-[#D5CEFF] dark:hover:bg-[#2C2846] transition-colors"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            <span>Open in Gmail Web</span>
          </a>

          <div className="flex items-center gap-2 ml-auto">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onClose}
              className="h-9 text-xs rounded-xl"
            >
              Close
            </Button>
            <Button
              type="submit"
              size="sm"
              className="h-9 gap-1.5 rounded-xl bg-[#6D5CE7] px-4 text-xs font-semibold text-white hover:bg-[#5B4AD9] dark:bg-[#D9F99D] dark:text-[#141320] dark:hover:bg-[#CBEF86]"
            >
              <Send className="h-3.5 w-3.5" />
              <span>Send Support Email</span>
            </Button>
          </div>
        </div>
      </form>

      <div className="flex items-center gap-1.5 text-[10.5px] text-[#8A85A3] dark:text-[#7E7998]">
        <AlertCircle className="h-3.5 w-3.5 shrink-0 text-[#7A68F0]" />
        <span>
          Support is strictly Email-Only. No live chat bots or automated AI agents intercept your support messages.
        </span>
      </div>
    </div>
  );
}
