'use client';

import React, { useState, useEffect, useRef } from 'react';
import { Dialog } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Avatar } from '@/components/ui/avatar';
import { useAuth } from '@/hooks/use-auth';
import {
  User,
  AtSign,
  AlignLeft,
  Image as ImageIcon,
  Lock,
  LogOut,
  Loader2,
  Check,
  CheckCheck,
  AlertCircle,
  Shield,
  Camera,
  Upload,
  RotateCcw,
  Timer,
} from 'lucide-react';
import { toast } from 'sonner';
import { isValidUsername, sanitizeUsername, isValidPassword } from '@/lib/validation';
import { compressAvatarImageFile } from '@/lib/utils/image-compressor';
import { PremiumSwitch } from '@/components/ui/theme-toggle';
import { LinkedDevicesCard } from '@/components/profile/linked-devices-card';
import {
  getVaultAutoLockMinutes,
  setVaultAutoLockMinutes,
  lockBiometricVaultSession,
  VALID_AUTO_LOCK_MINUTES,
  type AutoLockMinutes,
} from '@/lib/services/webauthn-service';

interface ProfileSettingsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function ProfileSettingsDialog({ open, onOpenChange }: ProfileSettingsDialogProps) {
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Profile & Privacy Settings"
      description="Manage your Silica handle, Display Picture (DP), read receipts, and account security."
    >
      {open && <ProfileSettingsForm onClose={() => onOpenChange(false)} />}
    </Dialog>
  );
}

