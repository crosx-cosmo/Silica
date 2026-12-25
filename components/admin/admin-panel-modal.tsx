'use client';

import * as React from 'react';
import {
  LayoutDashboard,
  Users,
  MessageSquare,
  Radio,
  ShieldAlert,
  Settings2,
  Shield,
  ShieldCheck,
  Search,
  RefreshCw,
  Download,
  Lock,
  X,
  Sun,
  Moon,
  Menu,
  LogIn,
  Loader2,
  Mail,
  KeyRound,
  Eye,
  EyeOff,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { toast } from 'sonner';
import { Avatar } from '@/components/ui/avatar';
import { AdminBadge } from '@/components/ui/admin-badge';
import { TurnstileWidget } from '@/components/auth/turnstile-widget';
import {
  SUPER_ADMIN_EMAIL,
  ADMIN_PORTAL_UNLOCKED_STORAGE_KEY,
} from '@/components/auth/auth-provider';
import { useAuth } from '@/hooks/use-auth';
import {
  fetchAllUsersForAdmin,
  fetchAllConversationsForAdmin,
  fetchAllStoriesForAdmin,
  fetchAllCallsForAdmin,
  fetchReportsForAdmin,
  fetchBansForAdmin,
  adminUpdateUserProfile,
  adminDeleteUserAccount,
  adminClearUserDataFromDatabases,
  adminDeleteConversation,
  adminDeleteStory,
  adminTerminateCall,
  adminUpdateReportStatus,
  adminDeleteReport,
  adminBanUser,
  adminUnbanUser,
  type AdminUserRecord,
  type AdminConversationRecord,
  type AdminStoryRecord,
  type AdminCallRecord,
  type AdminReportRecord,
  type AdminBanRecord,
} from '@/lib/services/admin-service';
import { compressAvatarImageFile } from '@/lib/utils/image-compressor';
import type { UserProfile, UserStatus } from '@/types/database.types';
import {
  ADMIN_THEME_STORAGE_KEY,
  getAdminTokens,
  type AdminTabId,
  type AdminThemeMode,
} from './admin-theme';
import { AdminOverviewTab } from './admin-overview-tab';
import { AdminUsersTab } from './admin-users-tab';
import {
  AdminConversationsTab,
  AdminStoriesCallsTab,
  AdminReportsTab,
  AdminSystemTab,
} from './admin-moderation-tabs';
import { AdminEditUserModal } from './admin-edit-user-modal';

export type { AdminTabId, AdminThemeMode } from './admin-theme';

interface AdminPanelModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialTab?: AdminTabId;
  onStartDirectChatWithUser?: (targetUser: UserProfile) => void;
}

const TAB_TITLES: Record<AdminTabId, { heading: string; subtitle: string }> = {
  dashboard: {
    heading: 'Overview',
    subtitle: 'Live platform metrics, recent accounts, and moderation queue.',
  },
  users: {
    heading: 'Users & Profiles',
    subtitle: 'Inspect, edit, ban, message, or wipe registered accounts.',
  },
  conversations: {
    heading: 'Conversations',
    subtitle: 'Review thread metadata and moderate reported chats safely.',
  },
  stories_calls: {
    heading: 'Stories & Calls',
    subtitle: 'Moderate active 24h stories and terminate live call sessions.',
  },
  reports: {
    heading: 'Reports & Bans',
    subtitle: 'Resolve user safety reports and manage account suspensions.',
  },
  system: {
    heading: 'System Controls',
    subtitle: 'Role security, audit exports, and permanent data wipe tools.',
  },
};

