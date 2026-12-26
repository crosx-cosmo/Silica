'use client';

import * as React from 'react';
import dynamic from 'next/dynamic';
import { SidebarNav } from './sidebar-nav';
import { Header } from './header';
import { ConversationList } from '@/components/chat/conversation-list';
import { EmptyChatState } from '@/components/chat/empty-chat-state';
import { SilicaLogo } from '@/components/ui/silica-logo';

const SilicaLandingPage = dynamic(
  () => import('@/components/landing/silica-landing-page').then((m) => m.SilicaLandingPage)
);
const StoriesTray = dynamic(
  () => import('@/components/stories/stories-tray').then((m) => m.StoriesTray),
  { ssr: false }
);
const AuthContainer = dynamic(
  () => import('@/components/auth/auth-container').then((m) => m.AuthContainer),
  { ssr: false }
);
const ActiveConversationView = dynamic(
  () => import('@/components/chat/active-conversation-view').then((m) => m.ActiveConversationView),
  { ssr: false }
);
const ConversationDetailsPanel = dynamic(
  () =>
    import('@/components/chat/conversation-details-panel').then(
      (m) => m.ConversationDetailsPanel
    ),
  { ssr: false }
);
const ContactsView = dynamic(
  () => import('@/components/chat/contacts-view').then((m) => m.ContactsView),
  { ssr: false }
);
const UserSearchDialog = dynamic(
  () => import('@/components/chat/user-search-dialog').then((m) => m.UserSearchDialog),
  { ssr: false }
);
const CreateGroupDialog = dynamic(
  () => import('@/components/chat/create-group-dialog').then((m) => m.CreateGroupDialog),
  { ssr: false }
);
const BiometricVaultGate = dynamic(
  () => import('@/components/auth/biometric-vault-gate').then((m) => m.BiometricVaultGate),
  { ssr: false }
);
const ProfileSetupDialog = dynamic(
  () => import('@/components/auth/profile-setup-dialog').then((m) => m.ProfileSetupDialog),
  { ssr: false }
);
const ContactProfileModal = dynamic(
  () => import('@/components/profile/contact-profile-modal').then((m) => m.ContactProfileModal),
  { ssr: false }
);
const AboutCreditsCard = dynamic(
  () => import('@/components/profile/about-credits-card').then((m) => m.AboutCreditsCard),
  { ssr: false }
);

