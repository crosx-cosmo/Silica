'use client';

import * as React from 'react';
import {
  Search,
  Trash2,
  Lock,
  ArrowLeft,
  AlertTriangle,
  Ban,
  Shield,
  Download,
  CheckCircle2,
  Loader2,
  Pencil,
  PhoneCall,
  Sparkles,
  ArrowUpRight,
} from 'lucide-react';
import { Avatar } from '@/components/ui/avatar';
import { ThemedSelect } from '@/components/ui/themed-select';
import type {
  AdminUserRecord,
  AdminConversationRecord,
  AdminStoryRecord,
  AdminCallRecord,
  AdminReportRecord,
  AdminBanRecord,
} from '@/lib/services/admin-service';
import type { AdminTabId, AdminTokens } from './admin-theme';

/* -------------------------------------------------------------------------- */
/* CONVERSATIONS TAB                                                          */
/* -------------------------------------------------------------------------- */

interface AdminConversationsTabProps {
  tokens: AdminTokens;
  conversations: AdminConversationRecord[];
  selectedConvId: string | null;
  onSelectConvId: (id: string | null) => void;
  globalSearch: string;
  onSearchChange: (val: string) => void;
  onDeleteConversation: (convId: string) => Promise<void>;
  onEditUser: (user: AdminUserRecord) => void;
  getConversationTitle: (c: AdminConversationRecord) => string;
}

