'use client';

import * as React from 'react';
import { Dialog } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import {
  runDatabaseDiagnostics,
  DatabaseDiagnosticsResult,
} from '@/lib/services/database-health-service';
import {
  Database,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  RefreshCw,
  Copy,
  Check,
  Layers,
  HardDrive,
  ShieldCheck,
} from 'lucide-react';
import { toast } from 'sonner';

interface DatabaseSetupModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const R2_ENV_TEMPLATE = `R2_ACCOUNT_ID=your-cloudflare-account-id
R2_ACCESS_KEY_ID=your-r2-api-access-key-id
R2_SECRET_ACCESS_KEY=your-r2-api-secret-access-key
R2_BUCKET_NAME=whisper-private-media`;

export function DatabaseSetupModal({ open, onOpenChange }: DatabaseSetupModalProps) {
  const [activeTab, setActiveTab] = React.useState<'diagnostics' | 'r2'>('diagnostics');
  const [diagnostics, setDiagnostics] = React.useState<DatabaseDiagnosticsResult | null>(null);
  const [isChecking, setIsChecking] = React.useState(false);
  const [copied, setCopied] = React.useState(false);

  const runCheck = React.useCallback(async () => {
    setIsChecking(true);
    try {
      const result = await runDatabaseDiagnostics();
      setDiagnostics(result);
    } catch {
      toast.error('Health check encountered an unexpected issue.');
    } finally {
      setIsChecking(false);
    }
  }, []);

  React.useEffect(() => {
    if (!open) return;

    let isCancelled = false;
    const run = async () => {
      setIsChecking(true);
      try {
        const result = await runDatabaseDiagnostics();
        if (!isCancelled) setDiagnostics(result);
      } finally {
        if (!isCancelled) setIsChecking(false);
      }
    };

    void run();
    return () => {
      isCancelled = true;
    };
  }, [open]);

  const handleCopyEnv = async () => {
    try {
      await navigator.clipboard.writeText(R2_ENV_TEMPLATE);
      setCopied(true);
      toast.success('Cloudflare R2 secret names copied.');
      setTimeout(() => setCopied(false), 2500);
    } catch {
      toast.error('Failed to copy to clipboard.');
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Firebase & Cloudflare R2 Diagnostics"
      description="Live status of your provisioned Firestore database, Google Auth, security rules, and zero-egress R2 storage."
      className="max-w-2xl"
    >
      <div className="space-y-4">
        {/* Status Summary Banner */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#ECEAF7] bg-[#F8F7FD] p-3 dark:border-[#27253B] dark:bg-[#1C1B2B]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#252336] text-white dark:bg-[#7A68F0]">
              <Database className="h-4.5 w-4.5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-semibold text-[#1D1B2B] dark:text-white">
                  Hybrid Stack Health:
                </span>
                {isChecking ? (
                  <span className="inline-flex items-center gap-1 text-xs text-[#6B6687]">
                    <RefreshCw className="h-3 w-3 animate-spin" /> Checking...
                  </span>
                ) : diagnostics?.overallStatus === 'healthy' ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-2xs font-semibold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                    <CheckCircle2 className="h-3 w-3" /> All Systems Live
                  </span>
                ) : diagnostics?.overallStatus === 'r2_optional' ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-violet-100 px-2 py-0.5 text-2xs font-semibold text-violet-800 dark:bg-violet-950/60 dark:text-violet-300">
                    <ShieldCheck className="h-3 w-3" /> Firestore Live · R2 Pending
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2 py-0.5 text-2xs font-semibold text-red-800 dark:bg-red-950/60 dark:text-red-300">
                    <XCircle className="h-3 w-3" /> Connection Issue
                  </span>
                )}
              </div>
              <p className="text-2xs text-[#6B6687] dark:text-[#A4A0BC] mt-0.5">
                {diagnostics?.summary || 'Checking live Firestore and Cloudflare R2 connectivity...'}
              </p>
            </div>
          </div>

          <Button
            variant="outline"
            size="sm"
            onClick={runCheck}
            disabled={isChecking}
            className="h-8 gap-1.5 text-xs shrink-0"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isChecking ? 'animate-spin' : ''}`} />
            <span>{isChecking ? 'Checking...' : 'Re-test'}</span>
          </Button>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-zinc-200 dark:border-zinc-800">
          <button
            type="button"
            onClick={() => setActiveTab('diagnostics')}
            className={`flex items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-medium transition-colors ${
              activeTab === 'diagnostics'
                ? 'border-[#7A68F0] text-[#1D1B2B] dark:text-white'
                : 'border-transparent text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            <span>Live Diagnostics</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('r2')}
            className={`flex items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-medium transition-colors ${
              activeTab === 'r2'
                ? 'border-[#7A68F0] text-[#1D1B2B] dark:text-white'
                : 'border-transparent text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
            }`}
          >
            <HardDrive className="h-3.5 w-3.5" />
            <span>Cloudflare R2 Storage Setup</span>
          </button>
        </div>

        {/* Live Diagnostics Tab */}
        {activeTab === 'diagnostics' && (
          <div className="space-y-3 max-h-[55vh] overflow-y-auto pr-1">
            {diagnostics?.checks.map((item) => (
              <div
                key={item.id}
                className="flex items-start justify-between gap-3 rounded-xl border border-zinc-200/80 bg-white p-3 shadow-xs dark:border-zinc-800/80 dark:bg-zinc-900/60"
              >
                <div className="flex items-start gap-2.5">
                  <div className="mt-0.5">
                    {item.status === 'pass' ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                    ) : item.status === 'warn' ? (
                      <AlertTriangle className="h-4 w-4 text-amber-500" />
                    ) : (
                      <XCircle className="h-4 w-4 text-red-500" />
                    )}
                  </div>
                  <div>
                    <h4 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                      {item.name}
                    </h4>
                    <p className="text-2xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                      {item.description}
                    </p>
                    {item.details && (
                      <p
                        className={`text-2xs mt-1 font-mono ${
                          item.status === 'pass'
                            ? 'text-zinc-500 dark:text-zinc-400'
                            : 'text-amber-700 dark:text-amber-300'
                        }`}
                      >
                        {item.details}
                      </p>
                    )}
                  </div>
                </div>

                <span
                  className={`text-2xs font-semibold uppercase px-2 py-0.5 rounded-full shrink-0 ${
                    item.status === 'pass'
                      ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                      : item.status === 'warn'
                      ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                      : 'bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300'
                  }`}
                >
                  {item.status}
                </span>
              </div>
            ))}
          </div>
        )}

        {/* Cloudflare R2 Setup Tab */}
        {activeTab === 'r2' && (
          <div className="space-y-3 max-h-[55vh] overflow-y-auto pr-1">
            <div className="rounded-xl border border-zinc-200/80 bg-white p-4 dark:border-zinc-800/80 dark:bg-zinc-900/60 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h4 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                    Connect Private Cloudflare R2 Bucket (10 GB Free · $0 Egress)
                  </h4>
                  <p className="text-2xs text-zinc-500 mt-0.5">
                    Add these 4 server-only secrets in Settings &rarr; Secrets (never exposed to browsers).
                  </p>
                </div>
                <Button size="sm" variant="outline" onClick={handleCopyEnv} className="h-7 text-xs gap-1.5">
                  {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>{copied ? 'Copied' : 'Copy Keys'}</span>
                </Button>
              </div>

              <pre className="rounded-xl border border-zinc-200 bg-zinc-950 p-3 font-mono text-2xs text-zinc-100 dark:border-zinc-800 overflow-x-auto">
                {R2_ENV_TEMPLATE}
              </pre>

              <ol className="space-y-2 text-xs text-zinc-600 dark:text-zinc-400 list-decimal list-inside">
                <li>Create a private bucket (e.g. <strong>whisper-private-media</strong>) in Cloudflare R2.</li>
                <li>Generate an R2 API Token with <strong>Object Read &amp; Write</strong> permission scoped to that bucket.</li>
                <li>Paste the 4 environment variables into <strong>Settings &rarr; Secrets</strong> and restart the preview.</li>
                <li>All uploads, short-lived 15-minute signed URLs, and downloads are verified server-side using your Firebase ID token.</li>
              </ol>
            </div>
          </div>
        )}
      </div>
    </Dialog>
  );
}