export const AdminPanelModal = React.memo(function AdminPanelModal({
  open,
  onOpenChange,
  initialTab = 'dashboard',
  onStartDirectChatWithUser,
}: AdminPanelModalProps) {
  const {
    user,
    profile,
    isAdmin,
    signInAdminConsole,
    signInAdminConsoleWithGoogle,
  } = useAuth();

  // Dedicated Admin Login Gate state (never pre-filled)
  const [adminEmailInput, setAdminEmailInput] = React.useState('');
  const [adminPasswordInput, setAdminPasswordInput] = React.useState('');
  const [showAdminPassword, setShowAdminPassword] = React.useState(false);
  const [isAdminAuthSubmitting, setIsAdminAuthSubmitting] = React.useState(false);
  const [isAdminGoogleSubmitting, setIsAdminGoogleSubmitting] = React.useState(false);
  const [adminLoginError, setAdminLoginError] = React.useState<string | null>(null);
  const [adminTurnstileToken, setAdminTurnstileToken] = React.useState<string | null>(
    null
  );
  const [isAdminPortalUnlocked, setIsAdminPortalUnlocked] = React.useState<boolean>(
    () => {
      if (typeof window !== 'undefined') {
        try {
          return (
            window.sessionStorage.getItem(ADMIN_PORTAL_UNLOCKED_STORAGE_KEY) ===
            'true'
          );
        } catch {
          return false;
        }
      }
      return false;
    }
  );

  React.useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const storedUnlocked =
        window.sessionStorage.getItem(ADMIN_PORTAL_UNLOCKED_STORAGE_KEY) === 'true';
      if (storedUnlocked && !isAdminPortalUnlocked) {
        setIsAdminPortalUnlocked(true);
      }
    } catch {
      // Ignore storage error
    }
  }, [open, user?.email, isAdminPortalUnlocked]);

  // Default to Light mode to honor the Pillio lavender bento design, persisted per user
  const [adminMode, setAdminMode] = React.useState<AdminThemeMode>(() => {
    if (typeof window !== 'undefined') {
      const saved = window.localStorage.getItem(ADMIN_THEME_STORAGE_KEY);
      if (saved === 'light' || saved === 'dark') {
        return saved;
      }
    }
    return 'light';
  });

  const handleToggleAdminMode = (nextMode: AdminThemeMode) => {
    setAdminMode(nextMode);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(ADMIN_THEME_STORAGE_KEY, nextMode);
    }
  };

  const tokens = React.useMemo(
    () => getAdminTokens(adminMode === 'light'),
    [adminMode]
  );

  const [activeTab, setActiveTab] = React.useState<AdminTabId>(initialTab);
  const [mobileNavOpen, setMobileNavOpen] = React.useState(false);
  const [isLoading, setIsLoading] = React.useState(false);
  const [users, setUsers] = React.useState<AdminUserRecord[]>([]);
  const [conversations, setConversations] = React.useState<AdminConversationRecord[]>(
    []
  );
  const [stories, setStories] = React.useState<AdminStoryRecord[]>([]);
  const [calls, setCalls] = React.useState<AdminCallRecord[]>([]);
  const [reports, setReports] = React.useState<AdminReportRecord[]>([]);
  const [bans, setBans] = React.useState<AdminBanRecord[]>([]);

  const [globalSearch, setGlobalSearch] = React.useState('');
  const [selectedConvId, setSelectedConvId] = React.useState<string | null>(null);

  // Edit User Modal state
  const [editingUser, setEditingUser] = React.useState<AdminUserRecord | null>(null);
  const [editUserDisplayName, setEditUserDisplayName] = React.useState('');
  const [editUserUsername, setEditUserUsername] = React.useState('');
  const [editUserBio, setEditUserBio] = React.useState('');
  const [editUserAvatar, setEditUserAvatar] = React.useState('');
  const [isUploadingAvatar, setIsUploadingAvatar] = React.useState(false);
  const [editUserStatus, setEditUserStatus] = React.useState<UserStatus>('online');
  const [editUserDiscoverable, setEditUserDiscoverable] = React.useState(true);
  const [editUserReadReceipts, setEditUserReadReceipts] = React.useState(true);
  const [editBanReason, setEditBanReason] = React.useState('');
  const [confirmDeleteUserId, setConfirmDeleteUserId] = React.useState<string | null>(
    null
  );
  const [isSavingUser, setIsSavingUser] = React.useState(false);
  const [clearingUserDataId, setClearingUserDataId] = React.useState<string | null>(
    null
  );
  const [selectedClearUserId, setSelectedClearUserId] = React.useState('');
  const avatarFileInputRef = React.useRef<HTMLInputElement | null>(null);

  React.useEffect(() => {
    if (open && initialTab) {
      queueMicrotask(() => {
        setActiveTab(initialTab);
      });
    }
  }, [open, initialTab]);

  // Escape key closes mobile drawer or edit modal cleanly
  React.useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (mobileNavOpen) {
          setMobileNavOpen(false);
        } else if (editingUser) {
          setEditingUser(null);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, mobileNavOpen, editingUser]);

  const isSuperAdminAuthorized = Boolean(
    isAdmin &&
      (user?.emailVerified || user?.providerIds?.includes('google.com'))
  );

  const isAdminPanelUnlocked = isSuperAdminAuthorized && isAdminPortalUnlocked;

  const bansByUid = React.useMemo(
    () => new Map(bans.map((b) => [b.uid, b])),
    [bans]
  );

  const usersByUid = React.useMemo(
    () => new Map(users.map((u) => [u.id, u])),
    [users]
  );

  const openReportsCount = React.useMemo(
    () => reports.filter((r) => r.status === 'open').length,
    [reports]
  );

  const loadAllAdminData = React.useCallback(async () => {
    if (!isSuperAdminAuthorized) {
      setUsers([]);
      setConversations([]);
      setStories([]);
      setCalls([]);
      setReports([]);
      setBans([]);
      setIsLoading(false);
      return;
    }

    await Promise.resolve();
    setIsLoading(true);
    try {
      const fetchedUsers = await fetchAllUsersForAdmin();
      setUsers(fetchedUsers);
      const userMap = new Map<string, UserProfile>(
        fetchedUsers.map((u) => [u.id, u])
      );

      const [
        fetchedConvs,
        fetchedStories,
        fetchedCalls,
        fetchedReports,
        fetchedBans,
      ] = await Promise.all([
        fetchAllConversationsForAdmin(userMap).catch(() => []),
        fetchAllStoriesForAdmin().catch(() => []),
        fetchAllCallsForAdmin().catch(() => []),
        fetchReportsForAdmin().catch(() => []),
        fetchBansForAdmin().catch(() => []),
      ]);

      setConversations(fetchedConvs);
      setStories(fetchedStories);
      setCalls(fetchedCalls);
      setReports(fetchedReports);
      setBans(fetchedBans);

      if (fetchedConvs.length > 0) {
        setSelectedConvId((prev) => prev || fetchedConvs[0].id);
      }
    } catch (err) {
      console.error('Admin data load error:', err);
      toast.error('Could not load some admin collections.');
    } finally {
      setIsLoading(false);
    }
  }, [isSuperAdminAuthorized]);

  React.useEffect(() => {
    if (open && isAdminPanelUnlocked) {
      queueMicrotask(() => {
        void loadAllAdminData();
      });
    }
  }, [open, isAdminPanelUnlocked, loadAllAdminData]);

  const filteredConversations = React.useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter((c) => {
      const title = c.isGroup
        ? c.groupName || 'Group'
        : c.participantProfiles
            .map((p) => `${p.display_name} @${p.username}`)
            .join(' ');
      return (
        title.toLowerCase().includes(q) ||
        c.id.toLowerCase().includes(q) ||
        (c.lastMessagePreview || '').toLowerCase().includes(q)
      );
    });
  }, [conversations, globalSearch]);

  const handleAdminConsoleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdminLoginError(null);
    if (!adminTurnstileToken) {
      setAdminLoginError('Please complete the Smart Security Verification check.');
      return;
    }
    setIsAdminAuthSubmitting(true);
    try {
      try {
        const verifyRes = await fetch('/api/auth/verify-turnstile', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token: adminTurnstileToken }),
        });
        const verifyData = (await verifyRes.json().catch(() => ({}))) as {
          success?: boolean;
          error?: string;
        };
        if (!verifyRes.ok || !verifyData.success) {
          setAdminLoginError(
            verifyData.error ||
              'Smart security check failed. Please complete the challenge.'
          );
          return;
        }
      } catch {
        // Proceed if offline/local preview verification endpoint is unreachable
      }

      const res = await signInAdminConsole(adminEmailInput, adminPasswordInput);
      if (!res.success || res.error) {
        setAdminLoginError(
          res.error || 'Authentication failed. Please check your credentials.'
        );
      } else {
        if (typeof window !== 'undefined') {
          try {
            window.sessionStorage.setItem(ADMIN_PORTAL_UNLOCKED_STORAGE_KEY, 'true');
          } catch {
            // Ignore storage error
          }
        }
        setIsAdminPortalUnlocked(true);
        setAdminPasswordInput('');
        toast.success('Admin Console authenticated with live platform data');
        await loadAllAdminData();
      }
    } finally {
      setIsAdminAuthSubmitting(false);
    }
  };

  const handleAdminGoogleLogin = async () => {
    setAdminLoginError(null);
    setIsAdminGoogleSubmitting(true);
    try {
      const res = await signInAdminConsoleWithGoogle();
      if (!res.success || res.error) {
        if (res.error && res.error !== 'Sign-in cancelled.') {
          setAdminLoginError(res.error);
        }
      } else {
        if (typeof window !== 'undefined') {
          try {
            window.sessionStorage.setItem(ADMIN_PORTAL_UNLOCKED_STORAGE_KEY, 'true');
          } catch {
            // Ignore storage error
          }
        }
        setIsAdminPortalUnlocked(true);
        setAdminPasswordInput('');
        toast.success('Admin Console unlocked with Google.');
        await loadAllAdminData();
      }
    } finally {
      setIsAdminGoogleSubmitting(false);
    }
  };

  const handleLockConsole = () => {
    if (typeof window !== 'undefined') {
      try {
        window.sessionStorage.removeItem(ADMIN_PORTAL_UNLOCKED_STORAGE_KEY);
      } catch {
        // Ignore storage error
      }
    }
    setIsAdminPortalUnlocked(false);
    setAdminEmailInput('');
    setAdminPasswordInput('');
    setAdminLoginError(null);
    setMobileNavOpen(false);
  };

  const handleNavigateTab = React.useCallback((tab: AdminTabId) => {
    setActiveTab(tab);
    setMobileNavOpen(false);
  }, []);

  const handleOpenEditUser = React.useCallback(
    (u: AdminUserRecord) => {
      setEditingUser(u);
      setEditUserDisplayName(u.display_name || '');
      setEditUserUsername(u.username || '');
      setEditUserBio(u.bio || '');
      setEditUserAvatar(u.avatar_url || '');
      setEditUserStatus(u.liveStatus || 'online');
      setEditUserDiscoverable(u.isDiscoverable !== false);
      setEditUserReadReceipts(u.read_receipts_enabled !== false);
      setEditBanReason(bansByUid.get(u.id)?.reason || '');
      setConfirmDeleteUserId(null);
    },
    [bansByUid]
  );

  const handleAvatarFileSelected = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast.error('Please pick a valid image file (PNG, JPG, WebP, GIF).');
      return;
    }
    setIsUploadingAvatar(true);
    try {
      const compressedDataUrl = await compressAvatarImageFile(file, 240);
      setEditUserAvatar(compressedDataUrl);
      toast.success('Photo ready — click Save Changes to apply.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not process image.');
    } finally {
      setIsUploadingAvatar(false);
    }
  };

  const handleSaveUserEdits = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    setIsSavingUser(true);
    try {
      const res = await adminUpdateUserProfile(editingUser.id, {
        display_name: editUserDisplayName,
        username: editUserUsername,
        bio: editUserBio,
        avatar_url: editUserAvatar.trim() || null,
        status: editUserStatus,
        isDiscoverable: editUserDiscoverable,
        read_receipts_enabled: editUserReadReceipts,
      });
      if (res.success) {
        toast.success(`Updated @${editUserUsername.trim().toLowerCase()}'s profile`);
        setEditingUser(null);
        await loadAllAdminData();
      } else {
        toast.error(res.error || 'Failed to update profile.');
      }
    } finally {
      setIsSavingUser(false);
    }
  };

  const handleToggleBanUser = async (u: AdminUserRecord) => {
    const existingBan = bansByUid.get(u.id);
    if (existingBan) {
      const res = await adminUnbanUser(u.id);
      if (res.success) {
        toast.success(`Unbanned @${u.username}`);
        await loadAllAdminData();
      } else {
        toast.error(res.error || 'Failed to unban user.');
      }
    } else {
      const res = await adminBanUser(
        u.id,
        editBanReason || 'Suspended by Super Admin moderation'
      );
      if (res.success) {
        toast.success(`Banned @${u.username}`);
        setEditBanReason('');
        await loadAllAdminData();
      } else {
        toast.error(res.error || 'Failed to ban user.');
      }
    }
  };

  const handleDeleteUser = async (u: AdminUserRecord) => {
    const res = await adminDeleteUserAccount(u.id, u.username);
    if (res.success) {
      toast.success(`Deleted user @${u.username}`);
      setUsers((prev) => prev.filter((item) => item.id !== u.id));
      setBans((prev) => prev.filter((item) => item.uid !== u.id));
      setConfirmDeleteUserId(null);
      if (editingUser?.id === u.id) {
        setEditingUser(null);
      }
    } else {
      toast.error(res.error || 'Failed to delete user.');
    }
  };

  const handleClearUserData = async (u: AdminUserRecord) => {
    setClearingUserDataId(u.id);
    try {
      const res = await adminClearUserDataFromDatabases(u.id, u.username);
      if (res.success) {
        toast.success(
          `Cleared @${u.username}'s data (${res.deletedMessages} msgs, ${res.deletedStories} stories, ${res.deletedR2Files} media files wiped)`
        );
        setUsers((prev) => prev.filter((item) => item.id !== u.id));
        await loadAllAdminData();
      } else {
        toast.error(res.error || 'Failed to clear user data from databases.');
      }
    } finally {
      setClearingUserDataId(null);
    }
  };

  const handleDeleteConversation = async (convId: string) => {
    const ok = await adminDeleteConversation(convId);
    if (ok) {
      toast.success('Conversation deleted');
      setConversations((prev) => prev.filter((item) => item.id !== convId));
      if (selectedConvId === convId) {
        setSelectedConvId(null);
      }
    } else {
      toast.error('Failed to delete conversation.');
    }
  };

  const handleDeleteStory = async (storyId: string) => {
    const ok = await adminDeleteStory(storyId);
    if (ok) {
      toast.success('Story deleted');
      setStories((prev) => prev.filter((x) => x.id !== storyId));
    } else {
      toast.error('Failed to delete story.');
    }
  };

  const handleTerminateCall = async (callId: string) => {
    const ok = await adminTerminateCall(callId);
    if (ok) {
      toast.success('Call session terminated');
      setCalls((prev) =>
        prev.map((item) =>
          item.id === callId ? { ...item, status: 'ended' } : item
        )
      );
    } else {
      toast.error('Failed to terminate call.');
    }
  };

  const handleUpdateReportStatus = async (
    reportId: string,
    status: 'resolved' | 'dismissed'
  ) => {
    const res = await adminUpdateReportStatus(reportId, status);
    if (res.success) {
      toast.success(
        status === 'resolved' ? 'Report marked resolved' : 'Report dismissed'
      );
      setReports((prev) =>
        prev.map((r) => (r.id === reportId ? { ...r, status } : r))
      );
    } else {
      toast.error('Could not update report status.');
    }
  };

  const handleDeleteReport = async (reportId: string) => {
    const ok = await adminDeleteReport(reportId);
    if (ok) {
      toast.success('Report deleted');
      setReports((prev) => prev.filter((r) => r.id !== reportId));
    } else {
      toast.error('Failed to delete report.');
    }
  };

  const handleUnbanUser = async (uid: string) => {
    const res = await adminUnbanUser(uid);
    if (res.success) {
      toast.success('Account unbanned');
      await loadAllAdminData();
    } else {
      toast.error(res.error || 'Failed to unban account.');
    }
  };

  const handleExportAuditJson = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      exportedBy: user?.email || SUPER_ADMIN_EMAIL,
      metrics: {
        totalUsers: users.length,
        totalConversations: conversations.length,
        totalStories: stories.length,
        totalCalls: calls.length,
        totalReports: reports.length,
        activeBans: bans.length,
      },
      users,
      conversations,
      stories,
      calls,
      reports,
      bans,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `silica-admin-audit-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success('Exported full platform audit JSON');
  };

  const getConversationTitle = React.useCallback(
    (c: AdminConversationRecord) => {
      if (c.isGroup) return c.groupName || 'Encrypted Group';
      if (c.participantProfiles.length === 0) return c.id;
      return c.participantProfiles.map((p) => p.display_name).join(' ↔ ');
    },
    []
  );

  const navItems: Array<{
    id: AdminTabId;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    count?: number;
  }> = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'users', label: 'Users', icon: Users, count: users.length },
    {
      id: 'conversations',
      label: 'Conversations',
      icon: MessageSquare,
      count: conversations.length,
    },
    {
      id: 'stories_calls',
      label: 'Stories & Calls',
      icon: Radio,
      count: stories.length + calls.length,
    },
    {
      id: 'reports',
      label: 'Reports & Bans',
      icon: ShieldAlert,
      count: openReportsCount,
    },
    { id: 'system', label: 'System', icon: Settings2 },
  ];

  if (!open) return null;

  const currentTabMeta = TAB_TITLES[activeTab];

  const renderSidebarContent = () => (
    <div className="flex h-full flex-col justify-between p-4">
      <div>
        {/* Brand Wordmark */}
        <button
          type="button"
          onClick={() => handleNavigateTab('dashboard')}
          className="mb-6 flex w-full items-center gap-2.5 px-2 py-1 text-left cursor-pointer"
        >
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#6E63EE] to-[#988FFA] text-white shadow-xs">
            <Shield className="h-4 w-4" />
          </span>
          <span className="min-w-0">
            <span className={`block text-sm font-bold tracking-tight ${tokens.textPrimary}`}>
              Silica
            </span>
            <span className={`block text-[0.625rem] font-medium ${tokens.textMuted}`}>
              Admin Console
            </span>
          </span>
        </button>

        {/* Primary Navigation */}
        <nav className="space-y-1" aria-label="Admin navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigateTab(item.id)}
                className={`flex w-full items-center justify-between gap-2.5 rounded-xl px-3 py-2.5 text-[0.8125rem] transition-colors cursor-pointer ${
                  isActive ? tokens.navActive : tokens.navIdle
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      isActive ? tokens.textAccent : tokens.textMuted
                    }`}
                  />
                  <span className="truncate whitespace-nowrap">{item.label}</span>
                </span>
                {typeof item.count === 'number' && item.count > 0 && (
                  <span
                    className={`font-mono text-[0.65625rem] tabular-nums shrink-0 ${
                      item.id === 'reports'
                        ? 'text-amber-600 dark:text-amber-400 font-semibold'
                        : tokens.textMuted
                    }`}
                  >
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Bottom Utility Stack */}
      <div className={`space-y-2 border-t pt-4 ${tokens.divider}`}>
        <div
          className={`grid grid-cols-2 gap-1 rounded-xl border p-0.5 ${tokens.cardSoft}`}
          role="group"
          aria-label="Admin appearance mode"
        >
          <button
            type="button"
            onClick={() => handleToggleAdminMode('light')}
            className={`inline-flex h-8 items-center justify-center gap-1.5 rounded-lg text-[0.6875rem] font-semibold transition-colors cursor-pointer ${
              tokens.isLight
                ? 'bg-white text-[#141522] shadow-xs'
                : tokens.textMuted
            }`}
          >
            <Sun className="h-3.5 w-3.5" />
            <span>Light</span>
          </button>
          <button
            type="button"
            onClick={() => handleToggleAdminMode('dark')}
            className={`inline-flex h-8 items-center justify-center gap-1.5 rounded-lg text-[0.6875rem] font-semibold transition-colors cursor-pointer ${
              !tokens.isLight
                ? 'bg-[#252842] text-white'
                : tokens.textMuted
            }`}
          >
            <Moon className="h-3.5 w-3.5" />
            <span>Dark</span>
          </button>
        </div>

        <button
          type="button"
          onClick={handleLockConsole}
          className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${tokens.navIdle}`}
        >
          <Lock className="h-4 w-4 shrink-0" />
          <span>Lock console</span>
        </button>

        <button
          type="button"
          onClick={() => onOpenChange(false)}
          className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${tokens.navIdle}`}
        >
          <X className="h-4 w-4 shrink-0" />
          <span>Close panel</span>
        </button>
      </div>
    </div>
  );

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.16, ease: 'easeOut' }}
      className={`fixed inset-0 z-[120] flex items-center justify-center p-0 sm:p-2.5 md:p-4 ${tokens.backdrop}`}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.985, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
        className={`relative flex h-full w-full max-w-[92rem] overflow-hidden sm:rounded-[1.75rem] border transition-colors ${tokens.shell}`}
      >
        {/* =========================================================
            DEDICATED ADMIN LOGIN GATE (Unchanged security model)
           ========================================================= */}
        {!isAdminPanelUnlocked ? (
          <div className="flex w-full flex-col">
            <header
              className={`flex items-center justify-between gap-3 border-b px-4 py-3 sm:px-6 shrink-0 ${tokens.topbar}`}
            >
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-[#6E63EE] to-[#988FFA] text-white">
                  <Shield className="h-4 w-4" />
                </span>
                <span className={`text-sm font-bold tracking-tight ${tokens.textPrimary}`}>
                  Silica Admin
                </span>
              </div>

              <div className="flex items-center gap-2">
                <div
                  className={`inline-flex items-center rounded-xl border p-0.5 ${tokens.cardSoft}`}
                >
                  <button
                    type="button"
                    onClick={() => handleToggleAdminMode('light')}
                    className={`inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-[0.6875rem] font-semibold cursor-pointer ${
                      tokens.isLight
                        ? 'bg-white text-[#141522] shadow-xs'
                        : tokens.textMuted
                    }`}
                  >
                    <Sun className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Light</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleToggleAdminMode('dark')}
                    className={`inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-[0.6875rem] font-semibold cursor-pointer ${
                      !tokens.isLight
                        ? 'bg-[#252842] text-white'
                        : tokens.textMuted
                    }`}
                  >
                    <Moon className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Dark</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => onOpenChange(false)}
                  className={`inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold cursor-pointer ${tokens.btnSecondary}`}
                >
                  <X className="h-3.5 w-3.5" />
                  <span>Close</span>
                </button>
              </div>
            </header>

            <div className="flex flex-1 items-center justify-center overflow-y-auto p-4 sm:p-8">
              <motion.div
                initial={{ opacity: 0, scale: 0.98, y: 8 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                className={`w-full max-w-[27.5rem] rounded-[1.75rem] border p-6 sm:p-8 ${tokens.card}`}
              >
                <div className="flex flex-col items-center text-center">
                  <span className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-[#6E63EE] to-[#988FFA] text-white shadow-[0_12px_28px_rgba(110,99,238,0.28)]">
                    <Shield className="h-7 w-7" />
                  </span>
                  <div className="mb-2">
                    <AdminBadge size="md" />
                  </div>
                  <h1 className={`text-xl font-bold tracking-tight ${tokens.textPrimary}`}>
                    Admin Console Login
                  </h1>
                  <p className={`mt-1 text-xs leading-relaxed ${tokens.textMuted}`}>
                    Sign in with your authorized Super Admin account to manage
                    users, moderation queues, and live platform controls.
                  </p>
                </div>

                <div className="mt-6">
                  <button
                    type="button"
                    onClick={() => void handleAdminGoogleLogin()}
                    disabled={isAdminGoogleSubmitting || isAdminAuthSubmitting}
                    className={`flex h-11 w-full items-center justify-center gap-2.5 rounded-xl border px-4 text-xs font-semibold transition-colors disabled:opacity-60 cursor-pointer ${tokens.btnSecondary}`}
                  >
                    {isAdminGoogleSubmitting ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin text-[#6E63EE]" />
                        <span>Verifying Google Admin Account...</span>
                      </>
                    ) : (
                      <>
                        <ShieldCheck className={`h-4 w-4 ${tokens.textAccent}`} />
                        <span>Continue with Google (Admin)</span>
                      </>
                    )}
                  </button>

                  <div className="mt-4 flex items-center gap-3">
                    <div className={`h-px flex-1 border-t ${tokens.divider}`} />
                    <span className={`text-[0.625rem] font-medium uppercase tracking-wider ${tokens.textMuted}`}>
                      or email sign in
                    </span>
                    <div className={`h-px flex-1 border-t ${tokens.divider}`} />
                  </div>
                </div>

                <form
                  onSubmit={handleAdminConsoleLoginSubmit}
                  autoComplete="off"
                  className="mt-4 space-y-3.5"
                >
                  <div>
                    <label className={`mb-1.5 block text-[0.6875rem] font-medium ${tokens.textSecondary}`}>
                      Admin email
                    </label>
                    <div className="relative flex items-center">
                      <Mail className={`pointer-events-none absolute left-3.5 h-4 w-4 ${tokens.textMuted}`} />
                      <input
                        type="email"
                        required
                        autoComplete="off"
                        value={adminEmailInput}
                        onChange={(e) => setAdminEmailInput(e.target.value)}
                        placeholder="Enter admin email address"
                        className={`h-11 w-full rounded-xl border pl-10 pr-4 text-xs focus:outline-none ${tokens.input}`}
                      />
                    </div>
                  </div>

                  <div>
                    <label className={`mb-1.5 block text-[0.6875rem] font-medium ${tokens.textSecondary}`}>
                      Admin password
                    </label>
                    <div className="relative flex items-center">
                      <KeyRound className={`pointer-events-none absolute left-3.5 h-4 w-4 ${tokens.textMuted}`} />
                      <input
                        type={showAdminPassword ? 'text' : 'password'}
                        required
                        autoComplete="new-password"
                        value={adminPasswordInput}
                        onChange={(e) => setAdminPasswordInput(e.target.value)}
                        placeholder="Enter admin password"
                        className={`h-11 w-full rounded-xl border pl-10 pr-10 text-xs focus:outline-none ${tokens.input}`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowAdminPassword((prev) => !prev)}
                        className={`absolute right-3 p-1 cursor-pointer ${tokens.textMuted}`}
                        title={showAdminPassword ? 'Hide password' : 'Show password'}
                      >
                        {showAdminPassword ? (
                          <EyeOff className="h-4 w-4" />
                        ) : (
                          <Eye className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  <TurnstileWidget
                    actionKey="admin_login"
                    onVerify={(token) => {
                      setAdminTurnstileToken(token);
                      if (token && adminLoginError) {
                        setAdminLoginError(null);
                      }
                    }}
                  />

                  {adminLoginError && (
                    <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs font-medium text-rose-600 dark:text-rose-400">
                      {adminLoginError}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={isAdminAuthSubmitting}
                    className={`flex h-11 w-full items-center justify-center gap-2 rounded-xl px-5 text-xs font-semibold transition-all disabled:opacity-60 cursor-pointer ${tokens.btnPrimary}`}
                  >
                    {isAdminAuthSubmitting ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>Verifying credentials...</span>
                      </>
                    ) : (
                      <>
                        <LogIn className="h-4 w-4" />
                        <span>Login to Admin Panel</span>
                      </>
                    )}
                  </button>
                </form>

                <div className={`mt-5 rounded-xl border p-3.5 text-[0.6875rem] leading-relaxed ${tokens.cardSoft}`}>
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <span className={`font-semibold ${tokens.textPrimary}`}>
                      High Security Admin Gate
                    </span>
                    <AdminBadge size="xs" />
                  </div>
                  <p className={tokens.textMuted}>
                    Protected by Live Authentication and strict access rules. No
                    credentials are stored or pre-filled in the client.
                  </p>
                </div>
              </motion.div>
            </div>
          </div>
        ) : (
          /* =========================================================
             AUTHENTICATED PILLIO BENTO WORKSPACE
             ========================================================= */
          <>
            {/* Desktop Left Sidebar */}
            <aside
              className={`hidden lg:flex w-[14.25rem] shrink-0 flex-col border-r ${tokens.sidebar}`}
            >
              {renderSidebarContent()}
            </aside>

            {/* Mobile/Tablet Slide-Over Navigation Drawer */}
            <AnimatePresence>
              {mobileNavOpen && (
                <>
                  <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.16 }}
                    onClick={() => setMobileNavOpen(false)}
                    className="fixed inset-0 z-[130] bg-black/50 backdrop-blur-xs lg:hidden"
                  />
                  <motion.aside
                    initial={{ x: '-100%' }}
                    animate={{ x: 0 }}
                    exit={{ x: '-100%' }}
                    transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                    className={`fixed inset-y-0 left-0 z-[135] w-[16.5rem] max-w-[82vw] border-r lg:hidden ${tokens.sidebar}`}
                  >
                    {renderSidebarContent()}
                  </motion.aside>
                </>
              )}
            </AnimatePresence>

            {/* Main Viewport Column */}
            <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
              {/* Top Utility Bar (Search + Refresh + Profile + Close on Mobile) */}
              <header
                className={`flex h-16 shrink-0 items-center justify-between gap-3 border-b px-4 sm:px-6 ${tokens.topbar}`}
              >
                <div className="flex min-w-0 flex-1 items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setMobileNavOpen(true)}
                    className={`flex lg:hidden h-9 w-9 shrink-0 items-center justify-center rounded-xl border cursor-pointer ${tokens.btnSecondary}`}
                    aria-label="Open admin menu"
                  >
                    <Menu className="h-4 w-4" />
                  </button>

                  <div className="relative flex-1 max-w-md hidden sm:block">
                    <Search
                      className={`pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 ${tokens.textMuted}`}
                    />
                    <input
                      type="text"
                      value={globalSearch}
                      onChange={(e) => setGlobalSearch(e.target.value)}
                      placeholder="Search users, @handles, chats..."
                      className={`h-9 w-full rounded-xl border pl-10 pr-3 text-xs focus:outline-none ${tokens.input}`}
                    />
                  </div>

                  <span className={`sm:hidden truncate text-sm font-bold ${tokens.textPrimary}`}>
                    {currentTabMeta.heading}
                  </span>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => void loadAllAdminData()}
                    disabled={isLoading}
                    className={`flex h-9 w-9 items-center justify-center rounded-xl border transition-colors cursor-pointer ${tokens.btnSecondary}`}
                    title="Refresh live platform data"
                    aria-label="Refresh live platform data"
                  >
                    <RefreshCw
                      className={`h-4 w-4 ${
                        isLoading ? 'animate-spin text-[#6E63EE]' : ''
                      }`}
                    />
                  </button>

                  <div className="hidden md:flex items-center gap-2.5 pl-1">
                    <Avatar
                      size="xs"
                      src={profile?.avatar_url}
                      fallbackText={profile?.display_name || 'Amal Pradhan'}
                      status="online"
                      showStatus
                      className="h-8 w-8"
                    />
                    <div className="leading-tight">
                      <div className="flex items-center gap-1.5">
                        <span className={`text-xs font-semibold truncate max-w-[8rem] ${tokens.textPrimary}`}>
                          {profile?.display_name || 'Amal Pradhan'}
                        </span>
                        <AdminBadge size="xs" showVerifiedIcon={false} />
                      </div>
                      <p className={`text-[0.625rem] truncate max-w-[11rem] ${tokens.textMuted}`}>
                        {SUPER_ADMIN_EMAIL}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onOpenChange(false)}
                    className={`lg:hidden flex h-9 w-9 items-center justify-center rounded-xl border cursor-pointer ${tokens.btnSecondary}`}
                    aria-label="Close admin panel"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </header>

              {/* Scrollable Main Content */}
              <main className="flex-1 overflow-y-auto overflow-x-hidden px-4 py-5 sm:px-6 sm:py-6">
                {/* Page Title Row with Obsidian Primary CTA */}
                <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <h1
                      className={`text-xl sm:text-[1.6rem] font-bold tracking-tight leading-tight ${tokens.textPrimary}`}
                    >
                      {currentTabMeta.heading}
                    </h1>
                    <p className={`mt-0.5 text-xs ${tokens.textMuted}`}>
                      {currentTabMeta.subtitle}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={handleExportAuditJson}
                      className={`inline-flex h-10 items-center gap-2 rounded-full px-4 text-xs font-semibold whitespace-nowrap shrink-0 transition-all active:scale-[0.99] cursor-pointer ${tokens.btnPrimary}`}
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>Export Ledger</span>
                    </button>
                  </div>
                </div>

                {/* Compact Tablet/Mobile Tab Bar */}
                <div className="mb-4 flex lg:hidden items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                  {navItems.map((item) => {
                    const isActive = activeTab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setActiveTab(item.id)}
                        className={`rounded-full px-3.5 py-2 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                          isActive
                            ? tokens.btnAccent
                            : `border ${tokens.btnSecondary}`
                        }`}
                      >
                        {item.label}
                      </button>
                    );
                  })}
                </div>

                {/* Active Tab Content */}
                {activeTab === 'dashboard' && (
                  <AdminOverviewTab
                    tokens={tokens}
                    users={users}
                    conversations={conversations}
                    stories={stories}
                    calls={calls}
                    reports={reports}
                    bans={bans}
                    bansByUid={bansByUid}
                    usersByUid={usersByUid}
                    isLoading={isLoading}
                    onNavigateTab={handleNavigateTab}
                    onEditUser={handleOpenEditUser}
                    onStartDirectChat={onStartDirectChatWithUser}
                    onCloseModal={() => onOpenChange(false)}
                    onResolveReport={(reportId) =>
                      handleUpdateReportStatus(reportId, 'resolved')
                    }
                    onTerminateCall={handleTerminateCall}
                  />
                )}

                {activeTab === 'users' && (
                  <AdminUsersTab
                    tokens={tokens}
                    users={users}
                    bansByUid={bansByUid}
                    globalSearch={globalSearch}
                    onSearchChange={setGlobalSearch}
                    onEditUser={handleOpenEditUser}
                    onDeleteUser={handleDeleteUser}
                    onClearUserData={handleClearUserData}
                    clearingUserDataId={clearingUserDataId}
                    confirmDeleteUserId={confirmDeleteUserId}
                    onSetConfirmDeleteUserId={setConfirmDeleteUserId}
                    onStartDirectChat={onStartDirectChatWithUser}
                    onCloseModal={() => onOpenChange(false)}
                  />
                )}

                {activeTab === 'conversations' && (
                  <AdminConversationsTab
                    tokens={tokens}
                    conversations={filteredConversations}
                    selectedConvId={selectedConvId}
                    onSelectConvId={setSelectedConvId}
                    globalSearch={globalSearch}
                    onSearchChange={setGlobalSearch}
                    onDeleteConversation={handleDeleteConversation}
                    onEditUser={handleOpenEditUser}
                    getConversationTitle={getConversationTitle}
                  />
                )}

                {activeTab === 'stories_calls' && (
                  <AdminStoriesCallsTab
                    tokens={tokens}
                    stories={stories}
                    calls={calls}
                    onDeleteStory={handleDeleteStory}
                    onTerminateCall={handleTerminateCall}
                  />
                )}

                {activeTab === 'reports' && (
                  <AdminReportsTab
                    tokens={tokens}
                    reports={reports}
                    bans={bans}
                    usersByUid={usersByUid}
                    onEditUser={handleOpenEditUser}
                    onUpdateReportStatus={handleUpdateReportStatus}
                    onDeleteReport={handleDeleteReport}
                    onUnbanUser={handleUnbanUser}
                  />
                )}

                {activeTab === 'system' && (
                  <AdminSystemTab
                    tokens={tokens}
                    users={users}
                    selectedClearUserId={selectedClearUserId}
                    onSelectClearUserId={setSelectedClearUserId}
                    clearingUserDataId={clearingUserDataId}
                    onClearUserData={handleClearUserData}
                    onNavigateTab={handleNavigateTab}
                    onExportAuditJson={handleExportAuditJson}
                  />
                )}
              </main>
            </div>
          </>
        )}

        {/* Edit User Modal Overlay */}
        <AdminEditUserModal
          tokens={tokens}
          editingUser={editingUser}
          bansByUid={bansByUid}
          displayName={editUserDisplayName}
          onDisplayNameChange={setEditUserDisplayName}
          username={editUserUsername}
          onUsernameChange={setEditUserUsername}
          bio={editUserBio}
          onBioChange={setEditUserBio}
          avatar={editUserAvatar}
          onAvatarChange={setEditUserAvatar}
          isUploadingAvatar={isUploadingAvatar}
          avatarFileInputRef={avatarFileInputRef}
          onAvatarFileSelected={handleAvatarFileSelected}
          status={editUserStatus}
          onStatusChange={setEditUserStatus}
          discoverable={editUserDiscoverable}
          onDiscoverableChange={setEditUserDiscoverable}
          readReceipts={editUserReadReceipts}
          onReadReceiptsChange={setEditUserReadReceipts}
          banReason={editBanReason}
          onBanReasonChange={setEditBanReason}
          confirmDeleteUserId={confirmDeleteUserId}
          onSetConfirmDeleteUserId={setConfirmDeleteUserId}
          isSaving={isSavingUser}
          onClose={() => setEditingUser(null)}
          onSave={handleSaveUserEdits}
          onToggleBan={handleToggleBanUser}
          onDeleteUser={handleDeleteUser}
        />
      </motion.div>
    </motion.div>
  );
});