const AddStoryDialog = dynamic(
  () => import('@/components/stories/add-story-dialog').then((m) => m.AddStoryDialog),
  { ssr: false }
);
const StoryViewerModal = dynamic(
  () => import('@/components/stories/story-viewer-modal').then((m) => m.StoryViewerModal),
  { ssr: false }
);
const ProfileSettingsDialog = dynamic(
  () =>
    import('@/components/profile/profile-settings-dialog').then(
      (m) => m.ProfileSettingsDialog
    ),
  { ssr: false }
);
const EmailSupportDialog = dynamic(
  () => import('@/components/support/email-support-dialog').then((m) => m.EmailSupportDialog),
  { ssr: false }
);
const OnlineCallModal = dynamic(
  () => import('@/components/chat/call/online-call-modal').then((m) => m.OnlineCallModal),
  { ssr: false }
);
const AdminPanelModal = dynamic(
  () => import('@/components/admin/admin-panel-modal').then((m) => m.AdminPanelModal),
  { ssr: false }
);
import {
  NavigationTab,
  ConversationSummary,
  ContactBlockStatus,
  StoryGroup,
  StoryItem,
  ExtendedMessage,
} from '@/types/chat.types';
import type { DisappearingTimerSeconds, UserProfile } from '@/types/database.types';
import { useIsMobile } from '@/hooks/use-mobile';
import { useAuth } from '@/hooks/use-auth';
import { useOwnPresence, useUsersPresence } from '@/hooks/use-presence';
import type { ResolvedPresence } from '@/lib/services/presence-service';
import { useConversationsTyping } from '@/hooks/use-conversations-typing';
import {
  fetchUserConversations,
  createOrGetDirectConversation,
  subscribeUserConversations,
  sortConversationSummaries,
  updateConversationPreferences,
  updateConversationDisappearingTimer,
  formatDisappearingTimerLabel,
  updateGroupDetails,
  updateGroupPrivacySettings,
  pinConversationMessage,
  joinGroupViaInviteLink,
  deleteGroupConversation,
  deleteConversationForUser,
  addGroupMembers,
  removeGroupMember,
  leaveGroupConversation,
} from '@/lib/services/conversation-service';
import {
  sendMessage as sendFirestoreMessage,
  markConversationAsRead,
} from '@/lib/services/message-service';
import {
  subscribeActiveStories,
  buildEphemeralStoryReactionContent,
} from '@/lib/services/story-service';
import {
  subscribeToIncomingCalls,
  updateCallSessionStatus,
  type CallSessionDoc,
} from '@/lib/services/call-service';
const IncomingCallBanner = dynamic(
  () =>
    import('@/components/chat/call/incoming-call-banner').then((m) => m.IncomingCallBanner),
  { ssr: false }
);
import { getSortedParticipants } from '@/lib/firebase/client';
import {
  NOTIFICATION_SOUNDS,
  subscribeNotificationPreferences,
  getNotificationPreferencesSnapshot,
  getServerNotificationPreferencesSnapshot,
  saveNotificationPreferences,
  playIncomingMessageChime,
  requestDesktopNotificationPermission,
  initChromeRealtimeNotifications,
  notifyIncomingMessage,
  notifyIncomingCall,
} from '@/lib/services/notification-service';
import {
  playMessageReceivedSfx,
  playStoryReactionSfx,
} from '@/lib/services/sound-fx';
import {
  sendFriendRequest,
  confirmFriendRequest,
  removeOrCancelFriendship,
  blockUser,
  unblockUser,
  subscribeUserFriendships,
  type FriendshipsSnapshot,
} from '@/lib/services/friend-service';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { ThemeStudioSelector, PremiumSwitch } from '@/components/ui/theme-toggle';
import { toast } from 'sonner';
import {
  AppShellSkeleton,
  AuthPageSkeleton,
  LandingPageSkeleton,
} from '@/components/ui/chat-skeletons';
import {
  subscribeBiometricVault,
  getBiometricVaultSnapshot,
  getServerBiometricVaultSnapshot,
  isBiometricVaultRequired,
  setBiometricVaultRequired,
  lockBiometricVaultSession,
  registerWebAuthnPasskey,
  removeStoredPasskey,
  getVaultAutoLockMinutes,
} from '@/lib/services/webauthn-service';
import { clearLocalSearchIndex } from '@/lib/services/local-search-index';
import {
  getOfflineQueue,
  removeOfflineMessage,
  incrementOfflineRetry,
} from '@/lib/services/offline-queue-service';
import {
  getDueScheduledMessages,
  cancelScheduledMessage,
} from '@/lib/services/scheduled-messages-service';
import {
  User,
  LogOut,
  Radio,
  Volume2,
  VolumeX,
  Bell,
  BellOff,
  Music2,
  Check,
  CheckCheck,
  Play,
  Sparkles,
  Fingerprint,
  Lock,
  KeyRound,
  Trash2,
  Mail,
  LifeBuoy,
  MessageSquare,
  Users,
  Archive,
  Settings,
  Flame,
  Shield,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

function readInitialRouteHint(): 'landing' | 'auth' | 'app' {
  if (typeof window === 'undefined') return 'landing';
  try {
    if (window.localStorage.getItem('silica_post_logout_login_v1') === '1') {
      return 'auth';
    }
    if (window.localStorage.getItem('silica_has_session_v1') === '1') {
      return 'app';
    }
  } catch {
    // Non-fatal
  }
  return 'landing';
}

export function AppShell() {
  const {
    user,
    profile,
    isLoading,
    isProfileIncomplete,
    needsEmailVerification,
    setReadReceiptsEnabled,
    dismissProfileOnboarding,
    signOut,
    isAdmin,
  } = useAuth();
  const readReceiptsEnabled = profile?.read_receipts_enabled !== false;
  const [activeTab, setActiveTab] = React.useState<NavigationTab>('chats');
  const [selectedConversationId, setSelectedConversationId] = React.useState<string | null>(null);
  const [isMobileNavOpen, setIsMobileNavOpen] = React.useState(false);
  const [isProfileSettingsOpen, setIsProfileSettingsOpen] = React.useState(false);
  const [isSupportDialogOpen, setIsSupportDialogOpen] = React.useState(false);
  const [isAdminPanelOpen, setIsAdminPanelOpen] = React.useState(false);
  const [isSearchDialogOpen, setIsSearchDialogOpen] = React.useState(false);
  const [isCreateGroupOpen, setIsCreateGroupOpen] = React.useState(false);
  const [isAddStoryOpen, setIsAddStoryOpen] = React.useState(false);
  const [viewerStoryGroupIndex, setViewerStoryGroupIndex] = React.useState<number | null>(null);
  const [inspectedListProfile, setInspectedListProfile] = React.useState<UserProfile | null>(null);
  const [storiesState, setStoriesState] = React.useState<{
    userId: string | null;
    groups: StoryGroup[];
  }>({ userId: null, groups: [] });
  const [isStartingChat, setIsStartingChat] = React.useState(false);
  const [globalChatSearch, setGlobalChatSearch] = React.useState('');
  const [showLandingPreview, setShowLandingPreview] = React.useState(false);
  const [authFlowView, setAuthFlowView] = React.useState<{
    showAuth: boolean;
    initialMode: 'login' | 'signup';
  }>({ showAuth: false, initialMode: 'login' });

  // Defer localStorage route hint until after hydration completes so SSR and initial client pass always match
  const [initialRouteHint, setInitialRouteHint] = React.useState<'landing' | 'auth' | 'app'>('landing');
  React.useEffect(() => {
    const nextHint = readInitialRouteHint();
    if (nextHint !== 'landing') {
      queueMicrotask(() => setInitialRouteHint(nextHint));
    }
  }, []);

  // Restore exact active tab, conversation, landing preview, and story viewer on page refresh
  const restoredForUserRef = React.useRef<string | null>(null);
  const pendingRestoreStoryAuthorRef = React.useRef<string | null>(null);

  React.useEffect(() => {
    if (!user?.id) {
      restoredForUserRef.current = null;
      pendingRestoreStoryAuthorRef.current = null;
      return;
    }
    if (restoredForUserRef.current === user.id) return;
    restoredForUserRef.current = user.id;

    let cancelled = false;
    let savedTab: NavigationTab | null = null;
    let savedConvId: string | null = null;
    let savedLanding = false;

    try {
      const raw = window.sessionStorage.getItem(`silica_workspace_state_v1_${user.id}`);
      if (raw) {
        const parsed = JSON.parse(raw) as {
          activeTab?: NavigationTab;
          selectedConversationId?: string | null;
          showLandingPreview?: boolean;
          viewerStoryAuthorId?: string | null;
        };
        if (
          parsed.activeTab === 'chats' ||
          parsed.activeTab === 'contacts' ||
          parsed.activeTab === 'archive' ||
          parsed.activeTab === 'settings'
        ) {
          savedTab = parsed.activeTab;
        }
        if (typeof parsed.selectedConversationId === 'string' && parsed.selectedConversationId) {
          savedConvId = parsed.selectedConversationId;
        }
        savedLanding = Boolean(parsed.showLandingPreview);
        if (typeof parsed.viewerStoryAuthorId === 'string' && parsed.viewerStoryAuthorId) {
          pendingRestoreStoryAuthorRef.current = parsed.viewerStoryAuthorId;
        }
      }
    } catch {
      savedLanding = false;
    }

    queueMicrotask(() => {
      if (cancelled) return;
      if (savedTab) setActiveTab(savedTab);
      if (savedConvId) setSelectedConversationId(savedConvId);
      setShowLandingPreview(savedLanding);
    });

    return () => {
      cancelled = true;
    };
  }, [user?.id]);

  // Re-open the exact story author's viewer after refresh once stories finish loading
  React.useEffect(() => {
    if (!user?.id || storiesState.userId !== user.id) return;
    const pendingAuthorId = pendingRestoreStoryAuthorRef.current;
    if (!pendingAuthorId) return;
    pendingRestoreStoryAuthorRef.current = null;
    const targetIdx = storiesState.groups.findIndex((g) => g.author_id === pendingAuthorId);
    if (targetIdx >= 0) {
      let cancelled = false;
      queueMicrotask(() => {
        if (!cancelled) setViewerStoryGroupIndex(targetIdx);
      });
      return () => {
        cancelled = true;
      };
    }
  }, [user?.id, storiesState.userId, storiesState.groups]);

  // Persist current authenticated workspace state for seamless reload restoration
  React.useEffect(() => {
    if (!user?.id || restoredForUserRef.current !== user.id) return;
    const activeStoryAuthorId =
      viewerStoryGroupIndex !== null && storiesState.groups[viewerStoryGroupIndex]
        ? storiesState.groups[viewerStoryGroupIndex].author_id
        : pendingRestoreStoryAuthorRef.current;
    try {
      window.sessionStorage.setItem(
        `silica_workspace_state_v1_${user.id}`,
        JSON.stringify({
          activeTab,
          selectedConversationId,
          showLandingPreview,
          viewerStoryAuthorId: activeStoryAuthorId || null,
        })
      );
    } catch {
      // Non-fatal
    }
  }, [
    user?.id,
    activeTab,
    selectedConversationId,
    showLandingPreview,
    viewerStoryGroupIndex,
    storiesState.groups,
  ]);

  const handleLogout = React.useCallback(async () => {
    const uid = user?.id;
    try {
      if (uid) {
        window.sessionStorage.removeItem(`silica_workspace_state_v1_${uid}`);
      }
      window.localStorage.setItem('silica_has_session_v1', '0');
      window.localStorage.setItem('silica_post_logout_login_v1', '1');
    } catch {
      // Non-fatal
    }
    restoredForUserRef.current = null;
    pendingRestoreStoryAuthorRef.current = null;
    setViewerStoryGroupIndex(null);
    setSelectedConversationId(null);
    setActiveTab('chats');
    setShowLandingPreview(false);
    setAuthFlowView({ showAuth: true, initialMode: 'login' });
    await signOut();
  }, [user?.id, signOut]);

  const [conversationsState, setConversationsState] = React.useState<{
    userId: string | null;
    items: ConversationSummary[];
    error: string | null;
  }>({ userId: null, items: [], error: null });
  const [isRefreshingConversations, setIsRefreshingConversations] = React.useState(false);
  const [incomingCall, setIncomingCall] = React.useState<CallSessionDoc | null>(null);
  const [acceptedIncomingCall, setAcceptedIncomingCall] = React.useState<CallSessionDoc | null>(
    null
  );
  const [friendshipsState, setFriendshipsState] = React.useState<FriendshipsSnapshot>({
    records: [],
    friendIds: new Set<string>(),
    blockedByMeIds: new Set<string>(),
    blockedByThemIds: new Set<string>(),
    incomingRequests: [],
    outgoingRequests: [],
    relationByUserId: {},
  });
  const lastNotifiedCallIdRef = React.useRef<string | null>(null);

  // Reactive notification preferences (sound chime + desktop alerts)
  const notificationPrefs = React.useSyncExternalStore(
    subscribeNotificationPreferences,
    getNotificationPreferencesSnapshot,
    getServerNotificationPreferencesSnapshot
  );

  // Reactive WebAuthn & Passkey Biometric Vault state
  const biometricVault = React.useSyncExternalStore(
    subscribeBiometricVault,
    getBiometricVaultSnapshot,
    getServerBiometricVaultSnapshot
  );

  const userPasskeys = React.useMemo(
    () =>
      user
        ? biometricVault.credentials.filter((c) => c.userId === user.id)
        : [],
    [user, biometricVault.credentials]
  );

  const requireBiometricStep = user ? isBiometricVaultRequired(user.id) : false;

  const isVaultBiometricallyUnlocked = Boolean(
    user &&
      (!requireBiometricStep ||
        Boolean(biometricVault.unlockedUserIds[user.id]))
  );

  // Refs for real-time incoming message alert detection
  const selectedConversationIdRef = React.useRef<string | null>(selectedConversationId);
  React.useEffect(() => {
    selectedConversationIdRef.current = selectedConversationId;
  }, [selectedConversationId]);
  const lastSeenMessageTimeByConvRef = React.useRef<Map<string, number>>(new Map());
  const hasHydratedConversationsRef = React.useRef<boolean>(false);

  const isMobile = useIsMobile();

  // Publish current user's live Firestore presence heartbeat & visibility state
  const { ownStatus, appearOffline, setAppearOffline } = useOwnPresence(
    user?.id || null,
    Boolean(user)
  );

  // Initialize Chrome Browser Service Worker & real-time notification listener on mount
  React.useEffect(() => {
    initChromeRealtimeNotifications();
  }, []);

  // Subscribe to current user's Friend Requests & Confirmed Friendships in real time
  React.useEffect(() => {
    if (!user || needsEmailVerification || !isVaultBiometricallyUnlocked) return;
    const unsubscribe = subscribeUserFriendships(user.id, (snapshot) => {
      setFriendshipsState(snapshot);
    });
    return () => {
      unsubscribe();
    };
  }, [user, needsEmailVerification, isVaultBiometricallyUnlocked]);

  const rawConversations = React.useMemo(
    () => (user && conversationsState.userId === user.id ? conversationsState.items : []),
    [user, conversationsState]
  );

  // STRICT FRIENDS-ONLY & BLOCK-AWARE STORY PRIVACY:
  // If someone is NOT your confirmed friend or either person has blocked the other, they cannot see your Story and you cannot see theirs.
  const storyGroups = React.useMemo(() => {
    if (!user || storiesState.userId !== user.id) return [];
    return storiesState.groups.filter(
      (g) =>
        g.author_id === user.id ||
        (friendshipsState.friendIds.has(g.author_id) &&
          !friendshipsState.blockedByMeIds.has(g.author_id) &&
          !friendshipsState.blockedByThemIds.has(g.author_id))
    );
  }, [
    user,
    storiesState,
    friendshipsState.friendIds,
    friendshipsState.blockedByMeIds,
    friendshipsState.blockedByThemIds,
  ]);

  // Subscribe to live online status for all confirmed friends AND all unblocked active conversation participants
  const partnerIds = React.useMemo(() => {
    const ids = new Set<string>();
    const isBlockedId = (targetId: string) =>
      friendshipsState.blockedByMeIds.has(targetId) ||
      friendshipsState.blockedByThemIds.has(targetId);

    friendshipsState.friendIds.forEach((fid) => {
      if (!isBlockedId(fid)) {
        ids.add(fid);
      }
    });
    rawConversations.forEach((c) => {
      if (
        c.other_participant?.id &&
        c.other_participant.id !== user?.id &&
        !isBlockedId(c.other_participant.id)
      ) {
        ids.add(c.other_participant.id);
      }
      (c.participant_profiles || []).forEach((p) => {
        if (p?.id && p.id !== user?.id && !isBlockedId(p.id)) {
          ids.add(p.id);
        }
      });
      (c.participants || []).forEach((pid) => {
        if (pid && pid !== user?.id && !isBlockedId(pid)) {
          ids.add(pid);
        }
      });
    });
    return Array.from(ids);
  }, [
    rawConversations,
    user?.id,
    friendshipsState.friendIds,
    friendshipsState.blockedByMeIds,
    friendshipsState.blockedByThemIds,
  ]);

  // Real-time Firestore presence subscription for all conversation partners & friends
  const { presenceMap } = useUsersPresence(partnerIds);
  const [presenceClockMs, setPresenceClockMs] = React.useState<number>(0);

  React.useEffect(() => {
    const updateClock = () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      setPresenceClockMs(Date.now());
    };
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) updateClock();
    });
    const id = window.setInterval(updateClock, 15_000);
    document.addEventListener('visibilitychange', updateClock);
    return () => {
      cancelled = true;
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', updateClock);
    };
  }, []);

  const conversations = React.useMemo(() => {
    return rawConversations.map((conv) => {
      const lastMsgTimeMs = conv.last_message?.created_at
        ? new Date(conv.last_message.created_at).getTime()
        : 0;
      const isRecentPartnerMessage = (
        targetUid: string,
        liveRec: ResolvedPresence | undefined
      ) => {
        // Never override an explicit offline / Appear Offline state with a message heuristic
        if (liveRec && !liveRec.isOnline) {
          return false;
        }
        if (
          conv.last_message?.sender_id !== targetUid ||
          Number.isNaN(lastMsgTimeMs) ||
          presenceClockMs - lastMsgTimeMs >= 55_000
        ) {
          return false;
        }
        return true;
      };

      const hydratedParticipantProfiles = (conv.participant_profiles || []).map((p) => {
        if (p.id === user?.id) {
          return { ...p, status: ownStatus };
        }
        if (friendshipsState.blockedByThemIds.has(p.id)) {
          return {
            ...p,
            avatar_url: null,
            status: 'offline' as const,
            last_seen_at: undefined,
          };
        }
        if (friendshipsState.blockedByMeIds.has(p.id)) {
          return {
            ...p,
            status: 'offline' as const,
            last_seen_at: undefined,
          };
        }
        const live = presenceMap[p.id];
        const recentlyActive = isRecentPartnerMessage(p.id, live);
        const fallbackLastSeen = p.last_seen_at || p.updated_at || p.created_at;
        if (live?.isOnline || recentlyActive) {
          return {
            ...p,
            status: 'online' as const,
            last_seen_at: live?.lastSeenAtIso || conv.last_message?.created_at || fallbackLastSeen,
          };
        }
        return live
          ? {
              ...p,
              status: live.status,
              last_seen_at: live.lastSeenAtIso || fallbackLastSeen,
            }
          : {
              ...p,
              status: 'offline' as const,
              ...(fallbackLastSeen ? { last_seen_at: fallbackLastSeen } : {}),
            };
      });

      const partner = conv.other_participant;
      if (!partner) {
        return {
          ...conv,
          block_status: 'none' as ContactBlockStatus,
          unread_count: conv.id === selectedConversationId ? 0 : conv.unread_count,
          participant_profiles: hydratedParticipantProfiles,
        };
      }

      const isBlockedByMe = friendshipsState.blockedByMeIds.has(partner.id);
      const isBlockedByThem = friendshipsState.blockedByThemIds.has(partner.id);
      const blockStatus: ContactBlockStatus = isBlockedByMe
        ? 'blocked_by_me'
        : isBlockedByThem
        ? 'blocked_by_them'
        : 'none';

      // When the other person blocked the current user: hide DP, Online, and Last Seen
      if (isBlockedByThem) {
        return {
          ...conv,
          block_status: blockStatus,
          avatar_url: null,
          unread_count: conv.id === selectedConversationId ? 0 : conv.unread_count,
          participant_profiles: hydratedParticipantProfiles,
          other_participant: {
            ...partner,
            avatar_url: null,
            status: 'offline' as const,
            last_seen_at: undefined,
          },
        };
      }

      // When the current user blocked the other person: hide Online and Last Seen
      if (isBlockedByMe) {
        return {
          ...conv,
          block_status: blockStatus,
          unread_count: conv.id === selectedConversationId ? 0 : conv.unread_count,
          participant_profiles: hydratedParticipantProfiles,
          other_participant: {
            ...partner,
            status: 'offline' as const,
            last_seen_at: undefined,
          },
        };
      }

      const livePresence = presenceMap[partner.id];
      const partnerRecentlySent = isRecentPartnerMessage(partner.id, livePresence);
      const fallbackPartnerLastSeen =
        partner.last_seen_at || partner.updated_at || partner.created_at;

      if (livePresence?.isOnline || partnerRecentlySent) {
        return {
          ...conv,
          block_status: blockStatus,
          unread_count: conv.id === selectedConversationId ? 0 : conv.unread_count,
          participant_profiles: hydratedParticipantProfiles,
          other_participant: {
            ...partner,
            status: 'online' as const,
            last_seen_at:
              livePresence?.lastSeenAtIso ||
              conv.last_message?.created_at ||
              fallbackPartnerLastSeen,
          },
        };
      }

      if (!livePresence) {
        return {
          ...conv,
          block_status: blockStatus,
          unread_count: conv.id === selectedConversationId ? 0 : conv.unread_count,
          participant_profiles: hydratedParticipantProfiles,
          other_participant: {
            ...partner,
            status: 'offline' as const,
            ...(fallbackPartnerLastSeen ? { last_seen_at: fallbackPartnerLastSeen } : {}),
          },
        };
      }
      return {
        ...conv,
        block_status: blockStatus,
        unread_count: conv.id === selectedConversationId ? 0 : conv.unread_count,
        participant_profiles: hydratedParticipantProfiles,
        other_participant: {
          ...partner,
          status: livePresence.status,
          last_seen_at: livePresence.lastSeenAtIso || fallbackPartnerLastSeen,
        },
      };
    });
  }, [
    rawConversations,
    presenceMap,
    user?.id,
    ownStatus,
    presenceClockMs,
    selectedConversationId,
    friendshipsState.blockedByMeIds,
    friendshipsState.blockedByThemIds,
  ]);

  const resolveCallPeerAvatar = React.useCallback(
    (call: CallSessionDoc | null): string | null => {
      if (!call) return null;
      if (call.callerAvatar) return call.callerAvatar;
      const conv = conversations.find((c) => c.id === call.conversationId);
      const callerProfile = (conv?.participant_profiles || []).find(
        (p) => p.id === call.callerId
      );
      return callerProfile?.avatar_url || conv?.avatar_url || null;
    },
    [conversations]
  );

  const resolvedIncomingCall = React.useMemo<CallSessionDoc | null>(() => {
    if (!incomingCall) return null;
    const avatar = resolveCallPeerAvatar(incomingCall);
    if (!avatar || avatar === incomingCall.callerAvatar) return incomingCall;
    return { ...incomingCall, callerAvatar: avatar };
  }, [incomingCall, resolveCallPeerAvatar]);

  const resolvedAcceptedCallAvatar = React.useMemo(
    () => resolveCallPeerAvatar(acceptedIncomingCall),
    [acceptedIncomingCall, resolveCallPeerAvatar]
  );

  const activeConversations = React.useMemo(
    () => conversations.filter((c) => !c.is_archived),
    [conversations]
  );

  const archivedConversations = React.useMemo(
    () => conversations.filter((c) => Boolean(c.is_archived)),
    [conversations]
  );

  const activeOnlineCount = React.useMemo(() => {
    return activeConversations.filter((c) => c.other_participant?.status === 'online').length;
  }, [activeConversations]);

  const archivedOnlineCount = React.useMemo(() => {
    return archivedConversations.filter((c) => c.other_participant?.status === 'online').length;
  }, [archivedConversations]);

  // Real-time typing indicators across the conversation list
  const typingMap = useConversationsTyping(conversations, user?.id);

  const conversationsError =
    user && conversationsState.userId === user.id ? conversationsState.error : null;
  const isLoadingConversations = Boolean(
    user && (isRefreshingConversations || conversationsState.userId !== user.id)
  );

  const loadConversations = React.useCallback(async () => {
    if (!user) return;
    setIsRefreshingConversations(true);

    const result = await fetchUserConversations(user.id);
    setIsRefreshingConversations(false);

    if (result.error) {
      setConversationsState({ userId: user.id, items: [], error: result.error });
    } else {
      setConversationsState({ userId: user.id, items: result.conversations, error: null });
    }
  }, [user]);

  // Real-time Firestore subscription for the user's direct conversations + incoming alert engine
  // Gated until the WebAuthn / Passkey biometric step unlocks the encrypted message store
  React.useEffect(() => {
    if (!user || needsEmailVerification || !isVaultBiometricallyUnlocked) return;
    const uid = user.id;

    hasHydratedConversationsRef.current = false;
    lastSeenMessageTimeByConvRef.current.clear();

    const unsubscribe = subscribeUserConversations(
      uid,
      (updated) => {
        if (!hasHydratedConversationsRef.current) {
          updated.forEach((conv) => {
            const ms = new Date(conv.last_message_at || conv.updated_at).getTime();
            if (!Number.isNaN(ms)) {
              lastSeenMessageTimeByConvRef.current.set(conv.id, ms);
            }
          });
          hasHydratedConversationsRef.current = true;
        } else {
          updated.forEach((conv) => {
            const ms = new Date(conv.last_message_at || conv.updated_at).getTime();
            const prevMs = lastSeenMessageTimeByConvRef.current.get(conv.id) ?? 0;

            if (
              !Number.isNaN(ms) &&
              ms > prevMs + 500 &&
              conv.last_message?.content &&
              conv.last_message.sender_id &&
              conv.last_message.sender_id !== uid
            ) {
              const isTabVisible =
                typeof document !== 'undefined' && document.visibilityState === 'visible';
              const isActiveAndVisible =
                selectedConversationIdRef.current === conv.id && isTabVisible;

              notifyIncomingMessage({
                title: conv.title || conv.other_participant?.display_name || 'New Silica Message',
                body: conv.last_message.content,
                conversationId: conv.id,
                isMuted: Boolean(conv.is_muted),
                isActiveAndVisible,
                onSelect: (targetId) => {
                  setSelectedConversationId(targetId);
                  setActiveTab(conv.is_archived ? 'archive' : 'chats');
                },
              });
              if (!conv.is_muted) {
                playMessageReceivedSfx();
              }
            }

            if (!Number.isNaN(ms) && ms > prevMs) {
              lastSeenMessageTimeByConvRef.current.set(conv.id, ms);
            }
          });
        }

        const isTabCurrentlyVisible =
          typeof document === 'undefined' || document.visibilityState === 'visible';
        const activeSelectedId = selectedConversationIdRef.current;

        const normalizedItems = updated.map((conv) => {
          if (isTabCurrentlyVisible && activeSelectedId && conv.id === activeSelectedId && conv.unread_count > 0) {
            void markConversationAsRead(conv.id, uid, conv.participants);
            return {
              ...conv,
              unread_count: 0,
              last_message: conv.last_message
                ? {
                    ...conv.last_message,
                    is_read:
                      conv.last_message.sender_id !== uid
                        ? true
                        : conv.last_message.is_read,
                  }
                : null,
            };
          }
          return conv;
        });

        setConversationsState({ userId: uid, items: normalizedItems, error: null });
      },
      (errMessage) => {
        setConversationsState({ userId: uid, items: [], error: errMessage });
      }
    );

    return () => {
      unsubscribe();
    };
  }, [user, needsEmailVerification, isVaultBiometricallyUnlocked]);

  // Instant 0ms local conversation snippet, timestamp, and read-badge sync
  React.useEffect(() => {
    if (typeof window === 'undefined' || !user) return;
    const handleSnippetUpdate = (event: Event) => {
      const custom = event as CustomEvent<{
        conversationId?: string;
        lastMessage?: ConversationSummary['last_message'];
      }>;
      const convId = custom.detail?.conversationId;
      const lastMessage = custom.detail?.lastMessage;
      if (!convId || !lastMessage) return;

      setConversationsState((prev) => {
        if (prev.userId !== user.id) return prev;
        const nextItems = sortConversationSummaries(
          prev.items.map((item) =>
            item.id === convId
              ? {
                  ...item,
                  unread_count: 0,
                  last_message: lastMessage,
                  last_message_at: lastMessage.created_at,
                  updated_at: lastMessage.created_at,
                }
              : item
          )
        );
        return { ...prev, items: nextItems };
      });
    };

    const handleReadUpdate = (event: Event) => {
      const custom = event as CustomEvent<{
        conversationId?: string;
        userId?: string;
      }>;
      const convId = custom.detail?.conversationId;
      if (!convId) return;

      setConversationsState((prev) => {
        if (prev.userId !== user.id) return prev;
        let changed = false;
        const nextItems = prev.items.map((item) => {
          if (item.id !== convId) return item;
          // CRITICAL: When currentUserId reads a conversation, it clears unread_count for incoming messages,
          // but must NEVER flip an outgoing message (sender_id === user.id) to is_read: true!
          const isOutgoingLastMsg =
            item.last_message && item.last_message.sender_id === user.id;
          const nextIsRead = isOutgoingLastMsg
            ? item.last_message?.is_read ?? false
            : true;

          if (
            item.unread_count === 0 &&
            (!item.last_message || item.last_message.is_read === nextIsRead)
          ) {
            return item;
          }
          changed = true;
          return {
            ...item,
            unread_count: 0,
            last_message: item.last_message
              ? { ...item.last_message, is_read: nextIsRead }
              : null,
          };
        });
        return changed ? { ...prev, items: nextItems } : prev;
      });
    };

    const handleRecipientReadUpdate = (event: Event) => {
      const custom = event as CustomEvent<{
        conversationId?: string;
        otherLastReadAt?: string | null;
      }>;
      const convId = custom.detail?.conversationId;
      const otherLastReadAt = custom.detail?.otherLastReadAt;
      if (!convId || !otherLastReadAt) return;
      const otherReadMs = new Date(otherLastReadAt).getTime();
      if (Number.isNaN(otherReadMs)) return;

      setConversationsState((prev) => {
        if (prev.userId !== user.id) return prev;
        let changed = false;
        const nextItems = prev.items.map((item) => {
          if (item.id !== convId || !item.last_message) return item;
          if (item.last_message.sender_id !== user.id) return item;
          const lastMsgMs = new Date(item.last_message_at || item.updated_at).getTime();
          const seenNow = !Number.isNaN(lastMsgMs) && otherReadMs >= lastMsgMs;
          if (item.last_message.is_read === seenNow) return item;
          changed = true;
          return {
            ...item,
            last_message: {
              ...item.last_message,
              is_read: seenNow,
            },
          };
        });
        return changed ? { ...prev, items: nextItems } : prev;
      });
    };

    window.addEventListener('silica:conversation-snippet-update', handleSnippetUpdate);
    window.addEventListener('silica:conversation-read-update', handleReadUpdate);
    window.addEventListener('silica:recipient-read-update', handleRecipientReadUpdate);
    return () => {
      window.removeEventListener('silica:conversation-snippet-update', handleSnippetUpdate);
      window.removeEventListener('silica:conversation-read-update', handleReadUpdate);
      window.removeEventListener('silica:recipient-read-update', handleRecipientReadUpdate);
    };
  }, [user]);

  // Persist lastReadAt in Firestore and trigger silica:conversation-read-update whenever a conversation is selected
  React.useEffect(() => {
    if (!user || !selectedConversationId) return;
    void markConversationAsRead(selectedConversationId, user.id);
  }, [user, selectedConversationId]);

  // Real-time Firestore subscription for active 24-hour Stories
  React.useEffect(() => {
    if (!user || needsEmailVerification || !isVaultBiometricallyUnlocked) return;
    const uid = user.id;

    const unsubscribe = subscribeActiveStories(uid, (groups) => {
      setStoriesState({ userId: uid, groups });
    });

    return () => {
      unsubscribe();
    };
  }, [user, needsEmailVerification, isVaultBiometricallyUnlocked]);

  // Global real-time Firestore subscription for incoming Audio & Video Calls + Chrome Browser Notification
  React.useEffect(() => {
    if (!user || needsEmailVerification || !isVaultBiometricallyUnlocked) return;
    const uid = user.id;

    const unsubscribe = subscribeToIncomingCalls(uid, (ringingCall) => {
      // Automatically ignore & decline incoming calls from blocked contacts
      if (
        ringingCall &&
        (friendshipsState.blockedByMeIds.has(ringingCall.callerId) ||
          friendshipsState.blockedByThemIds.has(ringingCall.callerId))
      ) {
        void updateCallSessionStatus(ringingCall.callId, 'declined');
        setIncomingCall(null);
        return;
      }

      if (
        ringingCall &&
        acceptedIncomingCall?.callId !== ringingCall.callId &&
        lastNotifiedCallIdRef.current !== ringingCall.callId
      ) {
        lastNotifiedCallIdRef.current = ringingCall.callId;
        notifyIncomingCall({
          callerName: ringingCall.callerName,
          mode: ringingCall.mode,
          conversationId: ringingCall.conversationId,
          callId: ringingCall.callId,
          onSelect: (targetConvId) => {
            if (targetConvId) {
              setSelectedConversationId(targetConvId);
              setActiveTab('chats');
            }
          },
        });
      }

      setIncomingCall((prev) => {
        if (
          ringingCall &&
          acceptedIncomingCall?.callId === ringingCall.callId
        ) {
          return null;
        }
        return ringingCall;
      });
    });

    return () => {
      unsubscribe();
    };
  }, [
    user,
    needsEmailVerification,
    isVaultBiometricallyUnlocked,
    acceptedIncomingCall?.callId,
    friendshipsState.blockedByMeIds,
    friendshipsState.blockedByThemIds,
  ]);

  const handleToggleConversationPref = React.useCallback(
    async (
      conversationId: string,
      prefKey: 'isPinned' | 'isMuted' | 'isArchived',
      nextValue: boolean
    ) => {
      if (!user) return;
      const uid = user.id;
      const targetConv = conversations.find((c) => c.id === conversationId);
      const partnerId = targetConv?.other_participant?.id;
      const participantsList =
        targetConv?.participants && targetConv.participants.length > 0
          ? targetConv.participants
          : partnerId && partnerId !== uid
          ? getSortedParticipants(uid, partnerId)
          : undefined;

      const summaryField =
        prefKey === 'isPinned'
          ? 'is_pinned'
          : prefKey === 'isMuted'
          ? 'is_muted'
          : 'is_archived';

      const prevValue = Boolean(targetConv?.[summaryField]);

      // Optimistic local state update + pinned-first sort
      setConversationsState((prev) => {
        if (prev.userId !== uid) return prev;
        const nextItems = sortConversationSummaries(
          prev.items.map((item) =>
            item.id === conversationId ? { ...item, [summaryField]: nextValue } : item
          )
        );
        return { ...prev, items: nextItems };
      });

      const res = await updateConversationPreferences(
        conversationId,
        uid,
        { [prefKey]: nextValue },
        participantsList
      );

      if (!res.success) {
        // Revert optimistic update on failure
        setConversationsState((prev) => {
          if (prev.userId !== uid) return prev;
          const revertedItems = sortConversationSummaries(
            prev.items.map((item) =>
              item.id === conversationId ? { ...item, [summaryField]: prevValue } : item
            )
          );
          return { ...prev, items: revertedItems };
        });
        toast.error(res.error || 'Could not save conversation preference.');
        return;
      }

      if (prefKey === 'isPinned') {
        toast.success(nextValue ? 'Chat pinned to top' : 'Chat unpinned');
      } else if (prefKey === 'isMuted') {
        toast.success(nextValue ? 'Notifications muted for this chat' : 'Notifications unmuted');
      } else if (prefKey === 'isArchived') {
        toast.success(nextValue ? 'Conversation moved to Archive' : 'Conversation restored to Chats');
      }
    },
    [user, conversations]
  );

  const handleStartDirectConversation = async (targetUser: UserProfile) => {
    if (!user) return;
    const relation = friendshipsState.relationByUserId[targetUser.id] || 'none';
    if (relation !== 'friends') {
      toast.info(
        `Add @${targetUser.username} as a friend and wait for confirmation to start a conversation.`
      );
      return;
    }

    setIsStartingChat(true);

    const result = await createOrGetDirectConversation(targetUser.id, user.id);
    setIsStartingChat(false);

    if (result.error) {
      toast.error(result.error);
      return;
    }

    if (result.conversationId) {
      setIsSearchDialogOpen(false);
      setActiveTab('chats');
      setSelectedConversationId(result.conversationId);

      const existing = conversations.find((c) => c.id === result.conversationId);
      if (!existing) {
        const nowIso = new Date().toISOString();
        const newSummary: ConversationSummary = {
          id: result.conversationId,
          type: 'direct',
          title: targetUser.display_name,
          avatar_url: targetUser.avatar_url,
          created_by: user.id,
          created_at: nowIso,
          updated_at: nowIso,
          last_message_at: nowIso,
          unread_count: 0,
          other_participant: targetUser,
          last_message: null,
        };
        setConversationsState((prev) => ({
          userId: user.id,
          items: [newSummary, ...(prev.userId === user.id ? prev.items : [])],
          error: null,
        }));
      }

      toast.success(`Conversation opened with ${targetUser.display_name}`);
    }
  };

  // Flow Step 1: 1st Person searches User ID -> clicks "Add Friend"
  const handleSendFriendRequest = React.useCallback(
    async (targetUser: UserProfile) => {
      if (!user) return;
      const res = await sendFriendRequest(user.id, targetUser.id);
      if (!res.success) {
        toast.error(res.error || 'Could not send friend request.');
        return;
      }
      if (res.status === 'accepted') {
        toast.success(`You and ${targetUser.display_name} are now confirmed friends!`);
        const convRes = await createOrGetDirectConversation(targetUser.id, user.id);
        if (convRes.conversationId) {
          setIsSearchDialogOpen(false);
          setActiveTab('chats');
          setSelectedConversationId(convRes.conversationId);
        }
      } else {
        toast.success(
          `Friend request sent to @${targetUser.username}! Once they confirm, you can both converse.`
        );
      }
    },
    [user]
  );

  const pruneFriendshipLocally = React.useCallback((otherUserId: string) => {
    setFriendshipsState((prev) => {
      const nextFriendIds = new Set(prev.friendIds);
      nextFriendIds.delete(otherUserId);
      const nextBlockedByMe = new Set(prev.blockedByMeIds);
      nextBlockedByMe.delete(otherUserId);
      const nextBlockedByThem = new Set(prev.blockedByThemIds);
      nextBlockedByThem.delete(otherUserId);
      const nextRelations = { ...prev.relationByUserId };
      delete nextRelations[otherUserId];
      return {
        records: prev.records.filter((r) => r.otherUserId !== otherUserId),
        friendIds: nextFriendIds,
        blockedByMeIds: nextBlockedByMe,
        blockedByThemIds: nextBlockedByThem,
        incomingRequests: prev.incomingRequests.filter((r) => r.otherUserId !== otherUserId),
        outgoingRequests: prev.outgoingRequests.filter((r) => r.otherUserId !== otherUserId),
        relationByUserId: nextRelations,
      };
    });
  }, []);

  // Flow Step 2: 2nd Person clicks "Confirm Friend" -> Both are now friends & conversation opens
  const handleConfirmFriendRequest = React.useCallback(
    async (targetUser: UserProfile) => {
      if (!user) return;
      const existingRecord = friendshipsState.records.find(
        (r) => r.otherUserId === targetUser.id
      );
      const res = await confirmFriendRequest(user.id, targetUser.id, existingRecord?.id);
      if (!res.success) {
        toast.error(res.error || 'Could not confirm friend request.');
        return;
      }
      setFriendshipsState((prev) => {
        const nextFriendIds = new Set(prev.friendIds);
        nextFriendIds.add(targetUser.id);
        return {
          ...prev,
          friendIds: nextFriendIds,
          incomingRequests: prev.incomingRequests.filter((r) => r.otherUserId !== targetUser.id),
          outgoingRequests: prev.outgoingRequests.filter((r) => r.otherUserId !== targetUser.id),
          relationByUserId: { ...prev.relationByUserId, [targetUser.id]: 'friends' },
        };
      });
      toast.success(`Friend confirmed! Starting conversation with ${targetUser.display_name}...`);

      setIsStartingChat(true);
      const convRes = await createOrGetDirectConversation(targetUser.id, user.id);
      setIsStartingChat(false);

      if (convRes.conversationId) {
        setIsSearchDialogOpen(false);
        setActiveTab('chats');
        setSelectedConversationId(convRes.conversationId);
      }
    },
    [user, friendshipsState.records]
  );

  const handleDeclineOrCancelFriendRequest = React.useCallback(
    async (otherUserId: string) => {
      if (!user) return;
      const existingRecord = friendshipsState.records.find(
        (r) => r.otherUserId === otherUserId
      );
      const res = await removeOrCancelFriendship(user.id, otherUserId, existingRecord?.id);
      if (!res.success) {
        toast.error(res.error || 'Could not remove friend.');
        return;
      }
      pruneFriendshipLocally(otherUserId);
      toast.info('Removed from friends.');
    },
    [user, friendshipsState.records, pruneFriendshipLocally]
  );

  const handleDeleteConversationFromList = React.useCallback(
    async (conversationId: string) => {
      if (!user || !conversationId) return;
      const uid = user.id;
      const res = await deleteConversationForUser(conversationId, uid);
      if (!res.success) {
        toast.error(res.error || 'Could not delete chat from list.');
        return;
      }
      if (selectedConversationId === conversationId) {
        setSelectedConversationId(null);
      }
      setConversationsState((prev) => ({
        ...prev,
        items: prev.items.filter((c) => c.id !== conversationId),
      }));
      toast.success('Chat deleted from your chat list.');
    },
    [user, selectedConversationId]
  );

  const handleRemoveFriendFromChat = React.useCallback(
    async (targetUserId: string, conversationId?: string) => {
      if (!user || !targetUserId) return;
      const existingRecord = friendshipsState.records.find(
        (r) => r.otherUserId === targetUserId
      );
      const res = await removeOrCancelFriendship(user.id, targetUserId, existingRecord?.id);
      if (!res.success) {
        toast.error(res.error || 'Could not remove friend.');
        return;
      }
      pruneFriendshipLocally(targetUserId);
      if (conversationId) {
        await deleteConversationForUser(conversationId, user.id);
        if (selectedConversationId === conversationId) {
          setSelectedConversationId(null);
        }
        setConversationsState((prev) => ({
          ...prev,
          items: prev.items.filter((c) => c.id !== conversationId),
        }));
      }
      toast.success('Removed from friends and cleared from chat list.');
    },
    [user, selectedConversationId, friendshipsState.records, pruneFriendshipLocally]
  );

  // Bi-directional Contact Block & Unblock handlers
  const handleBlockUser = React.useCallback(
    async (targetUserId: string) => {
      if (!user || !targetUserId || targetUserId === user.id) return;
      const res = await blockUser(user.id, targetUserId);
      if (!res.success) {
        toast.error(res.error || 'Could not block contact.');
        return;
      }
      toast.success(
        'Contact blocked. They can no longer see your Story, DP, Online status, or Last Seen, and calls/messages are paused.'
      );
    },
    [user]
  );

  const handleUnblockUser = React.useCallback(
    async (targetUserId: string) => {
      if (!user || !targetUserId || targetUserId === user.id) return;
      const res = await unblockUser(user.id, targetUserId);
      if (!res.success) {
        toast.error(res.error || 'Could not unblock contact.');
        return;
      }
      toast.success('Contact unblocked. Encrypted messaging and calls are now restored.');
    },
    [user]
  );

  const handleGroupCreated = React.useCallback((conversationId: string) => {
    setActiveTab('chats');
    setSelectedConversationId(conversationId);
  }, []);

  const handleUpdateDisappearingTimer = React.useCallback(
    async (
      conversationId: string,
      timerSeconds: DisappearingTimerSeconds
    ): Promise<boolean> => {
      if (!user) return false;
      const uid = user.id;
      const targetConv = conversations.find((c) => c.id === conversationId);
      const partnerId = targetConv?.other_participant?.id;
      const participantsList =
        targetConv?.participants && targetConv.participants.length > 0
          ? targetConv.participants
          : partnerId && partnerId !== uid
          ? getSortedParticipants(uid, partnerId)
          : [uid];

      const prevTimer = targetConv?.disappearing_timer_seconds ?? 0;

      // Optimistic state update
      setConversationsState((prev) => {
        if (prev.userId !== uid) return prev;
        return {
          ...prev,
          items: prev.items.map((item) =>
            item.id === conversationId
              ? { ...item, disappearing_timer_seconds: timerSeconds }
              : item
          ),
        };
      });

      const res = await updateConversationDisappearingTimer({
        conversationId,
        currentUserId: uid,
        actorName: profile?.display_name || user.displayName || 'Participant',
        participants: participantsList,
        timerSeconds,
      });

      if (!res.success) {
        setConversationsState((prev) => {
          if (prev.userId !== uid) return prev;
          return {
            ...prev,
            items: prev.items.map((item) =>
              item.id === conversationId
                ? { ...item, disappearing_timer_seconds: prevTimer }
                : item
            ),
          };
        });
        toast.error(res.error || 'Could not update disappearing message timer.');
        return false;
      }

      toast.success(
        timerSeconds > 0
          ? `Disappearing messages set to ${formatDisappearingTimerLabel(timerSeconds)}`
          : 'Disappearing messages turned off'
      );
      return true;
    },
    [user, profile?.display_name, conversations]
  );

  const handleUpdateGroup = React.useCallback(
    async (
      conversationId: string,
      updates: { title?: string; description?: string; avatarUrl?: string }
    ): Promise<boolean> => {
      const target = conversations.find((c) => c.id === conversationId);
      const res = await updateGroupDetails(conversationId, updates, {
        actorId: user?.id,
        actorName: profile?.display_name || user?.displayName || 'Admin',
        participants: target?.participants || [],
        previousTitle: target?.title || undefined,
        previousDescription: target?.description || undefined,
        previousAvatarUrl: target?.avatar_url || null,
      });
      if (!res.success) {
        toast.error(res.error || 'Could not update group details.');
        return false;
      }
      toast.success('Group details updated');
      return true;
    },
    [conversations, user?.id, user?.displayName, profile?.display_name]
  );

  const handleUpdateGroupPrivacy = React.useCallback(
    async (
      conversationId: string,
      settings: { onlyAdminsCanMessage?: boolean; onlyAdminsCanEditInfo?: boolean }
    ): Promise<boolean> => {
      if (!user) return false;
      const target = conversations.find((c) => c.id === conversationId);
      const res = await updateGroupPrivacySettings({
        conversationId,
        actorId: user.id,
        actorName: profile?.display_name || user.displayName || 'Admin',
        participants: target?.participants || [],
        onlyAdminsCanMessage: settings.onlyAdminsCanMessage,
        onlyAdminsCanEditInfo: settings.onlyAdminsCanEditInfo,
      });
      if (!res.success) {
        toast.error(res.error || 'Could not update group privacy settings.');
        return false;
      }
      toast.success('Group privacy settings updated');
      return true;
    },
    [user, profile?.display_name, conversations]
  );

  const handleAddGroupMembers = React.useCallback(
    async (conversationId: string, newMemberIds: string[]): Promise<boolean> => {
      const target = conversations.find((c) => c.id === conversationId);
      if (!target) return false;
      const res = await addGroupMembers(
        conversationId,
        newMemberIds,
        target.participants || [],
        {
          actorId: user?.id,
          actorName: profile?.display_name || user?.displayName || 'Admin',
        }
      );
      if (!res.success) {
        toast.error(res.error || 'Could not add member to group.');
        return false;
      }
      toast.success('Member added to group');
      return true;
    },
    [conversations, user?.id, user?.displayName, profile?.display_name]
  );

  const handleRemoveGroupMember = React.useCallback(
    async (conversationId: string, targetUserId: string): Promise<boolean> => {
      const target = conversations.find((c) => c.id === conversationId);
      if (!target) return false;
      const removedProfile = (target.participant_profiles || []).find(
        (p) => p.id === targetUserId
      );
      const res = await removeGroupMember(
        conversationId,
        targetUserId,
        target.participants || [],
        target.admin_ids || [],
        {
          actorId: user?.id,
          actorName: profile?.display_name || user?.displayName || 'Admin',
          removedMemberName: removedProfile?.display_name || 'a member',
        }
      );
      if (!res.success) {
        toast.error(res.error || 'Could not remove member.');
        return false;
      }
      toast.success('Member removed from group');
      return true;
    },
    [conversations, user?.id, user?.displayName, profile?.display_name]
  );

  const handleLeaveGroup = React.useCallback(
    async (conversationId: string): Promise<boolean> => {
      if (!user) return false;
      const target = conversations.find((c) => c.id === conversationId);
      if (!target) return false;
      const res = await leaveGroupConversation(
        conversationId,
        user.id,
        target.participants || [],
        target.admin_ids || [],
        profile?.display_name || user.displayName || 'Member'
      );
      if (!res.success) {
        toast.error(res.error || 'Could not leave group.');
        return false;
      }
      if (selectedConversationId === conversationId) {
        setSelectedConversationId(null);
      }
      toast.success(`Left "${target.title || 'group'}"`);
      return true;
    },
    [user, profile?.display_name, conversations, selectedConversationId]
  );

  const handleDeleteGroup = React.useCallback(
    async (conversationId: string): Promise<boolean> => {
      if (!user) return false;
      const target = conversations.find((c) => c.id === conversationId);
      const res = await deleteGroupConversation(conversationId);
      if (!res.success) {
        toast.error(res.error || 'Could not delete group.');
        return false;
      }
      if (selectedConversationId === conversationId) {
        setSelectedConversationId(null);
      }
      setConversationsState((prev) => ({
        ...prev,
        items: prev.items.filter((c) => c.id !== conversationId),
      }));
      toast.success(`Group "${target?.title || 'Group'}" permanently deleted`);
      return true;
    },
    [user, conversations, selectedConversationId]
  );

  const handleJoinGroupByInvite = React.useCallback(
    async (inviteCodeOrLink: string, explicitCode?: string): Promise<boolean> => {
      if (!user) return false;
      const raw = inviteCodeOrLink.trim();
      let groupId = '';
      let inviteCode = (explicitCode || '').trim();

      try {
        if (raw.includes('joinGroup=') || raw.includes('code=')) {
          const parsedUrl = new URL(
            raw.startsWith('http') ? raw : `https://silica.crosx.in/${raw.replace(/^\?/, '?')}`
          );
          groupId = parsedUrl.searchParams.get('joinGroup') || '';
          inviteCode = parsedUrl.searchParams.get('code') || inviteCode;
        } else if (!raw.startsWith('grp_')) {
          // User pasted a raw invite code directly
          inviteCode = raw;
        } else {
          groupId = raw;
        }
      } catch {
        const grpMatch = raw.match(/joinGroup=([A-Za-z0-9_-]+)/);
        const codeMatch = raw.match(/code=([A-Za-z0-9_-]+)/);
        if (grpMatch?.[1]) groupId = grpMatch[1];
        if (codeMatch?.[1]) inviteCode = codeMatch[1];
      }

      if (!inviteCode) {
        toast.error('Please enter a full expiring invite link or code.');
        return false;
      }

      const res = await joinGroupViaInviteLink({
        conversationId: groupId || undefined,
        inviteCode,
        userId: user.id,
        userName: profile?.display_name || user.displayName || 'Member',
      });
      if (!res.success) {
        toast.error(res.error || 'Could not join group via invite link.');
        return false;
      }
      setActiveTab('chats');
      setSelectedConversationId(res.conversationId || groupId);
      toast.success('Joined group via invite link!');
      return true;
    },
    [user, profile?.display_name]
  );

  const handlePinMessage = React.useCallback(
    async (conversationId: string, message: ExtendedMessage | null): Promise<void> => {
      if (!user) return;
      const target = conversations.find((c) => c.id === conversationId);
      const preview = message
        ? message.content?.trim() ||
          (message.attachments && message.attachments.length > 0
            ? `📎 ${message.attachments[0].file_name}`
            : 'Pinned message')
        : null;
      const res = await pinConversationMessage({
        conversationId,
        actorId: user.id,
        actorName: profile?.display_name || user.displayName || 'Participant',
        participants: target?.participants || [],
        messageId: message ? message.id : null,
        messagePreview: preview,
      });
      if (!res.success) {
        toast.error(res.error || 'Could not update pinned message.');
        return;
      }
      toast.success(message ? 'Message pinned to top 📌' : 'Message unpinned');
    },
    [user, profile?.display_name, conversations]
  );

  // Automatically process ?joinGroup=<conversationId>&code=<inviteCode> invite links once authenticated
  React.useEffect(() => {
    if (typeof window === 'undefined' || !user || needsEmailVerification || !isVaultBiometricallyUnlocked) {
      return;
    }
    const params = new URLSearchParams(window.location.search);
    const joinGroupParam = params.get('joinGroup');
    const codeParam = params.get('code');
    if (!joinGroupParam && !codeParam) return;

    params.delete('joinGroup');
    params.delete('code');
    const cleanSearch = params.toString();
    const cleanUrl = `${window.location.pathname}${cleanSearch ? `?${cleanSearch}` : ''}${window.location.hash}`;
    window.history.replaceState(window.history.state, '', cleanUrl);

    queueMicrotask(() => {
      void handleJoinGroupByInvite(joinGroupParam || '', codeParam || undefined);
    });
  }, [user, needsEmailVerification, isVaultBiometricallyUnlocked, handleJoinGroupByInvite]);

  // Panic Lock Shortcut (Ctrl+Shift+L / Cmd+Shift+L) + Idle Auto-Lock Timer
  React.useEffect(() => {
    if (typeof window === 'undefined' || !user?.id || !isVaultBiometricallyUnlocked) return;
    const uid = user.id;

    const handlePanicKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'l') {
        e.preventDefault();
        clearLocalSearchIndex();
        lockBiometricVaultSession(uid);
        toast.success('Vault locked! (Panic Lock)');
      }
    };
    window.addEventListener('keydown', handlePanicKey);

    let lastActivityAt = Date.now();
    const markActivity = () => {
      lastActivityAt = Date.now();
    };
    window.addEventListener('pointerdown', markActivity, { passive: true });
    window.addEventListener('keydown', markActivity, { passive: true });

    const idleTimer = window.setInterval(() => {
      const mins = getVaultAutoLockMinutes(uid);
      if (mins <= 0) return;
      if (Date.now() - lastActivityAt >= mins * 60_000) {
        clearLocalSearchIndex();
        lockBiometricVaultSession(uid);
        toast.success(`Vault auto-locked after ${mins} min idle`);
      }
    }, 10_000);

    return () => {
      window.removeEventListener('keydown', handlePanicKey);
      window.removeEventListener('pointerdown', markActivity);
      window.removeEventListener('keydown', markActivity);
      window.clearInterval(idleTimer);
    };
  }, [user?.id, isVaultBiometricallyUnlocked]);

  // Offline Queue Auto-Flush on reconnect + Scheduled Silent Messages Dispatcher
  React.useEffect(() => {
    if (typeof window === 'undefined' || !user?.id) return;
    const uid = user.id;
    let flushing = false;

    const flushOffline = async () => {
      if (flushing || !navigator.onLine) return;
      const queued = getOfflineQueue(uid);
      if (queued.length === 0) return;
      flushing = true;
      let sent = 0;
      try {
        for (const item of queued) {
          const res = await sendFirestoreMessage({
            conversationId: item.conversationId,
            senderId: uid,
            participants: item.participants,
            content: item.content,
            replyToMessageId: item.replyToMessageId || null,
            isSilent: item.isSilent,
          });
          if (res.message && !res.error) {
            removeOfflineMessage(uid, item.id);
            sent += 1;
          } else {
            incrementOfflineRetry(uid, item.id, res.error);
          }
        }
        if (sent > 0) {
          toast.success(`Back online — delivered ${sent} queued message${sent > 1 ? 's' : ''}!`);
        }
      } finally {
        flushing = false;
      }
    };

    let dispatchingSched = false;
    const dispatchDueScheduled = async () => {
      if (dispatchingSched || !navigator.onLine) return;
      const due = getDueScheduledMessages(uid);
      if (due.length === 0) return;
      dispatchingSched = true;
      try {
        for (const item of due) {
          const res = await sendFirestoreMessage({
            conversationId: item.conversationId,
            senderId: uid,
            participants: item.participants,
            content: item.content,
            replyToMessageId: item.replyToMessageId || null,
            isSilent: item.isSilent,
          });
          if (res.message && !res.error) {
            cancelScheduledMessage(uid, item.id);
            toast.success(
              `Scheduled message sent${item.conversationTitle ? ` to ${item.conversationTitle}` : ''}`
            );
          }
        }
      } finally {
        dispatchingSched = false;
      }
    };

    const handleOnline = () => {
      void flushOffline();
      void dispatchDueScheduled();
    };
    window.addEventListener('online', handleOnline);
    void flushOffline();
    void dispatchDueScheduled();

    const schedInterval = window.setInterval(() => {
      void dispatchDueScheduled();
    }, 15_000);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.clearInterval(schedInterval);
    };
  }, [user?.id]);

  const handleReplyToStory = React.useCallback(
    async (authorId: string, replyText: string) => {
      if (!user || !replyText.trim() || authorId === user.id) return;
      const convRes = await createOrGetDirectConversation(authorId, user.id);
      if (convRes.error || !convRes.conversationId) {
        toast.error(convRes.error || 'Could not open chat to send story reply.');
        return;
      }
      const participants = getSortedParticipants(user.id, authorId);
      const sendRes = await sendFirestoreMessage({
        conversationId: convRes.conversationId,
        senderId: user.id,
        participants,
        content: `Replied to your story: ${replyText.trim()}`,
        messageType: 'text',
      });
      if (sendRes.error) {
        toast.error(sendRes.error);
        return;
      }
      toast.success('Reply sent to private chat!');
    },
    [user]
  );

  const handleReactToStory = React.useCallback(
    async (story: StoryItem, emoji: string) => {
      if (!user || !emoji.trim() || story.author_id === user.id) return;
      const convRes = await createOrGetDirectConversation(story.author_id, user.id);
      if (convRes.error || !convRes.conversationId) {
        toast.error(convRes.error || 'Could not send story reaction.');
        return;
      }
      const participants = getSortedParticipants(user.id, story.author_id);
      const ephemeralContent = buildEphemeralStoryReactionContent({
        emoji: emoji.trim(),
        storyId: story.id,
        storyAuthorId: story.author_id,
        mediaType: story.media_type,
        storyExcerpt:
          story.text_content?.trim().slice(0, 120) ||
          (story.media_type === 'video'
            ? 'Video Story'
            : story.media_type === 'image'
            ? 'Photo Story'
            : 'Story'),
        expiresAt: story.expires_at,
      });
      const sendRes = await sendFirestoreMessage({
        conversationId: convRes.conversationId,
        senderId: user.id,
        participants,
        content: ephemeralContent,
        messageType: 'text',
      });
      if (sendRes.error) {
        toast.error(sendRes.error);
        return;
      }
      playStoryReactionSfx();
      toast.success(`Sent ${emoji} reaction to ${story.author_name.split(' ')[0]}'s story`);
    },
    [user]
  );

  // Step-by-Step Mobile Browser Back Button Navigation (Prevents accidental Chrome/Google exit)
  const navStackStateRef = React.useRef({
    isMobileNavOpen,
    viewerStoryGroupIndex,
    isAddStoryOpen,
    isCreateGroupOpen,
    isSearchDialogOpen,
    isProfileSettingsOpen,
    selectedConversationId,
    activeTab,
  });

  const prevHistoryDepthRef = React.useRef(0);
  const handlingPopStateRef = React.useRef(false);

  React.useEffect(() => {
    navStackStateRef.current = {
      isMobileNavOpen,
      viewerStoryGroupIndex,
      isAddStoryOpen,
      isCreateGroupOpen,
      isSearchDialogOpen,
      isProfileSettingsOpen,
      selectedConversationId,
      activeTab,
    };

    if (typeof window === 'undefined' || !user || needsEmailVerification) return;

    const hasOverlay =
      isMobileNavOpen ||
      viewerStoryGroupIndex !== null ||
      isAddStoryOpen ||
      isCreateGroupOpen ||
      isSearchDialogOpen ||
      isProfileSettingsOpen;

    const targetDepth =
      (activeTab !== 'chats' ? 1 : 0) +
      (selectedConversationId !== null ? 1 : 0) +
      (hasOverlay ? 1 : 0);

    if (handlingPopStateRef.current) {
      handlingPopStateRef.current = false;
      prevHistoryDepthRef.current = targetDepth;
      return;
    }

    if (targetDepth > prevHistoryDepthRef.current) {
      const stepsToAdd = targetDepth - prevHistoryDepthRef.current;
      for (let i = 0; i < stepsToAdd; i++) {
        window.history.pushState(
          { silicaStep: prevHistoryDepthRef.current + i + 1 },
          '',
          window.location.href
        );
      }
    }
    prevHistoryDepthRef.current = targetDepth;
  }, [
    user,
    needsEmailVerification,
    isMobileNavOpen,
    viewerStoryGroupIndex,
    isAddStoryOpen,
    isCreateGroupOpen,
    isSearchDialogOpen,
    isProfileSettingsOpen,
    selectedConversationId,
    activeTab,
  ]);

  React.useEffect(() => {
    if (typeof window === 'undefined' || !user || needsEmailVerification) return;

    // Seed an initial guard entry so mobile back gesture stays inside the app
    if (!window.history.state || window.history.state.silicaRoot !== true) {
      window.history.replaceState({ silicaRoot: true, silicaStep: 0 }, '', window.location.href);
    }

    const handlePopState = () => {
      const current = navStackStateRef.current;
      handlingPopStateRef.current = true;

      // Step 1: Close any open modal or mobile drawer first
      if (current.isMobileNavOpen) {
        setIsMobileNavOpen(false);
        return;
      }
      if (current.viewerStoryGroupIndex !== null) {
        setViewerStoryGroupIndex(null);
        return;
      }
      if (current.isAddStoryOpen) {
        setIsAddStoryOpen(false);
        return;
      }
      if (current.isCreateGroupOpen) {
        setIsCreateGroupOpen(false);
        return;
      }
      if (current.isSearchDialogOpen) {
        setIsSearchDialogOpen(false);
        return;
      }
      if (current.isProfileSettingsOpen) {
        setIsProfileSettingsOpen(false);
        return;
      }

      // Step 2: Step back from active chat to the conversation list
      if (current.selectedConversationId !== null) {
        setSelectedConversationId(null);
        return;
      }

      // Step 3: Step back from Contacts / Archive / Settings tab to Chats root
      if (current.activeTab !== 'chats') {
        setActiveTab('chats');
        return;
      }

      handlingPopStateRef.current = false;
    };

    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
    };
  }, [user, needsEmailVerification]);

  const selectedConversation = React.useMemo(() => {
    return conversations.find((c) => c.id === selectedConversationId) || null;
  }, [conversations, selectedConversationId]);

  const totalUnreadCount = React.useMemo(
    () => activeConversations.reduce((sum, c) => sum + (c.unread_count || 0), 0),
    [activeConversations]
  );

  // 1. Loading state — Page-specific skeleton matching the exact route being loaded
  if (isLoading) {
    if (initialRouteHint === 'app') {
      return <AppShellSkeleton key="skeleton-app" />;
    }
    if (initialRouteHint === 'auth') {
      return <AuthPageSkeleton key="skeleton-auth" />;
    }
    return <LandingPageSkeleton key="skeleton-landing" />;
  }

  // 2. Unauthenticated, pending email verification, or viewing the silica.crosx.in Landing Page
  if (!user || needsEmailVerification || showLandingPreview) {
    const wantsAuthScreen =
      !user && (authFlowView.showAuth || initialRouteHint === 'auth');
    const showLanding =
      !needsEmailVerification && ((user && showLandingPreview) || !wantsAuthScreen);
    return (
      <>
        {needsEmailVerification ? (
          <AuthContainer onOpenAdminPanel={() => setIsAdminPanelOpen(true)} />
        ) : showLanding ? (
          <SilicaLandingPage
            isAuthenticated={Boolean(user)}
            userDisplayName={profile?.display_name || user?.displayName || undefined}
            onEnterWorkspace={() => setShowLandingPreview(false)}
            onNavigateAuth={(initialMode) => {
              setShowLandingPreview(false);
              try {
                window.localStorage.setItem('silica_post_logout_login_v1', '1');
              } catch {
                // Non-fatal
              }
              setAuthFlowView({ showAuth: true, initialMode });
            }}
          />
        ) : (
          <AuthContainer
            key={authFlowView.initialMode}
            initialMode={authFlowView.initialMode}
            onOpenAdminPanel={() => setIsAdminPanelOpen(true)}
            onBackToLanding={() => {
              try {
                window.localStorage.removeItem('silica_post_logout_login_v1');
              } catch {
                // Non-fatal
              }
              setShowLandingPreview(true);
              setAuthFlowView((prev) => ({ ...prev, showAuth: false }));
            }}
          />
        )}

        <AdminPanelModal
          open={isAdminPanelOpen}
          onOpenChange={setIsAdminPanelOpen}
          onStartDirectChatWithUser={(targetUser) => {
            setShowLandingPreview(false);
            void handleStartDirectConversation(targetUser);
          }}
        />
      </>
    );
  }

  // 2b. WebAuthn / Google Passkey Biometric Security Gate before accessing the encrypted message store
  if (!isVaultBiometricallyUnlocked) {
    return (
      <BiometricVaultGate
        userId={user.id}
        userEmail={user.email}
        userDisplayName={profile?.display_name || user.displayName || 'Silica User'}
        userAvatarUrl={profile?.avatar_url || user.photoURL}
        userCredentials={userPasskeys}
        isWebAuthnSupported={biometricVault.isSupported}
        onSignOut={() => void handleLogout()}
      />
    );
  }

  // 3. Authenticated & Biometrically Verified state -> 4-Column Floating Lavender-Plum Messenger Shell
  return (
    <div className="flex h-dvh w-full max-w-[100vw] flex-col overflow-hidden bg-[#ECEEFF] text-[#1D1B2B] antialiased dark:bg-[#0C0C14] dark:text-[#F4F3FA] md:p-3 lg:p-4">
      {/* Modals */}
      <ProfileSetupDialog
        isOpen={isProfileIncomplete}
        onCompleted={dismissProfileOnboarding}
        onSkip={dismissProfileOnboarding}
      />

      <ProfileSettingsDialog
        open={isProfileSettingsOpen}
        onOpenChange={setIsProfileSettingsOpen}
      />

      <EmailSupportDialog
        open={isSupportDialogOpen}
        onOpenChange={setIsSupportDialogOpen}
      />

      <AdminPanelModal
        open={isAdminPanelOpen}
        onOpenChange={setIsAdminPanelOpen}
        onStartDirectChatWithUser={(targetUser) => {
          void handleStartDirectConversation(targetUser);
        }}
      />

      <ContactProfileModal
        open={inspectedListProfile !== null}
        profile={inspectedListProfile}
        blockStatus={
          inspectedListProfile
            ? friendshipsState.blockedByMeIds.has(inspectedListProfile.id)
              ? 'blocked_by_me'
              : friendshipsState.blockedByThemIds.has(inspectedListProfile.id)
              ? 'blocked_by_them'
              : 'none'
            : 'none'
        }
        onClose={() => setInspectedListProfile(null)}
        onBlockUser={
          inspectedListProfile
            ? () => handleBlockUser(inspectedListProfile.id)
            : undefined
        }
        onUnblockUser={
          inspectedListProfile
            ? () => handleUnblockUser(inspectedListProfile.id)
            : undefined
        }
      />

      <UserSearchDialog
        open={isSearchDialogOpen}
        onOpenChange={setIsSearchDialogOpen}
        onSelectUser={handleStartDirectConversation}
        isStartingConversation={isStartingChat}
        relationByUserId={friendshipsState.relationByUserId}
        onSendFriendRequest={handleSendFriendRequest}
        onConfirmFriendRequest={handleConfirmFriendRequest}
      />

      <CreateGroupDialog
        open={isCreateGroupOpen}
        onOpenChange={setIsCreateGroupOpen}
        currentUserId={user.id}
        currentUserName={profile?.display_name || 'Silica User'}
        friendIds={Array.from(friendshipsState.friendIds)}
        onGroupCreated={handleGroupCreated}
      />

      <AddStoryDialog
        open={isAddStoryOpen}
        onOpenChange={setIsAddStoryOpen}
        currentUserProfile={profile}
      />

      <StoryViewerModal
        storyGroups={storyGroups}
        initialGroupIndex={viewerStoryGroupIndex}
        currentUserProfile={profile}
        onClose={() => setViewerStoryGroupIndex(null)}
        onAddStory={() => setIsAddStoryOpen(true)}
        onReplyToStory={handleReplyToStory}
        onReactToStory={handleReactToStory}
      />

      {/* Real-Time Incoming Audio / Video Call Banner */}
      <IncomingCallBanner
        incomingCall={resolvedIncomingCall}
        onAccept={(call) => {
          setIncomingCall(null);
          setAcceptedIncomingCall(call);
          if (call.conversationId) {
            setSelectedConversationId(call.conversationId);
            setActiveTab('chats');
          }
        }}
        onDecline={(call) => {
          setIncomingCall(null);
          void updateCallSessionStatus(call.callId, 'declined');
        }}
      />

      {/* Receiver's Connected WebRTC Audio / Video Call Stage */}
      {acceptedIncomingCall && (
        <OnlineCallModal
          open={Boolean(acceptedIncomingCall)}
          mode={acceptedIncomingCall.mode}
          role="receiver"
          conversationId={acceptedIncomingCall.conversationId}
          title={acceptedIncomingCall.callerName}
          avatarUrl={resolvedAcceptedCallAvatar}
          isRecipientOnline
          currentUserId={user.id}
          currentUserName={profile?.display_name || user.displayName || 'Silica User'}
          currentUserAvatar={profile?.avatar_url || user.photoURL}
          participants={acceptedIncomingCall.participants}
          incomingSession={acceptedIncomingCall}
          onClose={() => {
            setAcceptedIncomingCall(null);
          }}
        />
      )}

      {/* Floating Rounded-3xl Workspace Frame */}
      <div className="flex flex-1 min-h-0 w-full flex-col overflow-hidden bg-white dark:bg-[#151520] md:rounded-[1.625rem] md:border md:border-[#E5E2F5] md:dark:border-[#242236] md:shadow-[0_24px_60px_-20px_rgba(44,39,88,0.16)]">
        {/* Mobile-only Compact Header (hidden when inside an active mobile chat thread so chat header takes full top space) */}
        {(!isMobile || !selectedConversationId) && (
          <Header
            activeSectionTitle={
              activeTab === 'chats'
                ? 'My chats'
                : activeTab === 'contacts'
                ? 'Contacts'
                : activeTab === 'archive'
                ? 'Archive'
                : 'Settings'
            }
            onMobileMenuToggle={() => setIsMobileNavOpen((prev) => !prev)}
            onStartNewChat={() => setIsSearchDialogOpen(true)}
            onOpenSupport={() => setIsSupportDialogOpen(true)}
          />
        )}

        {/* Main 4-Column Workspace */}
        <div className="relative flex flex-1 min-h-0 overflow-hidden">
          {/* Column 1: Left Navigation Sidebar (Desktop & Tablet) */}
          <SidebarNav
            activeTab={activeTab}
            onTabChange={(tab) => {
              setActiveTab(tab);
              setIsMobileNavOpen(false);
            }}
            conversations={activeConversations}
            selectedConversationId={selectedConversationId}
            searchQuery={globalChatSearch}
            onSearchQueryChange={(val) => {
              setGlobalChatSearch(val);
              if (val.trim() && activeTab !== 'chats') {
                setActiveTab('chats');
              }
            }}
            onSelectConversation={(id) => {
              setSelectedConversationId(id);
              setActiveTab('chats');
              setIsMobileNavOpen(false);
            }}
            conversationsCount={activeConversations.length}
            archivedCount={archivedConversations.length}
            unreadCount={totalUnreadCount}
            ownStatus={ownStatus}
            onOpenProfileSettings={() => setIsProfileSettingsOpen(true)}
            onStartNewChat={() => setIsSearchDialogOpen(true)}
            onCreateGroup={() => setIsCreateGroupOpen(true)}
            onOpenSupport={() => setIsSupportDialogOpen(true)}
            className="hidden md:flex"
          />

          {/* Mobile Navigation Drawer */}
          <AnimatePresence>
            {isMobileNavOpen && (
              <motion.div
                key="mobile-nav-backdrop"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.16 }}
                className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs md:hidden"
                onClick={() => setIsMobileNavOpen(false)}
              >
                <motion.div
                  key="mobile-nav-panel"
                  initial={{ x: '-100%' }}
                  animate={{ x: 0 }}
                  exit={{ x: '-100%' }}
                  transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                  className="relative h-full w-[16rem] bg-white shadow-2xl dark:bg-[#151520]"
                  onClick={(e) => e.stopPropagation()}
                >
                  <SidebarNav
                    activeTab={activeTab}
                    onTabChange={(tab) => {
                      setActiveTab(tab);
                      setIsMobileNavOpen(false);
                    }}
                    conversations={activeConversations}
                    selectedConversationId={selectedConversationId}
                    searchQuery={globalChatSearch}
                    onSearchQueryChange={(val) => {
                      setGlobalChatSearch(val);
                      if (val.trim() && activeTab !== 'chats') {
                        setActiveTab('chats');
                      }
                    }}
                    onSelectConversation={(id) => {
                      setSelectedConversationId(id);
                      setActiveTab('chats');
                      setIsMobileNavOpen(false);
                    }}
                    conversationsCount={activeConversations.length}
                    archivedCount={archivedConversations.length}
                    unreadCount={totalUnreadCount}
                    ownStatus={ownStatus}
                    onOpenProfileSettings={() => {
                      setIsMobileNavOpen(false);
                      setIsProfileSettingsOpen(true);
                    }}
                    onStartNewChat={() => {
                      setIsMobileNavOpen(false);
                      setIsSearchDialogOpen(true);
                    }}
                    onCreateGroup={() => {
                      setIsMobileNavOpen(false);
                      setIsCreateGroupOpen(true);
                    }}
                    onOpenSupport={() => {
                      setIsMobileNavOpen(false);
                      setIsSupportDialogOpen(true);
                    }}
                    className="w-full border-r-0"
                  />
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Column 2: Dynamic Middle-Left Panel */}
          <section
            className={`flex h-full w-full flex-col border-r border-[#EEECF7] bg-white dark:border-[#242236] dark:bg-[#151520] md:w-[18.75rem] lg:w-[20.25rem] shrink-0 ${
              isMobile && selectedConversationId ? 'hidden' : 'flex'
            }`}
            aria-label="Conversation panel"
          >
            {activeTab === 'chats' && (
              <ConversationList
                mode="active"
                conversations={activeConversations}
                archivedCount={archivedConversations.length}
                presenceMap={presenceMap}
                typingMap={typingMap}
                onlineCount={activeOnlineCount}
                selectedId={selectedConversationId}
                searchQuery={globalChatSearch}
                onSearchQueryChange={setGlobalChatSearch}
                onSelectConversation={(id) => setSelectedConversationId(id)}
                onStartNewChat={() => setIsSearchDialogOpen(true)}
                onCreateGroup={() => setIsCreateGroupOpen(true)}
                storiesTray={
                  <StoriesTray
                    currentUserProfile={profile}
                    storyGroups={storyGroups}
                    isLoading={Boolean(user && storiesState.userId !== user.id)}
                    onAddStory={() => setIsAddStoryOpen(true)}
                    onOpenStoryGroup={(idx) => setViewerStoryGroupIndex(idx)}
                  />
                }
                onOpenArchive={() => setActiveTab('archive')}
                onTogglePin={(id, next) => void handleToggleConversationPref(id, 'isPinned', next)}
                onToggleMute={(id, next) => void handleToggleConversationPref(id, 'isMuted', next)}
                onToggleArchive={(id, next) =>
                  void handleToggleConversationPref(id, 'isArchived', next)
                }
                onDeleteConversation={(conv) => void handleDeleteConversationFromList(conv.id)}
                onRemoveFriend={(conv) => {
                  if (conv.other_participant?.id) {
                    void handleRemoveFriendFromChat(conv.other_participant.id, conv.id);
                  }
                }}
                onInspectProfile={(p) => setInspectedListProfile(p)}
                isLoading={isLoadingConversations}
                error={conversationsError}
                onRetry={loadConversations}
              />
            )}

            {activeTab === 'contacts' && (
              <ContactsView
                onStartConversation={handleStartDirectConversation}
                isStartingConversation={isStartingChat}
                friendIds={friendshipsState.friendIds}
                blockedByMeIds={friendshipsState.blockedByMeIds}
                incomingRequests={friendshipsState.incomingRequests}
                outgoingRequests={friendshipsState.outgoingRequests}
                relationByUserId={friendshipsState.relationByUserId}
                onOpenUserSearch={() => setIsSearchDialogOpen(true)}
                onConfirmFriendRequest={handleConfirmFriendRequest}
                onDeclineOrCancelRequest={handleDeclineOrCancelFriendRequest}
                onBlockUser={handleBlockUser}
                onUnblockUser={handleUnblockUser}
              />
            )}

            {activeTab === 'archive' && (
              <ConversationList
                mode="archive"
                conversations={archivedConversations}
                presenceMap={presenceMap}
                typingMap={typingMap}
                onlineCount={archivedOnlineCount}
                selectedId={selectedConversationId}
                onSelectConversation={(id) => setSelectedConversationId(id)}
                onBackToChats={() => setActiveTab('chats')}
                onToggleMute={(id, next) => void handleToggleConversationPref(id, 'isMuted', next)}
                onToggleArchive={(id, next) =>
                  void handleToggleConversationPref(id, 'isArchived', next)
                }
                onDeleteConversation={(conv) => void handleDeleteConversationFromList(conv.id)}
                onRemoveFriend={(conv) => {
                  if (conv.other_participant?.id) {
                    void handleRemoveFriendFromChat(conv.other_participant.id, conv.id);
                  }
                }}
                onInspectProfile={(p) => setInspectedListProfile(p)}
                isLoading={isLoadingConversations}
                error={conversationsError}
                onRetry={loadConversations}
              />
            )}

            {activeTab === 'settings' && (
              <div className="flex flex-1 flex-col p-4 overflow-y-auto">
                <h2 className="mb-3 text-[1.0625rem] font-bold tracking-tight text-[#1D1B2B] dark:text-white">
                  Settings
                </h2>
                <div
                  onClick={() => setIsProfileSettingsOpen(true)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setIsProfileSettingsOpen(true);
                    }
                  }}
                  title="Click to upload DP or edit profile"
                  className="mb-4 flex items-center gap-3 rounded-2xl border border-[#ECEAF7] bg-[#F8F7FD] p-3.5 transition-colors hover:border-[#A855F7]/50 dark:border-[#27253B] dark:bg-[#1C1B2B] cursor-pointer"
                >
                  <Avatar
                    size="lg"
                    src={profile?.avatar_url || user.photoURL}
                    fallbackText={profile?.display_name || user.displayName || 'User'}
                    status={ownStatus}
                  />
                  <div className="flex-1 min-w-0 text-left">
                    <h3 className="text-sm font-bold text-[#1D1B2B] dark:text-white truncate">
                      {profile?.display_name || user.displayName || 'Encrypted User'}
                    </h3>
                    <p className="text-xs font-medium text-[#6B5CE7] dark:text-[#C5BAFF] truncate">
                      @{profile?.username || 'user'}
                    </p>
                    <p className="text-[0.6875rem] text-[#8D89A3] truncate mt-0.5">
                      {user.email}
                    </p>
                  </div>
                </div>

                {/* Luxury Theme Studio Section */}
                <div className="mb-4 rounded-2xl border border-[#ECEAF7] bg-[#FAF9FF] p-3 dark:border-[#27253B] dark:bg-[#1B1A2A]">
                  <div className="mb-2.5 flex items-center justify-between">
                    <span className="text-[0.6875rem] font-bold uppercase tracking-[0.1em] text-[#4B4470] dark:text-[#CFC9EC]">
                      Luxury Theme Studio
                    </span>
                    <span className="rounded-full bg-[#EFEAFF] px-2 py-0.5 text-[0.625rem] font-semibold text-[#5E4FD4] dark:bg-[#2A2644] dark:text-[#D9F99D]">
                      3 Modes
                    </span>
                  </div>
                  <ThemeStudioSelector />
                </div>

                <div className="space-y-2 text-left">
                  {/* Read Receipts (Double-Checkmark Status) Privacy Setting */}
                  <div
                    onClick={() => {
                      const nextEnabled = !readReceiptsEnabled;
                      void setReadReceiptsEnabled(nextEnabled);
                    }}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        void setReadReceiptsEnabled(!readReceiptsEnabled);
                      }
                    }}
                    className="flex w-full items-center justify-between gap-2.5 rounded-xl border border-[#ECEAF7] bg-white px-3 py-2.5 text-xs transition-colors hover:border-[#CFC8F4] dark:border-[#27253B] dark:bg-[#1B1A2A] dark:hover:border-[#3A3656] cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition-colors ${
                          readReceiptsEnabled
                            ? 'bg-[#EFF6FF] text-[#2563EB] dark:bg-[#1A2E44] dark:text-[#38BDF8]'
                            : 'bg-[#F3F2F8] text-[#8D89A3] dark:bg-[#252336] dark:text-[#7E7998]'
                        }`}
                      >
                        {readReceiptsEnabled ? (
                          <CheckCheck className="h-4 w-4 stroke-[2.5]" />
                        ) : (
                          <Check className="h-4 w-4 stroke-[2.3]" />
                        )}
                      </span>
                      <div className="min-w-0">
                        <p className="font-semibold text-[#1D1B2B] dark:text-white truncate">
                          Read Receipts
                        </p>
                        <p className="text-[0.65625rem] text-[#7E7999] dark:text-[#9D98B5] truncate">
                          {readReceiptsEnabled
                            ? 'Double-checkmark seen status enabled'
                            : 'Disabled • Only single checkmark shown'}
                        </p>
                      </div>
                    </div>
                    <PremiumSwitch
                      checked={readReceiptsEnabled}
                      accent="sky"
                      size="sm"
                      ariaLabel="Toggle message read receipts (double-checkmark status)"
                    />
                  </div>

                  {/* Presence Status Toggle */}
                  <div
                    onClick={() => {
                      const nextOffline = !appearOffline;
                      void setAppearOffline(nextOffline);
                      toast.success(
                        nextOffline
                          ? 'You now appear offline to contacts.'
                          : 'You are now visible as online.'
                      );
                    }}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        const nextOffline = !appearOffline;
                        void setAppearOffline(nextOffline);
                      }
                    }}
                    className="flex h-10 w-full items-center justify-between gap-2.5 rounded-xl border border-[#ECEAF7] bg-white px-3 text-xs transition-colors hover:border-[#CFC8F4] dark:border-[#27253B] dark:bg-[#1B1A2A] dark:hover:border-[#3A3656] cursor-pointer"
                  >
                    <span className="flex items-center gap-2.5 font-medium text-[#1D1B2B] dark:text-white">
                      <Radio
                        className={`h-4 w-4 ${
                          ownStatus === 'online' ? 'text-emerald-500' : 'text-[#8D89A3]'
                        }`}
                      />
                      <span>Presence Status</span>
                    </span>
                    <div className="flex items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[0.625rem] font-semibold ${
                          ownStatus === 'online'
                            ? 'bg-emerald-500/12 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                            : 'bg-[#EFEFF5] text-[#6B6780] dark:bg-[#262438] dark:text-[#A4A0BC]'
                        }`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            ownStatus === 'online'
                              ? 'bg-emerald-500 shadow-[0_0_8px_2px_rgba(16,185,129,0.65)]'
                              : 'bg-[#9E9AB5]'
                          }`}
                        />
                        {ownStatus === 'online' ? 'Online' : 'Offline'}
                      </span>
                      <PremiumSwitch
                        checked={ownStatus === 'online'}
                        accent="emerald"
                        size="sm"
                        ariaLabel="Toggle online presence visibility"
                      />
                    </div>
                  </div>

                  {/* Message Sounds Toggle */}
                  <div
                    onClick={() => {
                      const nextSound = !notificationPrefs.soundEnabled;
                      saveNotificationPreferences({ soundEnabled: nextSound });
                      if (nextSound) {
                        playIncomingMessageChime();
                        toast.success('Message sound alerts enabled');
                      } else {
                        toast.success('Message sound alerts muted');
                      }
                    }}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        const nextSound = !notificationPrefs.soundEnabled;
                        saveNotificationPreferences({ soundEnabled: nextSound });
                      }
                    }}
                    className="flex h-10 w-full items-center justify-between gap-2.5 rounded-xl border border-[#ECEAF7] bg-white px-3 text-xs transition-colors hover:border-[#CFC8F4] dark:border-[#27253B] dark:bg-[#1B1A2A] dark:hover:border-[#3A3656] cursor-pointer"
                  >
                    <span className="flex items-center gap-2.5 font-medium text-[#1D1B2B] dark:text-white">
                      {notificationPrefs.soundEnabled ? (
                        <Volume2 className="h-4 w-4 text-[#7A68F0]" />
                      ) : (
                        <VolumeX className="h-4 w-4 text-[#8D89A3]" />
                      )}
                      <span>App Sounds</span>
                    </span>
                    <PremiumSwitch
                      checked={notificationPrefs.soundEnabled}
                      size="sm"
                      ariaLabel="Toggle app sound effects"
                    />
                  </div>

                  {/* Custom Subtle Notification Chime Selector */}
                  <div className="rounded-2xl border border-[#ECEAF7] bg-[#FAF9FF] p-3 dark:border-[#27253B] dark:bg-[#1B1A2A]">
                    <div className="mb-2 flex items-center justify-between">
                      <span className="inline-flex items-center gap-1.5 text-[0.6875rem] font-semibold text-[#4B4470] dark:text-[#CFC9EC]">
                        <Music2 className="h-3.5 w-3.5 text-[#7A68F0]" />
                        <span>Notification Chime</span>
                      </span>
                      <span className="text-[0.625rem] text-[#8E89A6]">Tap to preview</span>
                    </div>
                    <div className="grid grid-cols-1 gap-1">
                      {NOTIFICATION_SOUNDS.map((chime) => {
                        const isChosen = notificationPrefs.soundId === chime.id;
                        return (
                          <button
                            key={chime.id}
                            type="button"
                            onClick={() => {
                              saveNotificationPreferences({
                                soundId: chime.id,
                                soundEnabled: true,
                              });
                              playIncomingMessageChime(chime.id);
                            }}
                            className={`flex items-center justify-between rounded-xl px-2.5 py-2 text-left transition-colors cursor-pointer ${
                              isChosen
                                ? 'bg-[#EFEAFF] text-[#2F2566] ring-1 ring-[#C9BCFF] dark:bg-[#2C264F] dark:text-white dark:ring-[#5E4FD4]'
                                : 'hover:bg-white text-[#4A4563] dark:text-[#C4C0DB] dark:hover:bg-[#232138]'
                            }`}
                          >
                            <div className="min-w-0 pr-2">
                              <p className="text-xs font-semibold truncate">{chime.label}</p>
                              <p className="text-[0.65625rem] text-[#8A85A3] dark:text-[#9893B5] truncate">
                                {chime.description}
                              </p>
                            </div>
                            <span
                              className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${
                                isChosen
                                  ? 'bg-[#6D5CE7] text-white'
                                  : 'bg-[#ECE9F7] text-[#6D678A] dark:bg-[#2B2842] dark:text-[#B4AFCE]'
                              }`}
                            >
                              {isChosen ? (
                                <Check className="h-3 w-3" strokeWidth={3} />
                              ) : (
                                <Play className="h-2.5 w-2.5 ml-0.5" />
                              )}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Desktop Alerts Toggle */}
                  <div
                    onClick={async () => {
                      const nextDesktop = !notificationPrefs.desktopEnabled;
                      if (nextDesktop) {
                        const permission = await requestDesktopNotificationPermission();
                        if (permission === 'unsupported') {
                          toast.error('Desktop notifications are not supported in this browser.');
                          return;
                        }
                        if (permission !== 'granted') {
                          saveNotificationPreferences({ desktopEnabled: false });
                          toast.error(
                            'Browser notification permission was blocked. Enable it in browser site settings.'
                          );
                          return;
                        }
                        saveNotificationPreferences({ desktopEnabled: true });
                        toast.success('Desktop notifications enabled');
                      } else {
                        saveNotificationPreferences({ desktopEnabled: false });
                        toast.success('Desktop notifications disabled');
                      }
                    }}
                    role="button"
                    tabIndex={0}
                    className="flex h-10 w-full items-center justify-between gap-2.5 rounded-xl border border-[#ECEAF7] bg-white px-3 text-xs transition-colors hover:border-[#CFC8F4] dark:border-[#27253B] dark:bg-[#1B1A2A] dark:hover:border-[#3A3656] cursor-pointer"
                  >
                    <span className="flex items-center gap-2.5 font-medium text-[#1D1B2B] dark:text-white">
                      {notificationPrefs.desktopEnabled ? (
                        <Bell className="h-4 w-4 text-[#7A68F0]" />
                      ) : (
                        <BellOff className="h-4 w-4 text-[#8D89A3]" />
                      )}
                      <span>Desktop Alerts</span>
                    </span>
                    <PremiumSwitch
                      checked={notificationPrefs.desktopEnabled}
                      size="sm"
                      ariaLabel="Toggle desktop notifications"
                    />
                  </div>

                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setIsProfileSettingsOpen(true)}
                    className="w-full justify-start gap-2.5 text-xs h-10 rounded-xl cursor-pointer"
                  >
                    <User className="h-4 w-4 text-[#7A68F0]" />
                    <span>Edit Profile & Handle</span>
                  </Button>

                  {/* WebAuthn Biometric Passkey & Vault Security Card */}
                  <div className="mt-3 rounded-2xl border border-[#ECEAF7] bg-[#FAF9FF] p-3 dark:border-[#27253B] dark:bg-[#1B1A2A] space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1.5 text-[0.6875rem] font-bold uppercase tracking-[0.08em] text-[#4B4470] dark:text-[#CFC9EC]">
                        <Fingerprint className="h-3.5 w-3.5 text-[#7A68F0] dark:text-[#D9F99D]" />
                        <span>Biometric Passkey Vault</span>
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[0.625rem] font-semibold ${
                          requireBiometricStep
                            ? 'bg-[#EFEAFF] text-[#5E4FD4] dark:bg-[#2A2644] dark:text-[#D9F99D]'
                            : 'bg-[#EFEFF5] text-[#6B6780] dark:bg-[#262438] dark:text-[#A4A0BC]'
                        }`}
                      >
                        {requireBiometricStep ? 'Protected' : 'Optional'}
                      </span>
                    </div>

                    <p className="text-[0.6875rem] leading-relaxed text-[#7E7999] dark:text-[#9D98B5]">
                      Require WebAuthn biometrics (Fingerprint / Face ID) or Google Passkey before opening your encrypted message store.
                    </p>

                    {userPasskeys.length > 0 && (
                      <div className="space-y-1.5">
                        {userPasskeys.map((cred) => (
                          <div
                            key={cred.credentialId}
                            className="flex items-center justify-between rounded-xl border border-[#E5E0FA] bg-white px-2.5 py-1.5 text-[0.6875rem] dark:border-[#2D2946] dark:bg-[#151422]"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <KeyRound className="h-3.5 w-3.5 shrink-0 text-[#6D5CE7] dark:text-[#D9F99D]" />
                              <span className="truncate font-semibold text-[#1D1B2B] dark:text-white">
                                {cred.deviceLabel}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                removeStoredPasskey(cred.credentialId);
                                toast.success('Passkey removed from this device.');
                              }}
                              className="ml-2 text-[#8D89A3] hover:text-red-500 transition-colors cursor-pointer"
                              title="Remove registered passkey"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="grid grid-cols-2 gap-1.5">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={async () => {
                          const res = await registerWebAuthnPasskey({
                            userId: user.id,
                            userEmail: user.email || `${user.id}@silica.local`,
                            userDisplayName:
                              profile?.display_name || user.displayName || 'Silica User',
                          });
                          if (res.success) {
                            toast.success('Biometric Passkey registered on this device!');
                          } else if (res.error) {
                            toast.error(res.error);
                          }
                        }}
                        className="h-8 rounded-xl text-[0.6875rem] gap-1.5 cursor-pointer"
                      >
                        <Fingerprint className="h-3.5 w-3.5 text-[#7A68F0]" />
                        <span>Enroll Passkey</span>
                      </Button>

                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setBiometricVaultRequired(true, user.id);
                          lockBiometricVaultSession(user.id);
                          toast.info('Encrypted message store locked.');
                        }}
                        className="h-8 rounded-xl text-[0.6875rem] gap-1.5 cursor-pointer"
                      >
                        <Lock className="h-3.5 w-3.5 text-[#7A68F0]" />
                        <span>Lock Vault Now</span>
                      </Button>
                    </div>

                    <div
                      onClick={() => {
                        const nextReq = !requireBiometricStep;
                        setBiometricVaultRequired(nextReq, user.id);
                        toast.success(
                          nextReq
                            ? 'Biometric step enabled before accessing messages.'
                            : 'Biometric startup gate paused on this device.'
                        );
                      }}
                      role="button"
                      tabIndex={0}
                      className="flex w-full items-center justify-between rounded-xl border border-[#ECEAF7] bg-white px-2.5 py-2 text-[0.6875rem] font-medium text-[#1D1B2B] hover:border-[#CFC8F4] dark:border-[#2C2944] dark:bg-[#151422] dark:text-white cursor-pointer"
                    >
                      <span>Require Biometric Step on Startup</span>
                      <PremiumSwitch
                        checked={requireBiometricStep}
                        size="sm"
                        ariaLabel="Toggle biometric verification step on startup"
                      />
                    </div>
                  </div>

                  {/* 1-Tap Button to View the silica.crosx.in Landing Page anytime */}
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setShowLandingPreview(true)}
                    className="w-full justify-between gap-2.5 text-xs h-10 rounded-xl mt-2 border-[#FFD7C4] bg-[#FFF8F5] hover:bg-[#FFEEE6] dark:border-[#4A2E23] dark:bg-[#241815] dark:hover:bg-[#31201B] cursor-pointer"
                  >
                    <span className="flex items-center gap-2.5">
                      <Sparkles className="h-4 w-4 text-[#FF6B35]" />
                      <span className="font-semibold text-[#1D1B2B] dark:text-white">
                        View silica.crosx.in Landing Page
                      </span>
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-md bg-[#FF6B35]/15 px-2 py-0.5 font-mono text-[0.625rem] font-bold text-[#FF6B35]">
                      Live
                    </span>
                  </Button>

                  {/* Email-Only Contact Support Button in Settings */}
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setIsSupportDialogOpen(true)}
                    className="w-full justify-between gap-2.5 text-xs h-10 rounded-xl mt-2 border-[#DDD6FA] bg-[#F8F6FF] hover:bg-[#EFEAFF] dark:border-[#322C50] dark:bg-[#1D1A30] dark:hover:bg-[#26223E] cursor-pointer"
                  >
                    <span className="flex items-center gap-2.5">
                      <LifeBuoy className="h-4 w-4 text-[#7A68F0] dark:text-[#D9F99D]" />
                      <span className="font-semibold">Contact Support (Email Only)</span>
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#EFEAFF] px-2 py-0.5 text-[0.625rem] font-bold text-[#5E4FD4] dark:bg-[#2A2644] dark:text-[#D9F99D]">
                      <Mail className="h-3 w-3" />
                      <span>Email</span>
                    </span>
                  </Button>

                  {/* Settings -> About -> Credits & Eagle Tier Diagnostics */}
                  <AboutCreditsCard />

                  <Button
                    variant="destructive"
                    size="sm"
                    onClick={() => void handleLogout()}
                    className="w-full justify-start gap-2.5 text-xs h-10 rounded-xl mt-3 cursor-pointer"
                  >
                    <LogOut className="h-4 w-4" />
                    <span>Sign Out</span>
                  </Button>
                </div>
              </div>
            )}
          </section>

          {/* Columns 3 & 4: Active Chat Card + Right Details Panel (Zero-Latency SPA Stage) */}
          <main
            className={`relative flex h-full flex-1 min-w-0 overflow-hidden bg-[#FAF9FF] p-2 sm:p-2.5 lg:p-3 dark:bg-[#10101A] ${
              isMobile && !selectedConversationId ? 'hidden md:flex' : 'flex'
            }`}
            aria-label="Active conversation stage"
          >
            {selectedConversation ? (
              <div key={selectedConversation.id} className="flex h-full w-full min-w-0">
                <ActiveConversationView
                  conversation={selectedConversation}
                  conversations={conversations}
                  onBack={() => setSelectedConversationId(null)}
                  isMobile={isMobile}
                  onStartNewChat={() => setIsSearchDialogOpen(true)}
                  onTogglePin={(next) =>
                    void handleToggleConversationPref(selectedConversation.id, 'isPinned', next)
                  }
                  onToggleMute={(next) =>
                    void handleToggleConversationPref(selectedConversation.id, 'isMuted', next)
                  }
                  onToggleArchive={(next) =>
                    void handleToggleConversationPref(
                      selectedConversation.id,
                      'isArchived',
                      next
                    )
                  }
                  onUpdateDisappearingTimer={handleUpdateDisappearingTimer}
                  onUpdateGroup={handleUpdateGroup}
                  onUpdateGroupPrivacy={handleUpdateGroupPrivacy}
                  onAddGroupMembers={handleAddGroupMembers}
                  onRemoveGroupMember={handleRemoveGroupMember}
                  onLeaveGroup={handleLeaveGroup}
                  onDeleteGroup={handleDeleteGroup}
                  onJoinGroupByInvite={handleJoinGroupByInvite}
                  onPinMessage={(msg) => handlePinMessage(selectedConversation.id, msg)}
                  onBlockUser={handleBlockUser}
                  onUnblockUser={handleUnblockUser}
                  onRemoveFriend={(targetUserId) =>
                    handleRemoveFriendFromChat(targetUserId, selectedConversation.id)
                  }
                  onDeleteConversation={(convId) => handleDeleteConversationFromList(convId)}
                />
              </div>
            ) : (
              <div className="flex h-full w-full gap-3 overflow-hidden">
                <div className="flex-1 min-w-0 h-full">
                  <EmptyChatState
                    onStartNewChat={() => setIsSearchDialogOpen(true)}
                    onOpenContacts={() => setActiveTab('contacts')}
                  />
                </div>
                <div className="hidden xl:flex w-[18.5rem] shrink-0 h-full">
                  <ConversationDetailsPanel
                    conversation={null}
                    currentUserProfile={profile}
                    isSuperAdmin={Boolean(isAdmin)}
                    messages={[]}
                    onStartNewChat={() => setIsSearchDialogOpen(true)}
                    onJoinGroupByInvite={handleJoinGroupByInvite}
                  />
                </div>
              </div>
            )}
          </main>
        </div>

        {/* Mobile Bottom Thumb-Zone Navigation Bar (1-Tap SPA Switching on Mobile) */}
        {(!isMobile || !selectedConversationId) && (
          <nav
            aria-label="Mobile Bottom Navigation"
            className="flex h-[3.5rem] w-full shrink-0 items-center justify-around border-t border-[#EEECF7] bg-white px-2 md:hidden dark:border-[#242236] dark:bg-[#151520]"
          >
            {(
              [
                {
                  id: 'chats' as NavigationTab,
                  label: 'Chats',
                  icon: MessageSquare,
                  badge: totalUnreadCount > 0 ? totalUnreadCount : undefined,
                },
                {
                  id: 'contacts' as NavigationTab,
                  label: 'Contacts',
                  icon: Users,
                  badge:
                    friendshipsState.incomingRequests.length > 0
                      ? friendshipsState.incomingRequests.length
                      : undefined,
                },
                {
                  id: 'archive' as NavigationTab,
                  label: 'Archive',
                  icon: Archive,
                  badge:
                    archivedConversations.length > 0
                      ? archivedConversations.length
                      : undefined,
                },
                {
                  id: 'settings' as NavigationTab,
                  label: 'Settings',
                  icon: Settings,
                  badge: undefined,
                },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    setIsMobileNavOpen(false);
                  }}
                  className={`relative flex min-h-[2.75rem] min-w-[3.75rem] flex-col items-center justify-center gap-0.5 rounded-xl px-2.5 py-1 transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-[#F3F0FF] text-[#5E4FD4] font-bold dark:bg-[#242138] dark:text-[#D9F99D]'
                      : 'text-[#6A6680] font-medium hover:text-[#1D1B2B] dark:text-[#9C98B4] dark:hover:text-white'
                  }`}
                >
                  <div className="relative flex items-center justify-center">
                    <Icon className="h-4 w-4" strokeWidth={isActive ? 2.3 : 1.9} />
                    {item.badge !== undefined && (
                      <span className="absolute -right-3 -top-1.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[#6D5CE7] px-1 font-mono text-[0.59375rem] font-bold tabular-nums text-white dark:bg-[#D9F99D] dark:text-[#1A2E05]">
                        {item.badge}
                      </span>
                    )}
                  </div>
                  <span className="text-[0.65625rem] leading-none">{item.label}</span>
                </button>
              );
            })}
          </nav>
        )}

        {/* Luxury Global Footer Watermark Bar (Desktop & Tablet) */}
        <footer className="hidden md:flex items-center justify-between border-t border-[#EEECF7] bg-[#FDFCFF] px-4 py-1.5 text-[0.6875rem] text-[#6E698A] shrink-0 dark:border-[#242236] dark:bg-[#12121C] dark:text-[#A29DC0]">
          <div className="flex items-center gap-2 min-w-0">
            <SilicaLogo size="xs" interactive={false} />
            <span className="font-bold text-[#1D1B2B] dark:text-white">Silica</span>
            <span aria-hidden="true" className="opacity-45">·</span>
            <span className="truncate hidden sm:inline">
              High Security Protected Workspace
            </span>
          </div>

          <div className="inline-flex items-center gap-1.5 rounded-full border border-[#E5E0FA] bg-[#F6F3FF] px-2.5 py-0.5 text-[0.65rem] font-semibold tracking-wide text-[#4D4382] shadow-2xs dark:border-white/10 dark:bg-[#1E1C30] dark:text-[#D5CEFF]">
            <Sparkles className="h-2.5 w-2.5 text-[#A855F7] dark:text-[#D9F99D]" />
            <span>
              Powerd By <strong className="font-bold text-[#1D1B2B] dark:text-white">CrosX Dev Studio</strong>
            </span>
          </div>
        </footer>
      </div>
    </div>
  );
}