export const AdminConversationsTab = React.memo(function AdminConversationsTab({
  tokens,
  conversations,
  selectedConvId,
  onSelectConvId,
  globalSearch,
  onSearchChange,
  onDeleteConversation,
  onEditUser,
  getConversationTitle,
}: AdminConversationsTabProps) {
  const [confirmDeleteId, setConfirmDeleteId] = React.useState<string | null>(
    null
  );
  const [mobileShowDetail, setMobileShowDetail] = React.useState(false);

  const selected = React.useMemo(
    () => conversations.find((c) => c.id === selectedConvId) || null,
    [conversations, selectedConvId]
  );

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 min-h-[28rem] lg:h-[calc(100dvh-13.5rem)]">
      {/* Left Thread List */}
      <div
        className={`lg:col-span-5 flex flex-col overflow-hidden rounded-[1.5rem] border ${tokens.card} ${
          mobileShowDetail ? 'hidden lg:flex' : 'flex'
        }`}
      >
        <div className={`border-b p-4 space-y-2.5 ${tokens.divider}`}>
          <div className="flex items-center justify-between">
            <h2 className={`text-sm font-semibold ${tokens.textPrimary}`}>
              Threads ({conversations.length})
            </h2>
          </div>
          <div className="relative">
            <Search
              className={`pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 ${tokens.textMuted}`}
            />
            <input
              type="text"
              value={globalSearch}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Filter chats by member or message..."
              className={`h-9 w-full rounded-xl border pl-9 pr-3 text-xs focus:outline-none ${tokens.input}`}
            />
          </div>
        </div>

        <div className={`flex-1 overflow-y-auto divide-y ${tokens.divider}`}>
          {conversations.length === 0 ? (
            <div className={`py-12 px-4 text-center text-xs ${tokens.textMuted}`}>
              No conversations match this filter.
            </div>
          ) : (
            conversations.map((c) => {
              const isSelected = c.id === selectedConvId;
              const title = getConversationTitle(c);
              return (
                <div
                  key={c.id}
                  onClick={() => {
                    onSelectConvId(c.id);
                    setMobileShowDetail(true);
                  }}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectConvId(c.id);
                      setMobileShowDetail(true);
                    }
                  }}
                  className={`flex items-start justify-between gap-2.5 p-3.5 transition-colors cursor-pointer ${
                    isSelected
                      ? tokens.isLight
                        ? 'bg-[#F4F3FF]'
                        : 'bg-[#1F213B]'
                      : tokens.rowHover
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span
                        className={`truncate text-xs font-semibold ${
                          isSelected ? tokens.textAccent : tokens.textPrimary
                        }`}
                      >
                        {title}
                      </span>
                    </div>
                    <p className={`mt-0.5 truncate text-[0.6875rem] ${tokens.textMuted}`}>
                      {c.isGroup ? 'Group' : 'Direct'} ·{' '}
                      {c.lastMessagePreview || 'No messages yet'}
                    </p>
                    <p className={`mt-1 truncate text-[0.65625rem] ${tokens.textMuted}`}>
                      {c.participantProfiles
                        .slice(0, 3)
                        .map((p) => `@${p.username}`)
                        .join(' · ')}
                    </p>
                  </div>

                  {confirmDeleteId === c.id ? (
                    <div
                      className="flex items-center gap-1 shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmDeleteId(null);
                          void onDeleteConversation(c.id);
                        }}
                        className="rounded-lg bg-rose-600 px-2 py-1 text-[0.65625rem] font-semibold text-white cursor-pointer"
                      >
                        Delete
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className={`rounded-lg border px-2 py-1 text-[0.65625rem] cursor-pointer ${tokens.btnSecondary}`}
                      >
                        No
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setConfirmDeleteId(c.id);
                      }}
                      className={`rounded-lg p-1.5 shrink-0 ${tokens.textMuted} hover:bg-rose-500/12 hover:text-rose-500 cursor-pointer`}
                      title="Delete conversation"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Right Thread Inspector */}
      <div
        className={`lg:col-span-7 flex flex-col overflow-hidden rounded-[1.5rem] border ${tokens.card} ${
          mobileShowDetail ? 'flex' : 'hidden lg:flex'
        }`}
      >
        {selected ? (
          <>
            <div
              className={`flex flex-wrap items-center justify-between gap-3 border-b px-5 py-4 ${tokens.divider}`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <button
                  type="button"
                  onClick={() => setMobileShowDetail(false)}
                  className={`lg:hidden flex h-8 w-8 items-center justify-center rounded-lg border cursor-pointer ${tokens.btnSecondary}`}
                  aria-label="Back to threads"
                >
                  <ArrowLeft className="h-4 w-4" />
                </button>
                <div className="min-w-0">
                  <h3 className={`truncate text-sm font-semibold ${tokens.textPrimary}`}>
                    {getConversationTitle(selected)}
                  </h3>
                  <p className={`truncate font-mono text-[0.6875rem] ${tokens.textMuted}`}>
                    {selected.isGroup ? 'Group thread' : 'Direct thread'} · ID{' '}
                    {selected.id}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => void onDeleteConversation(selected.id)}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 text-[0.6875rem] font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500/20 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Delete Thread</span>
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              <div>
                <p className={`mb-2 text-xs font-semibold ${tokens.textPrimary}`}>
                  Participants ({selected.participantProfiles.length})
                </p>
                <div className={`divide-y rounded-xl border ${tokens.cardSoft} ${tokens.divider}`}>
                  {selected.participantProfiles.map((p) => (
                    <div
                      key={p.id}
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Avatar
                          size="xs"
                          src={p.avatar_url}
                          fallbackText={p.display_name}
                        />
                        <div className="min-w-0">
                          <p className={`truncate text-xs font-semibold ${tokens.textPrimary}`}>
                            {p.display_name}
                          </p>
                          <p className={`truncate text-[0.6875rem] ${tokens.textMuted}`}>
                            @{p.username}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onEditUser(p as AdminUserRecord)}
                        className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-[0.6875rem] font-semibold cursor-pointer ${tokens.btnSecondary}`}
                      >
                        <Pencil className="h-3 w-3" />
                        <span>Edit</span>
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div className={`rounded-2xl border p-6 text-center ${tokens.cardSoft}`}>
                <Lock className="mx-auto mb-2.5 h-7 w-7 text-emerald-500" />
                <p className={`text-xs font-semibold ${tokens.textPrimary}`}>
                  End-to-End Encrypted Thread Protected
                </p>
                <p className={`mx-auto mt-1 max-w-md text-[0.75rem] leading-relaxed ${tokens.textMuted}`}>
                  Private message contents stay cryptographically encrypted between
                  participants. Super Admins can review thread metadata, moderate
                  participants, or remove compromised conversations.
                </p>
              </div>
            </div>
          </>
        ) : (
          <div className={`flex flex-1 items-center justify-center p-6 text-xs ${tokens.textMuted}`}>
            Select a conversation to inspect metadata and participants.
          </div>
        )}
      </div>
    </div>
  );
});

/* -------------------------------------------------------------------------- */
/* STORIES & CALLS TAB                                                        */
/* -------------------------------------------------------------------------- */

interface AdminStoriesCallsTabProps {
  tokens: AdminTokens;
  stories: AdminStoryRecord[];
  calls: AdminCallRecord[];
  onDeleteStory: (storyId: string) => Promise<void>;
  onTerminateCall: (callId: string) => Promise<void>;
}

