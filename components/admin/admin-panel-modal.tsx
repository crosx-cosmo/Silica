'use client';

import * as React from 'react';
import {
  Shield,
  MessageSquare,
  Search,
  RefreshCw,
  ArrowUpRight,
  LogIn,
  Pencil,
  Trash2,
  X,
  Calendar,
  SlidersHorizontal,
  Plus,
  Download,
  Lock,
  Loader2,
  MoreHorizontal,
  CheckCircle2,
  Flame,
  KeyRound,
  Sun,
  Moon,
  Eye,
  EyeOff,
  Mail,
  ShieldCheck,
  Upload,
  Ban,
  AlertTriangle,
} from 'lucide-react';
import { Avatar } from '@/components/ui/avatar';
import { AdminBadge, isAdminUserProfile } from '@/components/ui/admin-badge';
import { ThemedSelect } from '@/components/ui/themed-select';
import { TurnstileWidget } from '@/components/auth/turnstile-widget';
import {
  SUPER_ADMIN_EMAIL,
  ADMIN_PORTAL_UNLOCKED_STORAGE_KEY,
} from '@/components/auth/auth-provider';
import { useAuth } from '@/hooks/use-auth';
import { motion, AnimatePresence } from 'motion/react';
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
import { toast } from 'sonner';

export type AdminTabId =
  | 'dashboard'
  | 'users'
  | 'conversations'
  | 'stories_calls'
  | 'reports'
  | 'system';

export type AdminThemeMode = 'dark' | 'light';

const ADMIN_THEME_STORAGE_KEY = 'silica_admin_mode_v1';

