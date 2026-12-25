'use client';

import * as React from 'react';
import {
  Users,
  BarChart3,
  AlertTriangle,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Pencil,
  MessageSquare,
  CheckCircle2,
  Clock,
  PhoneCall,
  Ban,
} from 'lucide-react';
import { Avatar } from '@/components/ui/avatar';
import { AdminBadge, isAdminUserProfile } from '@/components/ui/admin-badge';
import type {
  AdminUserRecord,
  AdminConversationRecord,
  AdminStoryRecord,
  AdminCallRecord,
  AdminReportRecord,
  AdminBanRecord,
} from '@/lib/services/admin-service';
import type { UserProfile } from '@/types/database.types';
import type { AdminTabId, AdminTokens } from './admin-theme';

interface ChartColumn {
  label: string;
  count: number;
  pct: number;
  tab: AdminTabId;
}

interface AdminOverviewTabProps {
  tokens: AdminTokens;
  users: AdminUserRecord[];
  conversations: AdminConversationRecord[];
  stories: AdminStoryRecord[];
  calls: AdminCallRecord[];
  reports: AdminReportRecord[];
  bans: AdminBanRecord[];
  bansByUid: Map<string, AdminBanRecord>;
  usersByUid: Map<string, AdminUserRecord>;
  isLoading: boolean;
  onNavigateTab: (tab: AdminTabId) => void;
  onEditUser: (user: AdminUserRecord) => void;
  onStartDirectChat?: (targetUser: UserProfile) => void;
  onCloseModal: () => void;
  onResolveReport: (reportId: string) => Promise<void>;
  onTerminateCall: (callId: string) => Promise<void>;
}

const WEEKDAY_LABELS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'] as const;
const TIME_SLOT_LABELS = ['00:00', '06:00', '12:00', '18:00'] as const;
const TIME_SLOT_NAMES = ['Night', 'Morning', 'Afternoon', 'Evening'] as const;

