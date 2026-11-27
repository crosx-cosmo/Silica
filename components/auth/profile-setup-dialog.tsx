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
}

export function ProfileSetupDialog({ isOpen, onCompleted }: ProfileSetupDialogProps) {
  const { profile } = useAuth();

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
      <div className="relative w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-6 shadow-2xl dark:border-zinc-800 dark:bg-zinc-950">
        <div className="text-center mb-6">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-zinc-900 text-zinc-100 dark:bg-zinc-100 dark:text-zinc-900 shadow-sm">
            <Sparkles className="h-6 w-6" />
          </div>
          <h2 className="text-lg font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
            Complete Your Profile
          </h2>
          <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
            Choose your handle and Display Picture (defaults to your Gmail DP).
          </p>
        </div>

        <ProfileSetupForm key={profile?.id || 'new'} onCompleted={onCompleted} />
      </div>
    </div>
  );
}

function ProfileSetupForm({ onCompleted }: { onCompleted?: () => void }) {
  const { user, profile, updateProfile, checkUsernameAvailability } = useAuth();

  const gmailPhotoUrl = user?.photoURL || '';
  const [displayName, setDisplayName] = useState(
    profile?.display_name || user?.displayName || ''
  );
  const [username, setUsername] = useState(
    profile?.username && !profile.username.startsWith('user_') ? profile.username : ''
  );
  const [bio, setBio] = useState(profile?.bio || '');
  const [avatarUrl, setAvatarUrl] = useState(profile?.avatar_url || gmailPhotoUrl);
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

  // Compute status during render
  const usernameStatus = !isUsernameLengthValid
    ? { isChecking: false, isAvailable: null as boolean | null, message: '' }
    : !isUsernameFormatValid
    ? { isChecking: false, isAvailable: false, message: 'Letters, numbers, dots & underscores only.' }
    : cleanUsername === profile?.username
    ? { isChecking: false, isAvailable: true, message: 'Current handle' }
    : asyncAvailability.checkedUser === cleanUsername
    ? { isChecking: false, isAvailable: asyncAvailability.isAvailable, message: asyncAvailability.message }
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
          message: res.isAvailable ? 'Username is available' : res.message,
        });
      }
    }, 450);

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
      toast.success('Display Picture uploaded from device!');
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

    if (!displayName.trim()) {
      setError('Please provide a display name.');
      return;
    }

    if (!isValidUsername(cleanUsername)) {
      setError('Please provide a valid unique username (3-30 lowercase characters).');
      return;
    }

    if (usernameStatus.isAvailable === false && cleanUsername !== profile?.username) {
      setError(usernameStatus.message || 'Username is already taken.');
      return;
    }

    setIsSubmitting(true);
    const result = await updateProfile({
      display_name: displayName.trim(),
      username: cleanUsername,
      bio: bio.trim() || null,
      avatar_url: avatarUrl.trim() || gmailPhotoUrl || null,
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
        <div className="rounded-lg border border-red-200 bg-red-50/80 p-3 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </div>
      )}

      {/* Avatar Preview + Device Upload + Gmail Default */}
      <div className="flex items-center gap-4 p-3 rounded-xl border border-zinc-200/80 bg-zinc-50/50 dark:border-zinc-800/80 dark:bg-zinc-900/40">
        <div className="relative group shrink-0">
          <Avatar
            size="lg"
            src={avatarUrl || gmailPhotoUrl}
            fallbackText={displayName || 'User'}
            status="online"
            className="ring-2 ring-[#A855F7]/60 dark:ring-[#C084FC]/60"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isProcessingAvatar || isSubmitting}
            className="absolute inset-0 flex items-center justify-center rounded-full bg-black/55 text-white opacity-0 transition-opacity group-hover:opacity-100 cursor-pointer"
            title="Upload DP from device"
          >
            {isProcessingAvatar ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Camera className="h-4 w-4" />
            )}
          </button>
        </div>

        <div className="flex-1 space-y-1.5 text-left">
          <p className="text-xs font-medium text-zinc-800 dark:text-zinc-200">
            Display Picture (DP)
          </p>
          <p className="text-[0.6875rem] text-zinc-500 dark:text-zinc-400">
            {avatarUrl === gmailPhotoUrl && gmailPhotoUrl
              ? 'Defaulted to your Gmail profile picture.'
              : 'Upload a custom photo or keep your Gmail DP.'}
          </p>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleAvatarFileChange}
            className="hidden"
          />
          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => fileInputRef.current?.click()}
              disabled={isProcessingAvatar || isSubmitting}
              className="h-7 gap-1.5 text-xs"
            >
              <Upload className="h-3.5 w-3.5 text-[#A855F7]" />
              <span>Upload DP</span>
            </Button>
            {gmailPhotoUrl && avatarUrl !== gmailPhotoUrl && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setAvatarUrl(gmailPhotoUrl)}
                className="h-7 gap-1 text-xs"
              >
                <RotateCcw className="h-3 w-3" />
                <span>Use Gmail DP</span>
              </Button>
            )}
          </div>
        </div>
      </div>

      {/* Display Name */}
      <div className="space-y-1 text-left">
        <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300" htmlFor="setup-displayname">
          Display Name
        </label>
        <Input
          id="setup-displayname"
          type="text"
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

      {/* Unique Username Handle */}
      <div className="space-y-1 text-left">
        <div className="flex items-center justify-between">
          <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300" htmlFor="setup-username">
            Unique Handle (@username)
          </label>
          {cleanUsername.length >= 3 && (
            <span className="text-[0.6875rem]">
              {usernameStatus.isChecking ? (
                <span className="text-zinc-400">checking...</span>
              ) : usernameStatus.isAvailable ? (
                <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                  <Check className="h-3 w-3" /> available
                </span>
              ) : usernameStatus.isAvailable === false ? (
                <span className="inline-flex items-center gap-1 text-red-500">
                  <AlertCircle className="h-3 w-3" /> unavailable
                </span>
              ) : null}
            </span>
          )}
        </div>
        <Input
          id="setup-username"
          type="text"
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
        <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300" htmlFor="setup-bio">
          About / Bio (Optional)
        </label>
        <Input
          id="setup-bio"
          type="text"
          placeholder="Encrypted thoughts..."
          value={bio}
          onChange={(e) => setBio(e.target.value)}
          startIcon={<AlignLeft className="h-4 w-4" />}
          disabled={isSubmitting}
        />
      </div>

      <div className="pt-2">
        <Button
          type="submit"
          className="w-full font-medium"
          disabled={isSubmitting || isProcessingAvatar || !displayName || !cleanUsername}
        >
          {isSubmitting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Saving profile...</span>
            </>
          ) : (
            'Save & Continue to Messenger'
          )}
        </Button>
      </div>
    </form>
  );
}