function ProfileSettingsForm({ onClose }: { onClose: () => void }) {
  const {
    user,
    profile,
    hasPasswordProvider,
    updateProfile,
    setReadReceiptsEnabled,
    updateUserPassword,
    signOut,
    checkUsernameAvailability,
  } = useAuth();

  const gmailPhotoUrl = user?.photoURL || '';
  const [displayName, setDisplayName] = useState(profile?.display_name || user?.displayName || '');
  const [username, setUsername] = useState(profile?.username || '');
  const [bio, setBio] = useState(profile?.bio || '');
  const [avatarUrl, setAvatarUrl] = useState(profile?.avatar_url || gmailPhotoUrl);
  const [readReceiptsOn, setReadReceiptsOn] = useState(
    profile?.read_receipts_enabled !== false
  );
  const [isProcessingAvatar, setIsProcessingAvatar] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const [isChangingPassword, setIsChangingPassword] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');

  const [asyncAvailability, setAsyncAvailability] = useState<{
    checkedUser: string;
    isAvailable: boolean;
    message?: string;
  }>({ checkedUser: '', isAvailable: true });

  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cleanUsername = sanitizeUsername(username);
  const isUsernameLengthValid = cleanUsername.length >= 3;
  const isUsernameFormatValid = isUsernameLengthValid && isValidUsername(cleanUsername);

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
      const compressedDataUrl = await compressAvatarImageFile(file);
      setAvatarUrl(compressedDataUrl);
      toast.success('DP loaded from device! Click Save Changes to apply.');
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

  const handleResetToGmailDp = () => {
    if (gmailPhotoUrl) {
      setAvatarUrl(gmailPhotoUrl);
      toast.info('Reset to your default Gmail Display Picture.');
    } else {
      setAvatarUrl('');
      toast.info('Cleared custom Display Picture.');
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!displayName.trim()) {
      setError('Display name is required.');
      return;
    }

    if (!isValidUsername(cleanUsername)) {
      setError('Username must be 3-30 characters (letters, numbers, _, .).');
      return;
    }

    if (usernameStatus.isAvailable === false && cleanUsername !== profile?.username) {
      setError(usernameStatus.message || 'Username already taken.');
      return;
    }

    setIsSaving(true);
    const effectiveAvatar = avatarUrl.trim() || gmailPhotoUrl || null;
    const result = await updateProfile({
      display_name: displayName.trim(),
      username: cleanUsername,
      bio: bio.trim() || null,
      avatar_url: effectiveAvatar,
      read_receipts_enabled: readReceiptsOn,
    });

    if (result.success && hasPasswordProvider && isChangingPassword && newPassword) {
      const passCheck = isValidPassword(newPassword);
      if (!passCheck.isValid) {
        setError(passCheck.message || 'Password must be at least 8 characters.');
        setIsSaving(false);
        return;
      }
      if (newPassword !== confirmNewPassword) {
        setError('New passwords do not match.');
        setIsSaving(false);
        return;
      }
      const passRes = await updateUserPassword(newPassword);
      if (!passRes.success) {
        setError(passRes.error || 'Failed to update password.');
        setIsSaving(false);
        return;
      }
    }

    setIsSaving(false);

    if (result.success) {
      onClose();
    } else if (result.error) {
      setError(result.error);
    }
  };

  const handleSignOut = async () => {
    onClose();
    await signOut();
  };

  const isDataAvatar = avatarUrl.startsWith('data:image/');

  return (
    <form onSubmit={handleSaveProfile} className="space-y-4 max-h-[75dvh] overflow-y-auto pr-1">
      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50/80 p-3 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </div>
      )}

      {/* Display Picture (DP) Upload from Device + Gmail Default Fallback */}
      <div className="rounded-xl border border-zinc-200/80 bg-zinc-50/50 p-3.5 dark:border-zinc-800/80 dark:bg-zinc-900/40 space-y-3">
        <div className="flex items-center gap-4">
          <div className="relative group shrink-0">
            <Avatar
              size="xl"
              src={avatarUrl || gmailPhotoUrl}
              fallbackText={displayName || 'User'}
              status="online"
              className="ring-2 ring-[#A855F7]/60 dark:ring-[#C084FC]/60"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isProcessingAvatar || isSaving}
              className="absolute inset-0 flex items-center justify-center rounded-full bg-black/55 text-white opacity-0 transition-opacity group-hover:opacity-100 focus:opacity-100 cursor-pointer"
              title="Upload Display Picture from device"
            >
              {isProcessingAvatar ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : (
                <Camera className="h-5 w-5" />
              )}
            </button>
          </div>

          <div className="flex-1 min-w-0 space-y-2 text-left">
            <div>
              <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                Display Picture (DP)
              </p>
              <p className="text-[0.6875rem] text-zinc-500 dark:text-zinc-400">
                {avatarUrl && avatarUrl === gmailPhotoUrl
                  ? 'Currently synced with your default Gmail DP.'
                  : isDataAvatar
                  ? 'Custom DP uploaded from your device.'
                  : 'Upload a photo from your device or default to your Gmail DP.'}
              </p>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleAvatarFileChange}
              className="hidden"
            />

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => fileInputRef.current?.click()}
                disabled={isProcessingAvatar || isSaving}
                className="h-7 gap-1.5 text-xs"
              >
                {isProcessingAvatar ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Upload className="h-3.5 w-3.5 text-[#A855F7]" />
                )}
                <span>Upload from Device</span>
              </Button>

              {(gmailPhotoUrl && avatarUrl !== gmailPhotoUrl) || (!gmailPhotoUrl && avatarUrl) ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleResetToGmailDp}
                  disabled={isProcessingAvatar || isSaving}
                  className="h-7 gap-1 text-xs text-zinc-600 dark:text-zinc-400"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>{gmailPhotoUrl ? 'Use Gmail DP' : 'Reset'}</span>
                </Button>
              ) : null}
            </div>
          </div>
        </div>

        {/* Optional External URL Input (hidden when using a device DataURL unless user clears) */}
        {!isDataAvatar && (
          <div className="pt-1 border-t border-zinc-200/60 dark:border-zinc-800/60 space-y-1 text-left">
            <label
              className="text-[0.6875rem] font-medium text-zinc-600 dark:text-zinc-400 flex items-center gap-1.5"
              htmlFor="edit-avatar"
            >
              <ImageIcon className="h-3 w-3" /> Or paste an image URL
            </label>
            <Input
              id="edit-avatar"
              type="url"
              placeholder={gmailPhotoUrl || 'https://...'}
              value={avatarUrl}
              onChange={(e) => setAvatarUrl(e.target.value)}
              className="text-xs h-8"
            />
          </div>
        )}
      </div>

      {/* Display Name */}
      <div className="space-y-1 text-left">
        <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300" htmlFor="edit-displayname">
          Display Name
        </label>
        <Input
          id="edit-displayname"
          type="text"
          value={displayName}
          onChange={(e) => {
            setDisplayName(e.target.value);
            if (error) setError(null);
          }}
          startIcon={<User className="h-4 w-4" />}
          disabled={isSaving}
          required
        />
      </div>

      {/* Unique Username Handle */}
      <div className="space-y-1 text-left">
        <div className="flex items-center justify-between">
          <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300" htmlFor="edit-username">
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
          id="edit-username"
          type="text"
          value={username}
          onChange={(e) => {
            setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_.]/g, ''));
            if (error) setError(null);
          }}
          startIcon={<AtSign className="h-4 w-4" />}
          disabled={isSaving}
          required
        />
      </div>

      {/* Bio */}
      <div className="space-y-1 text-left">
        <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300" htmlFor="edit-bio">
          About / Bio
        </label>
        <Input
          id="edit-bio"
          type="text"
          placeholder="Encrypted thoughts..."
          value={bio}
          onChange={(e) => setBio(e.target.value)}
          startIcon={<AlignLeft className="h-4 w-4" />}
          disabled={isSaving}
        />
      </div>

      {/* Account Email (Private PII stored strictly in /users/{uid}) */}
      <div className="space-y-1 text-left">
        <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
          Account Email (Owner-Only Private)
        </label>
        <div className="rounded-lg border border-zinc-200/80 bg-zinc-100/60 px-3 py-2 text-xs text-zinc-600 dark:border-zinc-800 dark:bg-zinc-900/60 dark:text-zinc-400 flex items-center justify-between">
          <span className="truncate">{user?.email || 'No email associated'}</span>
          <span className="inline-flex items-center gap-1 text-[0.6875rem] text-emerald-600 dark:text-emerald-400 shrink-0 ml-2">
            <Shield className="h-3 w-3" /> Verified
          </span>
        </div>
      </div>

      {/* Read Receipts (Double-Checkmark Status) Privacy Setting */}
      <div
        onClick={() => {
          const nextVal = !readReceiptsOn;
          setReadReceiptsOn(nextVal);
          void setReadReceiptsEnabled(nextVal);
        }}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            const nextVal = !readReceiptsOn;
            setReadReceiptsOn(nextVal);
            void setReadReceiptsEnabled(nextVal);
          }
        }}
        className="flex items-center justify-between gap-3 rounded-xl border border-zinc-200/80 bg-zinc-50/50 p-3 text-left transition-colors hover:border-[#A855F7]/45 dark:border-zinc-800/80 dark:bg-zinc-900/40 cursor-pointer"
      >
        <div className="flex items-start gap-2.5 min-w-0">
          <span
            className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition-colors ${
              readReceiptsOn
                ? 'bg-[#EFF6FF] text-[#2563EB] dark:bg-[#1A2E44] dark:text-[#38BDF8]'
                : 'bg-zinc-200/70 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400'
            }`}
          >
            {readReceiptsOn ? (
              <CheckCheck className="h-4 w-4 stroke-[2.5]" />
            ) : (
              <Check className="h-4 w-4 stroke-[2.3]" />
            )}
          </span>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
              Read Receipts (Double-Checkmark Status)
            </p>
            <p className="text-[0.6875rem] text-zinc-500 dark:text-zinc-400 leading-relaxed">
              {readReceiptsOn
                ? 'Contacts see double-checkmarks when you read messages, and you see when they read yours.'
                : 'Read receipts are turned off. You will not send or see double-checkmark read statuses.'}
            </p>
          </div>
        </div>
        <PremiumSwitch
          checked={readReceiptsOn}
          accent="sky"
          size="md"
          ariaLabel="Enable or disable read receipts"
        />
      </div>

      {/* Vault Auto-Lock Timer & Panic Lock Shortcut */}
      <div className="rounded-xl border border-zinc-200/80 bg-zinc-50/60 p-3 dark:border-zinc-800/80 dark:bg-zinc-900/40 space-y-2 text-left">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <Timer className="h-3.5 w-3.5 text-violet-600 dark:text-[#D9F99D] shrink-0" />
            <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
              Vault Auto-Lock Timer
            </span>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              if (!user?.id) return;
              lockBiometricVaultSession(user.id);
              onClose();
              toast.success('Vault locked! (Shortcut: Ctrl+Shift+L)');
            }}
            className="h-6 px-2 text-[0.65rem] gap-1"
          >
            <Lock className="h-3 w-3" />
            <span>Lock Now</span>
          </Button>
        </div>
        <p className="text-[0.65rem] text-zinc-500 dark:text-zinc-400">
          Auto-lock encrypted vault when idle, or press <kbd className="rounded border border-zinc-300 px-1 py-0.5 font-mono text-[0.6rem] dark:border-zinc-700">Ctrl+Shift+L</kbd> anytime.
        </p>
        <div className="flex flex-wrap items-center gap-1.5">
          {VALID_AUTO_LOCK_MINUTES.map((mins) => (
            <AutoLockChip key={mins} minutes={mins} userId={user?.id} />
          ))}
        </div>
      </div>

      {/* Linked Devices Manager + Remote Logout */}
      <LinkedDevicesCard userId={user?.id} />

      {/* Password Update (Only shown for Email & Password accounts) */}
      {hasPasswordProvider && (
        <div className="rounded-xl border border-zinc-200/80 p-3 dark:border-zinc-800/80 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-zinc-800 dark:text-zinc-200 flex items-center gap-1.5">
                <Lock className="h-3.5 w-3.5 text-zinc-500" /> Password Security
              </p>
              <p className="text-2xs text-zinc-500">Update your Email &amp; Password login credentials</p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setIsChangingPassword((prev) => !prev)}
              className="text-xs h-7"
            >
              {isChangingPassword ? 'Cancel' : 'Change Password'}
            </Button>
          </div>

          {isChangingPassword && (
            <div className="space-y-2 pt-2 border-t border-zinc-100 dark:border-zinc-800">
              <div className="space-y-1 text-left">
                <label className="text-2xs font-medium text-zinc-600 dark:text-zinc-400" htmlFor="settings-newpass">
                  New Password (min 8 characters)
                </label>
                <Input
                  id="settings-newpass"
                  type="password"
                  placeholder="••••••••"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="h-8 text-xs"
                />
              </div>

              <div className="space-y-1 text-left">
                <label className="text-2xs font-medium text-zinc-600 dark:text-zinc-400" htmlFor="settings-confirmpass">
                  Confirm New Password
                </label>
                <Input
                  id="settings-confirmpass"
                  type="password"
                  placeholder="••••••••"
                  value={confirmNewPassword}
                  onChange={(e) => setConfirmNewPassword(e.target.value)}
                  className="h-8 text-xs"
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* Actions */}
      <div className="pt-2 flex items-center justify-between gap-3">
        <Button
          type="button"
          variant="destructive"
          size="sm"
          onClick={handleSignOut}
          className="gap-1.5 text-xs"
        >
          <LogOut className="h-3.5 w-3.5" />
          <span>Sign Out</span>
        </Button>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onClose}
            className="text-xs"
          >
            Cancel
          </Button>
          <Button type="submit" size="sm" disabled={isSaving || isProcessingAvatar} className="text-xs">
            {isSaving ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>Saving...</span>
              </>
            ) : (
              'Save Changes'
            )}
          </Button>
        </div>
      </div>
    </form>
  );
}

function AutoLockChip({
  minutes,
  userId,
}: {
  minutes: AutoLockMinutes;
  userId?: string | null;
}) {
  const [selected, setSelected] = useState<AutoLockMinutes>(() =>
    getVaultAutoLockMinutes(userId)
  );
  useEffect(() => {
    const sync = () => setSelected(getVaultAutoLockMinutes(userId));
    window.addEventListener('silica:autolock-change', sync);
    return () => window.removeEventListener('silica:autolock-change', sync);
  }, [userId]);

  const isActive = selected === minutes;
  return (
    <button
      type="button"
      onClick={() => {
        setVaultAutoLockMinutes(minutes, userId);
        setSelected(minutes);
        window.dispatchEvent(new Event('silica:autolock-change'));
        toast.success(
          minutes === 0
            ? 'Vault auto-lock disabled'
            : `Vault will auto-lock after ${minutes} min idle`
        );
      }}
      className={`rounded-lg px-2.5 py-1 text-[0.68rem] font-semibold transition-colors cursor-pointer border ${
        isActive
          ? 'border-violet-500 bg-violet-600 text-white dark:border-[#D9F99D] dark:bg-[#D9F99D] dark:text-[#14141F]'
          : 'border-zinc-200 bg-white text-zinc-700 hover:border-violet-300 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300'
      }`}
    >
      {minutes === 0 ? 'Off' : `${minutes}m`}
    </button>
  );
}