export const AdminOverviewTab = React.memo(function AdminOverviewTab({
  tokens,
  users,
  conversations,
  stories,
  calls,
  reports,
  bans,
  bansByUid,
  usersByUid,
  isLoading,
  onNavigateTab,
  onEditUser,
  onStartDirectChat,
  onCloseModal,
  onResolveReport,
  onTerminateCall,
}: AdminOverviewTabProps) {
  const [selectedMetricLabel, setSelectedMetricLabel] =
    React.useState<string>('Direct');
  const [selectedDayIdx, setSelectedDayIdx] = React.useState<number>(() =>
    new Date().getDay()
  );
  const [timelineView, setTimelineView] = React.useState<'slots' | 'matrix'>(
    'slots'
  );

  const metrics = React.useMemo(() => {
    const onlineCount = users.filter((u) => u.liveStatus === 'online').length;
    const directCount = conversations.filter((c) => !c.isGroup).length;
    const groupCount = conversations.filter((c) => c.isGroup).length;
    const discoverableCount = users.filter(
      (u) => u.isDiscoverable !== false
    ).length;
    const openReports = reports.filter((r) => r.status === 'open');
    const activeCalls = calls.filter(
      (c) => c.status === 'ringing' || c.status === 'accepted'
    );
    const totalRecords =
      users.length + conversations.length + stories.length + calls.length;

    const maxBar = Math.max(
      1,
      users.length,
      onlineCount,
      directCount,
      groupCount,
      stories.length,
      calls.length,
      reports.length
    );

    const chartColumns: ChartColumn[] = [
      {
        label: 'Users',
        count: users.length,
        pct:
          users.length > 0
            ? Math.max(18, Math.round((users.length / maxBar) * 100))
            : 12,
        tab: 'users',
      },
      {
        label: 'Online',
        count: onlineCount,
        pct:
          onlineCount > 0
            ? Math.max(18, Math.round((onlineCount / maxBar) * 100))
            : 12,
        tab: 'users',
      },
      {
        label: 'Direct',
        count: directCount,
        pct:
          directCount > 0
            ? Math.max(18, Math.round((directCount / maxBar) * 100))
            : 12,
        tab: 'conversations',
      },
      {
        label: 'Groups',
        count: groupCount,
        pct:
          groupCount > 0
            ? Math.max(18, Math.round((groupCount / maxBar) * 100))
            : 12,
        tab: 'conversations',
      },
      {
        label: 'Stories',
        count: stories.length,
        pct:
          stories.length > 0
            ? Math.max(18, Math.round((stories.length / maxBar) * 100))
            : 12,
        tab: 'stories_calls',
      },
      {
        label: 'Calls',
        count: calls.length,
        pct:
          calls.length > 0
            ? Math.max(18, Math.round((calls.length / maxBar) * 100))
            : 12,
        tab: 'stories_calls',
      },
      {
        label: 'Reports',
        count: reports.length,
        pct:
          reports.length > 0
            ? Math.max(18, Math.round((reports.length / maxBar) * 100))
            : 12,
        tab: 'reports',
      },
    ];

    // Real weekday & 6-hour time slot matrix computed from Firestore timestamps
    const grid: number[][] = Array.from({ length: 4 }, () =>
      Array<number>(7).fill(0)
    );
    const dayTotals: number[] = Array<number>(7).fill(0);
    const slotTotals: number[] = Array<number>(4).fill(0);
    const timestamps = [
      ...users.map((u) => u.created_at || u.updated_at || ''),
      ...conversations.map((c) => c.updatedAt || c.createdAt || ''),
      ...stories.map((s) => s.createdAt || ''),
      ...calls.map((c) => c.createdAt || ''),
    ].filter(Boolean);

    for (const ts of timestamps) {
      const d = new Date(ts);
      if (!Number.isNaN(d.getTime())) {
        const dayIdx = d.getDay();
        const slotIdx = Math.min(3, Math.floor(d.getHours() / 6));
        grid[slotIdx][dayIdx] += 1;
        dayTotals[dayIdx] += 1;
        slotTotals[slotIdx] += 1;
      }
    }

    const maxCell = Math.max(1, ...grid.flat());
    const maxSlot = Math.max(1, ...slotTotals);

    const onlineRatioPct =
      users.length > 0
        ? Math.min(100, Math.round((onlineCount / users.length) * 100))
        : 0;

    return {
      onlineCount,
      directCount,
      groupCount,
      discoverableCount,
      openReports,
      activeCalls,
      totalRecords,
      chartColumns,
      grid,
      dayTotals,
      slotTotals,
      maxCell,
      maxSlot,
      onlineRatioPct,
    };
  }, [users, conversations, stories, calls, reports]);

  const activeColumn =
    metrics.chartColumns.find((c) => c.label === selectedMetricLabel) ||
    metrics.chartColumns[2];

  const recentUsers = React.useMemo(() => users.slice(0, 4), [users]);

  const directSharePct =
    conversations.length > 0
      ? Math.round((metrics.directCount / conversations.length) * 100)
      : 0;
  const groupSharePct =
    conversations.length > 0
      ? Math.round((metrics.groupCount / conversations.length) * 100)
      : 0;
  const discoverableSharePct =
    users.length > 0
      ? Math.round((metrics.discoverableCount / users.length) * 100)
      : 0;

  return (
    <div className="space-y-4">
      {/* =========================================================
          TOP BENTO ROW (3 Balanced Columns mirroring Pillio layout)
         ========================================================= */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12 items-stretch">
        {/* LEFT COLUMN (4 cols): Hero Periwinkle KPI + Live Collection Bar Chart */}
        <div className="xl:col-span-4 flex flex-col gap-4 min-w-0">
          {/* 1. Hero Soft-Periwinkle Active Users Card */}
          <div
            className={`relative overflow-hidden rounded-[1.5rem] p-5 flex flex-col justify-between ${tokens.heroCard}`}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[0.75rem] font-medium text-white/80">
                  Live presence
                </p>
                <div className="mt-2 flex items-baseline gap-2 flex-wrap">
                  <span className="font-mono text-3xl sm:text-[2.15rem] font-bold tracking-tight tabular-nums leading-none">
                    {metrics.onlineCount}
                  </span>
                  <span className="font-mono text-lg font-medium text-white/75 tabular-nums">
                    / {users.length} users
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigateTab('users')}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/15 text-white transition-colors hover:bg-white/25 cursor-pointer"
                title="Open User Directory"
              >
                <ArrowUpRight className="h-4 w-4" />
              </button>
            </div>

            {/* Real Horizontal Progress Track with Hatched Remainder */}
            <div className="mt-5">
              <div className="mb-2 flex items-center justify-between text-[0.6875rem] text-white/85">
                <span>Active online ratio</span>
                <span className="font-mono font-semibold tabular-nums">
                  {metrics.onlineRatioPct}%
                </span>
              </div>
              <div
                className="relative h-3.5 w-full overflow-hidden rounded-full"
                style={{
                  backgroundImage:
                    'repeating-linear-gradient(-45deg, rgba(255,255,255,0.18) 0px, rgba(255,255,255,0.18) 4px, rgba(255,255,255,0.08) 4px, rgba(255,255,255,0.08) 8px)',
                }}
              >
                <div
                  className="h-full rounded-full bg-white transition-all duration-300"
                  style={{ width: `${metrics.onlineRatioPct}%` }}
                />
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-[0.6875rem] text-white/80 tabular-nums">
                <span>{metrics.discoverableCount} discoverable</span>
                <span>·</span>
                <span>{bans.length} banned</span>
                <span>·</span>
                <span>{metrics.totalRecords} records</span>
              </div>
            </div>
          </div>

          {/* 2. Collection Activity Vertical Bar Chart (Hatched + Lavender Active Bar) */}
          <div
            className={`flex-1 rounded-[1.5rem] border p-5 flex flex-col justify-between ${tokens.card}`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <BarChart3 className={`h-4 w-4 shrink-0 ${tokens.textMuted}`} />
                  <h2 className={`text-sm font-semibold truncate ${tokens.textPrimary}`}>
                    Collection activity
                  </h2>
                </div>
                <p className={`mt-0.5 text-[0.6875rem] ${tokens.textMuted}`}>
                  Click a column to inspect or open tab
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigateTab(activeColumn.tab)}
                className={`inline-flex items-center gap-1 text-[0.6875rem] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${tokens.textAccent} hover:underline`}
              >
                <span className="tabular-nums">
                  {activeColumn.label}: {activeColumn.count}
                </span>
                <ArrowUpRight className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* Rounded Pill Bars with Diagonal Hatched Inactive Fill */}
            <div className="mt-5 grid grid-cols-7 items-end gap-2 sm:gap-2.5 h-36">
              {metrics.chartColumns.map((col) => {
                const isSelected = col.label === selectedMetricLabel;
                return (
                  <button
                    key={col.label}
                    type="button"
                    onClick={() => setSelectedMetricLabel(col.label)}
                    onDoubleClick={() => onNavigateTab(col.tab)}
                    className="group flex h-full flex-col items-center justify-end gap-1.5 cursor-pointer focus:outline-none"
                    title={`${col.label}: ${col.count} records (click to highlight, double-click to open)`}
                  >
                    <span
                      className={`font-mono text-[0.625rem] tabular-nums transition-colors ${
                        isSelected
                          ? `font-bold ${tokens.textAccent}`
                          : tokens.textMuted
                      }`}
                    >
                      {col.count}
                    </span>
                    <div
                      className={`relative flex w-full max-w-[1.875rem] flex-1 items-end overflow-hidden rounded-full ${tokens.barTrackBg}`}
                    >
                      <div
                        className="w-full rounded-full transition-all duration-300 group-hover:opacity-95"
                        style={{
                          height: `${col.pct}%`,
                          backgroundImage: isSelected
                            ? tokens.activeBarBg
                            : tokens.hatchedBarBg,
                        }}
                      />
                    </div>
                    <span
                      className={`text-[0.625rem] leading-none whitespace-nowrap transition-colors ${
                        isSelected
                          ? `font-semibold ${tokens.textPrimary}`
                          : tokens.textMuted
                      }`}
                    >
                      {col.label.slice(0, 5)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* MIDDLE COLUMN (4 cols): Weekday Pulse Strip + Recent Accounts */}
        <div
          className={`xl:col-span-4 rounded-[1.5rem] border p-5 flex flex-col justify-between min-w-0 ${tokens.card}`}
        >
          <div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Users className={`h-4 w-4 shrink-0 ${tokens.textMuted}`} />
                <h2 className={`text-sm font-semibold truncate ${tokens.textPrimary}`}>
                  Directory pulse
                </h2>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setSelectedDayIdx((prev) => (prev + 6) % 7)}
                  className={`flex h-7 w-7 items-center justify-center rounded-lg border transition-colors cursor-pointer ${tokens.btnSecondary}`}
                  aria-label="Previous weekday"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedDayIdx((prev) => (prev + 1) % 7)}
                  className={`flex h-7 w-7 items-center justify-center rounded-lg border transition-colors cursor-pointer ${tokens.btnSecondary}`}
                  aria-label="Next weekday"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {/* Interactive 7-Day Circle Strip (Pillio signature detail) */}
            <div className="mt-4 grid grid-cols-7 gap-1 text-center">
              {WEEKDAY_LABELS.map((dayLabel, idx) => {
                const isSelected = idx === selectedDayIdx;
                const count = metrics.dayTotals[idx];
                return (
                  <button
                    key={dayLabel}
                    type="button"
                    onClick={() => setSelectedDayIdx(idx)}
                    className={`flex flex-col items-center justify-center gap-1 rounded-full py-2 transition-all cursor-pointer ${
                      isSelected
                        ? tokens.isLight
                          ? 'ring-1.5 ring-[#6E63EE] bg-[#F5F4FF]'
                          : 'ring-1.5 ring-[#8C82F9] bg-[#21233B]'
                        : tokens.rowHover
                    }`}
                    title={`${dayLabel}: ${count} recorded events`}
                  >
                    <span
                      className={`text-[0.65625rem] font-medium ${
                        isSelected ? tokens.textAccent : tokens.textMuted
                      }`}
                    >
                      {dayLabel}
                    </span>
                    <span
                      className={`font-mono text-xs font-semibold tabular-nums ${
                        isSelected ? tokens.textPrimary : tokens.textSecondary
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Hairline divider + Recent Accounts list */}
            <div className={`mt-4 border-t pt-3 ${tokens.divider}`}>
              <div className="mb-2 flex items-center justify-between text-[0.6875rem]">
                <span className={tokens.textMuted}>Recent registered accounts</span>
                <button
                  type="button"
                  onClick={() => onNavigateTab('users')}
                  className={`font-semibold cursor-pointer ${tokens.textAccent} hover:underline`}
                >
                  View all ({users.length})
                </button>
              </div>

              {isLoading && recentUsers.length === 0 ? (
                <div className="space-y-3 py-2">
                  {[0, 1, 2].map((i) => (
                    <div
                      key={i}
                      className={`h-12 rounded-xl animate-pulse ${tokens.cardSoft}`}
                    />
                  ))}
                </div>
              ) : recentUsers.length === 0 ? (
                <div className={`py-8 text-center text-xs ${tokens.textMuted}`}>
                  No registered users found yet.
                </div>
              ) : (
                <div className={`divide-y ${tokens.divider}`}>
                  {recentUsers.map((u) => {
                    const isBanned = bansByUid.has(u.id);
                    return (
                      <div
                        key={u.id}
                        className="flex items-center justify-between gap-2.5 py-2.5"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Avatar
                            size="sm"
                            src={u.avatar_url}
                            fallbackText={u.display_name}
                            status={u.liveStatus}
                            showStatus
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <p
                                className={`truncate text-xs font-semibold ${tokens.textPrimary}`}
                              >
                                {u.display_name}
                              </p>
                              {isAdminUserProfile(u, u.email) && (
                                <AdminBadge size="xs" showVerifiedIcon={false} />
                              )}
                            </div>
                            <p
                              className={`truncate text-[0.6875rem] ${tokens.textMuted}`}
                            >
                              @{u.username} ·{' '}
                              <span
                                className={
                                  isBanned
                                    ? 'text-rose-500 font-medium'
                                    : u.liveStatus === 'online'
                                    ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                                    : ''
                                }
                              >
                                {isBanned ? 'banned' : u.liveStatus}
                              </span>
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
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
                          <button
                            type="button"
                            onClick={() => onEditUser(u)}
                            className={`flex h-8 w-8 items-center justify-center rounded-lg border transition-colors cursor-pointer ${tokens.btnSecondary}`}
                            title={`Edit ${u.display_name}`}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN (4 cols): Safety Alerts & Moderation Queue */}
        <div
          className={`xl:col-span-4 rounded-[1.5rem] border p-5 flex flex-col justify-between min-w-0 ${tokens.card}`}
        >
          <div className="flex flex-col h-full">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <AlertTriangle className={`h-4 w-4 shrink-0 ${tokens.textMuted}`} />
                <h2 className={`text-sm font-semibold truncate ${tokens.textPrimary}`}>
                  Safety alerts
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigateTab('reports')}
                className={`text-[0.6875rem] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${tokens.textAccent} hover:underline`}
              >
                View All
              </button>
            </div>

            <div className="mt-3 flex-1 flex flex-col justify-start">
              {metrics.openReports.length > 0 ? (
                <div className={`divide-y ${tokens.divider}`}>
                  {metrics.openReports.slice(0, 4).map((rep) => {
                    const target = usersByUid.get(rep.targetUserId);
                    return (
                      <div
                        key={rep.id}
                        className="flex items-center justify-between gap-3 py-3"
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-amber-500/12 text-amber-600 dark:text-amber-400">
                            <AlertTriangle className="h-3.5 w-3.5" />
                          </span>
                          <div className="min-w-0">
                            <p
                              className={`truncate text-xs font-semibold ${tokens.textPrimary}`}
                            >
                              {target
                                ? `${target.display_name} (@${target.username})`
                                : rep.targetUserId}
                            </p>
                            <p
                              className={`line-clamp-1 text-[0.6875rem] ${tokens.textMuted}`}
                            >
                              {rep.reason}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => void onResolveReport(rep.id)}
                          className={`shrink-0 rounded-lg border px-2.5 py-1.5 text-[0.6875rem] font-semibold whitespace-nowrap transition-colors cursor-pointer ${tokens.btnSecondary}`}
                        >
                          Resolve
                        </button>
                      </div>
                    );
                  })}
                </div>
              ) : metrics.activeCalls.length > 0 ? (
                <div className={`divide-y ${tokens.divider}`}>
                  {metrics.activeCalls.slice(0, 4).map((call) => (
                    <div
                      key={call.id}
                      className="flex items-center justify-between gap-3 py-3"
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-emerald-500/12 text-emerald-600 dark:text-emerald-400">
                          <PhoneCall className="h-3.5 w-3.5" />
                        </span>
                        <div className="min-w-0">
                          <p
                            className={`truncate text-xs font-semibold ${tokens.textPrimary}`}
                          >
                            Live {call.mode} call
                          </p>
                          <p
                            className={`truncate text-[0.6875rem] ${tokens.textMuted}`}
                          >
                            Caller: {call.callerName} · {call.status}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void onTerminateCall(call.id)}
                        className="shrink-0 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-[0.6875rem] font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500/20 whitespace-nowrap cursor-pointer"
                      >
                        End
                      </button>
                    </div>
                  ))}
                </div>
              ) : bans.length > 0 ? (
                <div className={`divide-y ${tokens.divider}`}>
                  {bans.slice(0, 4).map((ban) => {
                    const target = usersByUid.get(ban.uid);
                    return (
                      <div
                        key={ban.uid}
                        className="flex items-center justify-between gap-3 py-3"
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-rose-500/12 text-rose-600 dark:text-rose-400">
                            <Ban className="h-3.5 w-3.5" />
                          </span>
                          <div className="min-w-0">
                            <p
                              className={`truncate text-xs font-semibold ${tokens.textPrimary}`}
                            >
                              {target
                                ? `${target.display_name} (@${target.username})`
                                : ban.uid}
                            </p>
                            <p
                              className={`truncate text-[0.6875rem] ${tokens.textMuted}`}
                            >
                              {ban.reason}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => onNavigateTab('reports')}
                          className={`shrink-0 rounded-lg border px-2.5 py-1.5 text-[0.6875rem] font-semibold whitespace-nowrap cursor-pointer ${tokens.btnSecondary}`}
                        >
                          Review
                        </button>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="flex flex-1 flex-col items-center justify-center py-10 text-center">
                  <span className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/12 text-emerald-600 dark:text-emerald-400">
                    <CheckCircle2 className="h-5 w-5" />
                  </span>
                  <p className={`text-xs font-semibold ${tokens.textPrimary}`}>
                    All clear across safety queue
                  </p>
                  <p className={`mt-1 max-w-[14rem] text-[0.6875rem] leading-relaxed ${tokens.textMuted}`}>
                    No open reports, flagged calls, or active suspensions right now.
                  </p>
                </div>
              )}
            </div>

            <div
              className={`mt-auto border-t pt-3 flex items-center justify-between text-[0.6875rem] tabular-nums ${tokens.divider}`}
            >
              <span className={tokens.textMuted}>
                {metrics.openReports.length} open · {reports.length} total reports
              </span>
              <span className={tokens.textMuted}>
                {bans.length} banned
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* =========================================================
          BOTTOM FULL-WIDTH TIMELINE & DISTRIBUTION CARD
         ========================================================= */}
      <div className={`rounded-[1.5rem] border p-5 ${tokens.card}`}>
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2">
            <Clock className={`h-4 w-4 shrink-0 ${tokens.textMuted}`} />
            <div>
              <h2 className={`text-sm font-semibold ${tokens.textPrimary}`}>
                Activity timeline &amp; channel mix
              </h2>
              <p className={`text-[0.6875rem] ${tokens.textMuted}`}>
                Computed from {metrics.totalRecords.toLocaleString()} live Firestore timestamps
              </p>
            </div>
          </div>

          <div
            className={`inline-flex items-center rounded-xl border p-0.5 ${tokens.cardSoft}`}
          >
            <button
              type="button"
              onClick={() => setTimelineView('slots')}
              className={`rounded-lg px-3 py-1.5 text-[0.6875rem] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                timelineView === 'slots'
                  ? tokens.isLight
                    ? 'bg-white text-[#141522] shadow-xs'
                    : 'bg-[#252842] text-white'
                  : tokens.textMuted
              }`}
            >
              Time Blocks
            </button>
            <button
              type="button"
              onClick={() => setTimelineView('matrix')}
              className={`rounded-lg px-3 py-1.5 text-[0.6875rem] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                timelineView === 'matrix'
                  ? tokens.isLight
                    ? 'bg-white text-[#141522] shadow-xs'
                    : 'bg-[#252842] text-white'
                  : tokens.textMuted
              }`}
            >
              Week Matrix
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
          {/* Left 8 cols: Time Blocks or 7x4 Matrix */}
          <div className="lg:col-span-8 min-w-0">
            {timelineView === 'slots' ? (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {TIME_SLOT_LABELS.map((label, sIdx) => {
                  const count = metrics.slotTotals[sIdx];
                  const fillPct =
                    count > 0
                      ? Math.max(12, Math.round((count / metrics.maxSlot) * 100))
                      : 0;
                  const isPeak =
                    count > 0 && count === Math.max(...metrics.slotTotals);
                  return (
                    <div
                      key={label}
                      className={`rounded-xl border p-3.5 ${tokens.cardSoft}`}
                    >
                      <div className="flex items-center justify-between text-[0.6875rem]">
                        <span className={`font-mono ${tokens.textMuted}`}>
                          {label}
                        </span>
                        <span
                          className={`font-medium ${
                            isPeak ? tokens.textAccent : tokens.textSecondary
                          }`}
                        >
                          {TIME_SLOT_NAMES[sIdx]}
                        </span>
                      </div>
                      <p
                        className={`mt-2 font-mono text-xl font-bold tabular-nums ${tokens.textPrimary}`}
                      >
                        {count}
                      </p>
                      <div
                        className={`mt-2.5 h-2 w-full overflow-hidden rounded-full ${
                          tokens.isLight ? 'bg-[#E6E8F2]' : 'bg-[#252840]'
                        }`}
                      >
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{
                            width: `${fillPct}%`,
                            backgroundColor: isPeak
                              ? '#6E63EE'
                              : tokens.isLight
                              ? '#ABA4F7'
                              : '#5A52C4',
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <div className="min-w-[20rem] space-y-1.5">
                  <div
                    className={`grid grid-cols-8 gap-1.5 text-[0.625rem] font-medium ${tokens.textMuted}`}
                  >
                    <span />
                    {WEEKDAY_LABELS.map((d) => (
                      <span key={d} className="text-center">
                        {d}
                      </span>
                    ))}
                  </div>
                  {metrics.grid.map((row, rIdx) => (
                    <div
                      key={rIdx}
                      className="grid grid-cols-8 items-center gap-1.5"
                    >
                      <span
                        className={`font-mono text-[0.625rem] ${tokens.textMuted}`}
                      >
                        {TIME_SLOT_LABELS[rIdx]}
                      </span>
                      {row.map((val, cIdx) => {
                        const ratio = val / metrics.maxCell;
                        const bg =
                          val === 0
                            ? tokens.isLight
                              ? '#EEF0F7'
                              : '#1F2237'
                            : ratio >= 0.75
                            ? '#6E63EE'
                            : ratio >= 0.4
                            ? tokens.isLight
                              ? '#ABA3FA'
                              : '#5D54CC'
                            : tokens.isLight
                            ? '#D8D4FC'
                            : '#38346E';
                        return (
                          <div
                            key={cIdx}
                            className="flex h-7 items-center justify-center rounded-md font-mono text-[0.59375rem] tabular-nums transition-opacity hover:opacity-85"
                            style={{
                              backgroundColor: bg,
                              color:
                                ratio >= 0.5 && val > 0
                                  ? '#FFFFFF'
                                  : tokens.isLight
                                  ? '#5C607A'
                                  : '#9BA0BD',
                            }}
                            title={`${WEEKDAY_LABELS[cIdx]} ${TIME_SLOT_LABELS[rIdx]}: ${val} events`}
                          >
                            {val > 0 ? val : ''}
                          </div>
                        );
                      })}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Right 4 cols: Real Channel Proportion Bars */}
          <div
            className={`lg:col-span-4 space-y-3.5 lg:border-l lg:pl-6 ${tokens.divider}`}
          >
            {[
              {
                label: 'Direct threads',
                value: `${metrics.directCount}`,
                pct: directSharePct,
                color: '#6E63EE',
              },
              {
                label: 'Group workspaces',
                value: `${metrics.groupCount}`,
                pct: groupSharePct,
                color: '#9B92FC',
              },
              {
                label: 'Discoverable users',
                value: `${metrics.discoverableCount}/${users.length}`,
                pct: discoverableSharePct,
                color: '#10B981',
              },
            ].map((item) => (
              <div key={item.label}>
                <div className="mb-1 flex items-center justify-between text-xs">
                  <span className={tokens.textSecondary}>{item.label}</span>
                  <span
                    className={`font-mono text-[0.6875rem] font-semibold tabular-nums ${tokens.textPrimary}`}
                  >
                    {item.value} ({item.pct}%)
                  </span>
                </div>
                <div
                  className={`h-2 w-full overflow-hidden rounded-full ${
                    tokens.isLight ? 'bg-[#ECEEF6]' : 'bg-[#23263E]'
                  }`}
                >
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{
                      width: `${item.pct}%`,
                      backgroundColor: item.color,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
});
