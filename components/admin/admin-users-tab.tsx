'use client';

import * as React from 'react';
import {
  Search,
  Pencil,
  MessageSquare,
  Trash2,
  Loader2,
  Database,
  Users,
} from 'lucide-react';
import { Avatar } from '@/components/ui/avatar';
import { AdminBadge, isAdminUserProfile } from '@/components/ui/admin-badge';
import type {
  AdminUserRecord,
  AdminBanRecord,
} from '@/lib/services/admin-service';
import type { UserProfile } from '@/types/database.types';
import type { AdminTokens } from './admin-theme';

type UserFilterMode = 'all' | 'online' | 'banned' | 'admins';

interface AdminUsersTabProps {
  tokens: AdminTokens;
  users: AdminUserRecord[];
  bansByUid: Map<string, AdminBanRecord>;
  globalSearch: string;
  onSearchChange: (val: string) => void;
  onEditUser: (user: AdminUserRecord) => void;
  onDeleteUser: (user: AdminUserRecord) => Promise<void>;
  onClearUserData: (user: AdminUserRecord) => Promise<void>;
  clearingUserDataId: string | null;
  confirmDeleteUserId: string | null;
  onSetConfirmDeleteUserId: (id: string | null) => void;
  onStartDirectChat?: (targetUser: UserProfile) => void;
  onCloseModal: () => void;
}

