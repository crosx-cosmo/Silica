'use client';

import * as React from 'react';
import { X, Upload, Trash2, Loader2, Ban } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { Avatar } from '@/components/ui/avatar';
import { ThemedSelect } from '@/components/ui/themed-select';
import type {
  AdminUserRecord,
  AdminBanRecord,
} from '@/lib/services/admin-service';
import type { UserStatus } from '@/types/database.types';
import type { AdminTokens } from './admin-theme';

interface AdminEditUserModalProps {
  tokens: AdminTokens;
  editingUser: AdminUserRecord | null;
  bansByUid: Map<string, AdminBanRecord>;
  displayName: string;
  onDisplayNameChange: (val: string) => void;
  username: string;
  onUsernameChange: (val: string) => void;
  bio: string;
  onBioChange: (val: string) => void;
  avatar: string;
  onAvatarChange: (val: string) => void;
  isUploadingAvatar: boolean;
  avatarFileInputRef: React.RefObject<HTMLInputElement | null>;
  onAvatarFileSelected: (e: React.ChangeEvent<HTMLInputElement>) => Promise<void>;
  status: UserStatus;
  onStatusChange: (val: UserStatus) => void;
  discoverable: boolean;
  onDiscoverableChange: (val: boolean) => void;
  readReceipts: boolean;
  onReadReceiptsChange: (val: boolean) => void;
  banReason: string;
  onBanReasonChange: (val: string) => void;
  confirmDeleteUserId: string | null;
  onSetConfirmDeleteUserId: (id: string | null) => void;
  isSaving: boolean;
  onClose: () => void;
  onSave: (e: React.FormEvent) => Promise<void>;
  onToggleBan: (user: AdminUserRecord) => Promise<void>;
  onDeleteUser: (user: AdminUserRecord) => Promise<void>;
}

