'use client';

import * as React from 'react';
import { motion } from 'motion/react';
import {
  Fingerprint,
  ShieldCheck,
  KeyRound,
  Lock,
  Loader2,
  Sparkles,
  LogOut,
  CheckCircle2,
  Smartphone,
  ArrowRight,
} from 'lucide-react';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { ThemeToggle } from '@/components/ui/theme-toggle';
import { SilicaLogo } from '@/components/ui/silica-logo';
import {
  registerWebAuthnPasskey,
  verifyWebAuthnBiometricStep,
  authenticateWithGooglePasskey,
  markVaultBiometricallyUnlocked,
  setBiometricVaultRequired,
  type StoredPasskeyCredential,
} from '@/lib/services/webauthn-service';
import { toast } from 'sonner';

interface BiometricVaultGateProps {
  userId: string;
  userEmail: string | null;
  userDisplayName: string;
  userAvatarUrl?: string | null;
  userCredentials: StoredPasskeyCredential[];
  isWebAuthnSupported: boolean;
  onSignOut: () => void;
}

export function BiometricVaultGate({
  userId,
  userEmail,
  userDisplayName,
  userAvatarUrl,
  userCredentials,
  isWebAuthnSupported,
  onSignOut,
}: BiometricVaultGateProps) {
  const [isVerifyingWebAuthn, setIsVerifyingWebAuthn] = React.useState(false);
  const [isVerifyingGooglePasskey, setIsVerifyingGooglePasskey] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const hasRegisteredPasskey = userCredentials.length > 0;
  const hardwarePasskey = userCredentials.find((c) => !c.credentialId.startsWith('gpasskey_'));

  const handleBiometricVerifyOrRegister = async () => {
    setError(null);
    setIsVerifyingWebAuthn(true);
    try {
      if (hardwarePasskey) {
        const res = await verifyWebAuthnBiometricStep(userId);
        if (res.success) {
          toast.success('Biometric identity verified. Encrypted message store unlocked.');
          return;
        }
        setError(res.error || 'Biometric verification was not completed.');
      } else {
        const reg = await registerWebAuthnPasskey({
          userId,
          userEmail: userEmail || `${userId}@silica.local`,
          userDisplayName,
        });
        if (reg.success) {
          toast.success('WebAuthn Biometric Passkey enrolled! Encrypted message store unlocked.');
          return;
        }
        setError(reg.error || 'Could not enroll hardware passkey. Try Google Passkeys below.');
      }
    } finally {
      setIsVerifyingWebAuthn(false);
    }
  };

  const handleGooglePasskeyAuth = async () => {
    setError(null);
    setIsVerifyingGooglePasskey(true);
    try {
      const res = await authenticateWithGooglePasskey();
      if (res.success) {
        markVaultBiometricallyUnlocked(userId);
        toast.success('Verified with Google Passkey! Encrypted message store unlocked.');
        return;
      }
      if (res.error && res.error !== 'Google Passkey sign-in cancelled.') {
        setError(res.error);
      }
    } finally {
      setIsVerifyingGooglePasskey(false);
    }
  };

  const handleContinueWithoutBiometrics = () => {
    setBiometricVaultRequired(false, userId);
    markVaultBiometricallyUnlocked(userId);
    toast.info('Biometric vault lock paused. You can re-enable it anytime in Settings.');
  };

  const busy = isVerifyingWebAuthn || isVerifyingGooglePasskey;

  return (
    <div className="relative flex min-h-dvh w-full max-w-[100vw] flex-col items-center justify-center overflow-x-hidden bg-[#ECEEFF] p-4 sm:p-6 text-[#1D1B2B] transition-colors dark:bg-[#0C0C14] dark:text-[#F4F3FA] reading:bg-[#EFE7D6]">
      {/* Top-Right Theme Toggle */}
      <div className="fixed right-4 top-4 z-20 sm:right-6 sm:top-6">
        <ThemeToggle variant="pill" showLabels />
      </div>

      <motion.div
        initial={{ opacity: 0, y: 14, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ type: 'spring', stiffness: 360, damping: 28 }}
        className="relative w-full max-w-[26.5rem] overflow-hidden rounded-[2rem] border border-[#E2DDF5] bg-white shadow-[0_24px_70px_-18px_rgba(44,39,88,0.2)] dark:border-[#28253E] dark:bg-[#151422]"
      >
        {/* Top Ambient Lavender-Plum Security Header */}
        <div className="relative overflow-hidden bg-gradient-to-br from-[#F4EEFF] via-[#E8DCFF] to-[#D9C2FF] px-6 pt-7 pb-6 text-center dark:from-[#1E1A34] dark:via-[#281E47] dark:to-[#372059]">
          <div className="relative mx-auto mb-3.5 flex w-fit items-center justify-center">
            <SilicaLogo size="xl" />
            <span className="absolute -bottom-1 -right-1 flex h-7 w-7 items-center justify-center rounded-full border-2 border-white bg-[#181528] text-[#D9F99D] shadow-md dark:border-[#1E1A34]">
              <Fingerprint className="h-4 w-4 animate-pulse" />
            </span>
          </div>

          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#6D5CE7]/25 bg-white/75 px-3 py-0.5 text-[10.5px] font-bold uppercase tracking-wider text-[#5B4AD1] backdrop-blur-xs dark:border-[#A855F7]/35 dark:bg-black/35 dark:text-[#D9F99D]">
            <Lock className="h-3 w-3" />
            <span>WebAuthn &amp; Passkey Vault Gate</span>
          </span>

          <h1 className="mt-2.5 text-lg font-extrabold tracking-tight text-[#1D1B2B] dark:text-white">
            Unlock Encrypted Message Store
          </h1>
          <p className="mt-1 text-xs leading-relaxed text-[#58527A] dark:text-[#C5BEE0]">
            Verify your identity with device biometrics (Fingerprint, Face ID, Windows Hello) or Google Passkeys before decrypting your SubtleCrypto AES-256-GCM workspace.
          </p>
        </div>

        {/* Body */}
        <div className="space-y-4 p-6">
          {/* Active Account Identity Pill */}
          <div className="flex items-center gap-3 rounded-2xl border border-[#ECEAF7] bg-[#F8F7FD] p-3 dark:border-[#27253B] dark:bg-[#1C1B2B]">
            <Avatar
              src={userAvatarUrl || null}
              fallbackText={userDisplayName}
              size="md"
              status="online"
            />
            <div className="min-w-0 flex-1 text-left">
              <div className="flex items-center gap-1.5">
                <p className="truncate text-xs font-bold text-[#1D1B2B] dark:text-white">
                  {userDisplayName}
                </p>
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#6D5CE7] dark:text-[#D9F99D]" />
              </div>
              <p className="truncate text-[11px] text-[#7D7896] dark:text-[#A09BB8]">
                {userEmail || 'Verified Silica Session'}
              </p>
            </div>
            {hasRegisteredPasskey && (
              <span className="rounded-full bg-[#EFEAFF] px-2.5 py-0.5 text-[10px] font-bold text-[#5E4FD4] dark:bg-[#2A2644] dark:text-[#D9F99D]">
                Passkey Active
              </span>
            )}
          </div>

          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50/90 p-3 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
              {error}
            </div>
          )}

          {/* Primary Action 1: W3C WebAuthn Biometric Passkey Verification / Registration */}
          <Button
            type="button"
            onClick={() => void handleBiometricVerifyOrRegister()}
            disabled={busy || !isWebAuthnSupported}
            className="w-full h-11 rounded-xl bg-gradient-to-r from-[#252336] via-[#342E54] to-[#252336] text-white hover:opacity-95 dark:from-[#6D5CE7] dark:via-[#9333EA] dark:to-[#6D5CE7] font-bold text-xs gap-2.5 shadow-[0_10px_25px_-6px_rgba(109,92,231,0.45)] cursor-pointer"
          >
            {isVerifyingWebAuthn ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin text-[#D9F99D]" />
                <span>Waiting for Biometric Sensor...</span>
              </>
            ) : (
              <>
                <Fingerprint className="h-4 w-4 text-[#D9F99D]" />
                <span>
                  {hardwarePasskey
                    ? 'Verify with Biometric Passkey (WebAuthn)'
                    : 'Enroll & Unlock with Biometric Passkey'}
                </span>
              </>
            )}
          </Button>

          {/* Divider */}
          <div className="relative flex items-center py-0.5">
            <div className="flex-grow border-t border-[#E8E5F5] dark:border-[#2A283E]" />
            <span className="mx-3 shrink text-[10.5px] font-semibold uppercase tracking-wider text-[#928DA9]">
              or Google Passkeys
            </span>
            <div className="flex-grow border-t border-[#E8E5F5] dark:border-[#2A283E]" />
          </div>

          {/* Primary Action 2: Google Passkeys Biometric Authentication */}
          <Button
            type="button"
            variant="outline"
            onClick={() => void handleGooglePasskeyAuth()}
            disabled={busy}
            className="w-full h-11 rounded-xl border-[#DDD8F3] bg-white text-[#1D1B2B] hover:bg-[#F7F5FF] dark:border-[#2F2C47] dark:bg-[#1C1B2B] dark:text-white dark:hover:bg-[#252338] font-bold text-xs gap-2.5 cursor-pointer"
          >
            {isVerifyingGooglePasskey ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin text-[#7A68F0]" />
                <span>Authenticating Google Passkey...</span>
              </>
            ) : (
              <>
                <KeyRound className="h-4 w-4 text-[#7A68F0] dark:text-[#D9F99D]" />
                <span>Verify with Google Passkeys Biometric</span>
              </>
            )}
          </Button>

          {/* Hardware Device Info Card */}
          <div className="rounded-xl border border-[#ECEAF7] bg-[#FAF9FF] px-3.5 py-2.5 text-left dark:border-[#252338] dark:bg-[#181726]">
            <div className="flex items-start gap-2.5">
              <Smartphone className="mt-0.5 h-4 w-4 shrink-0 text-[#6D5CE7] dark:text-[#C5BAFF]" />
              <div className="text-[11px] leading-relaxed text-[#6E698A] dark:text-[#9D98B5]">
                {hardwarePasskey ? (
                  <span>
                    Registered device credential:{' '}
                    <strong className="font-semibold text-[#1D1B2B] dark:text-white">
                      {hardwarePasskey.deviceLabel}
                    </strong>
                  </span>
                ) : (
                  <span>
                    Supports <strong className="text-[#1D1B2B] dark:text-white">FIDO2 / WebAuthn</strong> platform biometrics (Touch ID, Face ID, Android Biometrics) and <strong className="text-[#1D1B2B] dark:text-white">Google Passkeys</strong>.
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Footer Secondary Actions */}
          <div className="flex items-center justify-between pt-1">
            <button
              type="button"
              onClick={onSignOut}
              disabled={busy}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#7A7596] hover:text-red-600 dark:text-[#9D98B5] dark:hover:text-red-400 transition-colors cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Switch Account</span>
            </button>

            <button
              type="button"
              onClick={handleContinueWithoutBiometrics}
              disabled={busy}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#6D5CE7] hover:underline dark:text-[#C5BAFF] cursor-pointer"
            >
              <span>Skip on this device</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </motion.div>

      {/* Footer Watermark */}
      <div className="mt-5 flex flex-col items-center justify-center">
        <div className="inline-flex items-center gap-2 rounded-full border border-[#E4DFF6] bg-white/75 px-4 py-1.5 text-[11px] font-medium text-[#5B557B] shadow-2xs backdrop-blur-md dark:border-white/10 dark:bg-[#161523]/85 dark:text-[#C2BCE0]">
          <ShieldCheck className="h-3.5 w-3.5 text-[#6D5CE7] dark:text-[#D9F99D]" />
          <span>SubtleCrypto AES-256-GCM + FIDO2 WebAuthn</span>
          <span>·</span>
          <Sparkles className="h-3 w-3 text-[#A855F7] dark:text-[#D9F99D]" />
          <strong className="font-bold text-[#1D1B2B] dark:text-white">CrosX Dev Studio</strong>
        </div>
      </div>
    </div>
  );
}