export const AdminUsersTab = React.memo(function AdminUsersTab({
  tokens,
  users,
  bansByUid,
  globalSearch,
  onSearchChange,
  onEditUser,
  onDeleteUser,
  onClearUserData,
  clearingUserDataId,
  confirmDeleteUserId,
  onSetConfirmDeleteUserId,
  onStartDirectChat,
  onCloseModal,
}: AdminUsersTabProps) {
  const [filterMode, setFilterMode] = React.useState<UserFilterMode>('all');
  const [confirmClearId, setConfirmClearId] = React.useState<string | null>(null);

  const visibleUsers = React.useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    return users.filter((u) => {
      if (filterMode === 'online' && u.liveStatus !== 'online') return false;
      if (filterMode === 'banned' && !bansByUid.has(u.id)) return false;
      if (filterMode === 'admins' && !isAdminUserProfile(u, u.email)) return false;
      if (!q) return true;
      return (
        u.display_name.toLowerCase().includes(q) ||
        u.username.toLowerCase().includes(q) ||
        (u.email || '').toLowerCase().includes(q) ||
        u.id.toLowerCase().includes(q)
      );
    });
  }, [users, globalSearch, filterMode, bansByUid]);

  const counts = React.useMemo(
    () => ({
      all: users.length,
      online: users.filter((u) => u.liveStatus === 'online').length,
      banned: users.filter((u) => bansByUid.has(u.id)).length,
      admins: users.filter((u) => isAdminUserProfile(u, u.email)).length,
    }),
    [users, bansByUid]
  );

  const getStatusPresentation = (u: AdminUserRecord) => {
    if (bansByUid.has(u.id)) {
      return { dot: 'bg-rose-500', text: 'text-rose-600 dark:text-rose-400', label: 'Banned' };
    }
    if (u.liveStatus === 'online') {
      return { dot: 'bg-emerald-500', text: 'text-emerald-600 dark:text-emerald-400', label: 'Online' };
    }
    if (u.liveStatus === 'away') {
      return { dot: 'bg-amber-500', text: 'text-amber-600 dark:text-amber-400', label: 'Away' };
    }
    return { dot: 'bg-slate-400', text: tokens.textMuted, label: 'Offline' };
  };

  return (
    <div className="space-y-4">
      {/* Toolbar: Search + Segmented Status Filter */}
      <div className={`flex flex-col gap-3 rounded-[1.5rem] border p-4 lg:flex-row lg:items-center lg:justify-between ${tokens.card}`}>
        <div className="relative flex-1 min-w-0 lg:max-w-md">
          <Search
            className={`pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 ${tokens.textMuted}`}
          />
          <input
            type="text"
            value={globalSearch}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Filter by name, @username, email, or UID..."
            className={`h-10 w-full rounded-xl border pl-10 pr-4 text-xs focus:outline-none ${tokens.input}`}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className={`inline-flex items-center rounded-xl border p-0.5 overflow-x-auto max-w-full ${tokens.cardSoft}`}>
            {(
              [
                { id: 'all', label: 'All', count: counts.all },
                { id: 'online', label: 'Online', count: counts.online },
                { id: 'banned', label: 'Banned', count: counts.banned },
                { id: 'admins', label: 'Admins', count: counts.admins },
              ] as const
            ).map((opt) => {
              const active = filterMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setFilterMode(opt.id)}
                  className={`rounded-lg px-3 py-1.5 text-[0.6875rem] font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer tabular-nums ${
                    active
                      ? tokens.isLight
                        ? 'bg-white text-[#141522] shadow-xs'
                        : 'bg-[#262945] text-white'
                      : tokens.textMuted
                  }`}
                >
                  {opt.label} ({opt.count})
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Main Directory Surface */}
      <div className={`overflow-hidden rounded-[1.5rem] border ${tokens.card}`}>
        {visibleUsers.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-14 px-6 text-center">
            <Users className={`h-8 w-8 mb-2.5 ${tokens.textMuted}`} />
            <p className={`text-sm font-semibold ${tokens.textPrimary}`}>
              No matching user accounts
            </p>
            <p className={`mt-1 text-xs ${tokens.textMuted}`}>
              Try clearing your search query or switching the status filter above.
            </p>
          </div>
        ) : (
          <>
            {/* Desktop High-Density Data Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className={`border-b text-[0.6875rem] font-semibold ${tokens.divider} ${tokens.textMuted}`}>
                    <th className="py-3 pl-5 pr-3">Account</th>
                    <th className="py-3 px-3">Status</th>
                    <th className="py-3 px-3">UID</th>
                    <th className="py-3 px-3">Visibility</th>
                    <th className="py-3 pl-3 pr-5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className={`divide-y ${tokens.divider}`}>
                  {visibleUsers.map((u) => {
                    const st = getStatusPresentation(u);
                    const isDeleting = confirmDeleteUserId === u.id;
                    const isClearingConfirm = confirmClearId === u.id;
                    const isClearingNow = clearingUserDataId === u.id;
                    return (
                      <tr
                        key={u.id}
                        className={`transition-colors ${tokens.rowHover}`}
                      >
                        <td className="py-3 pl-5 pr-3 max-w-[19rem]">
                          <div className="flex items-center gap-3 min-w-0">
                            <Avatar
                              size="sm"
                              src={u.avatar_url}
                              fallbackText={u.display_name}
                              status={u.liveStatus}
                              showStatus
                            />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className={`truncate text-xs font-semibold ${tokens.textPrimary}`}>
                                  {u.display_name}
                                </span>
                                {isAdminUserProfile(u, u.email) && (
                                  <AdminBadge size="xs" showVerifiedIcon={false} />
                                )}
                              </div>
                              <p className={`truncate text-[0.6875rem] ${tokens.textMuted}`}>
                                @{u.username} · {u.email || 'Private email'}
                              </p>
                            </div>
                          </div>
                        </td>

                        <td className="py-3 px-3 whitespace-nowrap">
                          <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${st.text}`}>
                            <span className={`h-2 w-2 rounded-full ${st.dot}`} />
                            {st.label}
                          </span>
                        </td>

                        <td className={`py-3 px-3 font-mono text-[0.6875rem] tabular-nums whitespace-nowrap ${tokens.textMuted}`}>
                          {u.id.slice(0, 12)}…
                        </td>

                        <td className={`py-3 px-3 text-[0.6875rem] whitespace-nowrap ${tokens.textSecondary}`}>
                          {u.isDiscoverable !== false ? 'Discoverable' : 'Hidden'} · Receipts{' '}
                          {u.read_receipts_enabled !== false ? 'On' : 'Off'}
                        </td>

                        <td className="py-3 pl-3 pr-5 whitespace-nowrap">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => onEditUser(u)}
                              className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[0.6875rem] font-semibold transition-colors cursor-pointer ${tokens.btnSecondary}`}
                            >
                              <Pencil className="h-3.5 w-3.5" />
                              <span>Edit</span>
                            </button>

                            {onStartDirectChat && (
                              <button
                                type="button"
                                onClick={() => {
                                  onStartDirectChat(u);
                                  onCloseModal();
                                }}
                                className={`flex h-8 w-8 items-center justify-center rounded-lg border transition-colors cursor-pointer ${tokens.btnSecondary}`}
                                title={`Message ${u.display_name}`}
                              >
                                <MessageSquare className="h-3.5 w-3.5" />
                              </button>
                            )}

                            {isClearingConfirm ? (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={isClearingNow}
                                  onClick={() => {
                                    setConfirmClearId(null);
                                    void onClearUserData(u);
                                  }}
                                  className="h-8 rounded-lg bg-rose-600 px-2.5 text-[0.6875rem] font-semibold text-white hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
                                >
                                  Wipe DB
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmClearId(null)}
                                  className={`h-8 rounded-lg border px-2 text-[0.6875rem] font-medium cursor-pointer ${tokens.btnSecondary}`}
                                >
                                  No
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                disabled={isClearingNow}
                                onClick={() => setConfirmClearId(u.id)}
                                className={`flex h-8 w-8 items-center justify-center rounded-lg border transition-colors cursor-pointer disabled:opacity-50 ${tokens.btnSecondary} hover:text-rose-500`}
                                title="Wipe all database & cloud media for this user"
                              >
                                {isClearingNow ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <Database className="h-3.5 w-3.5" />
                                )}
                              </button>
                            )}

                            {isDeleting ? (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => void onDeleteUser(u)}
                                  className="h-8 rounded-lg bg-rose-600 px-2.5 text-[0.6875rem] font-semibold text-white hover:bg-rose-700 cursor-pointer"
                                >
                                  Confirm
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onSetConfirmDeleteUserId(null)}
                                  className={`h-8 rounded-lg border px-2 text-[0.6875rem] font-medium cursor-pointer ${tokens.btnSecondary}`}
                                >
                                  No
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => onSetConfirmDeleteUserId(u.id)}
                                className="flex h-8 w-8 items-center justify-center rounded-lg border border-rose-500/25 bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:bg-rose-500/20 cursor-pointer"
                                title="Delete user profile"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Stacked Clean Rows */}
            <div className={`md:hidden divide-y ${tokens.divider}`}>
              {visibleUsers.map((u) => {
                const st = getStatusPresentation(u);
                const isDeleting = confirmDeleteUserId === u.id;
                const isClearingNow = clearingUserDataId === u.id;
                return (
                  <div key={u.id} className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <Avatar
                          size="md"
                          src={u.avatar_url}
                          fallbackText={u.display_name}
                          status={u.liveStatus}
                          showStatus
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <p className={`truncate text-sm font-semibold ${tokens.textPrimary}`}>
                              {u.display_name}
                            </p>
                            {isAdminUserProfile(u, u.email) && (
                              <AdminBadge size="xs" showVerifiedIcon={false} />
                            )}
                          </div>
                          <p className={`truncate text-xs ${tokens.textMuted}`}>
                            @{u.username} · {u.email || 'Private email'}
                          </p>
                          <p className={`mt-0.5 text-[0.6875rem] font-mono tabular-nums ${tokens.textMuted}`}>
                            {st.label} · UID {u.id.slice(0, 10)}…
                          </p>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onEditUser(u)}
                        className={`flex-1 inline-flex h-10 items-center justify-center gap-1.5 rounded-xl text-xs font-semibold cursor-pointer ${tokens.btnAccent}`}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        <span>Edit Profile</span>
                      </button>

                      {onStartDirectChat && (
                        <button
                          type="button"
                          onClick={() => {
                            onStartDirectChat(u);
                            onCloseModal();
                          }}
                          className={`flex h-10 w-10 items-center justify-center rounded-xl border cursor-pointer ${tokens.btnSecondary}`}
                          title="Message user"
                        >
                          <MessageSquare className="h-4 w-4" />
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={isClearingNow}
                        onClick={() => void onClearUserData(u)}
                        className={`flex h-10 w-10 items-center justify-center rounded-xl border cursor-pointer disabled:opacity-50 ${tokens.btnSecondary}`}
                        title="Wipe user DB data"
                      >
                        {isClearingNow ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Database className="h-4 w-4" />
                        )}
                      </button>

                      {isDeleting ? (
                        <button
                          type="button"
                          onClick={() => void onDeleteUser(u)}
                          className="h-10 rounded-xl bg-rose-600 px-3 text-xs font-semibold text-white cursor-pointer"
                        >
                          Confirm
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onSetConfirmDeleteUserId(u.id)}
                          className="flex h-10 w-10 items-center justify-center rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400 cursor-pointer"
                          title="Delete user"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>
    </div>
  );
});
