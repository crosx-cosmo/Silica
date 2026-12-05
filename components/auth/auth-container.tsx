'use client';

import React, { useState } from 'react';
import { AuthCard } from './auth-card';
import { ThemeToggle } from '@/components/ui/theme-toggle';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/hooks/use-auth';
import { isValidEmail, isValidPassword } from '@/lib/validation';
import {
  Loader2,
  Lock,
  Mail,
  User,
  ShieldCheck,
  ArrowLeft,
  RefreshCw,
  LogOut,
  CheckCircle2,
  Eye,
  EyeOff,
  Sparkles,
  Fingerprint,
  KeyRound,
  Shield,
} from 'lucide-react';
import { motion } from 'motion/react';
import {
  authenticateWithGooglePasskey,
  loadStoredPasskeys,
  verifyWebAuthnBiometricStep,
} from '@/lib/services/webauthn-service';

type AuthMode = 'login' | 'signup' | 'forgot';

export interface AuthContainerProps {
  initialMode?: AuthMode;
  onBackToLanding?: () => void;
  onOpenAdminPanel?: () => void;
}

export function AuthContainer({
  initialMode = 'login',
  onBackToLanding,
  onOpenAdminPanel,
}: AuthContainerProps = {}) {
  const {
    user,
    needsEmailVerification,
    signInWithGoogle,
    signInWithEmail,
    signUpWithEmail,
    sendPasswordReset,
    resendVerificationEmail,
    checkEmailVerification,
    signOut,
    isLoading,
  } = useAuth();

  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);
  const [isPasskeyLoading, setIsPasskeyLoading] = useState(false);
  const [isCheckingVerify, setIsCheckingVerify] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [resetSent, setResetSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setError(null);
    setResetSent(false);
    setPassword('');
    setConfirmPassword('');
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setIsGoogleLoading(true);
    const result = await signInWithGoogle();
    setIsGoogleLoading(false);
    if (!result.success && result.error && result.error !== 'Sign-in cancelled.') {
      setError(result.error);
    }
  };

  const handlePasskeyBiometricLogin = async () => {
    setError(null);
    setIsPasskeyLoading(true);
    try {
      const storedPasskeys = loadStoredPasskeys().filter(
        (c) => !c.credentialId.startsWith('gpasskey_')
      );
      if (storedPasskeys.length > 0) {
        const bioRes = await verifyWebAuthnBiometricStep();
        if (!bioRes.success && bioRes.error) {
          setError(bioRes.error);
          return;
        }
      }
      const passkeyRes = await authenticateWithGooglePasskey();
      if (
        !passkeyRes.success &&
        passkeyRes.error &&
        passkeyRes.error !== 'Google Passkey sign-in cancelled.'
      ) {
        setError(passkeyRes.error);
      }
    } finally {
      setIsPasskeyLoading(false);
    }
  };

  const handleEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!isValidEmail(email)) {
      setError('Please enter a valid email address.');
      return;
    }
    if (!password) {
      setError('Please enter your password.');
      return;
    }

    setIsSubmitting(true);
    const res = await signInWithEmail(email, password);
    setIsSubmitting(false);
    if (!res.success && res.error) {
      setError(res.error);
    }
  };

  const handleEmailSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!displayName.trim()) {
      setError('Please enter your display name.');
      return;
    }
    if (!isValidEmail(email)) {
      setError('Please enter a valid email address.');
      return;
    }
    const passCheck = isValidPassword(password);
    if (!passCheck.isValid) {
      setError(passCheck.message || 'Password must be at least 8 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setIsSubmitting(true);
    const res = await signUpWithEmail(email, password, displayName);
    setIsSubmitting(false);
    if (!res.success && res.error) {
      setError(res.error);
    }
  };

  const handlePasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!isValidEmail(email)) {
      setError('Please enter a valid email address.');
      return;
    }

    setIsSubmitting(true);
    const res = await sendPasswordReset(email);
    setIsSubmitting(false);
    if (res.success) {
      setResetSent(true);
    } else if (res.error) {
      setError(res.error);
    }
  };

  const handleVerifyCheck = async () => {
    setError(null);
    setIsCheckingVerify(true);
    const res = await checkEmailVerification({ silent: false });
    setIsCheckingVerify(false);
    if (!res.verified && res.error) {
      setError(res.error);
    }
  };

  // Automatically poll Firebase Auth every 3.5s while waiting on email verification
  React.useEffect(() => {
    if (!needsEmailVerification) return;
    const pollTimer = window.setInterval(() => {
      void checkEmailVerification({ silent: true });
    }, 3500);
    const onFocus = () => {
      void checkEmailVerification({ silent: true });
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);
    return () => {
      window.clearInterval(pollTimer);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onFocus);
    };
  }, [needsEmailVerification, checkEmailVerification]);

  const handleResend = async () => {
    setError(null);
    setIsResending(true);
    const res = await resendVerificationEmail();
    setIsResending(false);
    if (!res.success && res.error) {
      setError(res.error);
    }
  };

  const cardHeader = needsEmailVerification
    ? {
        title: 'Waiting for Email Verification',
        description: 'Confirm your email address to unlock your private Silica workspace.',
      }
    : mode === 'signup'
    ? {
        title: 'Create Account',
        description: 'Sign up with email & password or continue with Google.',
      }
    : mode === 'forgot'
    ? {
        title: 'Reset Password',
        description: 'Receive a secure Firebase password reset link in your inbox.',
      }
    : {
        title: 'Silica Messenger',
        description: 'Sign in with email & password or Google to access your encrypted chats.',
      };

  const busy = isSubmitting || isGoogleLoading || isPasskeyLoading || isLoading;

  return (
    <div className="relative flex min-h-dvh w-full max-w-[100vw] overflow-x-hidden flex-col items-center justify-center p-4 sm:p-6 bg-[#ECEEFF] dark:bg-[#0C0C14] reading:bg-[#EFE7D6] transition-colors">
      {/* Top-left Back to Landing Page button */}
      {onBackToLanding && !needsEmailVerification && (
        <div className="fixed left-4 top-4 z-20 sm:left-6 sm:top-6">
          <button
            type="button"
            onClick={onBackToLanding}
            className="inline-flex items-center gap-2 rounded-xl border border-black/10 bg-white/85 px-3.5 py-2 text-xs font-bold text-[#1D1B2B] shadow-xs backdrop-blur-md transition-all hover:-translate-x-0.5 hover:bg-white dark:border-white/15 dark:bg-[#171625]/85 dark:text-white dark:hover:bg-[#1E1C30]"
          >
            <ArrowLeft className="h-3.5 w-3.5 text-[#FF6B35]" />
            <span>silica.crosx.in</span>
          </button>
        </div>
      )}

      {/* Top-right Luxury Segmented Theme Toggle */}
      <div className="fixed right-4 top-4 z-20 sm:right-6 sm:top-6">
        <ThemeToggle variant="pill" showLabels />
      </div>

      <AuthCard title={cardHeader.title} description={cardHeader.description}>
        {needsEmailVerification ? (
          <div className="space-y-4">
            <div className="rounded-2xl border border-[#E5E0FA] bg-[#F7F5FF] p-4 text-center dark:border-[#2E294A] dark:bg-[#1E1C2F]">
              <div className="mx-auto mb-2.5 flex h-11 w-11 items-center justify-center rounded-2xl bg-[#7A68F0]/15 text-[#6D5CE7] dark:text-[#C5BAFF] relative">
                <Mail className="h-5 w-5" />
                <span className="absolute -right-1 -top-1 flex h-3.5 w-3.5">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#6D5CE7] opacity-75" />
                  <span className="relative inline-flex h-3.5 w-3.5 rounded-full bg-[#6D5CE7] dark:bg-[#D9F99D]" />
                </span>
              </div>
              <p className="text-xs font-semibold text-[#1D1B2B] dark:text-white">
                Verification confirmation link sent to
              </p>
              <p className="mt-0.5 text-xs font-mono text-[#6D5CE7] dark:text-[#C5BAFF] break-all">
                {user?.email}
              </p>
              <div className="mt-2.5 inline-flex items-center gap-1.5 rounded-full bg-[#6D5CE7]/10 px-3 py-1 text-[10.5px] font-semibold text-[#5B4AD1] dark:bg-[#7A68F0]/20 dark:text-[#D9F99D]">
                <Loader2 className="h-3 w-3 animate-spin" />
                <span>Waiting for email verification to complete...</span>
              </div>
              <p className="mt-2 text-[11px] leading-relaxed text-[#6E698A] dark:text-[#9D98B5]">
                Open your email inbox (or spam folder) and click the verification link. This page will automatically detect confirmation and sign you in!
              </p>
            </div>

            {error && (
              <div className="rounded-xl border border-red-200 bg-red-50/90 p-3 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
                {error}
              </div>
            )}

            <Button
              type="button"
              onClick={handleVerifyCheck}
              disabled={isCheckingVerify}
              className="w-full h-10 rounded-xl bg-[#252336] text-white hover:bg-[#37334F] dark:bg-[#7A68F0] dark:hover:bg-[#6A57E6] font-semibold text-xs gap-2"
            >
              {isCheckingVerify ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Checking verification...</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-4 w-4" />
                  <span>I&apos;ve Verified — Continue</span>
                </>
              )}
            </Button>

            <div className="grid grid-cols-2 gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleResend}
                disabled={isResending}
                className="h-9 rounded-xl text-xs gap-1.5"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${isResending ? 'animate-spin' : ''}`} />
                <span>{isResending ? 'Sending...' : 'Resend Link'}</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => signOut()}
                className="h-9 rounded-xl text-xs gap-1.5"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Sign Out</span>
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Mode Switcher Tabs (Sign In / Create Account) */}
            {mode !== 'forgot' && (
              <div className="grid grid-cols-2 rounded-xl bg-[#F3F1FC] p-1 dark:bg-[#1E1C2D]">
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className={`rounded-lg py-1.5 text-xs font-semibold transition-all ${
                    mode === 'login'
                      ? 'bg-white text-[#1D1B2B] shadow-2xs dark:bg-[#2C2845] dark:text-white'
                      : 'text-[#6D6888] hover:text-[#1D1B2B] dark:text-[#9D98B5] dark:hover:text-white'
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => switchMode('signup')}
                  className={`rounded-lg py-1.5 text-xs font-semibold transition-all ${
                    mode === 'signup'
                      ? 'bg-white text-[#1D1B2B] shadow-2xs dark:bg-[#2C2845] dark:text-white'
                      : 'text-[#6D6888] hover:text-[#1D1B2B] dark:text-[#9D98B5] dark:hover:text-white'
                  }`}
                >
                  Create Account
                </button>
              </div>
            )}

            {error && (
              <div className="rounded-xl border border-red-200 bg-red-50/90 p-3 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
                {error}
              </div>
            )}

            {/* 1. Email & Password Login Form */}
            {mode === 'login' && (
              <form onSubmit={handleEmailLogin} className="space-y-3">
                <div className="space-y-1 text-left">
                  <label
                    htmlFor="login-email"
                    className="text-xs font-medium text-[#464163] dark:text-[#C8C3E0]"
                  >
                    Email Address
                  </label>
                  <Input
                    id="login-email"
                    type="email"
                    autoComplete="email"
                    placeholder="you@example.com"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (error) setError(null);
                    }}
                    startIcon={<Mail className="h-4 w-4" />}
                    disabled={busy}
                    required
                  />
                </div>

                <div className="space-y-1 text-left">
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="login-password"
                      className="text-xs font-medium text-[#464163] dark:text-[#C8C3E0]"
                    >
                      Password
                    </label>
                    <button
                      type="button"
                      onClick={() => switchMode('forgot')}
                      className="text-[11px] font-medium text-[#6D5CE7] hover:underline dark:text-[#B9ADFF]"
                    >
                      Forgot password?
                    </button>
                  </div>
                  <div className="relative">
                    <Input
                      id="login-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      placeholder="••••••••"
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        if (error) setError(null);
                      }}
                      startIcon={<Lock className="h-4 w-4" />}
                      className="pr-9"
                      disabled={busy}
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#8D89A3] hover:text-[#1D1B2B] dark:hover:text-white"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>

                <Button
                  type="submit"
                  disabled={busy}
                  className="w-full h-10 rounded-xl bg-[#252336] text-white hover:bg-[#37334F] dark:bg-[#7A68F0] dark:hover:bg-[#6A57E6] font-semibold text-xs"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Signing in...</span>
                    </>
                  ) : (
                    'Sign In with Email'
                  )}
                </Button>
              </form>
            )}

            {/* 2. Email & Password Sign Up Form */}
            {mode === 'signup' && (
              <form onSubmit={handleEmailSignUp} className="space-y-3">
                <div className="space-y-1 text-left">
                  <label
                    htmlFor="signup-name"
                    className="text-xs font-medium text-[#464163] dark:text-[#C8C3E0]"
                  >
                    Display Name
                  </label>
                  <Input
                    id="signup-name"
                    type="text"
                    autoComplete="name"
                    placeholder="e.g. Alex Rivera"
                    value={displayName}
                    onChange={(e) => {
                      setDisplayName(e.target.value);
                      if (error) setError(null);
                    }}
                    startIcon={<User className="h-4 w-4" />}
                    disabled={busy}
                    required
                  />
                </div>

                <div className="space-y-1 text-left">
                  <label
                    htmlFor="signup-email"
                    className="text-xs font-medium text-[#464163] dark:text-[#C8C3E0]"
                  >
                    Email Address
                  </label>
                  <Input
                    id="signup-email"
                    type="email"
                    autoComplete="email"
                    placeholder="you@example.com"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (error) setError(null);
                    }}
                    startIcon={<Mail className="h-4 w-4" />}
                    disabled={busy}
                    required
                  />
                </div>

                <div className="space-y-1 text-left">
                  <label
                    htmlFor="signup-password"
                    className="text-xs font-medium text-[#464163] dark:text-[#C8C3E0]"
                  >
                    Password (min 8 characters)
                  </label>
                  <div className="relative">
                    <Input
                      id="signup-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      placeholder="••••••••"
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        if (error) setError(null);
                      }}
                      startIcon={<Lock className="h-4 w-4" />}
                      className="pr-9"
                      disabled={busy}
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#8D89A3] hover:text-[#1D1B2B] dark:hover:text-white"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>

                <div className="space-y-1 text-left">
                  <label
                    htmlFor="signup-confirm"
                    className="text-xs font-medium text-[#464163] dark:text-[#C8C3E0]"
                  >
                    Confirm Password
                  </label>
                  <Input
                    id="signup-confirm"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    placeholder="••••••••"
                    value={confirmPassword}
                    onChange={(e) => {
                      setConfirmPassword(e.target.value);
                      if (error) setError(null);
                    }}
                    startIcon={<Lock className="h-4 w-4" />}
                    disabled={busy}
                    required
                  />
                </div>

                <Button
                  type="submit"
                  disabled={busy}
                  className="w-full h-10 rounded-xl bg-[#252336] text-white hover:bg-[#37334F] dark:bg-[#7A68F0] dark:hover:bg-[#6A57E6] font-semibold text-xs"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Creating account...</span>
                    </>
                  ) : (
                    'Create Account with Email'
                  )}
                </Button>
              </form>
            )}

            {/* 3. Forgot Password View */}
            {mode === 'forgot' && (
              <form onSubmit={handlePasswordReset} className="space-y-3">
                {resetSent ? (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/80 p-3 text-xs text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-300">
                    Password reset instructions have been sent if that email is registered. Check your inbox.
                  </div>
                ) : (
                  <>
                    <div className="space-y-1 text-left">
                      <label
                        htmlFor="forgot-email"
                        className="text-xs font-medium text-[#464163] dark:text-[#C8C3E0]"
                      >
                        Account Email
                      </label>
                      <Input
                        id="forgot-email"
                        type="email"
                        autoComplete="email"
                        placeholder="you@example.com"
                        value={email}
                        onChange={(e) => {
                          setEmail(e.target.value);
                          if (error) setError(null);
                        }}
                        startIcon={<Mail className="h-4 w-4" />}
                        disabled={busy}
                        required
                      />
                    </div>

                    <Button
                      type="submit"
                      disabled={busy}
                      className="w-full h-10 rounded-xl bg-[#252336] text-white hover:bg-[#37334F] dark:bg-[#7A68F0] dark:hover:bg-[#6A57E6] font-semibold text-xs"
                    >
                      {isSubmitting ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          <span>Sending reset link...</span>
                        </>
                      ) : (
                        'Send Password Reset Link'
                      )}
                    </Button>
                  </>
                )}

                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="inline-flex w-full items-center justify-center gap-1.5 pt-1 text-xs font-medium text-[#5A5576] hover:text-[#1D1B2B] dark:text-[#A4A0BC] dark:hover:text-white"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>Back to Sign In</span>
                </button>
              </form>
            )}

            {/* Divider + Google Sign-In Button */}
            {mode !== 'forgot' && (
              <>
                <div className="relative flex items-center py-0.5">
                  <div className="flex-grow border-t border-[#E8E5F5] dark:border-[#2A283E]" />
                  <span className="mx-3 shrink text-[11px] font-medium uppercase tracking-wider text-[#928DA9]">
                    or
                  </span>
                  <div className="flex-grow border-t border-[#E8E5F5] dark:border-[#2A283E]" />
                </div>

                <div className="space-y-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleGoogleSignIn}
                    disabled={busy}
                    className="w-full h-10 rounded-xl border-[#DDD8F3] bg-white text-[#1D1B2B] hover:bg-[#F7F5FF] dark:border-[#2F2C47] dark:bg-[#1C1B2B] dark:text-white dark:hover:bg-[#252338] font-semibold text-xs gap-2"
                  >
                    {isGoogleLoading ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin text-[#7A68F0]" />
                        <span>Connecting Google...</span>
                      </>
                    ) : (
                      <>
                        <ShieldCheck className="h-4 w-4 text-[#7A68F0]" />
                        <span>Continue with Google</span>
                      </>
                    )}
                  </Button>

                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => void handlePasskeyBiometricLogin()}
                    disabled={busy}
                    className="w-full h-10 rounded-xl border-[#C8B9FA] bg-[#F8F6FF] text-[#2B244D] hover:bg-[#EFEAFF] dark:border-[#3D3566] dark:bg-[#211E36] dark:text-[#E9D5FF] dark:hover:bg-[#2B2747] font-semibold text-xs gap-2"
                  >
                    {isPasskeyLoading ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin text-[#6D5CE7] dark:text-[#D9F99D]" />
                        <span>Verifying Biometric Passkey...</span>
                      </>
                    ) : (
                      <>
                        <Fingerprint className="h-4 w-4 text-[#6D5CE7] dark:text-[#D9F99D]" />
                        <span>Sign In with Google Passkey / Biometrics</span>
                        <KeyRound className="h-3.5 w-3.5 opacity-75" />
                      </>
                    )}
                  </Button>

                  {mode === 'login' && onOpenAdminPanel && (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={onOpenAdminPanel}
                      disabled={busy}
                      className="w-full h-10 rounded-xl border-[#E8C5B0] bg-gradient-to-r from-[#FFF7F2] to-[#FFEDE2] text-[#2A170C] hover:brightness-98 dark:border-[#5A3721] dark:from-[#1E130C] dark:to-[#2B1A10] dark:text-white dark:hover:brightness-110 font-bold text-xs gap-2 cursor-pointer"
                    >
                      <Shield className="h-4 w-4 text-[#E85D04] dark:text-[#FF7A2F]" />
                      <span>Admin Panel</span>
                    </Button>
                  )}
                </div>
              </>
            )}
          </div>
        )}
      </AuthCard>

      {/* Luxury CrosX Dev Studio Agency Footer Watermark */}
      <div className="mt-[1.25rem] flex flex-col items-center justify-center">
        <motion.footer
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.12, duration: 0.35 }}
          whileHover={{ scale: 1.025 }}
          className="inline-flex items-center gap-[0.5rem] rounded-full border border-[#E4DFF6] bg-white/75 px-[1rem] py-[0.375rem] text-[0.6875rem] font-medium tracking-wide text-[#5B557B] shadow-2xs backdrop-blur-md dark:border-white/10 dark:bg-[#161523]/85 dark:text-[#C2BCE0]"
        >
          <Sparkles className="h-[0.75rem] w-[0.75rem] text-[#A855F7] dark:text-[#D9F99D]" />
          <span>
            Silica Private Messenger · Powerd By{' '}
            <strong className="font-bold text-[#1D1B2B] dark:text-white">
              CrosX Dev Studio
            </strong>
          </span>
        </motion.footer>
      </div>
    </div>
  );
}