export const AdminEditUserModal = React.memo(function AdminEditUserModal({
  tokens,
  editingUser,
  bansByUid,
  displayName,
  onDisplayNameChange,
  username,
  onUsernameChange,
  bio,
  onBioChange,
  avatar,
  onAvatarChange,
  isUploadingAvatar,
  avatarFileInputRef,
  onAvatarFileSelected,
  status,
  onStatusChange,
  discoverable,
  onDiscoverableChange,
  readReceipts,
  onReadReceiptsChange,
  banReason,
  onBanReasonChange,
  confirmDeleteUserId,
  onSetConfirmDeleteUserId,
  isSaving,
  onClose,
  onSave,
  onToggleBan,
  onDeleteUser,
}: AdminEditUserModalProps) {
  return (
    <AnimatePresence>
      {editingUser && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16, ease: 'easeOut' }}
          className="fixed inset-0 z-[140] flex items-center justify-center bg-black/55 p-3 sm:p-4 backdrop-blur-xs"
          onClick={onClose}
        >
          <motion.form
            initial={{ opacity: 0, scale: 0.97, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 8 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            onSubmit={onSave}
            onClick={(e) => e.stopPropagation()}
            className={`w-full max-w-lg max-h-[90dvh] overflow-y-auto rounded-[1.5rem] border p-5 sm:p-6 shadow-2xl space-y-4 ${tokens.card} ${tokens.textPrimary}`}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-base font-semibold truncate">
                  Edit user: {editingUser.display_name}
                </h3>
                <p className={`mt-0.5 truncate font-mono text-[0.6875rem] ${tokens.textMuted}`}>
                  UID: {editingUser.id}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border cursor-pointer ${tokens.btnSecondary}`}
                aria-label="Close edit modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3.5 text-xs">
              {/* Avatar Upload / Replace / Remove */}
              <div className={`rounded-xl border p-3.5 ${tokens.cardSoft}`}>
                <div className="flex flex-wrap items-center gap-3.5">
                  <Avatar
                    size="lg"
                    src={avatar || null}
                    fallbackText={displayName || editingUser.display_name}
                    status={status}
                    showStatus
                  />
                  <div className="flex-1 min-w-[11rem] space-y-2">
                    <p className={`text-xs font-semibold ${tokens.textPrimary}`}>
                      Profile photo
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        ref={avatarFileInputRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/gif"
                        onChange={(e) => void onAvatarFileSelected(e)}
                        className="hidden"
                      />
                      <button
                        type="button"
                        disabled={isUploadingAvatar}
                        onClick={() => avatarFileInputRef.current?.click()}
                        className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-[0.6875rem] font-semibold disabled:opacity-50 cursor-pointer ${tokens.btnAccent}`}
                      >
                        {isUploadingAvatar ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Upload className="h-3.5 w-3.5" />
                        )}
                        <span>{avatar ? 'Replace photo' : 'Upload photo'}</span>
                      </button>
                      {avatar && (
                        <button
                          type="button"
                          onClick={() => onAvatarChange('')}
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 text-[0.6875rem] font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500/20 cursor-pointer"
                        >
                          <Trash2 className="h-3 w-3" />
                          <span>Remove</span>
                        </button>
                      )}
                    </div>
                    <input
                      type="url"
                      value={avatar.startsWith('data:') ? '' : avatar}
                      onChange={(e) => onAvatarChange(e.target.value)}
                      placeholder={
                        avatar.startsWith('data:')
                          ? 'Uploaded photo ready (or paste https:// URL)'
                          : 'Or paste https:// image URL...'
                      }
                      className={`h-8 w-full rounded-lg border px-2.5 text-[0.6875rem] focus:outline-none ${tokens.input}`}
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className={`mb-1 block font-medium ${tokens.textSecondary}`}>
                    Display name
                  </label>
                  <input
                    type="text"
                    maxLength={80}
                    value={displayName}
                    onChange={(e) => onDisplayNameChange(e.target.value)}
                    className={`h-9 w-full rounded-xl border px-3 focus:outline-none ${tokens.input}`}
                  />
                </div>
                <div>
                  <label className={`mb-1 block font-medium ${tokens.textSecondary}`}>
                    Username (@handle)
                  </label>
                  <input
                    type="text"
                    maxLength={30}
                    value={username}
                    onChange={(e) => onUsernameChange(e.target.value)}
                    className={`h-9 w-full rounded-xl border px-3 focus:outline-none ${tokens.input}`}
                  />
                </div>
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className={`font-medium ${tokens.textSecondary}`}>
                    Bio / status line
                  </label>
                  <span className={`font-mono text-[0.625rem] tabular-nums ${tokens.textMuted}`}>
                    {bio.length}/300
                  </span>
                </div>
                <textarea
                  rows={2}
                  maxLength={300}
                  value={bio}
                  onChange={(e) => onBioChange(e.target.value)}
                  className={`w-full rounded-xl border p-2.5 focus:outline-none ${tokens.input}`}
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 items-end">
                <div>
                  <label className={`mb-1 block font-medium ${tokens.textSecondary}`}>
                    Presence status
                  </label>
                  <ThemedSelect
                    value={status}
                    onChange={(val) => onStatusChange(val as UserStatus)}
                    themeVariant={tokens.isLight ? 'admin-light' : 'admin-dark'}
                    size="md"
                    searchable={false}
                    className="w-full"
                    options={[
                      { value: 'online', label: 'Online', dotColorClass: 'bg-emerald-500' },
                      { value: 'away', label: 'Away', dotColorClass: 'bg-amber-400' },
                      { value: 'offline', label: 'Offline', dotColorClass: 'bg-slate-400' },
                    ]}
                  />
                </div>

                <div className="flex items-center gap-4 pb-2">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={discoverable}
                      onChange={(e) => onDiscoverableChange(e.target.checked)}
                      className="accent-[#6E63EE]"
                    />
                    <span>Discoverable</span>
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={readReceipts}
                      onChange={(e) => onReadReceiptsChange(e.target.checked)}
                      className="accent-[#6E63EE]"
                    />
                    <span>Read receipts</span>
                  </label>
                </div>
              </div>

              {/* Moderation Controls */}
              <div className={`rounded-xl border border-rose-500/25 p-3.5 space-y-2.5 ${tokens.cardSoft}`}>
                <p className="text-[0.6875rem] font-semibold text-rose-600 dark:text-rose-400">
                  Moderation actions
                </p>
                <input
                  type="text"
                  value={banReason}
                  onChange={(e) => onBanReasonChange(e.target.value)}
                  placeholder="Ban reason (optional)"
                  className={`h-9 w-full rounded-lg border px-3 text-xs focus:outline-none ${tokens.input}`}
                />
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void onToggleBan(editingUser)}
                    className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-[0.6875rem] font-semibold cursor-pointer ${
                      bansByUid.has(editingUser.id)
                        ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                        : 'border border-amber-500/35 bg-amber-500/12 text-amber-700 dark:text-amber-300 hover:bg-amber-500/20'
                    }`}
                  >
                    <Ban className="h-3.5 w-3.5" />
                    <span>
                      {bansByUid.has(editingUser.id) ? 'Unban Account' : 'Ban Account'}
                    </span>
                  </button>

                  {confirmDeleteUserId === editingUser.id ? (
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void onDeleteUser(editingUser)}
                        className="h-8 rounded-lg bg-rose-600 px-3 text-[0.6875rem] font-semibold text-white hover:bg-rose-700 cursor-pointer"
                      >
                        Confirm Delete
                      </button>
                      <button
                        type="button"
                        onClick={() => onSetConfirmDeleteUserId(null)}
                        className={`h-8 rounded-lg border px-2.5 text-[0.6875rem] font-medium cursor-pointer ${tokens.btnSecondary}`}
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onSetConfirmDeleteUserId(editingUser.id)}
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 text-[0.6875rem] font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500/20 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Delete Account</span>
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div className={`flex items-center justify-end gap-2 border-t pt-4 ${tokens.divider}`}>
              <button
                type="button"
                onClick={onClose}
                className={`h-9 rounded-xl border px-4 text-xs font-semibold cursor-pointer ${tokens.btnSecondary}`}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSaving || isUploadingAvatar}
                className={`h-9 rounded-xl px-5 text-xs font-semibold disabled:opacity-50 cursor-pointer ${tokens.btnPrimary}`}
              >
                {isSaving ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </motion.form>
        </motion.div>
      )}
    </AnimatePresence>
  );
});