interface AdminPanelModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialTab?: AdminTabId;
  onStartDirectChatWithUser?: (targetUser: UserProfile) => void;
}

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

  // Dedicated Admin Login Page state inside Admin Panel (never pre-filled)
  const [adminEmailInput, setAdminEmailInput] = React.useState<string>('');
  const [adminPasswordInput, setAdminPasswordInput] = React.useState<string>('');
  const [showAdminPassword, setShowAdminPassword] =
    React.useState<boolean>(false);
  const [isAdminAuthSubmitting, setIsAdminAuthSubmitting] =
    React.useState<boolean>(false);
  const [isAdminGoogleSubmitting, setIsAdminGoogleSubmitting] =
    React.useState<boolean>(false);
  const [adminLoginError, setAdminLoginError] = React.useState<string | null>(
    null
  );
  const [adminTurnstileToken, setAdminTurnstileToken] = React.useState<string | null>(
    null
  );
  const [isAdminPortalUnlocked, setIsAdminPortalUnlocked] =
    React.useState<boolean>(() => {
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
    });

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

  const [adminMode, setAdminMode] = React.useState<AdminThemeMode>(() => {
    if (typeof window !== 'undefined') {
      const saved = window.localStorage.getItem(ADMIN_THEME_STORAGE_KEY);
      if (saved === 'light' || saved === 'dark') {
        return saved;
      }
    }
    return 'dark';
  });

  const handleToggleAdminMode = (nextMode: AdminThemeMode) => {
    setAdminMode(nextMode);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(ADMIN_THEME_STORAGE_KEY, nextMode);
    }
  };

  const isLight = adminMode === 'light';

  const [activeTab, setActiveTab] = React.useState<AdminTabId>(initialTab);
  const [isLoading, setIsLoading] = React.useState<boolean>(false);
  const [users, setUsers] = React.useState<AdminUserRecord[]>([]);
  const [conversations, setConversations] = React.useState<AdminConversationRecord[]>([]);
  const [stories, setStories] = React.useState<AdminStoryRecord[]>([]);
  const [calls, setCalls] = React.useState<AdminCallRecord[]>([]);
  const [reports, setReports] = React.useState<AdminReportRecord[]>([]);
  const [bans, setBans] = React.useState<AdminBanRecord[]>([]);

  // Search & filter states
  const [globalSearch, setGlobalSearch] = React.useState('');
  const [quickCommandInput, setQuickCommandInput] = React.useState('');

  // Selected Conversation in Inspector
  const [selectedConvId, setSelectedConvId] = React.useState<string | null>(null);

  // User Edit Modal state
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
  const [confirmDeleteUserId, setConfirmDeleteUserId] = React.useState<string | null>(null);
  const [isSavingUser, setIsSavingUser] = React.useState(false);
  const [clearingUserDataId, setClearingUserDataId] = React.useState<string | null>(null);
  const [selectedClearUserId, setSelectedClearUserId] = React.useState<string>('');
  const avatarFileInputRef = React.useRef<HTMLInputElement | null>(null);

  React.useEffect(() => {
    if (open && initialTab) {
      queueMicrotask(() => {
        setActiveTab(initialTab);
      });
    }
  }, [open, initialTab]);

  const isSuperAdminAuthorized = Boolean(
    isAdmin &&
      (user?.emailVerified ||
        user?.providerIds?.includes('google.com'))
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
      const userMap = new Map<string, UserProfile>(fetchedUsers.map((u) => [u.id, u]));

      const [fetchedConvs, fetchedStories, fetchedCalls, fetchedReports, fetchedBans] =
        await Promise.all([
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
        const errText = res.error || 'Authentication failed. Please check your credentials.';
        setAdminLoginError(errText);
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

  const selectedConversation = React.useMemo(
    () => conversations.find((c) => c.id === selectedConvId) || null,
    [conversations, selectedConvId]
  );

  // Memoized filtered collections & telemetry so typing in inputs never recalculates dates or arrays
  const filteredUsers = React.useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) =>
        u.display_name.toLowerCase().includes(q) ||
        u.username.toLowerCase().includes(q) ||
        (u.email || '').toLowerCase().includes(q) ||
        u.id.toLowerCase().includes(q)
    );
  }, [users, globalSearch]);

  const filteredConversations = React.useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter((c) => {
      const title = c.isGroup
        ? c.groupName || 'Group'
        : c.participantProfiles.map((p) => `${p.display_name} @${p.username}`).join(' ');
      return (
        title.toLowerCase().includes(q) ||
        c.id.toLowerCase().includes(q) ||
        (c.lastMessagePreview || '').toLowerCase().includes(q)
      );
    });
  }, [conversations, globalSearch]);

  const {
    onlineUsersCount,
    directChatsCount,
    groupChatsCount,
    discoverableCount,
    totalRecords,
    chartColumns,
    heatmapDays,
    heatmapMatrix,
  } = React.useMemo(() => {
    const onlineCount = users.filter((u) => u.liveStatus === 'online').length;
    const directCount = conversations.filter((c) => !c.isGroup).length;
    const groupCount = conversations.filter((c) => c.isGroup).length;
    const discCount = users.filter((u) => u.isDiscoverable !== false).length;
    const total = users.length + conversations.length + stories.length + calls.length;
    const maxMetric = Math.max(
      1,
      users.length,
      conversations.length,
      stories.length,
      calls.length
    );

    const cols = [
      {
        label: 'Users',
        count: users.length,
        pct: users.length > 0 ? Math.max(16, Math.round((users.length / maxMetric) * 100)) : 8,
        active: false,
      },
      {
        label: 'Online',
        count: onlineCount,
        pct: onlineCount > 0 ? Math.max(16, Math.round((onlineCount / maxMetric) * 100)) : 8,
        active: false,
      },
      {
        label: 'Direct',
        count: directCount,
        pct: directCount > 0 ? Math.max(16, Math.round((directCount / maxMetric) * 100)) : 8,
        active: true,
      },
      {
        label: 'Groups',
        count: groupCount,
        pct: groupCount > 0 ? Math.max(16, Math.round((groupCount / maxMetric) * 100)) : 8,
        active: false,
      },
      {
        label: 'Stories',
        count: stories.length,
        pct:
          stories.length > 0 ? Math.max(16, Math.round((stories.length / maxMetric) * 100)) : 8,
        active: false,
      },
      {
        label: 'Calls',
        count: calls.length,
        pct: calls.length > 0 ? Math.max(16, Math.round((calls.length / maxMetric) * 100)) : 8,
        active: false,
      },
      {
        label: 'Reports',
        count: reports.length,
        pct:
          reports.length > 0
            ? Math.min(100, Math.max(20, reports.length * 16))
            : 8,
        active: false,
      },
    ];

    const days = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
    const grid = Array.from({ length: 4 }, () => Array(7).fill(0));
    const activityTimestamps: string[] = [
      ...users.map((u) => u.created_at || u.updated_at || ''),
      ...conversations.map((c) => c.updatedAt || c.createdAt || ''),
      ...stories.map((s) => s.createdAt || ''),
      ...calls.map((cl) => cl.createdAt || ''),
    ].filter(Boolean);

    for (const ts of activityTimestamps) {
      const d = new Date(ts);
      if (!Number.isNaN(d.getTime())) {
        const dayIdx = d.getDay();
        const slotIdx = Math.min(3, Math.floor(d.getHours() / 6));
        grid[slotIdx][dayIdx] += 1;
      }
    }

    const maxCell = Math.max(1, ...grid.flat());
    const matrix = grid.map((row) =>
      row.map((count) => (count === 0 ? 0.15 : Math.min(1, 0.3 + (count / maxCell) * 0.7)))
    );

    return {
      onlineUsersCount: onlineCount,
      directChatsCount: directCount,
      groupChatsCount: groupCount,
      discoverableCount: discCount,
      totalRecords: total,
      chartColumns: cols,
      heatmapDays: days,
      heatmapMatrix: matrix,
    };
  }, [users, conversations, stories, calls, reports.length]);

  if (!open) return null;

  // Open Edit User drawer
  const handleOpenEditUser = (u: AdminUserRecord) => {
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
  };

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
          `Cleared @${u.username}'s data from databases (${res.deletedMessages} msgs, ${res.deletedStories} stories, ${res.deletedR2Files} media files wiped)`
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

  const handleExportAuditJson = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      exportedBy: user?.email || 'amalpradhan170@gmail.com',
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

  const getConversationTitle = (c: AdminConversationRecord) => {
    if (c.isGroup) return c.groupName || 'Encrypted Group';
    if (c.participantProfiles.length === 0) return c.id;
    return c.participantProfiles.map((p) => p.display_name).join(' ↔ ');
  };

  // Dynamic Theme Tokens for Premium Dark Mode & Premium White Mode
  const shellBg = isLight
    ? 'bg-[#FAF6F1] text-[#1C120B] border-[#E6D9CC] shadow-[0_32px_90px_rgba(60,35,18,0.22)]'
    : 'bg-[#110B07] text-[#FBF5EF] border-[#3A2416] shadow-[0_32px_90px_rgba(0,0,0,0.85)]';

  const headerBg = isLight
    ? 'border-[#E6D9CC] bg-[#FFFDF9]/95'
    : 'border-[#2C1B10] bg-[#160E09]/90';

  const cardBg = isLight
    ? 'border-[#E6D9CC] bg-white shadow-[0_10px_30px_rgba(120,72,32,0.06)]'
    : 'border-[#362215] bg-[#1B120C] shadow-lg';

  const subCardBg = isLight
    ? 'border-[#EAE0D5] bg-[#F7F1EA]'
    : 'border-[#2F1D12] bg-[#140D08]';

  const inputBg = isLight
    ? 'border-[#DFD1C3] bg-[#FBF8F4] text-[#1C120B] placeholder:text-[#967E6B] focus:border-[#E85D04]'
    : 'border-[#3E2718] bg-[#130C08] text-white placeholder:text-[#8E7360] focus:border-[#FF7A2F]';

  const pillBtnBg = isLight
    ? 'border-[#E2D4C5] bg-white text-[#4A3728] hover:border-[#E85D04] hover:text-[#1C120B]'
    : 'border-[#382316] bg-[#1B120C] text-[#DECAB9] hover:border-[#FF7A2F] hover:text-white';

  const textPrimary = isLight ? 'text-[#1C120B]' : 'text-white';
  const textSecondary = isLight ? 'text-[#6E5849]' : 'text-[#A88E7B]';
  const textAccent = isLight ? 'text-[#D94E04]' : 'text-[#FF8A4C]';

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.16, ease: 'easeOut' }}
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/80 p-0 sm:p-2.5 md:p-4 backdrop-blur-md"
    >
      {/* Main Executive Frame with Dual Dark / White Mood Support */}
      <motion.div
        initial={{ opacity: 0, scale: 0.985, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
        className={`relative flex h-full w-full max-w-[90rem] flex-col overflow-hidden sm:rounded-[2rem] border transition-colors duration-200 will-change-transform ${shellBg}`}
        style={{
          backgroundImage: isLight
            ? 'radial-gradient(ellipse at 18% 12%, rgba(255, 122, 47, 0.10), transparent 55%), radial-gradient(ellipse at 85% 88%, rgba(232, 93, 4, 0.08), transparent 55%)'
            : 'radial-gradient(ellipse at 18% 12%, rgba(232, 93, 4, 0.18), transparent 55%), radial-gradient(ellipse at 85% 88%, rgba(255, 107, 53, 0.14), transparent 55%)',
        }}
      >
        {/* =========================================================
            1. TOP NAVIGATION BAR (With Dark & White Mode Toggle)
           ========================================================= */}
        <header
          className={`flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3 sm:px-6 backdrop-blur-md shrink-0 transition-colors ${headerBg}`}
        >
          {/* Left: Orange Emblem + Brand Title + Navigation Pill Track */}
          <div className="flex items-center gap-3 overflow-x-auto no-scrollbar">
            <button
              type="button"
              onClick={() => setActiveTab('dashboard')}
              className="flex items-center gap-2.5 pr-1 cursor-pointer group"
              title="Admin Panel"
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#FF7B39] to-[#D94E04] text-white shadow-[0_0_20px_rgba(249,115,22,0.45)] transition-transform group-hover:scale-105">
                <Flame className="h-5 w-5" />
              </span>
              <span className={`hidden sm:inline-block text-sm font-extrabold tracking-tight ${textPrimary}`}>
                Admin Panel
              </span>
            </button>

            {isAdminPanelUnlocked && (
              <nav
                className={`flex items-center gap-1 rounded-full border p-1 ${
                  isLight
                    ? 'border-[#E4D6C8] bg-[#F3ECE4]'
                    : 'border-[#342014] bg-[#1B120C]'
                }`}
              >
                {(
                  [
                    { id: 'dashboard', label: 'Dashboard' },
                    { id: 'users', label: `Users & Profiles (${users.length})` },
                    {
                      id: 'conversations',
                      label: `Conversations (${conversations.length})`,
                    },
                    {
                      id: 'stories_calls',
                      label: `Stories & Calls (${stories.length + calls.length})`,
                    },
                    {
                      id: 'reports',
                      label: `Reports & Bans (${reports.filter((r) => r.status === 'open').length}/${bans.length})`,
                    },
                    { id: 'system', label: 'System Controls' },
                  ] as const
                ).map((tab) => {
                  const isActive = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveTab(tab.id)}
                      className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
                        isActive
                          ? 'bg-gradient-to-r from-[#FF7A2F] to-[#E85D04] text-white shadow-[0_4px_16px_rgba(232,93,4,0.4)]'
                          : isLight
                          ? 'text-[#5C4738] hover:text-[#1C120B] hover:bg-black/5'
                          : 'text-[#C8B3A4] hover:text-white hover:bg-white/5'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </nav>
            )}
          </div>

          {/* Right: Search + Dark/White Mode Toggle + Refresh + Admin Profile + Close */}
          <div className="flex items-center gap-2 ml-auto">
            {isAdminPanelUnlocked && (
              <div className="relative hidden xl:flex items-center">
                <Search className={`pointer-events-none absolute left-3 h-3.5 w-3.5 ${textSecondary}`} />
                <input
                  type="text"
                  value={globalSearch}
                  onChange={(e) => setGlobalSearch(e.target.value)}
                  placeholder="Search users, @handles, chats..."
                  className={`h-9 w-52 rounded-full border pl-8 pr-3 text-xs focus:outline-none ${inputBg}`}
                />
              </div>
            )}

            {/* Premium Dark & White Mode Segmented Toggle */}
            <div
              className={`inline-flex items-center rounded-full border p-0.5 ${
                isLight
                  ? 'border-[#E2D4C5] bg-[#F3ECE4]'
                  : 'border-[#382316] bg-[#1C120C]'
              }`}
              role="group"
              aria-label="Admin Panel Dark and White Mode Toggle"
            >
              <button
                type="button"
                onClick={() => handleToggleAdminMode('dark')}
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[0.6875rem] font-bold transition-all cursor-pointer ${
                  !isLight
                    ? 'bg-gradient-to-r from-[#FF7A2F] to-[#E85D04] text-white shadow-xs'
                    : 'text-[#6E5849] hover:text-[#1C120B]'
                }`}
                title="Switch Admin Panel to Premium Dark Mode"
              >
                <Moon className="h-3 w-3" />
                <span>Dark</span>
              </button>
              <button
                type="button"
                onClick={() => handleToggleAdminMode('light')}
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[0.6875rem] font-bold transition-all cursor-pointer ${
                  isLight
                    ? 'bg-gradient-to-r from-[#FF7A2F] to-[#E85D04] text-white shadow-xs'
                    : 'text-[#C8B3A4] hover:text-white'
                }`}
                title="Switch Admin Panel to Premium White Mode"
              >
                <Sun className="h-3 w-3" />
                <span>White</span>
              </button>
            </div>

            {isAdminPanelUnlocked && (
              <>
                <button
                  type="button"
                  onClick={() => void loadAllAdminData()}
                  disabled={isLoading}
                  className={`flex h-9 w-9 items-center justify-center rounded-full border transition-colors cursor-pointer ${pillBtnBg}`}
                  title="Refresh live platform data"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin text-[#FF7A2F]' : ''}`}
                  />
                </button>

                {/* Super Admin Profile Pill with Luxury Admin Badge */}
                <div
                  className={`hidden md:flex items-center gap-2.5 rounded-full border py-1 pl-1.5 pr-3 ${
                    isLight
                      ? 'border-[#E2D4C5] bg-white'
                      : 'border-[#382316] bg-[#1C120C]'
                  }`}
                >
                  <Avatar
                    size="xs"
                    src={profile?.avatar_url}
                    fallbackText={profile?.display_name || 'Amal Pradhan'}
                    status="online"
                    showStatus
                    className="h-7 w-7"
                  />
                  <div className="leading-tight">
                    <div className="flex items-center gap-1.5">
                      <p className={`text-[0.6875rem] font-bold truncate max-w-[7.1875rem] ${textPrimary}`}>
                        {profile?.display_name || 'Amal Pradhan'}
                      </p>
                      <AdminBadge size="xs" showVerifiedIcon={false} />
                    </div>
                    <p className={`text-[0.59375rem] font-semibold ${textAccent}`}>
                      {SUPER_ADMIN_EMAIL}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    if (typeof window !== 'undefined') {
                      try {
                        window.sessionStorage.removeItem(
                          ADMIN_PORTAL_UNLOCKED_STORAGE_KEY
                        );
                      } catch {
                        // Ignore storage error
                      }
                    }
                    setIsAdminPortalUnlocked(false);
                    setAdminEmailInput('');
                    setAdminPasswordInput('');
                    setAdminLoginError(null);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer ${pillBtnBg}`}
                  title="Lock Admin Panel and return to Admin Login Page"
                >
                  <Lock className="h-3.5 w-3.5 text-[#FF7A2F]" />
                  <span className="hidden sm:inline">Lock</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => onOpenChange(false)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-bold transition-colors cursor-pointer ${pillBtnBg}`}
            >
              <X className="h-3.5 w-3.5 text-[#FF7A2F]" />
              <span>Close</span>
            </button>
          </div>
        </header>

        {/* =========================================================
            DEDICATED ADMIN LOGIN PAGE (Zero Hardcoded / Pre-filled Credentials)
           ========================================================= */}
        {!isAdminPanelUnlocked ? (
          <div className="flex flex-1 items-center justify-center overflow-y-auto p-4 sm:p-8">
            <motion.div
              initial={{ opacity: 0, scale: 0.97, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              className={`w-full max-w-[28.75rem] rounded-[2rem] border p-6 sm:p-8 transition-colors will-change-transform ${cardBg}`}
            >
              {/* Top Luxury Emblem & Admin Badge */}
              <div className="flex flex-col items-center text-center">
                <div className="mb-3 flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-[#FF7B39] via-[#E85D04] to-[#B83B00] text-white shadow-[0_12px_32px_rgba(232,93,4,0.45)] ring-4 ring-[#FF7A2F]/20">
                  <Shield className="h-8 w-8" />
                </div>

                <div className="mb-2">
                  <AdminBadge size="md" />
                </div>

                <h1 className={`text-2xl font-extrabold tracking-tight ${textPrimary}`}>
                  Admin Console Login
                </h1>
                <p className={`mt-1 text-xs leading-relaxed ${textSecondary}`}>
                  Enter your authorized Admin credentials to unlock live platform
                  collections, user profile moderation, and safety controls.
                </p>
              </div>

              {/* Primary Google Sign-In for Authorized Admin */}
              <div className="mt-6">
                <button
                  type="button"
                  onClick={() => void handleAdminGoogleLogin()}
                  disabled={isAdminGoogleSubmitting || isAdminAuthSubmitting}
                  className={`flex h-11 w-full items-center justify-center gap-2.5 rounded-xl border px-4 text-xs font-extrabold transition-all active:scale-[0.99] disabled:opacity-60 cursor-pointer ${
                    isLight
                      ? 'border-[#DFD1C3] bg-white text-[#1C120B] hover:border-[#E85D04] hover:bg-[#FBF8F4] shadow-xs'
                      : 'border-[#4A3020] bg-[#1D130D] text-white hover:border-[#FF7A2F] hover:bg-[#261810]'
                  }`}
                >
                  {isAdminGoogleSubmitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin text-[#FF7A2F]" />
                      <span>Verifying Google Admin Account...</span>
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="h-4 w-4 text-[#FF7A2F]" />
                      <span>Continue with Google (Admin)</span>
                    </>
                  )}
                </button>

                <div className="mt-4 flex items-center gap-3">
                  <div className={`h-px flex-1 ${isLight ? 'bg-[#EAE0D5]' : 'bg-[#2F1D12]'}`} />
                  <span className={`text-[0.625rem] font-bold uppercase tracking-wider ${textSecondary}`}>
                    or sign in with email
                  </span>
                  <div className={`h-px flex-1 ${isLight ? 'bg-[#EAE0D5]' : 'bg-[#2F1D12]'}`} />
                </div>
              </div>

              {/* Admin Login Form */}
              <form
                onSubmit={handleAdminConsoleLoginSubmit}
                autoComplete="off"
                className="mt-4 space-y-4"
              >
                <div>
                  <label
                    className={`mb-1.5 block text-[0.6875rem] font-bold uppercase tracking-wider ${textSecondary}`}
                  >
                    Admin Email
                  </label>
                  <div className="relative flex items-center">
                    <Mail
                      className={`pointer-events-none absolute left-3.5 h-4 w-4 ${textSecondary}`}
                    />
                    <input
                      type="email"
                      required
                      autoComplete="off"
                      value={adminEmailInput}
                      onChange={(e) => setAdminEmailInput(e.target.value)}
                      placeholder="Enter admin email address"
                      className={`h-11 w-full rounded-xl border pl-10 pr-4 text-xs font-semibold focus:outline-none ${inputBg}`}
                    />
                  </div>
                </div>

                <div>
                  <label
                    className={`mb-1.5 block text-[0.6875rem] font-bold uppercase tracking-wider ${textSecondary}`}
                  >
                    Admin Password
                  </label>
                  <div className="relative flex items-center">
                    <KeyRound
                      className={`pointer-events-none absolute left-3.5 h-4 w-4 ${textSecondary}`}
                    />
                    <input
                      type={showAdminPassword ? 'text' : 'password'}
                      required
                      autoComplete="new-password"
                      value={adminPasswordInput}
                      onChange={(e) => setAdminPasswordInput(e.target.value)}
                      placeholder="Enter admin password"
                      className={`h-11 w-full rounded-xl border pl-10 pr-10 text-xs font-semibold focus:outline-none ${inputBg}`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowAdminPassword((prev) => !prev)}
                      className={`absolute right-3 p-1 ${textSecondary} hover:${textPrimary} cursor-pointer`}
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
                  <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs font-semibold text-red-500">
                    {adminLoginError}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={isAdminAuthSubmitting}
                  className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#FF7A2F] to-[#E85D04] px-5 text-xs font-extrabold text-white shadow-[0_8px_24px_rgba(232,93,4,0.45)] hover:brightness-110 active:scale-[0.99] disabled:opacity-60 transition-all cursor-pointer"
                >
                  {isAdminAuthSubmitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Verifying Admin Credentials...</span>
                    </>
                  ) : (
                    <>
                      <LogIn className="h-4 w-4" />
                      <span>Login to Admin Panel</span>
                    </>
                  )}
                </button>
              </form>

              {/* Security Notice (No Hardcoded Email/Password Exposed) */}
              <div
                className={`mt-5 rounded-2xl border p-3.5 text-[0.6875rem] leading-relaxed ${subCardBg}`}
              >
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className={`font-extrabold ${textPrimary}`}>
                    High Security Admin Gate
                  </span>
                  <AdminBadge size="xs" />
                </div>
                <p className={textSecondary}>
                  Protected by Live Authentication and Strict Access Rules.
                  Verified Super Admin sessions automatically synchronize across Silica
                  Chat with the official <strong className={textPrimary}>Admin</strong>{' '}
                  identity badge.
                </p>
              </div>
            </motion.div>
          </div>
        ) : (
          <>
            {/* =========================================================
                2. HERO SUB-HEADER (Title + Date Range + Filter + Export CTA)
               ========================================================= */}
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 pt-4 pb-2 sm:px-6 shrink-0">
          <div>
            <h1 className={`text-xl sm:text-2xl font-extrabold tracking-tight ${textPrimary}`}>
              {activeTab === 'dashboard' && 'Admin Panel Overview'}
              {activeTab === 'users' && 'User Directory & Moderation'}
              {activeTab === 'conversations' && 'Conversation & Thread Directory'}
              {activeTab === 'stories_calls' && 'Ephemeral Stories & High Quality Call Control'}
              {activeTab === 'reports' && 'Safety Reports & Banned Accounts'}
              {activeTab === 'system' && 'Platform Security & Master Controls'}
            </h1>
            <p className={`text-xs ${textSecondary}`}>
              Authorized Super Admin console — moderate accounts, stories, calls,
              and abuse wipes while E2EE private messages stay cryptographically protected.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div
              className={`hidden md:inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-medium ${pillBtnBg}`}
            >
              <Calendar className="h-3.5 w-3.5 text-[#FF7A2F]" />
              <span>Live Platform Overview</span>
            </div>

            <button
              type="button"
              onClick={() =>
                setActiveTab(activeTab === 'users' ? 'conversations' : 'users')
              }
              className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${pillBtnBg}`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5 text-[#FF7A2F]" />
              <span>Filter</span>
            </button>

            <button
              type="button"
              onClick={handleExportAuditJson}
              className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[#FF7A2F] to-[#E85D04] px-4 py-1.5 text-xs font-bold text-white shadow-[0_4px_18px_rgba(232,93,4,0.4)] hover:brightness-110 active:scale-95 transition-all cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Export Ledger</span>
            </button>
          </div>
        </div>

        {/* =========================================================
            3. SCROLLABLE MAIN WORKSPACE BODY
           ========================================================= */}
        <div className="flex-1 overflow-y-auto px-4 py-3 sm:px-6 sm:pb-6">
          {/* ---------------------------------------------------------
              TAB 1: DASHBOARD (Bento Grid with 100% Real Firestore Metrics)
             --------------------------------------------------------- */}
          {activeTab === 'dashboard' && (
            <div className="space-y-4">
              {/* TOP ROW: 7-col Split Hero Card (Chart + Quick Command Center) + 5-col 2x2 KPI Grid */}
              <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
                {/* Left 7 Columns: Combined Outer Container housing Live Firestore Bar Chart + Quick Command Card */}
                <div
                  className={`xl:col-span-7 grid grid-cols-1 gap-4 md:grid-cols-12 rounded-[1.75rem] border p-4 ${cardBg}`}
                >
                  {/* Sub-card 1 (7 cols): Live Firestore Collection Volume Vertical Bar Chart */}
                  <div className="md:col-span-7 flex flex-col justify-between pr-0 md:pr-2">
                    <div className="flex items-center justify-between">
                      <div>
                        <h2 className={`text-base font-bold ${textPrimary}`}>
                          Live Platform Activity
                        </h2>
                        <p className={`text-[0.6875rem] ${textSecondary}`}>
                          Real-time records across users, chats, stories &amp; calls
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveTab('conversations')}
                        className={`flex h-8 w-8 items-center justify-center rounded-full border cursor-pointer ${pillBtnBg}`}
                        title="Inspect conversations"
                      >
                        <MoreHorizontal className="h-4 w-4" />
                      </button>
                    </div>

                    {/* Vertical Glowing Amber-Orange Bar Chart with Real Record Counter */}
                    <div className="relative my-4 flex h-48 items-end justify-between gap-2.5 pt-8 px-1">
                      <div
                        className={`absolute left-1/2 top-1 z-10 -translate-x-1/2 rounded-2xl border px-3.5 py-2 shadow-lg backdrop-blur-md ${
                          isLight
                            ? 'border-[#E6C7B2] bg-white/95'
                            : 'border-[#5A3721] bg-[#25170E]/95'
                        }`}
                      >
                        <p className={`text-[0.625rem] font-medium ${textSecondary}`}>
                          Total Live Platform Records
                        </p>
                        <div className="flex items-center gap-2 mt-0.5">
                          <span className={`font-mono text-sm font-extrabold ${textPrimary}`}>
                            {totalRecords.toLocaleString()}
                          </span>
                          <span className="rounded-full bg-emerald-500/20 px-1.5 py-0.5 font-mono text-[0.59375rem] font-bold text-emerald-600 dark:text-emerald-400">
                            LIVE
                          </span>
                        </div>
                      </div>

                      {chartColumns.map((col) => (
                        <div
                          key={col.label}
                          className="group flex flex-1 flex-col items-center gap-1.5 h-full justify-end"
                        >
                          <span className={`font-mono text-[0.625rem] font-bold ${textSecondary}`}>
                            {col.count}
                          </span>
                          <div
                            className={`relative flex w-full max-w-[1.625rem] flex-col items-center justify-end h-32 rounded-full p-0.5 overflow-hidden ${
                              isLight ? 'bg-[#F2E8DEC0]' : 'bg-[#24170F]'
                            }`}
                          >
                            <div
                              style={{ height: `${col.pct}%` }}
                              className={`w-full rounded-full transition-all duration-300 ${
                                col.active
                                  ? 'bg-gradient-to-t from-[#E85D04] via-[#FF7A2F] to-[#FFB703] shadow-[0_0_16px_rgba(255,122,47,0.65)]'
                                  : isLight
                                  ? 'bg-gradient-to-t from-[#D95B16] to-[#FF9B64] opacity-85 group-hover:opacity-100'
                                  : 'bg-gradient-to-t from-[#5A3219] to-[#B35820] opacity-80 group-hover:opacity-100'
                              }`}
                            />
                          </div>
                          <span
                            className={`text-[0.625rem] font-medium ${
                              col.active ? `font-bold ${textAccent}` : textSecondary
                            }`}
                          >
                            {col.label}
                          </span>
                        </div>
                      ))}
                    </div>

                    {/* Chart Bottom Legend */}
                    <div
                      className={`flex items-center gap-5 border-t pt-2.5 text-[0.6875rem] ${
                        isLight
                          ? 'border-[#EAE0D5] text-[#6E5849]'
                          : 'border-[#2E1C11] text-[#C7B09E]'
                      }`}
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <span className="h-2.5 w-2.5 rounded-full bg-[#FF7A2F]" />
                        <span>Active Threads</span>
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span
                          className={`h-2.5 w-2.5 rounded-full ${
                            isLight ? 'bg-[#D95B16]' : 'bg-[#6E4023]'
                          }`}
                        />
                        <span>Collection Records</span>
                      </span>
                    </div>
                  </div>

                  {/* Sub-card 2 (5 cols): Quick Command Center Card */}
                  <div
                    className={`md:col-span-5 flex flex-col justify-between rounded-2xl border p-4 ${
                      isLight
                        ? 'border-[#EAD6C7] bg-gradient-to-b from-[#FFF7F1] to-[#F7ECE2]'
                        : 'border-[#472B1A] bg-gradient-to-b from-[#29180E] to-[#1A100A]'
                    }`}
                  >
                    <div className="flex flex-col items-center text-center">
                      <div className="mb-2.5 flex h-12 w-12 items-center justify-center rounded-full bg-gradient-to-tr from-[#E85D04] via-[#FF7A2F] to-[#FFB703] shadow-[0_0_24px_rgba(255,122,47,0.55)] ring-4 ring-[#FF7A2F]/20">
                        <Shield className="h-5 w-5 text-white" />
                      </div>
                      <h3 className={`text-sm font-extrabold ${textPrimary}`}>
                        Admin Console
                      </h3>
                      <p className={`text-xs font-semibold ${textSecondary}`}>
                        Instant Override Controls
                      </p>
                    </div>

                    {/* 3 Action Tiles inside Command Card */}
                    <div className="my-3 space-y-1.5">
                      <button
                        type="button"
                        onClick={() => setActiveTab('users')}
                        className={`flex w-full items-center justify-between rounded-xl border px-3 py-2 text-left text-[0.6875rem] font-semibold transition-all cursor-pointer ${
                          isLight
                            ? 'border-[#E5D2C3] bg-white text-[#26170C] hover:border-[#E85D04]'
                            : 'border-[#4A2E1B] bg-[#24160D]/90 text-[#F5E8DD] hover:border-[#FF7A2F] hover:bg-[#2F1D12]'
                        }`}
                      >
                        <span className="truncate">Manage User Profiles, Bans &amp; Data</span>
                        <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-[#FF7A2F]" />
                      </button>

                      <button
                        type="button"
                        onClick={() => setActiveTab('conversations')}
                        className={`flex w-full items-center justify-between rounded-xl border px-3 py-2 text-left text-[0.6875rem] font-semibold transition-all cursor-pointer ${
                          isLight
                            ? 'border-[#E5D2C3] bg-white text-[#26170C] hover:border-[#E85D04]'
                            : 'border-[#4A2E1B] bg-[#24160D]/90 text-[#F5E8DD] hover:border-[#FF7A2F] hover:bg-[#2F1D12]'
                        }`}
                      >
                        <span className="truncate">
                          Manage Admin Conversations
                        </span>
                        <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-[#FF7A2F]" />
                      </button>

                      <button
                        type="button"
                        onClick={() => setActiveTab('stories_calls')}
                        className={`flex w-full items-center justify-between rounded-xl border px-3 py-2 text-left text-[0.6875rem] font-semibold transition-all cursor-pointer ${
                          isLight
                            ? 'border-[#E5D2C3] bg-white text-[#26170C] hover:border-[#E85D04]'
                            : 'border-[#4A2E1B] bg-[#24160D]/90 text-[#F5E8DD] hover:border-[#FF7A2F] hover:bg-[#2F1D12]'
                        }`}
                      >
                        <span className="truncate">Moderate 24h Stories &amp; Live Calls</span>
                        <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-[#FF7A2F]" />
                      </button>
                    </div>

                    {/* Quick Handle User Filter Input at Bottom of Card */}
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const q = quickCommandInput.trim().toLowerCase().replace(/^@/, '');
                        if (!q) return;
                        const found = users.find(
                          (u) =>
                            u.username.toLowerCase() === q ||
                            u.display_name.toLowerCase().includes(q) ||
                            (u.email || '').toLowerCase() === q
                        );
                        setGlobalSearch(quickCommandInput);
                        setActiveTab('users');
                        if (found) {
                          handleOpenEditUser(found);
                        }
                      }}
                      className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 ${
                        isLight
                          ? 'border-[#DFCDBF] bg-white'
                          : 'border-[#4E301D] bg-[#160D08]'
                      }`}
                    >
                      <input
                        type="text"
                        value={quickCommandInput}
                        onChange={(e) => setQuickCommandInput(e.target.value)}
                        placeholder="Type @username to inspect user..."
                        className={`flex-1 min-w-0 bg-transparent text-[0.6875rem] focus:outline-none ${
                          isLight
                            ? 'text-[#1C120B] placeholder:text-[#967E6B]'
                            : 'text-white placeholder:text-[#8E725E]'
                        }`}
                      />
                      <button
                        type="submit"
                        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-gradient-to-r from-[#FF7A2F] to-[#E85D04] text-white hover:brightness-110 cursor-pointer"
                        title="Find and edit user profile"
                      >
                        <Search className="h-3 w-3" />
                      </button>
                    </form>
                  </div>
                </div>

                {/* Right 5 Columns: 2x2 KPI Metric Cards Grid */}
                <div className="xl:col-span-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
                  {/* KPI 1: Total Registered Users */}
                  <div className={`flex flex-col justify-between rounded-[1.6rem] border p-4 ${cardBg}`}>
                    <div className="flex items-start justify-between">
                      <div>
                        <p className={`text-xs font-bold ${textPrimary}`}>Total Users</p>
                        <p className={`text-[0.65625rem] ${textSecondary}`}>
                          {onlineUsersCount} online right now
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveTab('users')}
                        className={`flex h-8 w-8 items-center justify-center rounded-full border cursor-pointer ${pillBtnBg}`}
                      >
                        <ArrowUpRight className="h-4 w-4" />
                      </button>
                    </div>
                    <div className="my-3">
                      <span className={`font-mono text-3xl font-extrabold tracking-tight ${textPrimary}`}>
                        {users.length}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-[0.6875rem]">
                      <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 font-mono text-[0.625rem] font-bold text-emerald-600 dark:text-emerald-400">
                        Active
                      </span>
                      <span className={textSecondary}>Directory synchronized</span>
                    </div>
                  </div>

                  {/* KPI 2: Total Encrypted Conversations */}
                  <div className={`flex flex-col justify-between rounded-[1.6rem] border p-4 ${cardBg}`}>
                    <div className="flex items-start justify-between">
                      <div>
                        <p className={`text-xs font-bold ${textPrimary}`}>Conversations</p>
                        <p className={`text-[0.65625rem] ${textSecondary}`}>
                          {directChatsCount} Direct · {groupChatsCount} Groups
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveTab('conversations')}
                        className={`flex h-8 w-8 items-center justify-center rounded-full border cursor-pointer ${pillBtnBg}`}
                      >
                        <ArrowUpRight className="h-4 w-4" />
                      </button>
                    </div>
                    <div className="my-3">
                      <span className={`font-mono text-3xl font-extrabold tracking-tight ${textPrimary}`}>
                        {conversations.length}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-[0.6875rem]">
                      <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 font-mono text-[0.625rem] font-bold text-emerald-600 dark:text-emerald-400">
                        Protected
                      </span>
                      <span className={textSecondary}>Full edit/delete override</span>
                    </div>
                  </div>

                  {/* KPI 3: Active 24h Stories */}
                  <div className={`flex flex-col justify-between rounded-[1.6rem] border p-4 ${cardBg}`}>
                    <div className="flex items-start justify-between">
                      <div>
                        <p className={`text-xs font-bold ${textPrimary}`}>24h Stories</p>
                        <p className={`text-[0.65625rem] ${textSecondary}`}>
                          Ephemeral photos, video &amp; voice
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveTab('stories_calls')}
                        className={`flex h-8 w-8 items-center justify-center rounded-full border cursor-pointer ${pillBtnBg}`}
                      >
                        <ArrowUpRight className="h-4 w-4" />
                      </button>
                    </div>
                    <div className="my-3">
                      <span className={`font-mono text-3xl font-extrabold tracking-tight ${textPrimary}`}>
                        {stories.length}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-[0.6875rem]">
                      <span className="rounded-full bg-[#FF7A2F]/20 px-2 py-0.5 font-mono text-[0.625rem] font-bold text-[#E85D04] dark:text-[#FF9254]">
                        Live 24h
                      </span>
                      <span className={textSecondary}>Instant story moderation</span>
                    </div>
                  </div>

                  {/* KPI 4: High Quality Voice & Video Calls */}
                  <div className={`flex flex-col justify-between rounded-[1.6rem] border p-4 ${cardBg}`}>
                    <div className="flex items-start justify-between">
                      <div>
                        <p className={`text-xs font-bold ${textPrimary}`}>High Quality Calls</p>
                        <p className={`text-[0.65625rem] ${textSecondary}`}>
                          Audio &amp; HD video call sessions
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveTab('stories_calls')}
                        className={`flex h-8 w-8 items-center justify-center rounded-full border cursor-pointer ${pillBtnBg}`}
                      >
                        <ArrowUpRight className="h-4 w-4" />
                      </button>
                    </div>
                    <div className="my-3">
                      <span className={`font-mono text-3xl font-extrabold tracking-tight ${textPrimary}`}>
                        {calls.length}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-[0.6875rem]">
                      <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 font-mono text-[0.625rem] font-bold text-emerald-600 dark:text-emerald-400">
                        HD Call
                      </span>
                      <span className={textSecondary}>Clear live connection</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* BOTTOM ROW: 3-Column Cards (Channel Demand + Activity Heatmap + Recent Users with 1-Click Login) */}
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                {/* Bottom-Left (4 cols): Channel Demand */}
                <div className={`lg:col-span-4 flex flex-col justify-between rounded-[1.75rem] border p-5 ${cardBg}`}>
                  <div className="flex items-start justify-between">
                    <div>
                      <h3 className={`text-base font-bold ${textPrimary}`}>Channel Demand</h3>
                      <p className={`text-[0.6875rem] ${textSecondary}`}>
                        Protected workload distribution
                      </p>
                    </div>
                    <span
                      className={`flex h-8 w-8 items-center justify-center rounded-full border ${
                        isLight
                          ? 'border-[#E6D6C7] bg-[#FFF5ED] text-[#E85D04]'
                          : 'border-[#3F2819] bg-[#251810] text-[#FF8A4C]'
                      }`}
                    >
                      <Lock className="h-3.5 w-3.5" />
                    </span>
                  </div>

                  <div className="my-5 space-y-4">
                    <div>
                      <div className="mb-1.5 flex items-center justify-between text-xs">
                        <span className={`font-semibold ${textPrimary}`}>
                          Direct Private Chats
                        </span>
                        <span className={`font-mono text-[0.6875rem] font-bold ${textAccent}`}>
                          {directChatsCount} threads
                        </span>
                      </div>
                      <div
                        className={`h-2.5 w-full overflow-hidden rounded-full ${
                          isLight ? 'bg-[#EFE5DB]' : 'bg-[#2A1B11]'
                        }`}
                      >
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-[#FF7A2F] to-[#FFB703]"
                          style={{
                            width: `${
                              conversations.length > 0
                                ? Math.round((directChatsCount / conversations.length) * 100)
                                : 0
                            }%`,
                          }}
                        />
                      </div>
                    </div>

                    <div>
                      <div className="mb-1.5 flex items-center justify-between text-xs">
                        <span className={`font-semibold ${textPrimary}`}>
                          Group Workspaces
                        </span>
                        <span className={`font-mono text-[0.6875rem] font-bold ${textAccent}`}>
                          {groupChatsCount} groups
                        </span>
                      </div>
                      <div
                        className={`h-2.5 w-full overflow-hidden rounded-full ${
                          isLight ? 'bg-[#EFE5DB]' : 'bg-[#2A1B11]'
                        }`}
                      >
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-[#E85D04] to-[#FF8A4C]"
                          style={{
                            width: `${
                              conversations.length > 0
                                ? Math.round((groupChatsCount / conversations.length) * 100)
                                : 0
                            }%`,
                          }}
                        />
                      </div>
                    </div>

                    <div>
                      <div className="mb-1.5 flex items-center justify-between text-xs">
                        <span className={`font-semibold ${textPrimary}`}>
                          Discoverable Profiles
                        </span>
                        <span className={`font-mono text-[0.6875rem] font-bold ${textAccent}`}>
                          {discoverableCount} / {users.length}
                        </span>
                      </div>
                      <div
                        className={`h-2.5 w-full overflow-hidden rounded-full ${
                          isLight ? 'bg-[#EFE5DB]' : 'bg-[#2A1B11]'
                        }`}
                      >
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-[#C84B00] to-[#FF7A2F]"
                          style={{
                            width: `${
                              users.length > 0
                                ? Math.round((discoverableCount / users.length) * 100)
                                : 0
                            }%`,
                          }}
                        />
                      </div>
                    </div>
                  </div>

                  <div
                    className={`grid grid-cols-2 gap-3 border-t pt-3.5 ${
                      isLight ? 'border-[#EAE0D5]' : 'border-[#2E1C11]'
                    }`}
                  >
                    <div>
                      <p className={`text-[0.65625rem] ${textSecondary}`}>Protection Level</p>
                      <p className={`font-mono text-sm font-extrabold mt-0.5 ${textPrimary}`}>
                        High Security
                      </p>
                    </div>
                    <div>
                      <p className={`text-[0.65625rem] ${textSecondary}`}>Admin Bypass</p>
                      <p className="font-mono text-sm font-extrabold text-emerald-600 dark:text-emerald-400 mt-0.5">
                        100% Unlocked
                      </p>
                    </div>
                  </div>
                </div>

                {/* Bottom-Center (3 cols): Activity Time Tracking Matrix Card */}
                <div className={`lg:col-span-3 flex flex-col justify-between rounded-[1.75rem] border p-5 ${cardBg}`}>
                  <div>
                    <div className="flex items-center justify-between">
                      <h3 className={`text-sm font-bold ${textPrimary}`}>
                        Activity Time Tracking
                      </h3>
                      <button
                        type="button"
                        onClick={handleExportAuditJson}
                        className={`${textSecondary} hover:${textPrimary} cursor-pointer`}
                        title="Export report"
                      >
                        <MoreHorizontal className="h-4 w-4" />
                      </button>
                    </div>
                    <div className="mt-1.5 flex items-center gap-2">
                      <span className={`font-mono text-2xl font-extrabold ${textPrimary}`}>
                        {totalRecords}
                      </span>
                      <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 font-mono text-[0.625rem] font-bold text-emerald-600 dark:text-emerald-400">
                        Events
                      </span>
                    </div>
                  </div>

                  {/* 7x4 Glowing Orange Heatmap Grid */}
                  <div className="my-4">
                    <div className={`mb-1.5 grid grid-cols-7 gap-1.5 text-center text-[0.625rem] font-bold ${textSecondary}`}>
                      {heatmapDays.map((d, idx) => (
                        <span key={idx}>{d}</span>
                      ))}
                    </div>
                    <div className="space-y-1.5">
                      {heatmapMatrix.map((row, rIdx) => (
                        <div key={rIdx} className="grid grid-cols-7 gap-1.5">
                          {row.map((intensity, cIdx) => (
                            <div
                              key={cIdx}
                              className="h-6 rounded-lg transition-transform hover:scale-105"
                              style={{
                                backgroundColor:
                                  intensity >= 0.85
                                    ? '#FF6B2B'
                                    : intensity >= 0.6
                                    ? '#E05A1B'
                                    : intensity >= 0.35
                                    ? isLight
                                      ? '#F5B895'
                                      : '#7C3214'
                                    : isLight
                                    ? '#EFE5DB'
                                    : '#2D1A10',
                              }}
                              title={`Activity density: ${Math.round(intensity * 100)}%`}
                            />
                          ))}
                        </div>
                      ))}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleExportAuditJson}
                    className={`w-full rounded-full border py-2 text-xs font-bold transition-colors cursor-pointer ${pillBtnBg}`}
                  >
                    Create Audit Report
                  </button>
                </div>

                {/* Bottom-Right (5 cols): Recent Users & 1-Click Passwordless Login */}
                <div className={`lg:col-span-5 flex flex-col justify-between rounded-[1.75rem] border p-5 ${cardBg}`}>
                  <div>
                    <div className="mb-3 flex items-center justify-between">
                      <div>
                        <h3 className={`text-base font-bold ${textPrimary}`}>
                          Recent Accounts &amp; Moderation
                        </h3>
                        <p className={`text-[0.6875rem] ${textSecondary}`}>
                          Inspect profiles, handles, and account status
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveTab('users')}
                        className={`rounded-full border px-3 py-1 text-[0.6875rem] font-semibold cursor-pointer ${pillBtnBg}`}
                      >
                        See all ({users.length})
                      </button>
                    </div>

                    {/* User Rows with Manage Control */}
                    <div className="space-y-2.5 max-h-[13.125rem] overflow-y-auto pr-1">
                      {users.slice(0, 4).map((u) => {
                        return (
                          <div
                            key={u.id}
                            className={`flex items-center justify-between gap-2.5 rounded-2xl border px-3 py-2 transition-colors ${subCardBg}`}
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
                                  <p className={`truncate text-xs font-bold ${textPrimary}`}>
                                    {u.display_name}
                                  </p>
                                  {isAdminUserProfile(u, u.email) && (
                                    <AdminBadge size="xs" showVerifiedIcon={false} />
                                  )}
                                </div>
                                <p className={`truncate text-[0.65625rem] ${textSecondary}`}>
                                  @{u.username} {u.email ? `· ${u.email}` : ''}
                                </p>
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <span
                                className={`hidden sm:inline-flex items-center rounded-full px-2 py-0.5 text-[0.625rem] font-bold ${
                                  u.liveStatus === 'online'
                                    ? 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-400'
                                    : isLight
                                    ? 'bg-[#EAE0D5] text-[#5C4738]'
                                    : 'bg-[#2C1C12] text-[#C8B2A0]'
                                }`}
                              >
                                {u.liveStatus === 'online' ? 'Online' : 'Verified'}
                              </span>

                              <button
                                type="button"
                                onClick={() => handleOpenEditUser(u)}
                                className="inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-[#FF7A2F] to-[#E85D04] px-3 py-1 text-[0.6875rem] font-bold text-white shadow-[0_2px_10px_rgba(232,93,4,0.35)] hover:brightness-110 transition-all cursor-pointer"
                                title={`Moderate or edit ${u.display_name}'s profile`}
                              >
                                <Pencil className="h-3 w-3" />
                                <span>Manage</span>
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Bottom Infrastructure Pipeline Bar */}
                  <div
                    className={`mt-4 flex items-center justify-between rounded-2xl border px-4 py-2.5 text-[0.6875rem] ${subCardBg}`}
                  >
                    <div className="flex items-center gap-2">
                      <span className="h-2.5 w-2.5 rounded-full bg-[#FF7A2F] shadow-[0_0_8px_#FF7A2F]" />
                      <span className={`font-bold ${textPrimary}`}>Access Rules</span>
                    </div>
                    <div
                      className={`mx-3 flex-1 border-t border-dashed ${
                        isLight ? 'border-[#D9C7B8]' : 'border-[#5A3822]'
                      }`}
                    />
                    <span className="rounded-full bg-[#FF7A2F]/15 px-2.5 py-0.5 font-mono text-[0.625rem] font-bold text-[#E85D04] dark:text-[#FF9357]">
                      Admin Moderation Active
                    </span>
                    <div
                      className={`mx-3 flex-1 border-t border-dashed ${
                        isLight ? 'border-[#D9C7B8]' : 'border-[#5A3822]'
                      }`}
                    />
                    <div className="flex items-center gap-2">
                      <span className={`font-bold ${textPrimary}`}>High Security &amp; Cloud Storage</span>
                      <span className="h-2.5 w-2.5 rounded-full bg-emerald-500 shadow-[0_0_8px_#34d399]" />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ---------------------------------------------------------
              TAB 2: USERS & 1-CLICK PASSWORDLESS LOGIN
             --------------------------------------------------------- */}
          {activeTab === 'users' && (
            <div className="space-y-4">
              <div className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4 ${cardBg}`}>
                <div className="relative flex-1 min-w-[15rem]">
                  <Search className={`pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 ${textSecondary}`} />
                  <input
                    type="text"
                    value={globalSearch}
                    onChange={(e) => setGlobalSearch(e.target.value)}
                    placeholder="Filter users by display name, @username, email, or UID..."
                    className={`h-10 w-full rounded-xl border pl-10 pr-4 text-xs focus:outline-none ${inputBg}`}
                  />
                </div>
                <div className={`flex items-center gap-2 text-xs ${textSecondary}`}>
                  <span>
                    Showing <strong className={textPrimary}>{filteredUsers.length}</strong>{' '}
                    registered accounts
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
                {filteredUsers.map((u) => {
                  const userBan = bansByUid.get(u.id);
                  return (
                    <div
                      key={u.id}
                      className={`flex flex-col justify-between rounded-[1.5rem] border p-4 transition-all ${
                        userBan ? 'border-red-500/45' : ''
                      } ${cardBg}`}
                    >
                      <div>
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
                                <h3 className={`truncate text-sm font-bold ${textPrimary}`}>
                                  {u.display_name}
                                </h3>
                                {isAdminUserProfile(u, u.email) && (
                                  <AdminBadge size="xs" />
                                )}
                                {userBan && (
                                  <span className="rounded-full bg-red-500/20 px-2 py-0.5 text-[0.59375rem] font-bold text-red-500">
                                    Banned
                                  </span>
                                )}
                              </div>
                              <p className={`truncate text-xs font-semibold ${textAccent}`}>
                                @{u.username}
                              </p>
                              <p className={`truncate text-[0.6875rem] ${textSecondary}`}>
                                {u.email || 'Private email'}
                              </p>
                            </div>
                          </div>

                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[0.625rem] font-bold ${
                              u.liveStatus === 'online'
                                ? 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-400'
                                : u.liveStatus === 'away'
                                ? 'bg-amber-500/20 text-amber-600 dark:text-amber-300'
                                : isLight
                                ? 'bg-[#EFE6DC] text-[#6E5849]'
                                : 'bg-[#291A10] text-[#AD9380]'
                            }`}
                          >
                            {u.liveStatus}
                          </span>
                        </div>

                        {u.bio && (
                          <p className={`mt-2.5 line-clamp-2 rounded-xl border px-3 py-1.5 text-[0.6875rem] ${subCardBg} ${textSecondary}`}>
                            {u.bio}
                          </p>
                        )}

                        <div className={`mt-2.5 flex flex-wrap items-center gap-2 text-[0.625rem] font-mono ${textSecondary}`}>
                          <span>UID: {u.id.slice(0, 12)}...</span>
                          <span>·</span>
                          <span>
                            Receipts: {u.read_receipts_enabled !== false ? 'On' : 'Off'}
                          </span>
                        </div>
                      </div>

                      {/* Action Buttons Row */}
                      <div
                        className={`mt-4 flex flex-wrap items-center gap-2 border-t pt-3 ${
                          isLight ? 'border-[#EAE0D5]' : 'border-[#2D1C11]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => handleOpenEditUser(u)}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[#FF7A2F] to-[#E85D04] px-3 py-2 text-xs font-bold text-white shadow-[0_4px_14px_rgba(232,93,4,0.35)] hover:brightness-110 active:scale-95 transition-all cursor-pointer"
                          title="Edit user profile, handle, bio & status"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          <span>Edit Profile &amp; Status</span>
                        </button>

                        {onStartDirectChatWithUser && (
                          <button
                            type="button"
                            onClick={() => {
                              onStartDirectChatWithUser(u);
                              onOpenChange(false);
                            }}
                            className={`inline-flex items-center justify-center rounded-xl border p-2 cursor-pointer ${pillBtnBg}`}
                            title={`Open direct chat with ${u.display_name}`}
                          >
                            <MessageSquare className="h-3.5 w-3.5" />
                          </button>
                        )}

                        {confirmDeleteUserId === u.id ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => void handleDeleteUser(u)}
                              className="rounded-xl bg-red-600 px-2.5 py-2 text-[0.6875rem] font-bold text-white hover:bg-red-700 cursor-pointer"
                            >
                              Confirm
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteUserId(null)}
                              className={`rounded-xl border px-2 py-2 text-[0.6875rem] font-semibold cursor-pointer ${pillBtnBg}`}
                            >
                              No
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteUserId(u.id)}
                            className="inline-flex items-center justify-center rounded-xl border border-red-500/30 bg-red-500/10 p-2 text-red-500 hover:bg-red-500/20 cursor-pointer"
                            title="Delete user profile"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}

                        <button
                          type="button"
                          disabled={clearingUserDataId === u.id}
                          onClick={() => void handleClearUserData(u)}
                          className="w-full mt-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3 py-1.5 text-[0.6875rem] font-bold text-rose-600 hover:bg-rose-500/20 dark:text-rose-300 disabled:opacity-50 cursor-pointer"
                          title="Permanently wipe this user's messages, stories, cloud media, friendships & profile from databases"
                        >
                          {clearingUserDataId === u.id ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <Trash2 className="h-3 w-3" />
                          )}
                          <span>Clear User&apos;s Data From Databases</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ---------------------------------------------------------
              TAB 3: ALL CHATS & UNIVERSAL MESSAGE CONTROL (EDIT / DELETE / FORWARD / INJECT)
             --------------------------------------------------------- */}
          {activeTab === 'conversations' && (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 h-[calc(100dvh-230px)] min-h-[32.5rem]">
              {/* Left Pane (4 cols): All Platform Conversations */}
              <div className={`lg:col-span-4 flex flex-col overflow-hidden rounded-[1.5rem] border ${cardBg}`}>
                <div
                  className={`border-b p-3.5 ${
                    isLight ? 'border-[#EAE0D5]' : 'border-[#2D1C11]'
                  }`}
                >
                  <div className="flex items-center justify-between mb-2">
                    <h3 className={`text-xs font-bold uppercase tracking-wider ${textAccent}`}>
                      All Platform Conversations ({filteredConversations.length})
                    </h3>
                  </div>
                  <div className="relative">
                    <Search className={`pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 ${textSecondary}`} />
                    <input
                      type="text"
                      value={globalSearch}
                      onChange={(e) => setGlobalSearch(e.target.value)}
                      placeholder="Filter chats by member or message..."
                      className={`h-9 w-full rounded-xl border pl-9 pr-3 text-xs focus:outline-none ${inputBg}`}
                    />
                  </div>
                </div>

                <div
                  className={`flex-1 overflow-y-auto divide-y ${
                    isLight ? 'divide-[#F0E6DC]' : 'divide-[#28190F]'
                  }`}
                >
                  {filteredConversations.map((c) => {
                    const isSelected = c.id === selectedConvId;
                    const title = getConversationTitle(c);
                    return (
                      <div
                        key={c.id}
                        onClick={() => setSelectedConvId(c.id)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setSelectedConvId(c.id);
                          }
                        }}
                        className={`flex items-center justify-between gap-2.5 p-3.5 transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-gradient-to-r from-[#FF7A2F]/20 to-[#E85D04]/10 border-l-4 border-l-[#FF7A2F]'
                            : isLight
                            ? 'hover:bg-[#FAF3EC]'
                            : 'hover:bg-[#23160E]'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`rounded-md px-1.5 py-0.5 font-mono text-[0.59375rem] font-bold ${
                                isLight
                                  ? 'bg-[#FFF0E5] text-[#D94E04]'
                                  : 'bg-[#2D1C11] text-[#FF8A4C]'
                              }`}
                            >
                              {c.isGroup ? 'GROUP' : 'DIRECT'}
                            </span>
                            <h4 className={`truncate text-xs font-bold ${textPrimary}`}>
                              {title}
                            </h4>
                          </div>
                          <p className={`mt-1 truncate text-[0.6875rem] ${textSecondary}`}>
                            {c.lastMessagePreview || 'No messages yet'}
                          </p>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5">
                            {c.participantProfiles.slice(0, 3).map((p) => (
                              <span
                                key={p.id}
                                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[0.59375rem] font-semibold ${
                                  isLight
                                    ? 'bg-[#F2E8DE] text-[#4A3728]'
                                    : 'bg-[#29190F] text-[#E8D5C5]'
                                }`}
                              >
                                @{p.username}
                              </span>
                            ))}
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={async (e) => {
                            e.stopPropagation();
                            const ok = await adminDeleteConversation(c.id);
                            if (ok) {
                              toast.success('Conversation deleted');
                              setConversations((prev) =>
                                prev.filter((item) => item.id !== c.id)
                              );
                              if (selectedConvId === c.id) {
                                setSelectedConvId(null);
                              }
                            }
                          }}
                          className={`rounded-lg p-1.5 ${textSecondary} hover:bg-red-500/15 hover:text-red-500`}
                          title="Delete entire conversation"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Right Pane (8 cols): Decrypted Message Inspector + Edit/Delete/Forward/Send-As Controls */}
              <div className={`lg:col-span-8 flex flex-col overflow-hidden rounded-[1.5rem] border ${cardBg}`}>
                {selectedConversation ? (
                  <>
                    {/* Inspector Top Bar */}
                    <div
                      className={`flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3 ${
                        isLight
                          ? 'border-[#EAE0D5] bg-[#FBF7F2]'
                          : 'border-[#2D1C11] bg-[#160E09]'
                      }`}
                    >
                      <div>
                        <h3 className={`text-sm font-bold ${textPrimary}`}>
                          {getConversationTitle(selectedConversation)}
                        </h3>
                        <p className={`text-[0.6875rem] font-mono ${textSecondary}`}>
                          ID: {selectedConversation.id} · E2EE protected thread
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {selectedConversation.participantProfiles.map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => handleOpenEditUser(p as AdminUserRecord)}
                            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[0.65625rem] font-bold cursor-pointer ${pillBtnBg}`}
                            title={`Edit ${p.display_name} (@${p.username})`}
                          >
                            <span>@{p.username}</span>
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* E2EE Thread Protection View */}
                    <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
                      <div className={`flex h-48 flex-col items-center justify-center px-6 text-center text-xs ${textSecondary}`}>
                        <Lock className="h-8 w-8 mb-2.5 text-emerald-500/70" />
                        <p className={`font-semibold ${textPrimary}`}>
                          End-to-End Encrypted Thread Protected
                        </p>
                        <p className="mt-1 max-w-md leading-relaxed">
                          Private message contents remain encrypted between participants. Admins can review reported accounts, manage bans, edit public profiles, or delete compromised threads.
                        </p>
                      </div>
                    </div>
                  </>
                ) : (
                  <div className={`flex flex-1 items-center justify-center text-xs ${textSecondary}`}>
                    Select a conversation on the left to inspect thread metadata or moderate abuse.
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ---------------------------------------------------------
              TAB 4: STORIES & LIVE CALLS CONTROL
             --------------------------------------------------------- */}
          {activeTab === 'stories_calls' && (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {/* Left: Active 24h Stories */}
              <div className={`rounded-[1.5rem] border p-5 ${cardBg}`}>
                <div className="mb-4 flex items-center justify-between">
                  <div>
                    <h3 className={`text-base font-bold ${textPrimary}`}>
                      24-Hour Ephemeral Stories ({stories.length})
                    </h3>
                    <p className={`text-xs ${textSecondary}`}>
                      Inspect or delete any user&apos;s story immediately
                    </p>
                  </div>
                </div>

                {stories.length === 0 ? (
                  <p className={`py-10 text-center text-xs ${textSecondary}`}>
                    No active stories in `/stories`.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {stories.map((st) => (
                      <div
                        key={st.id}
                        className={`flex items-center justify-between gap-3 rounded-2xl border p-3 ${subCardBg}`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <Avatar
                            size="sm"
                            src={st.avatarUrl}
                            fallbackText={st.displayName}
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <p className={`truncate text-xs font-bold ${textPrimary}`}>
                                {st.displayName} (@{st.username})
                              </p>
                              <span className="rounded bg-[#FF7A2F]/15 px-1.5 py-0.5 font-mono text-[0.59375rem] uppercase text-[#E85D04] dark:text-[#FF8A4C]">
                                {st.mediaType}
                              </span>
                            </div>
                            <p className={`mt-0.5 truncate text-[0.6875rem] ${textSecondary}`}>
                              {st.textContent || st.mediaUrl || 'Media story'}
                            </p>
                            <p className={`mt-0.5 font-mono text-[0.625rem] ${textSecondary}`}>
                              {st.viewerCount} views · {st.reactionCount} reactions
                            </p>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={async () => {
                            const ok = await adminDeleteStory(st.id);
                            if (ok) {
                              toast.success('Story deleted by Admin');
                              setStories((prev) => prev.filter((x) => x.id !== st.id));
                            }
                          }}
                          className="inline-flex items-center gap-1 rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-1.5 text-xs font-semibold text-red-500 hover:bg-red-500/20 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Delete</span>
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Right: WebRTC Audio & Video Call Sessions */}
              <div className={`rounded-[1.5rem] border p-5 ${cardBg}`}>
                <div className="mb-4 flex items-center justify-between">
                  <div>
                    <h3 className={`text-base font-bold ${textPrimary}`}>
                      High Quality Audio &amp; Video Calls ({calls.length})
                    </h3>
                    <p className={`text-xs ${textSecondary}`}>
                      Monitor or force-terminate any active call session
                    </p>
                  </div>
                </div>

                {calls.length === 0 ? (
                  <p className={`py-10 text-center text-xs ${textSecondary}`}>
                    No call sessions recorded in `/calls`.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {calls.map((c) => (
                      <div
                        key={c.id}
                        className={`flex items-center justify-between gap-3 rounded-2xl border p-3 ${subCardBg}`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="rounded bg-[#FF7A2F]/15 px-1.5 py-0.5 font-mono text-[0.59375rem] uppercase text-[#E85D04] dark:text-[#FF8A4C]">
                              {c.mode}
                            </span>
                            <p className={`truncate text-xs font-bold ${textPrimary}`}>
                              Caller: {c.callerName}
                            </p>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[0.59375rem] font-bold ${
                                c.status === 'ringing' || c.status === 'accepted'
                                  ? 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-400'
                                  : isLight
                                  ? 'bg-[#EAE0D5] text-[#6E5849]'
                                  : 'bg-[#2A1B11] text-[#A88E7B]'
                              }`}
                            >
                              {c.status}
                            </span>
                          </div>
                          <p className={`mt-1 font-mono text-[0.625rem] ${textSecondary}`}>
                            Conv: {c.conversationId} ·{' '}
                            {new Date(c.createdAt).toLocaleString()}
                          </p>
                        </div>

                        {c.status !== 'ended' && (
                          <button
                            type="button"
                            onClick={async () => {
                              const ok = await adminTerminateCall(c.id);
                              if (ok) {
                                toast.success('Call session terminated');
                                setCalls((prev) =>
                                  prev.map((item) =>
                                    item.id === c.id
                                      ? { ...item, status: 'ended' }
                                      : item
                                  )
                                );
                              }
                            }}
                            className="rounded-xl bg-red-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-red-700 cursor-pointer"
                          >
                            End Call
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ---------------------------------------------------------
              TAB 5: SAFETY REPORTS & BANNED ACCOUNTS
             --------------------------------------------------------- */}
          {activeTab === 'reports' && (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div className={`rounded-[1.5rem] border p-5 ${cardBg}`}>
                <div className="mb-4 flex items-center justify-between">
                  <div>
                    <h3 className={`text-base font-bold flex items-center gap-2 ${textPrimary}`}>
                      <AlertTriangle className="h-4 w-4 text-[#FF7A2F]" />
                      <span>Safety Reports ({reports.length})</span>
                    </h3>
                    <p className={`text-xs ${textSecondary}`}>
                      Review user-submitted reports and take moderation action
                    </p>
                  </div>
                </div>

                {reports.length === 0 ? (
                  <p className={`py-10 text-center text-xs ${textSecondary}`}>
                    No safety reports submitted.
                  </p>
                ) : (
                  <div className="space-y-2.5 max-h-[28rem] overflow-y-auto pr-1">
                    {reports.map((rep) => {
                      const target = usersByUid.get(rep.targetUserId);
                      const reporter = usersByUid.get(rep.reporterId);
                      return (
                        <div
                          key={rep.id}
                          className={`rounded-2xl border p-3.5 space-y-2 ${subCardBg}`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className={`text-xs font-bold ${textPrimary}`}>
                                Target: {target ? `${target.display_name} (@${target.username})` : rep.targetUserId}
                              </p>
                              <p className={`text-[0.6875rem] ${textSecondary}`}>
                                Reported by: {reporter ? `@${reporter.username}` : rep.reporterId} · {new Date(rep.createdAt).toLocaleString()}
                              </p>
                            </div>
                            <span
                              className={`shrink-0 rounded-full px-2 py-0.5 text-[0.625rem] font-bold uppercase ${
                                rep.status === 'open'
                                  ? 'bg-amber-500/20 text-amber-600 dark:text-amber-300'
                                  : rep.status === 'resolved'
                                  ? 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-400'
                                  : 'bg-slate-500/20 text-slate-500'
                              }`}
                            >
                              {rep.status}
                            </span>
                          </div>

                          <p className={`text-xs rounded-xl border px-3 py-2 ${cardBg} ${textPrimary}`}>
                            {rep.reason}
                          </p>

                          <div className="flex flex-wrap items-center gap-1.5 pt-1">
                            {target && (
                              <button
                                type="button"
                                onClick={() => handleOpenEditUser(target)}
                                className="inline-flex items-center gap-1 rounded-lg bg-[#FF7A2F]/15 px-2.5 py-1 text-[0.6875rem] font-bold text-[#E85D04] dark:text-[#FF9254] cursor-pointer"
                              >
                                <Pencil className="h-3 w-3" />
                                <span>Manage Profile</span>
                              </button>
                            )}
                            {rep.status !== 'resolved' && (
                              <button
                                type="button"
                                onClick={async () => {
                                  const res = await adminUpdateReportStatus(rep.id, 'resolved');
                                  if (res.success) {
                                    toast.success('Report marked resolved');
                                    setReports((prev) =>
                                      prev.map((r) => (r.id === rep.id ? { ...r, status: 'resolved' } : r))
                                    );
                                  }
                                }}
                                className="rounded-lg bg-emerald-500/15 px-2.5 py-1 text-[0.6875rem] font-bold text-emerald-600 dark:text-emerald-400 cursor-pointer"
                              >
                                Resolve
                              </button>
                            )}
                            {rep.status !== 'dismissed' && (
                              <button
                                type="button"
                                onClick={async () => {
                                  const res = await adminUpdateReportStatus(rep.id, 'dismissed');
                                  if (res.success) {
                                    toast.success('Report dismissed');
                                    setReports((prev) =>
                                      prev.map((r) => (r.id === rep.id ? { ...r, status: 'dismissed' } : r))
                                    );
                                  }
                                }}
                                className={`rounded-lg border px-2.5 py-1 text-[0.6875rem] font-semibold cursor-pointer ${pillBtnBg}`}
                              >
                                Dismiss
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={async () => {
                                const ok = await adminDeleteReport(rep.id);
                                if (ok) {
                                  toast.success('Report deleted');
                                  setReports((prev) => prev.filter((r) => r.id !== rep.id));
                                }
                              }}
                              className="ml-auto rounded-lg bg-red-500/10 p-1.5 text-red-500 hover:bg-red-500/20 cursor-pointer"
                              title="Delete report"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className={`rounded-[1.5rem] border p-5 ${cardBg}`}>
                <div className="mb-4">
                  <h3 className={`text-base font-bold flex items-center gap-2 ${textPrimary}`}>
                    <Ban className="h-4 w-4 text-red-500" />
                    <span>Banned Accounts ({bans.length})</span>
                  </h3>
                  <p className={`text-xs ${textSecondary}`}>
                    Users currently restricted from discovery and normal access
                  </p>
                </div>

                {bans.length === 0 ? (
                  <p className={`py-10 text-center text-xs ${textSecondary}`}>
                    No banned accounts.
                  </p>
                ) : (
                  <div className="space-y-2.5 max-h-[28rem] overflow-y-auto pr-1">
                    {bans.map((ban) => {
                      const target = usersByUid.get(ban.uid);
                      return (
                        <div
                          key={ban.uid}
                          className={`flex items-center justify-between gap-3 rounded-2xl border p-3.5 ${subCardBg}`}
                        >
                          <div className="min-w-0">
                            <p className={`truncate text-xs font-bold ${textPrimary}`}>
                              {target ? `${target.display_name} (@${target.username})` : ban.uid}
                            </p>
                            <p className={`mt-0.5 text-[0.6875rem] ${textSecondary}`}>
                              Reason: {ban.reason}
                            </p>
                            <p className={`font-mono text-[0.625rem] ${textSecondary}`}>
                              By {ban.bannedBy}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={async () => {
                              const res = await adminUnbanUser(ban.uid);
                              if (res.success) {
                                toast.success('Account unbanned');
                                await loadAllAdminData();
                              } else {
                                toast.error(res.error || 'Failed to unban account.');
                              }
                            }}
                            className="shrink-0 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 cursor-pointer"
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
          )}

          {/* ---------------------------------------------------------
              TAB 6: SYSTEM & SECURITY MASTER CONTROLS
             --------------------------------------------------------- */}
          {activeTab === 'system' && (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <div className={`rounded-[1.5rem] border p-5 ${cardBg}`}>
                <Shield className="h-7 w-7 text-[#FF7A2F] mb-3" />
                <h3 className={`text-base font-bold ${textPrimary}`}>
                  E2EE Identity &amp; Role Enforcement
                </h3>
                <p className={`mt-1 text-xs leading-relaxed ${textSecondary}`}>
                  Super Admin (`amalpradhan170@gmail.com`) is verified via Live Authentication
                  and Strict Access Rules to moderate profiles, reports, and platform safety.
                </p>
                <div className="mt-4 flex items-center gap-2 text-xs font-bold text-emerald-600 dark:text-emerald-400">
                  <CheckCircle2 className="h-4 w-4" />
                  <span>Security Rules Deployed &amp; Active</span>
                </div>
              </div>

              <div className={`rounded-[1.5rem] border p-5 ${cardBg}`}>
                <Lock className="h-7 w-7 text-[#FF7A2F] mb-3" />
                <h3 className={`text-base font-bold ${textPrimary}`}>
                  End-to-End Encrypted Threads
                </h3>
                <p className={`mt-1 text-xs leading-relaxed ${textSecondary}`}>
                  Private 1-on-1 and group message payloads remain strictly encrypted
                  between participants. Admins can review thread metadata or delete
                  abusive conversations without accessing plaintext.
                </p>
                <button
                  type="button"
                  onClick={() => setActiveTab('conversations')}
                  className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[#FF7A2F] to-[#E85D04] px-4 py-1.5 text-xs font-bold text-white cursor-pointer"
                >
                  <span>Open Thread Directory</span>
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className={`rounded-[1.5rem] border p-5 ${cardBg}`}>
                <Download className="h-7 w-7 text-[#FF7A2F] mb-3" />
                <h3 className={`text-base font-bold ${textPrimary}`}>
                  Full Platform Snapshot Export
                </h3>
                <p className={`mt-1 text-xs leading-relaxed ${textSecondary}`}>
                  Download a complete JSON ledger of all registered users, conversations,
                  active 24h stories, and call sessions for backup or compliance auditing.
                </p>
                <button
                  type="button"
                  onClick={handleExportAuditJson}
                  className={`mt-4 inline-flex items-center gap-1.5 rounded-full border px-4 py-1.5 text-xs font-bold cursor-pointer ${pillBtnBg}`}
                >
                  <Download className="h-3.5 w-3.5 text-[#FF7A2F]" />
                  <span>Download JSON Ledger</span>
                </button>
              </div>

              {/* Dedicated Privacy Consultation Card: Clear User's Data From Databases */}
              <div className={`md:col-span-3 rounded-[1.5rem] border border-rose-500/35 p-5 ${cardBg}`}>
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="max-w-2xl">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-500/15 px-2.5 py-0.5 text-[0.625rem] font-bold uppercase tracking-wider text-rose-500">
                      We Want Trust, Not Personal Data • 7–30 Day Consultation Guarantee
                    </span>
                    <h3 className={`mt-2 text-base font-bold ${textPrimary}`}>
                      Clear User&apos;s Data From Databases (Complete Account &amp; Cloud Media Wipe)
                    </h3>
                    <p className={`mt-1 text-xs leading-relaxed ${textSecondary}`}>
                      When a user emails Support requesting personal data deletion, select their account below after private consultation to permanently wipe their profile, username claim, friendships, presence, 24h stories, chat messages, and cloud media files.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <ThemedSelect
                      value={selectedClearUserId}
                      onChange={setSelectedClearUserId}
                      themeVariant={isLight ? 'admin-light' : 'admin-dark'}
                      size="md"
                      placeholder="Select user account to wipe..."
                      searchPlaceholder="Search user by name, @handle, or email..."
                      className="min-w-[16.5rem]"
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
                    <button
                      type="button"
                      disabled={!selectedClearUserId || clearingUserDataId !== null}
                      onClick={() => {
                        const target = users.find((u) => u.id === selectedClearUserId);
                        if (target) {
                          void handleClearUserData(target);
                          setSelectedClearUserId('');
                        }
                      }}
                      className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-rose-600 px-4 text-xs font-bold text-white shadow-sm hover:bg-rose-700 disabled:opacity-45 cursor-pointer"
                    >
                      {clearingUserDataId ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Trash2 className="h-3.5 w-3.5" />
                      )}
                      <span>Clear User&apos;s Data From Databases</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
          </>
        )}

        {/* =========================================================
            EDIT USER PROFILE MODAL OVERLAY
           ========================================================= */}
        <AnimatePresence>
          {editingUser && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16, ease: 'easeOut' }}
              className="fixed inset-0 z-[130] flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
            >
              <motion.form
                initial={{ opacity: 0, scale: 0.96, y: 8 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.96, y: 8 }}
                transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                onSubmit={handleSaveUserEdits}
                className={`w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-[1.75rem] border p-6 shadow-2xl space-y-4 ${cardBg} ${textPrimary}`}
              >
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-base font-bold">
                      Edit User: {editingUser.display_name}
                    </h3>
                    <p className={`text-xs font-mono ${textSecondary}`}>
                      UID: {editingUser.id}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditingUser(null)}
                    className={`rounded-full p-1 cursor-pointer ${textSecondary} hover:${textPrimary}`}
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="space-y-3 text-xs">
                  {/* Profile Photo Upload / Replace / Remove */}
                  <div className={`rounded-2xl border p-3 ${subCardBg}`}>
                    <div className="flex flex-wrap items-center gap-3">
                      <Avatar
                        size="lg"
                        src={editUserAvatar || null}
                        fallbackText={editUserDisplayName || editingUser.display_name}
                        status={editUserStatus}
                        showStatus
                      />
                      <div className="flex-1 min-w-[10rem] space-y-1.5">
                        <p className={`font-semibold ${textPrimary}`}>
                          Profile Photo
                        </p>
                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            ref={avatarFileInputRef}
                            type="file"
                            accept="image/png,image/jpeg,image/webp,image/gif"
                            onChange={(e) => void handleAvatarFileSelected(e)}
                            className="hidden"
                          />
                          <button
                            type="button"
                            disabled={isUploadingAvatar}
                            onClick={() => avatarFileInputRef.current?.click()}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#FF7A2F] to-[#E85D04] px-3 py-1.5 text-[0.6875rem] font-bold text-white hover:brightness-110 disabled:opacity-50 cursor-pointer"
                          >
                            {isUploadingAvatar ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Upload className="h-3.5 w-3.5" />
                            )}
                            <span>{editUserAvatar ? 'Replace Photo' : 'Upload Photo'}</span>
                          </button>
                          {editUserAvatar && (
                            <button
                              type="button"
                              onClick={() => setEditUserAvatar('')}
                              className="inline-flex items-center gap-1 rounded-xl border border-red-500/35 bg-red-500/10 px-2.5 py-1.5 text-[0.6875rem] font-bold text-red-500 hover:bg-red-500/20 cursor-pointer"
                            >
                              <Trash2 className="h-3 w-3" />
                              <span>Remove</span>
                            </button>
                          )}
                        </div>
                        <input
                          type="url"
                          value={editUserAvatar.startsWith('data:') ? '' : editUserAvatar}
                          onChange={(e) => setEditUserAvatar(e.target.value)}
                          placeholder={
                            editUserAvatar.startsWith('data:')
                              ? 'Uploaded photo ready (or paste https:// URL)'
                              : 'Or paste https:// image URL...'
                          }
                          className={`h-8 w-full rounded-lg border px-2.5 text-[0.6875rem] focus:outline-none ${inputBg}`}
                        />
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className={`mb-1 block font-semibold ${textSecondary}`}>
                      Display Name
                    </label>
                    <input
                      type="text"
                      maxLength={80}
                      value={editUserDisplayName}
                      onChange={(e) => setEditUserDisplayName(e.target.value)}
                      className={`h-9 w-full rounded-xl border px-3 focus:outline-none ${inputBg}`}
                    />
                  </div>

                  <div>
                    <label className={`mb-1 block font-semibold ${textSecondary}`}>
                      Username (@handle)
                    </label>
                    <input
                      type="text"
                      maxLength={30}
                      value={editUserUsername}
                      onChange={(e) => setEditUserUsername(e.target.value)}
                      className={`h-9 w-full rounded-xl border px-3 focus:outline-none ${inputBg}`}
                    />
                  </div>

                  <div>
                    <label className={`mb-1 block font-semibold ${textSecondary}`}>
                      Bio / Status Line
                    </label>
                    <textarea
                      rows={2}
                      maxLength={300}
                      value={editUserBio}
                      onChange={(e) => setEditUserBio(e.target.value)}
                      className={`w-full rounded-xl border p-2.5 focus:outline-none ${inputBg}`}
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className={`mb-1 block font-semibold ${textSecondary}`}>
                        Presence Status
                      </label>
                      <ThemedSelect
                        value={editUserStatus}
                        onChange={(val) => setEditUserStatus(val as UserStatus)}
                        themeVariant={isLight ? 'admin-light' : 'admin-dark'}
                        size="md"
                        searchable={false}
                        className="w-full"
                        options={[
                          {
                            value: 'online',
                            label: 'Online',
                            dotColorClass: 'bg-emerald-500',
                          },
                          {
                            value: 'away',
                            label: 'Away',
                            dotColorClass: 'bg-amber-400',
                          },
                          {
                            value: 'offline',
                            label: 'Offline',
                            dotColorClass: 'bg-slate-400',
                          },
                        ]}
                      />
                    </div>

                    <div className="flex flex-col justify-end gap-2">
                      <label className="inline-flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={editUserDiscoverable}
                          onChange={(e) => setEditUserDiscoverable(e.target.checked)}
                          className="accent-[#FF7A2F]"
                        />
                        <span>Discoverable</span>
                      </label>
                      <label className="inline-flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={editUserReadReceipts}
                          onChange={(e) => setEditUserReadReceipts(e.target.checked)}
                          className="accent-[#FF7A2F]"
                        />
                        <span>Read Receipts</span>
                      </label>
                    </div>
                  </div>

                  {/* Moderation: Ban / Unban & Permanent Account Delete */}
                  <div className={`rounded-2xl border border-red-500/25 p-3 space-y-2 ${subCardBg}`}>
                    <p className="text-[0.6875rem] font-bold text-red-500">
                      Moderation Actions
                    </p>
                    <input
                      type="text"
                      value={editBanReason}
                      onChange={(e) => setEditBanReason(e.target.value)}
                      placeholder="Ban reason (optional)"
                      className={`h-8 w-full rounded-lg border px-2.5 text-[0.6875rem] focus:outline-none ${inputBg}`}
                    />
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleToggleBanUser(editingUser)}
                        className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-[0.6875rem] font-bold cursor-pointer ${
                          bansByUid.has(editingUser.id)
                            ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                            : 'bg-amber-600/20 text-amber-600 dark:text-amber-300 border border-amber-500/35 hover:bg-amber-600/30'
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
                            onClick={() => void handleDeleteUser(editingUser)}
                            className="rounded-xl bg-red-600 px-3 py-1.5 text-[0.6875rem] font-bold text-white hover:bg-red-700 cursor-pointer"
                          >
                            Confirm Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteUserId(null)}
                            className={`rounded-xl border px-2.5 py-1.5 text-[0.6875rem] font-semibold cursor-pointer ${pillBtnBg}`}
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteUserId(editingUser.id)}
                          className="inline-flex items-center gap-1 rounded-xl border border-red-500/35 bg-red-500/10 px-3 py-1.5 text-[0.6875rem] font-bold text-red-500 hover:bg-red-500/20 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Delete Account</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setEditingUser(null)}
                    className={`rounded-xl border px-4 py-2 text-xs font-semibold cursor-pointer ${pillBtnBg}`}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSavingUser || isUploadingAvatar}
                    className="rounded-xl bg-gradient-to-r from-[#FF7A2F] to-[#E85D04] px-5 py-2 text-xs font-bold text-white shadow-md hover:brightness-110 disabled:opacity-50 cursor-pointer"
                  >
                    {isSavingUser ? 'Saving...' : 'Save Changes'}
                  </button>
                </div>
              </motion.form>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    </motion.div>
  );
});
