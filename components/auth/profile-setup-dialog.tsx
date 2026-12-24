'use client';

import React, { useState, useEffect, useRef } from 'react';
import {
  User,
  AtSign,
  AlignLeft,
  Check,
  AlertCircle,
  Loader2,
  Sparkles,
  Camera,
  Upload,
  RotateCcw,
  Trash2,
  ArrowRight,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Avatar } from '@/components/ui/avatar';
import { isValidUsername, sanitizeUsername } from '@/lib/validation';
import { useAuth } from '@/hooks/use-auth';
import { compressAvatarImageFile } from '@/lib/utils/image-compressor';

interface ProfileSetupDialogProps {
  isOpen: boolean;
  onCompleted?: () => void;
  onSkip?: () => void;
}

export function ProfileSetupDialog({
  isOpen,
  onCompleted,
  onSkip,
}: ProfileSetupDialogProps) {
  const { profile } = useAuth();

  if (!isOpen) return null;

  const canSkip = Boolean(
    profile?.username &&
      !profile.username.startsWith('user_') &&
      profile?.display_name
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="profile-setup-title"
      className="fixed inset-0 z-[130] flex items-center justify-center bg-black/65 p-3 sm:p-4 backdrop-blur-sm"
    >
      <div className="relative max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-3xl border border-[#E5DFFA] bg-white p-5 sm:p-6 shadow-2xl dark:border-[#2C2847] dark:bg-[#141322]">
        {canSkip && onSkip && (
          <button
            type="button"
            onClick={onSkip}
            aria-label="Skip profile setup"
            title="Skip for now and keep Google defaults"
            className="absolute right-4 top-4 inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#F3F0FF] text-[#5B5385] transition-colors hover:bg-[#E7E1FF] hover:text-[#1D1B2B] dark:bg-[#23203A] dark:text-[#BDB6DC] dark:hover:bg-[#312C50] dark:hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        )}

        <div className="mb-5 text-center">
          <div className="mx-auto mb-3 inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-[#6D5CE7] to-[#A855F7] text-white shadow-md shadow-[#6D5CE7]/25">
            <Sparkles className="h-6 w-6" />
          </div>
          <h2
            id="profile-setup-title"
            className="text-lg font-bold tracking-tight text-[#1D1B2B] dark:text-white"
          >
            Set Up Your Profile
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-[#665F85] dark:text-[#A49EC0]">
            Pre-filled from your Google account. Customize your DP, Name, Bio &amp; ID now — or skip to keep these defaults.
          </p>
        </div>

        <ProfileSetupForm
          key={profile?.id || 'new'}
          canSkip={canSkip}
          onCompleted={onCompleted}
          onSkip={onSkip}
        />
      </div>
    </div>
  );
}

function ProfileSetupForm({
  canSkip,
  onCompleted,
  onSkip,
}: {
  canSkip: boolean;
  onCompleted?: () => void;
  onSkip?: () => void;
}) {
  const { user, profile, updateProfile, checkUsernameAvailability } = useAuth();

  const gmailPhotoUrl = (user?.photoURL || '').trim();
  const [displayName, setDisplayName] = useState(
    (profile?.display_name || user?.displayName || '').slice(0, 80)
  );
  const [username, setUsername] = useState(
    profile?.username && !profile.username.startsWith('user_') ? profile.username : ''
  );
  const [bio, setBio] = useState((profile?.bio || '').slice(0, 300));
  const [avatarUrl, setAvatarUrl] = useState(
    profile?.avatar_url !== undefined && profile?.avatar_url !== null
      ? profile.avatar_url
      : gmailPhotoUrl
  );
  const [isProcessingAvatar, setIsProcessingAvatar] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const [asyncAvailability, setAsyncAvailability] = useState<{
    checkedUser: string;
    isAvailable: boolean;
    message?: string;
  }>({ checkedUser: '', isAvailable: true });

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cleanUsername = sanitizeUsername(username);
  const isUsernameLengthValid = cleanUsername.length >= 3;
  const isUsernameFormatValid = isUsernameLengthValid && isValidUsername(cleanUsername);

  const usernameStatus = !isUsernameLengthValid
    ? { isChecking: false, isAvailable: null as boolean | null, message: '' }
    : !isUsernameFormatValid
    ? {
        isChecking: false,
        isAvailable: false,
        message: 'Letters, numbers, dots & underscores only.',
      }
    : cleanUsername === profile?.username
    ? { isChecking: false, isAvailable: true, message: 'Ready to use' }
    : asyncAvailability.checkedUser === cleanUsername
    ? {
        isChecking: false,
        isAvailable: asyncAvailability.isAvailable,
        message: asyncAvailability.message,
      }
    : { isChecking: true, isAvailable: null as boolean | null, message: 'Checking...' };

  useEffect(() => {
    if (!isUsernameFormatValid || cleanUsername === profile?.username) return;

    let isCancelled = false;

    const timeout = setTimeout(async () => {
      const res = await checkUsernameAvailability(cleanUsername);
      if (!isCancelled) {
        setAsyncAvailability({
          checkedUser: cleanUsername,
          isAvailable: res.isAvailable,
          message: res.isAvailable ? 'ID is available' : res.message,
        });
      }
    }, 400);

    return () => {
      isCancelled = true;
      clearTimeout(timeout);
    };
  }, [cleanUsername, isUsernameFormatValid, profile?.username, checkUsernameAvailability]);

  const handleAvatarFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setIsProcessingAvatar(true);
    try {
      const compressed = await compressAvatarImageFile(file);
      setAvatarUrl(compressed);
      toast.success('Profile picture ready!');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to process DP image.';
      setError(msg);
      toast.error(msg);
    } finally {
      setIsProcessingAvatar(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedName = displayName.trim().slice(0, 80);
    if (!trimmedName) {
      setError('Please provide a display name.');
      return;
    }

    if (!isValidUsername(cleanUsername)) {
      setError('Please provide a valid unique ID (3–30 lowercase characters).');
      return;
    }

    if (usernameStatus.isAvailable === false && cleanUsername !== profile?.username) {
      setError(usernameStatus.message || 'This ID is already taken.');
      return;
    }

    setIsSubmitting(true);
    const result = await updateProfile({
      display_name: trimmedName,
      username: cleanUsername,
      bio: bio.trim().slice(0, 300),
      avatar_url: avatarUrl.trim(),
    });
    setIsSubmitting(false);

    if (result.success) {
      onCompleted?.();
    } else if (result.error) {
      setError(result.error);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50/90 p-3 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </div>
      )}

      {/* Avatar Preview + Upload / Gmail Default / Remove */}
      <div className="flex items-center gap-3.5 rounded-2xl border border-[#EAE4FA] bg-[#FAF8FF] p-3 dark:border-[#2C2847] dark:bg-[#1C1A2E]">
        <div className="relative group shrink-0 inline-flex items-center justify-center">
          <Avatar
            size="lg"
            src={avatarUrl || null}
            fallbackText={displayName || 'User'}
            status="online"
            className="ring-2 ring-[#A855F7]/65 dark:ring-[#C084FC]/65"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isProcessingAvatar || isSubmitting}
            className="absolute inset-0 inline-flex items-center justify-center rounded-full bg-black/55 text-white opacity-0 transition-opacity group-hover:opacity-100 cursor-pointer"
            title="Upload DP from device"
            aria-label="Upload display picture"
          >
            {isProcessingAvatar ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Camera className="h-4 w-4" />
            )}
          </button>
        </div>

        <div className="min-w-0 flex-1 space-y-1.5 text-left">
          <p className="text-xs font-semibold text-[#1D1B2B] dark:text-white">
            Display Picture (DP)
          </p>
          <p className="text-[0.6875rem] text-[#665F85] dark:text-[#A49EC0]">
            {avatarUrl && avatarUrl === gmailPhotoUrl
              ? 'Auto-filled from your Google profile.'
              : avatarUrl
              ? 'Custom profile picture selected.'
              : 'Initials avatar selected.'}
          </p>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleAvatarFileChange}
            className="hidden"
          />
          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => fileInputRef.current?.click()}
              disabled={isProcessingAvatar || isSubmitting}
              className="h-7 gap-1.5 rounded-full px-2.5 text-[0.6875rem]"
            >
              <Upload className="h-3 w-3 text-[#6D5CE7] dark:text-[#C084FC]" />
              <span>Upload</span>
            </Button>
            {gmailPhotoUrl && avatarUrl !== gmailPhotoUrl && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setAvatarUrl(gmailPhotoUrl)}
                disabled={isSubmitting}
                className="h-7 gap-1 rounded-full px-2 text-[0.6875rem]"
              >
                <RotateCcw className="h-3 w-3" />
                <span>Gmail DP</span>
              </Button>
            )}
            {avatarUrl && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setAvatarUrl('')}
                disabled={isSubmitting}
                className="h-7 gap-1 rounded-full px-2 text-[0.6875rem] text-rose-600 hover:bg-rose-50 hover:text-rose-700 dark:text-rose-400 dark:hover:bg-rose-950/40"
              >
                <Trash2 className="h-3 w-3" />
                <span>Remove</span>
              </Button>
            )}
          </div>
        </div>
      </div>

      {/* Display Name */}
      <div className="space-y-1 text-left">
        <label
          className="text-xs font-semibold text-[#3C3566] dark:text-[#D5CEFF]"
          htmlFor="setup-displayname"
        >
          Display Name
        </label>
        <Input
          id="setup-displayname"
          type="text"
          maxLength={80}
          placeholder="e.g. Sarah Connor"
          value={displayName}
          onChange={(e) => {
            setDisplayName(e.target.value);
            if (error) setError(null);
          }}
          startIcon={<User className="h-4 w-4" />}
          disabled={isSubmitting}
          required
        />
      </div>

      {/* Unique Username / ID */}
      <div className="space-y-1 text-left">
        <div className="flex items-center justify-between gap-2">
          <label
            className="text-xs font-semibold text-[#3C3566] dark:text-[#D5CEFF]"
            htmlFor="setup-username"
          >
            Unique ID (@username)
          </label>
          {cleanUsername.length >= 3 && (
            <span className="text-[0.6875rem] font-medium">
              {usernameStatus.isChecking ? (
                <span className="text-[#8D89A6]">checking...</span>
              ) : usernameStatus.isAvailable ? (
                <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                  <Check className="h-3 w-3" /> {usernameStatus.message || 'available'}
                </span>
              ) : usernameStatus.isAvailable === false ? (
                <span className="inline-flex items-center gap-1 text-rose-500">
                  <AlertCircle className="h-3 w-3" /> {usernameStatus.message || 'taken'}
                </span>
              ) : null}
            </span>
          )}
        </div>
        <Input
          id="setup-username"
          type="text"
          maxLength={30}
          placeholder="e.g. sarah_connor"
          value={username}
          onChange={(e) => {
            setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_.]/g, ''));
            if (error) setError(null);
          }}
          startIcon={<AtSign className="h-4 w-4" />}
          disabled={isSubmitting}
          required
        />
      </div>

      {/* Bio */}
      <div className="space-y-1 text-left">
        <div className="flex items-center justify-between">
          <label
            className="text-xs font-semibold text-[#3C3566] dark:text-[#D5CEFF]"
            htmlFor="setup-bio"
          >
            About / Bio (Optional)
          </label>
          <span className="text-[0.625rem] font-mono tabular-nums text-[#8D89A6]">
            {bio.length}/300
          </span>
        </div>
        <Input
          id="setup-bio"
          type="text"
          maxLength={300}
          placeholder="Say something about yourself..."
          value={bio}
          onChange={(e) => setBio(e.target.value.slice(0, 300))}
          startIcon={<AlignLeft className="h-4 w-4" />}
          disabled={isSubmitting}
        />
      </div>

      <div className="flex flex-col gap-2 pt-2">
        <Button
          type="submit"
          className="h-10 w-full rounded-xl bg-gradient-to-r from-[#6D5CE7] to-[#A855F7] font-semibold text-white hover:opacity-95 shadow-md shadow-[#6D5CE7]/25"
          disabled={
            isSubmitting ||
            isProcessingAvatar ||
            !displayName.trim() ||
            !isUsernameFormatValid ||
            (usernameStatus.isAvailable === false && cleanUsername !== profile?.username)
          }
        >
          {isSubmitting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Saving profile...</span>
            </>
          ) : (
            <span>Save &amp; Continue</span>
          )}
        </Button>

        {canSkip && onSkip && (
          <Button
            type="button"
            variant="ghost"
            onClick={onSkip}
            disabled={isSubmitting || isProcessingAvatar}
            className="h-9 w-full gap-1.5 rounded-xl text-xs font-semibold text-[#665F85] hover:bg-[#F3F0FF] hover:text-[#1D1B2B] dark:text-[#BDB6DC] dark:hover:bg-[#23203A] dark:hover:text-white"
          >
            <span>Skip for now (Keep Google defaults)</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Button>
        )}
      </div>
    </form>
  );
}
