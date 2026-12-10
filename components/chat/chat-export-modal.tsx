'use client';

import * as React from 'react';
import {
  FileJson,
  FileText,
  Lock,
  ShieldCheck,
  Download,
  KeyRound,
  Upload,
  CheckCircle2,
  AlertCircle,
  Loader2,
  X,
  Eye,
  EyeOff,
  Copy,
  Check,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  exportEncryptedChatJson,
  exportEncryptedChatPdf,
  verifyAndDecryptChatArchiveJson,
  type ChatArchivePlaintextPayload,
} from '@/lib/services/chat-export-service';
import type { ConversationSummary, ExtendedMessage } from '@/types/chat.types';
import type { UserProfile } from '@/types/database.types';

export interface ChatExportModalProps {
  open: boolean;
  onClose: () => void;
  conversation: ConversationSummary;
  messages: ExtendedMessage[];
  currentUserProfile?: UserProfile | null;
}

export function ChatExportModal({
  open,
  onClose,
  conversation,
  messages,
  currentUserProfile,
}: ChatExportModalProps) {
  if (!open) return null;

  return (
    <ChatExportModalContent
      key={conversation.id}
      onClose={onClose}
      conversation={conversation}
      messages={messages}
      currentUserProfile={currentUserProfile}
    />
  );
}