export const AdminStoriesCallsTab = React.memo(function AdminStoriesCallsTab({
  tokens,
  stories,
  calls,
  onDeleteStory,
  onTerminateCall,
}: AdminStoriesCallsTabProps) {
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 items-start">
      {/* Ephemeral Stories */}
      <div className={`rounded-[1.5rem] border overflow-hidden ${tokens.card}`}>
        <div className={`border-b px-5 py-4 flex items-center justify-between ${tokens.divider}`}>
          <div className="flex items-center gap-2">
            <Sparkles className={`h-4 w-4 ${tokens.textMuted}`} />
            <div>
              <h2 className={`text-sm font-semibold ${tokens.textPrimary}`}>
                24h Stories ({stories.length})
              </h2>
              <p className={`text-[0.6875rem] ${tokens.textMuted}`}>
                Remove active ephemeral stories instantly
              </p>
            </div>
          </div>
        </div>

        {stories.length === 0 ? (
          <p className={`py-12 px-5 text-center text-xs ${tokens.textMuted}`}>
            No active stories right now.
          </p>
        ) : (
          <div className={`divide-y ${tokens.divider} max-h-[30rem] overflow-y-auto`}>
            {stories.map((st) => (
              <div
                key={st.id}
                className={`flex items-center justify-between gap-3 px-5 py-3.5 transition-colors ${tokens.rowHover}`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar
                    size="sm"
                    src={st.avatarUrl}
                    fallbackText={st.displayName}
                  />
                  <div className="min-w-0">
                    <p className={`truncate text-xs font-semibold ${tokens.textPrimary}`}>
                      {st.displayName}{' '}
                      <span className={`font-normal ${tokens.textMuted}`}>
                        @{st.username} · {st.mediaType}
                      </span>
                    </p>
                    <p className={`mt-0.5 truncate text-[0.6875rem] ${tokens.textMuted}`}>
                      {st.textContent || st.mediaUrl || 'Media story'}
                    </p>
                    <p className={`mt-0.5 font-mono text-[0.625rem] tabular-nums ${tokens.textMuted}`}>
                      {st.viewerCount} views · {st.reactionCount} reactions
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => void onDeleteStory(st.id)}
                  className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 text-[0.6875rem] font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500/20 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Delete</span>
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Audio & Video Calls */}
      <div className={`rounded-[1.5rem] border overflow-hidden ${tokens.card}`}>
        <div className={`border-b px-5 py-4 flex items-center justify-between ${tokens.divider}`}>
          <div className="flex items-center gap-2">
            <PhoneCall className={`h-4 w-4 ${tokens.textMuted}`} />
            <div>
              <h2 className={`text-sm font-semibold ${tokens.textPrimary}`}>
                Audio &amp; Video Calls ({calls.length})
              </h2>
              <p className={`text-[0.6875rem] ${tokens.textMuted}`}>
                Monitor or terminate live call sessions
              </p>
            </div>
          </div>
        </div>

        {calls.length === 0 ? (
          <p className={`py-12 px-5 text-center text-xs ${tokens.textMuted}`}>
            No call sessions recorded yet.
          </p>
        ) : (
          <div className={`divide-y ${tokens.divider} max-h-[30rem] overflow-y-auto`}>
            {calls.map((c) => {
              const isLive = c.status === 'ringing' || c.status === 'accepted';
              return (
                <div
                  key={c.id}
                  className={`flex items-center justify-between gap-3 px-5 py-3.5 transition-colors ${tokens.rowHover}`}
                >
                  <div className="min-w-0">
                    <p className={`truncate text-xs font-semibold ${tokens.textPrimary}`}>
                      {c.callerName}{' '}
                      <span
                        className={`font-normal ${
                          isLive
                            ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                            : tokens.textMuted
                        }`}
                      >
                        · {c.mode} · {c.status}
                      </span>
                    </p>
                    <p className={`mt-0.5 truncate font-mono text-[0.65625rem] tabular-nums ${tokens.textMuted}`}>
                      Conv {c.conversationId.slice(0, 14)}… ·{' '}
                      {new Date(c.createdAt).toLocaleString()}
                    </p>
                  </div>

                  {c.status !== 'ended' && (
                    <button
                      type="button"
                      onClick={() => void onTerminateCall(c.id)}
                      className="h-8 shrink-0 rounded-lg bg-rose-600 px-3 text-[0.6875rem] font-semibold text-white hover:bg-rose-700 cursor-pointer"
                    >
                      End Call
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
});

/* -------------------------------------------------------------------------- */
/* REPORTS & BANS TAB                                                         */
/* -------------------------------------------------------------------------- */

interface AdminReportsTabProps {
  tokens: AdminTokens;
  reports: AdminReportRecord[];
  bans: AdminBanRecord[];
  usersByUid: Map<string, AdminUserRecord>;
  onEditUser: (user: AdminUserRecord) => void;
  onUpdateReportStatus: (
    reportId: string,
    status: 'resolved' | 'dismissed'
  ) => Promise<void>;
  onDeleteReport: (reportId: string) => Promise<void>;
  onUnbanUser: (uid: string) => Promise<void>;
}

export const AdminReportsTab = React.memo(function AdminReportsTab({
  tokens,
  reports,
  bans,
  usersByUid,
  onEditUser,
  onUpdateReportStatus,
  onDeleteReport,
  onUnbanUser,
}: AdminReportsTabProps) {
  const [reportFilter, setReportFilter] = React.useState<'all' | 'open'>('all');

  const visibleReports = React.useMemo(
    () =>
      reportFilter === 'open'
        ? reports.filter((r) => r.status === 'open')
        : reports,
    [reports, reportFilter]
  );

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 items-start">
      {/* Reports Queue */}
      <div className={`rounded-[1.5rem] border overflow-hidden ${tokens.card}`}>
        <div
          className={`flex flex-wrap items-center justify-between gap-2 border-b px-5 py-4 ${tokens.divider}`}
        >
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-amber-500" />
            <h2 className={`text-sm font-semibold ${tokens.textPrimary}`}>
              Safety Reports ({reports.length})
            </h2>
          </div>

          <div className={`inline-flex items-center rounded-xl border p-0.5 ${tokens.cardSoft}`}>
            <button
              type="button"
              onClick={() => setReportFilter('all')}
              className={`rounded-lg px-2.5 py-1 text-[0.6875rem] font-semibold cursor-pointer ${
                reportFilter === 'all'
                  ? tokens.isLight
                    ? 'bg-white text-[#141522] shadow-xs'
                    : 'bg-[#262945] text-white'
                  : tokens.textMuted
              }`}
            >
              All
            </button>
            <button
              type="button"
              onClick={() => setReportFilter('open')}
              className={`rounded-lg px-2.5 py-1 text-[0.6875rem] font-semibold cursor-pointer tabular-nums ${
                reportFilter === 'open'
                  ? tokens.isLight
                    ? 'bg-white text-[#141522] shadow-xs'
                    : 'bg-[#262945] text-white'
                  : tokens.textMuted
              }`}
            >
              Open ({reports.filter((r) => r.status === 'open').length})
            </button>
          </div>
        </div>

        {visibleReports.length === 0 ? (
          <p className={`py-12 px-5 text-center text-xs ${tokens.textMuted}`}>
            No {reportFilter === 'open' ? 'open ' : ''}safety reports.
          </p>
        ) : (
          <div className={`divide-y ${tokens.divider} max-h-[30rem] overflow-y-auto`}>
            {visibleReports.map((rep) => {
              const target = usersByUid.get(rep.targetUserId);
              const reporter = usersByUid.get(rep.reporterId);
              return (
                <div key={rep.id} className="p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className={`text-xs font-semibold ${tokens.textPrimary}`}>
                        {target
                          ? `${target.display_name} (@${target.username})`
                          : rep.targetUserId}
                      </p>
                      <p className={`text-[0.6875rem] ${tokens.textMuted}`}>
                        By {reporter ? `@${reporter.username}` : rep.reporterId} ·{' '}
                        {new Date(rep.createdAt).toLocaleString()} ·{' '}
                        <span
                          className={
                            rep.status === 'open'
                              ? 'text-amber-600 dark:text-amber-400 font-medium'
                              : rep.status === 'resolved'
                              ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                              : ''
                          }
                        >
                          {rep.status}
                        </span>
                      </p>
                    </div>
                  </div>

                  <p className={`rounded-xl border px-3 py-2 text-xs ${tokens.cardSoft} ${tokens.textPrimary}`}>
                    {rep.reason}
                  </p>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {target && (
                      <button
                        type="button"
                        onClick={() => onEditUser(target)}
                        className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-[0.6875rem] font-semibold cursor-pointer ${tokens.btnSecondary}`}
                      >
                        <Pencil className="h-3 w-3" />
                        <span>Profile</span>
                      </button>
                    )}
                    {rep.status !== 'resolved' && (
                      <button
                        type="button"
                        onClick={() => void onUpdateReportStatus(rep.id, 'resolved')}
                        className="h-8 rounded-lg bg-emerald-600 px-2.5 text-[0.6875rem] font-semibold text-white hover:bg-emerald-700 cursor-pointer"
                      >
                        Resolve
                      </button>
                    )}
                    {rep.status !== 'dismissed' && (
                      <button
                        type="button"
                        onClick={() => void onUpdateReportStatus(rep.id, 'dismissed')}
                        className={`h-8 rounded-lg border px-2.5 text-[0.6875rem] font-semibold cursor-pointer ${tokens.btnSecondary}`}
                      >
                        Dismiss
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void onDeleteReport(rep.id)}
                      className="ml-auto flex h-8 w-8 items-center justify-center rounded-lg border border-rose-500/25 bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:bg-rose-500/20 cursor-pointer"
                      title="Delete report"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Banned Accounts */}
      <div className={`rounded-[1.5rem] border overflow-hidden ${tokens.card}`}>
        <div className={`border-b px-5 py-4 flex items-center gap-2 ${tokens.divider}`}>
          <Ban className="h-4 w-4 text-rose-500" />
          <h2 className={`text-sm font-semibold ${tokens.textPrimary}`}>
            Banned Accounts ({bans.length})
          </h2>
        </div>

        {bans.length === 0 ? (
          <p className={`py-12 px-5 text-center text-xs ${tokens.textMuted}`}>
            No banned accounts currently restricted.
          </p>
        ) : (
          <div className={`divide-y ${tokens.divider} max-h-[30rem] overflow-y-auto`}>
            {bans.map((ban) => {
              const target = usersByUid.get(ban.uid);
              return (
                <div
                  key={ban.uid}
                  className="flex items-center justify-between gap-3 px-5 py-3.5"
                >
                  <div className="min-w-0">
                    <p className={`truncate text-xs font-semibold ${tokens.textPrimary}`}>
                      {target
                        ? `${target.display_name} (@${target.username})`
                        : ban.uid}
                    </p>
                    <p className={`mt-0.5 text-[0.6875rem] ${tokens.textMuted}`}>
                      {ban.reason} · by {ban.bannedBy}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void onUnbanUser(ban.uid)}
                    className="h-8 shrink-0 rounded-lg bg-emerald-600 px-3 text-[0.6875rem] font-semibold text-white hover:bg-emerald-700 cursor-pointer"
                  >
                    Unban
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
});

/* -------------------------------------------------------------------------- */
/* SYSTEM CONTROLS TAB                                                        */
/* -------------------------------------------------------------------------- */

interface AdminSystemTabProps {
  tokens: AdminTokens;
  users: AdminUserRecord[];
  selectedClearUserId: string;
  onSelectClearUserId: (id: string) => void;
  clearingUserDataId: string | null;
  onClearUserData: (user: AdminUserRecord) => Promise<void>;
  onNavigateTab: (tab: AdminTabId) => void;
  onExportAuditJson: () => void;
}

export const AdminSystemTab = React.memo(function AdminSystemTab({
  tokens,
  users,
  selectedClearUserId,
  onSelectClearUserId,
  clearingUserDataId,
  onClearUserData,
  onNavigateTab,
  onExportAuditJson,
}: AdminSystemTabProps) {
  const [confirmWipeArmed, setConfirmWipeArmed] = React.useState(false);

  const selectedTarget = React.useMemo(
    () => users.find((u) => u.id === selectedClearUserId) || null,
    [users, selectedClearUserId]
  );

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className={`rounded-[1.5rem] border p-5 flex flex-col justify-between ${tokens.card}`}>
          <div>
            <span className={`mb-3 inline-flex h-9 w-9 items-center justify-center rounded-xl ${tokens.accentBgSoft}`}>
              <Shield className="h-4.5 w-4.5" />
            </span>
            <h3 className={`text-sm font-semibold ${tokens.textPrimary}`}>
              Identity &amp; Role Enforcement
            </h3>
            <p className={`mt-1.5 text-xs leading-relaxed ${tokens.textMuted}`}>
              Super Admin access is verified through live authentication and
              strict Firestore rules before moderation controls unlock.
            </p>
          </div>
          <div className="mt-4 flex items-center gap-1.5 text-xs font-medium text-emerald-600 dark:text-emerald-400">
            <CheckCircle2 className="h-4 w-4" />
            <span>Access rules active</span>
          </div>
        </div>

        <div className={`rounded-[1.5rem] border p-5 flex flex-col justify-between ${tokens.card}`}>
          <div>
            <span className={`mb-3 inline-flex h-9 w-9 items-center justify-center rounded-xl ${tokens.accentBgSoft}`}>
              <Lock className="h-4.5 w-4.5" />
            </span>
            <h3 className={`text-sm font-semibold ${tokens.textPrimary}`}>
              Encrypted Conversations
            </h3>
            <p className={`mt-1.5 text-xs leading-relaxed ${tokens.textMuted}`}>
              Private 1:1 and group payloads stay encrypted between participants.
              Inspect thread metadata or remove abusive threads safely.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab('conversations')}
            className={`mt-4 inline-flex w-fit items-center gap-1.5 text-xs font-semibold cursor-pointer ${tokens.textAccent} hover:underline`}
          >
            <span>Open thread directory</span>
            <ArrowUpRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className={`rounded-[1.5rem] border p-5 flex flex-col justify-between ${tokens.card}`}>
          <div>
            <span className={`mb-3 inline-flex h-9 w-9 items-center justify-center rounded-xl ${tokens.accentBgSoft}`}>
              <Download className="h-4.5 w-4.5" />
            </span>
            <h3 className={`text-sm font-semibold ${tokens.textPrimary}`}>
              Snapshot Export
            </h3>
            <p className={`mt-1.5 text-xs leading-relaxed ${tokens.textMuted}`}>
              Download a full JSON audit ledger of users, conversations, active
              24h stories, calls, reports, and bans.
            </p>
          </div>
          <button
            type="button"
            onClick={onExportAuditJson}
            className={`mt-4 inline-flex h-9 w-fit items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold cursor-pointer ${tokens.btnPrimary}`}
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export JSON Ledger</span>
          </button>
        </div>
      </div>

      {/* Selective Privacy Wipe Zone */}
      <div className={`rounded-[1.5rem] border border-rose-500/30 p-5 ${tokens.card}`}>
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-2xl">
            <p className="text-[0.6875rem] font-semibold text-rose-600 dark:text-rose-400">
              Data deletion zone · Permanent action
            </p>
            <h3 className={`mt-1 text-sm font-semibold ${tokens.textPrimary}`}>
              Clear User&apos;s Data From Databases
            </h3>
            <p className={`mt-1 text-xs leading-relaxed ${tokens.textMuted}`}>
              Permanently wipes the selected user&apos;s profile, username claim,
              friendships, presence, 24h stories, chat messages, and cloud media
              files.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <ThemedSelect
              value={selectedClearUserId}
              onChange={(val) => {
                onSelectClearUserId(val);
                setConfirmWipeArmed(false);
              }}
              themeVariant={tokens.isLight ? 'admin-light' : 'admin-dark'}
              size="md"
              placeholder="Select user account to wipe..."
              searchPlaceholder="Search by name, @handle, or email..."
              className="min-w-[16rem] w-full sm:w-auto"
              options={users.map((u) => ({
                value: u.id,
                label: `${u.display_name} (@${u.username})`,
                sublabel: u.email || undefined,
                dotColorClass:
                  u.liveStatus === 'online'
                    ? 'bg-emerald-500'
                    : u.liveStatus === 'away'
                    ? 'bg-amber-400'
                    : 'bg-slate-400',
              }))}
            />

            {confirmWipeArmed && selectedTarget ? (
              <div className="inline-flex items-center gap-2">
                <button
                  type="button"
                  disabled={clearingUserDataId !== null}
                  onClick={() => {
                    setConfirmWipeArmed(false);
                    void onClearUserData(selectedTarget);
                    onSelectClearUserId('');
                  }}
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-rose-600 px-4 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                >
                  {clearingUserDataId ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Trash2 className="h-3.5 w-3.5" />
                  )}
                  <span>Confirm Wipe @{selectedTarget.username}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmWipeArmed(false)}
                  className={`h-10 rounded-xl border px-3 text-xs font-medium cursor-pointer ${tokens.btnSecondary}`}
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={!selectedClearUserId || clearingUserDataId !== null}
                onClick={() => setConfirmWipeArmed(true)}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-rose-600 px-4 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-45 cursor-pointer whitespace-nowrap"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Clear User&apos;s Data</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
});