function ChatExportModalContent({
  onClose,
  conversation,
  messages,
  currentUserProfile,
}: Omit<ChatExportModalProps, 'open'>) {
  const [activeTab, setActiveTab] = React.useState<'export' | 'verify'>('export');
  const [exportFormat, setExportFormat] = React.useState<'json' | 'pdf'>('json');
  const [archivePassphrase, setArchivePassphrase] = React.useState('');
  const [showPassphrase, setShowPassphrase] = React.useState(false);
  const [encryptJsonPayload, setEncryptJsonPayload] = React.useState(true);
  const [includeAttachmentsMeta, setIncludeAttachmentsMeta] = React.useState(true);
  const [includeReactions, setIncludeReactions] = React.useState(true);
  const [isExporting, setIsExporting] = React.useState(false);

  const [lastExportResult, setLastExportResult] = React.useState<{
    fileName: string;
    sha256Digest: string;
    messageCount: number;
    format: 'json' | 'pdf';
  } | null>(null);
  const [copiedHash, setCopiedHash] = React.useState(false);

  // Verify / Decrypt Archive Tab State
  const [verifyPassphrase, setVerifyPassphrase] = React.useState('');
  const [verifiedArchive, setVerifiedArchive] = React.useState<{
    fileName: string;
    verified: boolean;
    sha256Digest: string;
    payload: ChatArchivePlaintextPayload | null;
    error?: string;
  } | null>(null);
  const [isVerifying, setIsVerifying] = React.useState(false);
  const verifyFileInputRef = React.useRef<HTMLInputElement>(null);

  const displayName =
    conversation.title ||
    conversation.other_participant?.display_name ||
    'Private Conversation';
  const activeMessagesCount = React.useMemo(
    () => messages.filter((m) => !m.deleted_at).length,
    [messages]
  );

  const handleExportArchive = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsExporting(true);
    try {
      if (exportFormat === 'json') {
        const res = await exportEncryptedChatJson({
          conversation,
          messages,
          currentUserProfile,
          archivePassphrase,
          includeAttachmentsMeta,
          includeReactions,
          encryptJsonPayload,
        });
        setLastExportResult({
          fileName: res.fileName,
          sha256Digest: res.sha256Digest,
          messageCount: res.messageCount,
          format: 'json',
        });
        toast.success(
          res.isEncrypted
            ? `Exported High Security protected JSON archive (${res.fileName})`
            : `Exported signed JSON archive (${res.fileName})`
        );
      } else {
        const res = await exportEncryptedChatPdf({
          conversation,
          messages,
          currentUserProfile,
          archivePassphrase,
          includeAttachmentsMeta,
          includeReactions,
        });
        setLastExportResult({
          fileName: res.fileName,
          sha256Digest: res.sha256Digest,
          messageCount: res.messageCount,
          format: 'pdf',
        });
        toast.success(
          `Exported cryptographic PDF archive (${res.pageCount} ${
            res.pageCount === 1 ? 'page' : 'pages'
          })`
        );
      }
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'Failed to generate encrypted archive.';
      toast.error(msg);
    } finally {
      setIsExporting(false);
    }
  };

  const handleVerifyArchiveFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsVerifying(true);
    try {
      const rawText = await file.text();
      const result = await verifyAndDecryptChatArchiveJson(
        rawText,
        verifyPassphrase,
        conversation.id
      );
      setVerifiedArchive({
        fileName: file.name,
        verified: result.verified,
        sha256Digest: result.sha256Digest,
        payload: result.payload,
        error: result.error,
      });
      if (result.verified && result.payload) {
        toast.success('Archive unlocked and security seal verified!');
      } else {
        toast.error(result.error || 'Could not unlock archive.');
      }
    } catch {
      toast.error('Failed to read selected archive file.');
    } finally {
      setIsVerifying(false);
      if (verifyFileInputRef.current) {
        verifyFileInputRef.current.value = '';
      }
    }
  };

  const handleCopyDigest = async (digest: string) => {
    try {
      await navigator.clipboard.writeText(digest);
      setCopiedHash(true);
      toast.success('Copied security verification seal');
      window.setTimeout(() => setCopiedHash(false), 1800);
    } catch {
      toast.error('Failed to copy security seal');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-[clamp(0.75rem,2.5vw,1.5rem)] backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="relative flex max-h-[88dvh] w-[100%] max-w-[34rem] flex-col overflow-hidden rounded-[1.5rem] border-[1px] border-[#E5E1F5] bg-white shadow-2xl dark:border-[#2A2740] dark:bg-[#151421]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between border-b-[1px] border-[#ECE9F8] px-[1.25rem] py-[1rem] dark:border-[#252338]">
          <div className="flex items-center gap-[0.625rem]">
            <div className="flex h-[2.25rem] w-[2.25rem] shrink-0 items-center justify-center rounded-[0.75rem] bg-[#A855F7]/15 text-[#A855F7] dark:bg-[#A855F7]/20 dark:text-[#D8B4FE]">
              <Lock className="h-[1rem] w-[1rem]" />
            </div>
            <div>
              <h3 className="text-[clamp(0.875rem,1.4vw,0.95rem)] font-bold text-[#1D1B2B] dark:text-[#F4F3FA]">
                Protected Chat History Backup
              </h3>
              <p className="text-[0.6875rem] text-[#8E89A8] dark:text-[#8E88AC]">
                Export or verify local High Security JSON &amp; PDF transcripts for {displayName}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-[0.75rem] p-[0.375rem] text-[#8E89A8] hover:bg-[#F3F0FF] hover:text-[#232133] dark:hover:bg-[#242136] dark:hover:text-white cursor-pointer"
            aria-label="Close export modal"
          >
            <X className="h-[1rem] w-[1rem]" />
          </button>
        </div>

        {/* Mode Switch Tabs: Export Archive vs Verify/Decrypt JSON */}
        <div className="border-b-[1px] border-[#ECE9F8] bg-[#FAF9FE] px-[1.25rem] py-[0.5rem] dark:border-[#252338] dark:bg-[#191726]">
          <div className="grid grid-cols-2 gap-[0.5rem]">
            <button
              type="button"
              onClick={() => setActiveTab('export')}
              className={`flex items-center justify-center gap-[0.375rem] rounded-[0.75rem] py-[0.45rem] text-[0.75rem] font-semibold transition-all cursor-pointer ${
                activeTab === 'export'
                  ? 'bg-[#232133] text-white dark:bg-[#A855F7] dark:text-white shadow-xs'
                  : 'text-[#6E698A] hover:text-[#1D1B2B] dark:text-[#9D98B8]'
              }`}
            >
              <Download className="h-[0.875rem] w-[0.875rem]" />
              <span>Export Archive ({activeMessagesCount})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('verify')}
              className={`flex items-center justify-center gap-[0.375rem] rounded-[0.75rem] py-[0.45rem] text-[0.75rem] font-semibold transition-all cursor-pointer ${
                activeTab === 'verify'
                  ? 'bg-[#232133] text-white dark:bg-[#A855F7] dark:text-white shadow-xs'
                  : 'text-[#6E698A] hover:text-[#1D1B2B] dark:text-[#9D98B8]'
              }`}
            >
              <ShieldCheck className="h-[0.875rem] w-[0.875rem]" />
              <span>Verify / Decrypt JSON</span>
            </button>
          </div>
        </div>

        {/* Body Content */}
        {activeTab === 'export' ? (
          <form
            onSubmit={handleExportArchive}
            className="flex-1 space-y-[1rem] overflow-y-auto p-[1.25rem]"
          >
            {/* Format Selection Cards: Encrypted JSON vs Archival PDF */}
            <div className="space-y-[0.5rem]">
              <label className="block text-[0.75rem] font-semibold text-[#1D1B2B] dark:text-[#E5E2F5]">
                1. Choose Archival Format
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-[0.75rem]">
                <button
                  type="button"
                  onClick={() => setExportFormat('json')}
                  className={`flex items-start gap-[0.75rem] rounded-[1rem] border-[1px] p-[0.875rem] text-left transition-all cursor-pointer ${
                    exportFormat === 'json'
                      ? 'border-[#A855F7] bg-[#F7F3FF] ring-[1px] ring-[#A855F7]/30 dark:border-[#A855F7] dark:bg-[#231C3D]'
                      : 'border-[#EAE7F6] bg-white hover:bg-[#FAF9FE] dark:border-[#252338] dark:bg-[#191726]'
                  }`}
                >
                  <div className="flex h-[2.25rem] w-[2.25rem] shrink-0 items-center justify-center rounded-[0.75rem] bg-[#A855F7] text-white shadow-xs">
                    <FileJson className="h-[1.125rem] w-[1.125rem]" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-[0.78rem] font-bold text-[#1D1B2B] dark:text-white">
                      Protected JSON Vault
                    </p>
                    <p className="mt-[0.15rem] text-[0.6875rem] leading-snug text-[#7D7896] dark:text-[#9D98B5]">
                      High Security locked backup with password protection &amp; tamper-proof seal
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setExportFormat('pdf')}
                  className={`flex items-start gap-[0.75rem] rounded-[1rem] border-[1px] p-[0.875rem] text-left transition-all cursor-pointer ${
                    exportFormat === 'pdf'
                      ? 'border-[#A855F7] bg-[#F7F3FF] ring-[1px] ring-[#A855F7]/30 dark:border-[#A855F7] dark:bg-[#231C3D]'
                      : 'border-[#EAE7F6] bg-white hover:bg-[#FAF9FE] dark:border-[#252338] dark:bg-[#191726]'
                  }`}
                >
                  <div className="flex h-[2.25rem] w-[2.25rem] shrink-0 items-center justify-center rounded-[0.75rem] bg-[#232133] text-[#D9F99D] dark:bg-[#2E294E] shadow-xs">
                    <FileText className="h-[1.125rem] w-[1.125rem]" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-[0.78rem] font-bold text-[#1D1B2B] dark:text-white">
                      Verified PDF Transcript
                    </p>
                    <p className="mt-[0.15rem] text-[0.6875rem] leading-snug text-[#7D7896] dark:text-[#9D98B5]">
                      Paginated `.pdf` transcript with Security Safety Code &amp; verification seal
                    </p>
                  </div>
                </button>
              </div>
            </div>

            {/* Archive Passphrase Input */}
            <div className="rounded-[1rem] border-[1px] border-[#EAE6F7] bg-[#FBFAFF] p-[0.875rem] dark:border-[#252339] dark:bg-[#1A1829] space-y-[0.625rem]">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="archive-passphrase-input"
                  className="inline-flex items-center gap-[0.375rem] text-[0.75rem] font-semibold text-[#1D1B2B] dark:text-[#E9E6F7]"
                >
                  <KeyRound className="h-[0.875rem] w-[0.875rem] text-[#A855F7]" />
                  <span>2. Backup Protection Passphrase (Optional)</span>
                </label>
                <span className="rounded-full bg-[#A855F7]/15 px-[0.5rem] py-[0.125rem] font-mono text-[0.625rem] font-semibold text-[#7E22CE] dark:text-[#D8B4FE]">
                  High Security Lock
                </span>
              </div>

              <div className="relative flex items-center">
                <input
                  id="archive-passphrase-input"
                  type={showPassphrase ? 'text' : 'password'}
                  value={archivePassphrase}
                  onChange={(e) => setArchivePassphrase(e.target.value)}
                  placeholder="Enter custom passphrase (or leave blank to use automatic chat key)"
                  className="h-[2.25rem] w-[100%] rounded-[0.625rem] border-[1px] border-[#DFDBF2] bg-white pl-[0.75rem] pr-[2.25rem] text-[0.75rem] text-[#1D1B2B] placeholder:text-[#9D99B2] focus:border-[#A855F7] focus:outline-none dark:border-[#2F2C48] dark:bg-[#13121E] dark:text-white"
                />
                <button
                  type="button"
                  onClick={() => setShowPassphrase((p) => !p)}
                  className="absolute right-[0.5rem] text-[#8E89A8] hover:text-[#1D1B2B] dark:hover:text-white cursor-pointer"
                  aria-label={showPassphrase ? 'Hide passphrase' : 'Show passphrase'}
                >
                  {showPassphrase ? (
                    <EyeOff className="h-[0.875rem] w-[0.875rem]" />
                  ) : (
                    <Eye className="h-[0.875rem] w-[0.875rem]" />
                  )}
                </button>
              </div>

              <p className="text-[0.6875rem] text-[#7D7896] dark:text-[#9D98B5] leading-relaxed">
                {exportFormat === 'json'
                  ? 'Creates a High Security protection key directly on your device. Your passphrase never leaves your browser.'
                  : 'Embeds a tamper-proof security verification seal into the PDF header.'}
              </p>
            </div>

            {/* Archive Options Checkboxes */}
            <div className="rounded-[1rem] border-[1px] border-[#EAE6F7] bg-white p-[0.875rem] dark:border-[#252339] dark:bg-[#191726] space-y-[0.5rem]">
              <p className="text-[0.75rem] font-semibold text-[#1D1B2B] dark:text-[#E5E2F5]">
                3. Archival Scope &amp; Metadata
              </p>

              {exportFormat === 'json' && (
                <label className="flex items-center justify-between py-[0.25rem] cursor-pointer select-none">
                  <span className="text-[0.75rem] text-[#4E4A68] dark:text-[#C5C0DE]">
                    Lock JSON message backup with High Security protection (`.enc.json`)
                  </span>
                  <input
                    type="checkbox"
                    checked={encryptJsonPayload}
                    onChange={(e) => setEncryptJsonPayload(e.target.checked)}
                    className="h-[1rem] w-[1rem] rounded accent-[#A855F7]"
                  />
                </label>
              )}

              <label className="flex items-center justify-between py-[0.25rem] cursor-pointer select-none">
                <span className="text-[0.75rem] text-[#4E4A68] dark:text-[#C5C0DE]">
                  Include attachment filenames, MIME types &amp; byte sizes
                </span>
                <input
                  type="checkbox"
                  checked={includeAttachmentsMeta}
                  onChange={(e) => setIncludeAttachmentsMeta(e.target.checked)}
                  className="h-[1rem] w-[1rem] rounded accent-[#A855F7]"
                />
              </label>

              <label className="flex items-center justify-between py-[0.25rem] cursor-pointer select-none">
                <span className="text-[0.75rem] text-[#4E4A68] dark:text-[#C5C0DE]">
                  Include message emoji reaction logs
                </span>
                <input
                  type="checkbox"
                  checked={includeReactions}
                  onChange={(e) => setIncludeReactions(e.target.checked)}
                  className="h-[1rem] w-[1rem] rounded accent-[#A855F7]"
                />
              </label>
            </div>

            {/* Last Export Cryptographic Receipt Card */}
            {lastExportResult && (
              <div className="rounded-[1rem] border-[1px] border-emerald-500/35 bg-emerald-500/10 p-[0.875rem] space-y-[0.375rem]">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-[0.375rem] text-[0.75rem] font-bold text-emerald-800 dark:text-[#D9F99D]">
                    <CheckCircle2 className="h-[0.875rem] w-[0.875rem]" />
                    <span>Archive Downloaded ({lastExportResult.fileName})</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopyDigest(lastExportResult.sha256Digest)}
                    className="inline-flex items-center gap-[0.25rem] rounded-[0.5rem] bg-white/80 px-[0.5rem] py-[0.15rem] text-[0.65rem] font-semibold text-[#1D1B2B] hover:bg-white dark:bg-black/40 dark:text-white cursor-pointer"
                  >
                    {copiedHash ? (
                      <Check className="h-[0.75rem] w-[0.75rem] text-emerald-500" />
                    ) : (
                      <Copy className="h-[0.75rem] w-[0.75rem]" />
                    )}
                    <span>Copy Security Seal</span>
                  </button>
                </div>
                <p className="break-all font-mono text-[0.65rem] text-emerald-900/80 dark:text-[#D9F99D]/80">
                  Security Seal: {lastExportResult.sha256Digest}
                </p>
              </div>
            )}

            {/* Footer Submit */}
            <div className="flex items-center justify-end gap-[0.625rem] pt-[0.25rem]">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onClose}
                className="text-[0.75rem]"
              >
                Close
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={isExporting}
                className="gap-[0.375rem] bg-[#A855F7] text-white hover:bg-[#9333EA] text-[0.75rem] font-semibold"
              >
                {isExporting ? (
                  <>
                    <Loader2 className="h-[0.875rem] w-[0.875rem] animate-spin" />
                    <span>Encrypting Archive...</span>
                  </>
                ) : (
                  <>
                    <Download className="h-[0.875rem] w-[0.875rem]" />
                    <span>
                      Download {exportFormat === 'json' ? 'Encrypted JSON' : 'Archival PDF'}
                    </span>
                  </>
                )}
              </Button>
            </div>
          </form>
        ) : (
          /* Verify & Decrypt Exported JSON Archive View */
          <div className="flex-1 space-y-[1rem] overflow-y-auto p-[1.25rem]">
            <div className="rounded-[1rem] border-[1px] border-[#EAE6F7] bg-[#FBFAFF] p-[0.875rem] dark:border-[#252339] dark:bg-[#1A1829] space-y-[0.625rem]">
              <label
                htmlFor="verify-passphrase-input"
                className="inline-flex items-center gap-[0.375rem] text-[0.75rem] font-semibold text-[#1D1B2B] dark:text-[#E9E6F7]"
              >
                <KeyRound className="h-[0.875rem] w-[0.875rem] text-[#A855F7]" />
                <span>Decryption Passphrase (if custom passphrase was used)</span>
              </label>
              <input
                id="verify-passphrase-input"
                type="password"
                value={verifyPassphrase}
                onChange={(e) => setVerifyPassphrase(e.target.value)}
                placeholder="Enter archive passphrase (or leave blank for automatic chat key)"
                className="h-[2.25rem] w-[100%] rounded-[0.625rem] border-[1px] border-[#DFDBF2] bg-white px-[0.75rem] text-[0.75rem] text-[#1D1B2B] placeholder:text-[#9D99B2] focus:border-[#A855F7] focus:outline-none dark:border-[#2F2C48] dark:bg-[#13121E] dark:text-white"
              />

              <input
                ref={verifyFileInputRef}
                type="file"
                accept=".json,application/json"
                onChange={handleVerifyArchiveFile}
                className="hidden"
              />

              <Button
                type="button"
                size="sm"
                onClick={() => verifyFileInputRef.current?.click()}
                disabled={isVerifying}
                className="w-[100%] gap-[0.5rem] bg-[#A855F7] text-white hover:bg-[#9333EA] text-[0.75rem] font-semibold"
              >
                {isVerifying ? (
                  <Loader2 className="h-[0.875rem] w-[0.875rem] animate-spin" />
                ) : (
                  <Upload className="h-[0.875rem] w-[0.875rem]" />
                )}
                <span>Select `.enc.json` or `.signed.json` File from Device</span>
              </Button>
            </div>

            {verifiedArchive && (
              <div
                className={`rounded-[1rem] border-[1px] p-[0.875rem] space-y-[0.5rem] ${
                  verifiedArchive.verified && verifiedArchive.payload
                    ? 'border-emerald-500/40 bg-emerald-500/10'
                    : 'border-red-500/40 bg-red-500/10'
                }`}
              >
                <div className="flex items-center gap-[0.5rem]">
                  {verifiedArchive.verified && verifiedArchive.payload ? (
                    <CheckCircle2 className="h-[1rem] w-[1rem] text-emerald-600 dark:text-[#D9F99D]" />
                  ) : (
                    <AlertCircle className="h-[1rem] w-[1rem] text-red-500" />
                  )}
                  <p className="text-[0.78rem] font-bold text-[#1D1B2B] dark:text-white">
                    {verifiedArchive.verified && verifiedArchive.payload
                      ? `Verified Archive: ${verifiedArchive.payload.conversation.title}`
                      : verifiedArchive.error || 'Archive Verification Failed'}
                  </p>
                </div>

                {verifiedArchive.payload && (
                  <>
                    <p className="break-all font-mono text-[0.65rem] text-[#4E4A68] dark:text-[#C5C0DE]">
                      Security Seal: {verifiedArchive.sha256Digest}
                    </p>
                    <p className="text-[0.7rem] text-[#5B5675] dark:text-[#B8B3D1]">
                      Messages: {verifiedArchive.payload.statistics.totalMessages} • Safety
                      Number: {verifiedArchive.payload.security.safetyNumber}
                    </p>

                    <div className="max-h-[11rem] space-y-[0.375rem] overflow-y-auto rounded-[0.75rem] border-[1px] border-black/10 bg-white/90 p-[0.625rem] dark:border-white/10 dark:bg-[#12111B]">
                      {verifiedArchive.payload.messages.slice(-8).map((m) => (
                        <div
                          key={m.id}
                          className="border-b-[1px] border-black/5 pb-[0.35rem] last:border-b-0 dark:border-white/5"
                        >
                          <div className="flex items-center justify-between text-[0.65rem] font-semibold text-[#6D5CE7] dark:text-[#D8B4FE]">
                            <span>
                              {m.senderName} ({m.senderHandle})
                            </span>
                            <span className="font-mono text-[0.6rem] text-[#8E89A8]">
                              {new Date(m.createdAt).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                          </div>
                          <p className="text-[0.72rem] text-[#1D1B2B] dark:text-[#F4F3FA]">
                            {m.content}
                          </p>
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
