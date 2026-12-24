'use client';

import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import {
  onAuthStateChanged,
  getAdditionalUserInfo,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  updateProfile as updateFirebaseAuthProfile,
  updatePassword as updateFirebasePassword,
  signOut as firebaseSignOut,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
  deleteDoc,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from '@/lib/firebase/client';
import {
  checkUsernameAvailabilityInFirestore,
  getLocalReadReceiptsPreference,
  mapPublicProfileDoc,
  setLocalReadReceiptsPreference,
} from '@/lib/services/user-service';
import { markUserOffline } from '@/lib/services/presence-service';
import { lockBiometricVaultSession } from '@/lib/services/webauthn-service';
import { ensureDeviceKeyPairPublished } from '@/lib/crypto/e2ee-service';
import type { UserProfile } from '@/types/database.types';
import { toast } from 'sonner';

export interface AppUser {
  id: string;
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
  emailVerified: boolean;
  providerIds: string[];
}

interface AuthContextType {
  user: AppUser | null;
  profile: UserProfile | null;
  isLoading: boolean;
  isProfileIncomplete: boolean;
  needsEmailVerification: boolean;
  hasPasswordProvider: boolean;
  isConfigured: boolean;
  signInWithGoogle: () => Promise<{ success: boolean; error?: string }>;
  signInWithEmail: (
    email: string,
    password: string
  ) => Promise<{ success: boolean; needsVerification?: boolean; error?: string }>;
  signUpWithEmail: (
    email: string,
    password: string,
    displayName: string
  ) => Promise<{ success: boolean; needsVerification?: boolean; error?: string }>;
  sendPasswordReset: (email: string) => Promise<{ success: boolean; error?: string }>;
  resendVerificationEmail: () => Promise<{ success: boolean; error?: string }>;
  checkEmailVerification: (options?: {
    silent?: boolean;
  }) => Promise<{ verified: boolean; error?: string }>;
  updateUserPassword: (newPassword: string) => Promise<{ success: boolean; error?: string }>;
  signOut: () => Promise<void>;
  updateProfile: (updates: {
    username?: string;
    display_name?: string;
    avatar_url?: string | null;
    bio?: string | null;
    read_receipts_enabled?: boolean;
  }) => Promise<{ success: boolean; error?: string }>;
  setReadReceiptsEnabled: (
    enabled: boolean
  ) => Promise<{ success: boolean; error?: string }>;
  checkUsernameAvailability: (
    username: string
  ) => Promise<{ isAvailable: boolean; message?: string }>;
  refreshProfile: () => Promise<void>;
  dismissProfileOnboarding: () => void;
  isAdmin: boolean;
  signInAdminConsole: (
    email: string,
    password: string
  ) => Promise<{ success: boolean; error?: string }>;
  signInAdminConsoleWithGoogle: () => Promise<{ success: boolean; error?: string }>;
}

export const SUPER_ADMIN_EMAIL = 'amalpradhan170@gmail.com';

const AuthContext = createContext<AuthContextType | undefined>(undefined);

function mapFirebaseUser(fbUser: FirebaseUser): AppUser {
  return {
    id: fbUser.uid,
    uid: fbUser.uid,
    email: fbUser.email,
    displayName: fbUser.displayName,
    photoURL: fbUser.photoURL,
    emailVerified: fbUser.emailVerified,
    providerIds: fbUser.providerData.map((p) => p.providerId),
  };
}

function formatFirebaseAuthError(err: unknown): string {
  const code = (err as { code?: string })?.code || '';
  switch (code) {
    case 'auth/unauthorized-domain':
      return 'Google Sign-In requires adding this domain in Live Authentication Settings → Authorized domains. You can also sign in with Email & Password below.';
    case 'auth/operation-not-allowed':
      return 'Email/Password sign-in is not enabled yet in Live Authentication Settings.';
    case 'auth/invalid-credential':
    case 'auth/user-not-found':
    case 'auth/wrong-password':
      return 'Invalid email or password. Please check your credentials and try again.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Try signing in instead.';
    case 'auth/weak-password':
      return 'Password is too weak. Use at least 8 characters with letters and numbers.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a moment before trying again.';
    case 'auth/requires-recent-login':
      return 'For security, please sign out and sign back in before changing your password.';
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'Sign-in cancelled.';
    default:
      return err instanceof Error ? err.message : 'Authentication failed. Please try again.';
  }
}

export const ADMIN_PORTAL_UNLOCKED_STORAGE_KEY = 'silica_admin_portal_unlocked_v1';
const PROFILE_CACHE_PREFIX = 'silica_profile_cache_v2_';
const ONBOARDING_PENDING_PREFIX = 'silica_onboarding_pending_v1_';

function getOnboardingPending(uid: string): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(`${ONBOARDING_PENDING_PREFIX}${uid}`) === '1';
  } catch {
    return false;
  }
}

function setOnboardingPending(uid: string, pending: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    if (pending) {
      window.localStorage.setItem(`${ONBOARDING_PENDING_PREFIX}${uid}`, '1');
    } else {
      window.localStorage.removeItem(`${ONBOARDING_PENDING_PREFIX}${uid}`);
    }
  } catch {
    // Ignore storage errors
  }
}

function getCachedUserProfile(uid: string): UserProfile | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(`${PROFILE_CACHE_PREFIX}${uid}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as UserProfile;
    if (parsed && parsed.id && parsed.username) {
      return parsed;
    }
  } catch {
    // Ignore storage read errors
  }
  return null;
}

function setCachedUserProfile(uid: string, userProfile: UserProfile): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`${PROFILE_CACHE_PREFIX}${uid}`, JSON.stringify(userProfile));
  } catch {
    // Ignore storage quota errors
  }
}

function deriveCleanPermanentHandle(fbUser: FirebaseUser): string {
  const uidSuffix = fbUser.uid
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .slice(0, 4)
    .padEnd(4, '7');
  const rawBase = (
    fbUser.displayName?.trim() ||
    fbUser.email?.split('@')[0]?.trim() ||
    'silica'
  )
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');

  const safeBase =
    !rawBase || rawBase.startsWith('user_') || rawBase.length < 2
      ? 'member'
      : rawBase.slice(0, 20);
  return `${safeBase}_${uidSuffix}`.slice(0, 30);
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AppUser | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [hasAdminCustomClaim, setHasAdminCustomClaim] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [pendingOnboardingUid, setPendingOnboardingUid] = useState<string | null>(null);
  const inFlightProfileSyncRef = React.useRef<Map<string, Promise<UserProfile>>>(new Map());

  const syncOrCreateUserProfile = useCallback(
    async (fbUser: FirebaseUser): Promise<UserProfile> => {
      const uid = fbUser.uid;
      const existingInFlight = inFlightProfileSyncRef.current.get(uid);
      if (existingInFlight) {
        return existingInFlight;
      }

      const syncPromise = (async (): Promise<UserProfile> => {
        // Hydrate from local cache immediately if available
        const cachedProfile = getCachedUserProfile(uid);

        // Ensure Firebase Auth ID token is ready and check custom claims
        const rawEmailLower = (fbUser.email || '').trim().toLowerCase();
        const isVerifiedProvider =
          fbUser.emailVerified ||
          fbUser.providerData.some((p) => p.providerId === 'google.com');
        const isOwnerAdminIdentity =
          rawEmailLower === SUPER_ADMIN_EMAIL && isVerifiedProvider;

        let tokenAdminClaim = isOwnerAdminIdentity;
        try {
          const tokenResult = await fbUser.getIdTokenResult();
          tokenAdminClaim = Boolean(
            isOwnerAdminIdentity ||
              (tokenResult.claims?.admin === true && fbUser.emailVerified)
          );
          setHasAdminCustomClaim(tokenAdminClaim);
        } catch {
          setHasAdminCustomClaim(isOwnerAdminIdentity);
        }

        const email = (
          isOwnerAdminIdentity
            ? SUPER_ADMIN_EMAIL
            : fbUser.email || `${uid}@whisper.local`
        ).slice(0, 320);

        // 1. Ensure private PII document exists in /users/{uid}
        try {
          const privateRef = doc(db, 'users', uid);
          const privateSnap = await getDoc(privateRef);
          if (!privateSnap.exists()) {
            await setDoc(privateRef, {
              uid,
              email,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          } else if (privateSnap.data()?.email !== email) {
            await updateDoc(privateRef, {
              email,
              updatedAt: serverTimestamp(),
            });
          }
        } catch (err) {
          console.warn('Private user doc sync note:', err);
        }

        // 2. Load or initialize public non-PII profile in /publicProfiles/{uid}
        const publicRef = doc(db, 'publicProfiles', uid);
        const permanentHandle =
          cachedProfile?.username && !cachedProfile.username.startsWith('user_')
            ? cachedProfile.username
            : deriveCleanPermanentHandle(fbUser);
        const rawDisplayName = (
          cachedProfile?.display_name?.trim() ||
          fbUser.displayName?.trim() ||
          fbUser.email?.split('@')[0]?.trim() ||
          'Silica User'
        ).slice(0, 80);
        const displayName = rawDisplayName.length >= 1 ? rawDisplayName : 'Silica User';
        const avatarUrl = (fbUser.photoURL || cachedProfile?.avatar_url || '').trim().slice(0, 150000);

        let publicDocVerifiedMissing = false;

        const processExistingPublicSnap = async (
          snapId: string,
          rawData: Record<string, unknown>
        ): Promise<UserProfile> => {
          const currentAvatar =
            typeof rawData.avatarUrl === 'string' ? rawData.avatarUrl.trim() : '';
          const storedUsername =
            typeof rawData.username === 'string' ? rawData.username.trim().toLowerCase() : '';
          const needsHandleUpgrade = !storedUsername || storedUsername.startsWith('user_');

          const updatesToApply: Record<string, unknown> = {};
          if (!currentAvatar && avatarUrl) {
            updatesToApply.avatarUrl = avatarUrl;
            rawData.avatarUrl = avatarUrl;
          }

          if (needsHandleUpgrade) {
            try {
              const claimRef = doc(db, 'usernames', permanentHandle);
              const claimSnap = await getDoc(claimRef);
              if (!claimSnap.exists()) {
                await setDoc(claimRef, {
                  uid,
                  username: permanentHandle,
                  createdAt: serverTimestamp(),
                });
              }
              if (!claimSnap.exists() || claimSnap.data()?.uid === uid) {
                updatesToApply.username = permanentHandle;
                updatesToApply.usernameLower = permanentHandle;
                rawData.username = permanentHandle;
                rawData.usernameLower = permanentHandle;
              }
            } catch {
              rawData.username = permanentHandle;
              rawData.usernameLower = permanentHandle;
            }
          }

          if (isOwnerAdminIdentity && rawData.isAdmin !== true) {
            updatesToApply.isAdmin = true;
            rawData.isAdmin = true;
          }

          if (Object.keys(updatesToApply).length > 0) {
            try {
              await updateDoc(publicRef, {
                ...updatesToApply,
                updatedAt: serverTimestamp(),
              });
            } catch {
              // Ignore non-fatal profile repair error
            }
          }

          const mapped = mapPublicProfileDoc(snapId, rawData);
          const resolvedReadReceipts =
            typeof rawData.readReceiptsEnabled === 'boolean'
              ? rawData.readReceiptsEnabled
              : getLocalReadReceiptsPreference(uid);
          setLocalReadReceiptsPreference(resolvedReadReceipts, uid);
          const finalProfile: UserProfile = {
            ...mapped,
            username:
              mapped.username && !mapped.username.startsWith('user_')
                ? mapped.username
                : permanentHandle,
            email: isOwnerAdminIdentity ? SUPER_ADMIN_EMAIL : fbUser.email || undefined,
            is_admin: isOwnerAdminIdentity || tokenAdminClaim || mapped.is_admin,
            read_receipts_enabled: resolvedReadReceipts,
          };
          setCachedUserProfile(uid, finalProfile);
          return finalProfile;
        };

        try {
          const publicSnap = await getDoc(publicRef);
          if (publicSnap.exists()) {
            return await processExistingPublicSnap(
              publicSnap.id,
              publicSnap.data() as Record<string, unknown>
            );
          } else {
            publicDocVerifiedMissing = true;
          }
        } catch {
          // If initial getDoc failed transiently before token sync, refresh token and retry once
          try {
            await fbUser.getIdToken(true);
            const retrySnap = await getDoc(publicRef);
            if (retrySnap.exists()) {
              return await processExistingPublicSnap(
                retrySnap.id,
                retrySnap.data() as Record<string, unknown>
              );
            } else {
              publicDocVerifiedMissing = true;
            }
          } catch {
            // Transient network error: NEVER overwrite an existing Firestore profile!
            if (cachedProfile) {
              return cachedProfile;
            }
            const nowIso = new Date().toISOString();
            return {
              id: uid,
              email: fbUser.email || undefined,
              username: permanentHandle,
              display_name: displayName,
              avatar_url: avatarUrl || null,
              bio: null,
              status: 'online',
              created_at: nowIso,
              updated_at: nowIso,
            };
          }
        }

        if (!publicDocVerifiedMissing && cachedProfile) {
          return cachedProfile;
        }

        const claimRef = doc(db, 'usernames', permanentHandle);
        try {
          const claimSnap = await getDoc(claimRef);
          if (!claimSnap.exists()) {
            await setDoc(claimRef, {
              uid,
              username: permanentHandle,
              createdAt: serverTimestamp(),
            });
          }
        } catch {
          // Ignore if another account already holds starter handle
        }

        const isSuperAdminAccount = Boolean(isOwnerAdminIdentity || tokenAdminClaim);

        try {
          await setDoc(publicRef, {
            uid,
            username: permanentHandle,
            usernameLower: permanentHandle,
            displayName: isSuperAdminAccount && displayName === 'Silica User' ? 'Amal Pradhan' : displayName,
            displayNameLower: (isSuperAdminAccount && displayName === 'Silica User' ? 'Amal Pradhan' : displayName).toLowerCase(),
            avatarUrl,
            bio: '',
            status: 'online',
            isDiscoverable: true,
            readReceiptsEnabled: true,
            ...(isSuperAdminAccount ? { isAdmin: true } : {}),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch (writeErr) {
          // Check if a concurrent tab or listener created the profile milliseconds earlier
          try {
            const checkSnap = await getDoc(publicRef);
            if (checkSnap.exists()) {
              return await processExistingPublicSnap(
                checkSnap.id,
                checkSnap.data() as Record<string, unknown>
              );
            }
          } catch {
            // Fall through to structured error reporter
          }
          handleFirestoreError(writeErr, OperationType.WRITE, `publicProfiles/${uid}`);
        }

        const nowIso = new Date().toISOString();
        setLocalReadReceiptsPreference(true, uid);
        const createdProfile: UserProfile = {
          id: uid,
          email: isOwnerAdminIdentity ? SUPER_ADMIN_EMAIL : fbUser.email || undefined,
          username: permanentHandle,
          display_name:
            isSuperAdminAccount && displayName === 'Silica User'
              ? 'Amal Pradhan'
              : displayName,
          avatar_url: avatarUrl || null,
          bio: null,
          status: 'online',
          is_admin: isSuperAdminAccount,
          read_receipts_enabled: true,
          created_at: nowIso,
          updated_at: nowIso,
        };
        setCachedUserProfile(uid, createdProfile);
        setOnboardingPending(uid, true);
        setPendingOnboardingUid(uid);
        return createdProfile;
      })();

      inFlightProfileSyncRef.current.set(uid, syncPromise);
      try {
        return await syncPromise;
      } finally {
        inFlightProfileSyncRef.current.delete(uid);
      }
    },
    []
  );

  const refreshProfile = useCallback(async () => {
    const current = auth.currentUser;
    if (!current) return;
    const loaded = await syncOrCreateUserProfile(current);
    setProfile(loaded);
  }, [syncOrCreateUserProfile]);

  useEffect(() => {
    let isMounted = true;

    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      if (!isMounted) return;

      if (!fbUser) {
        try {
          window.localStorage.setItem('silica_has_session_v1', '0');
        } catch {
          // Non-fatal
        }
        setUser(null);
        setProfile(null);
        setHasAdminCustomClaim(false);
        setPendingOnboardingUid(null);
        setIsLoading(false);
        return;
      }

      try {
        window.localStorage.setItem('silica_has_session_v1', '1');
        window.localStorage.removeItem('silica_post_logout_login_v1');
      } catch {
        // Non-fatal
      }

      const mappedUser: AppUser = mapFirebaseUser(fbUser);
      const cached = getCachedUserProfile(fbUser.uid);

      if (getOnboardingPending(fbUser.uid)) {
        setPendingOnboardingUid(fbUser.uid);
      }

      if (cached) {
        setProfile(cached);
        setUser(mappedUser);
        setIsLoading(false);
      } else {
        setUser(mappedUser);
        setIsLoading(false);
      }

      // Publish device ECDH public key in background so it never stalls initial shell hydration
      void ensureDeviceKeyPairPublished(fbUser.uid).catch(() => null);

      try {
        const userProfile = await syncOrCreateUserProfile(fbUser);
        if (isMounted) {
          setProfile(userProfile);
        }
      } catch (err) {
        console.error('Failed to sync profile:', err);
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    });

    return () => {
      isMounted = false;
      unsubscribe();
    };
  }, [syncOrCreateUserProfile]);

  const signInWithGoogle = async (): Promise<{ success: boolean; error?: string }> => {
    try {
      setIsLoading(true);
      const result = await signInWithPopup(auth, googleProvider);
      if (result.user) {
        const isBrandNewGoogleAccount = Boolean(
          getAdditionalUserInfo(result)?.isNewUser
        );
        if (isBrandNewGoogleAccount) {
          setOnboardingPending(result.user.uid, true);
          setPendingOnboardingUid(result.user.uid);
        }
        setUser(mapFirebaseUser(result.user));
        const userProfile = await syncOrCreateUserProfile(result.user);
        await ensureDeviceKeyPairPublished(result.user.uid).catch(() => null);
        setProfile(userProfile);
        toast.success(
          isBrandNewGoogleAccount
            ? 'Account created! Customize your profile or skip to start chatting.'
            : 'Signed in with Google.'
        );
      }
      return { success: true };
    } catch (err: unknown) {
      const msg = formatFirebaseAuthError(err);
      if (msg !== 'Sign-in cancelled.') {
        toast.error(msg);
      }
      return { success: false, error: msg };
    } finally {
      setIsLoading(false);
    }
  };

  const signInWithEmail = async (
    email: string,
    password: string
  ): Promise<{ success: boolean; needsVerification?: boolean; error?: string }> => {
    const cleanEmail = email.trim();

    try {
      const result = await signInWithEmailAndPassword(auth, cleanEmail, password);
      const fbUser = result.user;

      const userProfile = await syncOrCreateUserProfile(fbUser);
      await ensureDeviceKeyPairPublished(fbUser.uid).catch(() => null);
      setProfile(userProfile);

      const rawLower = (fbUser.email || '').trim().toLowerCase();
      const isVerifiedProvider =
        fbUser.emailVerified ||
        fbUser.providerData.some((p) => p.providerId === 'google.com');
      if (rawLower === SUPER_ADMIN_EMAIL && isVerifiedProvider) {
        setHasAdminCustomClaim(true);
      }
      setUser(mapFirebaseUser(fbUser));

      if (!fbUser.emailVerified) {
        toast.info('Please verify your email address via the link sent to your inbox.');
        return { success: true, needsVerification: true };
      }

      toast.success('Signed in successfully.');
      return { success: true, needsVerification: false };
    } catch (err: unknown) {
      const msg = formatFirebaseAuthError(err);
      toast.error(msg);
      return { success: false, error: msg };
    }
  };

  const signInAdminConsole = async (
    email: string,
    password: string
  ): Promise<{ success: boolean; error?: string }> => {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !password) {
      const errMsg = 'Please enter both your Admin email and password.';
      toast.error(errMsg);
      return { success: false, error: errMsg };
    }

    const res = await signInWithEmail(cleanEmail, password);
    if (!res.success || !auth.currentUser) {
      return {
        success: false,
        error: res.error || 'Invalid Admin credentials. Please check your password and try again.',
      };
    }

    const currentEmailLower = (auth.currentUser.email || '').trim().toLowerCase();
    const isVerifiedSession =
      auth.currentUser.emailVerified ||
      auth.currentUser.providerData.some((p) => p.providerId === 'google.com');
    const isOwnerAdmin =
      currentEmailLower === SUPER_ADMIN_EMAIL && isVerifiedSession;

    let isAuthorizedAdmin = isOwnerAdmin;
    try {
      const tokenResult = await auth.currentUser.getIdTokenResult(true);
      isAuthorizedAdmin = Boolean(
        isOwnerAdmin ||
          (tokenResult.claims?.admin === true && auth.currentUser.emailVerified)
      );
    } catch {
      // Keep isOwnerAdmin fallback
    }
    setHasAdminCustomClaim(isAuthorizedAdmin);

    if (!isAuthorizedAdmin) {
      const errMsg =
        'Access denied. Admin privileges require an authorized Admin account.';
      toast.error(errMsg);
      return { success: false, error: errMsg };
    }

    if (typeof window !== 'undefined') {
      try {
        window.sessionStorage.setItem(ADMIN_PORTAL_UNLOCKED_STORAGE_KEY, 'true');
      } catch {
        // Ignore storage error
      }
    }
    return { success: true };
  };

  const signInAdminConsoleWithGoogle = async (): Promise<{
    success: boolean;
    error?: string;
  }> => {
    try {
      const result = await signInWithPopup(auth, googleProvider);
      const fbUser = result.user;
      if (!fbUser) {
        return { success: false, error: 'Google sign-in did not return an account.' };
      }

      setUser(mapFirebaseUser(fbUser));
      const userProfile = await syncOrCreateUserProfile(fbUser);
      await ensureDeviceKeyPairPublished(fbUser.uid).catch(() => null);
      setProfile(userProfile);

      const currentEmailLower = (fbUser.email || '').trim().toLowerCase();
      const isVerifiedSession =
        fbUser.emailVerified ||
        fbUser.providerData.some((p) => p.providerId === 'google.com');
      const isOwnerAdmin =
        currentEmailLower === SUPER_ADMIN_EMAIL && isVerifiedSession;

      let isAuthorizedAdmin = isOwnerAdmin;
      try {
        const tokenResult = await fbUser.getIdTokenResult(true);
        isAuthorizedAdmin = Boolean(
          isOwnerAdmin ||
            (tokenResult.claims?.admin === true && fbUser.emailVerified)
        );
      } catch {
        // Keep isOwnerAdmin fallback
      }
      setHasAdminCustomClaim(isAuthorizedAdmin);

      if (!isAuthorizedAdmin) {
        const errMsg =
          'Access denied. Please sign in with the authorized Admin Google account.';
        toast.error(errMsg);
        return { success: false, error: errMsg };
      }

      if (typeof window !== 'undefined') {
        try {
          window.sessionStorage.setItem(ADMIN_PORTAL_UNLOCKED_STORAGE_KEY, 'true');
        } catch {
          // Ignore storage error
        }
      }
      return { success: true };
    } catch (err: unknown) {
      const msg = formatFirebaseAuthError(err);
      if (msg !== 'Sign-in cancelled.') {
        toast.error(msg);
      }
      return { success: false, error: msg };
    }
  };

  const signUpWithEmail = async (
    email: string,
    password: string,
    displayName: string
  ): Promise<{ success: boolean; needsVerification?: boolean; error?: string }> => {
    try {
      const cleanName = displayName.trim().slice(0, 80);
      const result = await createUserWithEmailAndPassword(auth, email.trim(), password);
      const fbUser = result.user;

      if (cleanName) {
        await updateFirebaseAuthProfile(fbUser, { displayName: cleanName });
      }

      await sendEmailVerification(fbUser).catch(() => {});
      setUser(mapFirebaseUser(fbUser));
      const userProfile = await syncOrCreateUserProfile(fbUser);
      setProfile(userProfile);

      toast.success('Verification email sent! Please confirm your email to continue.');
      return { success: true, needsVerification: !fbUser.emailVerified };
    } catch (err: unknown) {
      const msg = formatFirebaseAuthError(err);
      toast.error(msg);
      return { success: false, error: msg };
    }
  };

  const sendPasswordReset = async (
    email: string
  ): Promise<{ success: boolean; error?: string }> => {
    try {
      await sendPasswordResetEmail(auth, email.trim());
      toast.success('If an account exists for that email, a reset link has been sent.');
      return { success: true };
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/user-not-found') {
        // Avoid disclosing whether an email is registered
        toast.success('If an account exists for that email, a reset link has been sent.');
        return { success: true };
      }
      const msg = formatFirebaseAuthError(err);
      toast.error(msg);
      return { success: false, error: msg };
    }
  };

  const resendVerificationEmail = async (): Promise<{ success: boolean; error?: string }> => {
    const current = auth.currentUser;
    if (!current) {
      return { success: false, error: 'No active session found.' };
    }
    try {
      await sendEmailVerification(current);
      toast.success('Verification email resent. Please check your inbox and spam folder.');
      return { success: true };
    } catch (err: unknown) {
      const msg = formatFirebaseAuthError(err);
      toast.error(msg);
      return { success: false, error: msg };
    }
  };

  const checkEmailVerification = useCallback(
    async (options?: {
      silent?: boolean;
    }): Promise<{ verified: boolean; error?: string }> => {
      const current = auth.currentUser;
      if (!current) {
        return { verified: false, error: 'No active session found.' };
      }
      try {
        await current.reload();
        const refreshed = auth.currentUser;
        if (!refreshed || !refreshed.emailVerified) {
          if (!options?.silent) {
            toast.info('Email not verified yet. Please click the link in your inbox first.');
          }
          return { verified: false };
        }

        // Force fresh ID token so Firestore security rules immediately see email_verified == true
        await refreshed.getIdToken(true);

        setUser(mapFirebaseUser(refreshed));
        const userProfile = await syncOrCreateUserProfile(refreshed);
        await ensureDeviceKeyPairPublished(refreshed.uid).catch(() => null);
        setProfile(userProfile);
        toast.success('Email verified! Welcome to Silica.');
        return { verified: true };
      } catch (err: unknown) {
        const msg = formatFirebaseAuthError(err);
        if (!options?.silent) {
          toast.error(msg);
        }
        return { verified: false, error: msg };
      }
    },
    [syncOrCreateUserProfile]
  );

  const updateUserPassword = async (
    newPassword: string
  ): Promise<{ success: boolean; error?: string }> => {
    const current = auth.currentUser;
    if (!current) {
      return { success: false, error: 'Not authenticated.' };
    }
    try {
      await updateFirebasePassword(current, newPassword);
      toast.success('Password updated successfully.');
      return { success: true };
    } catch (err: unknown) {
      const msg = formatFirebaseAuthError(err);
      toast.error(msg);
      return { success: false, error: msg };
    }
  };

  const signOut = async (): Promise<void> => {
    try {
      const current = auth.currentUser;
      try {
        window.localStorage.setItem('silica_has_session_v1', '0');
        window.localStorage.setItem('silica_post_logout_login_v1', '1');
        if (current?.uid) {
          window.sessionStorage.removeItem(`silica_workspace_state_v1_${current.uid}`);
        }
      } catch {
        // Non-fatal
      }
      if (current?.uid && current.emailVerified) {
        await Promise.race([
          markUserOffline(current.uid).catch(() => {}),
          new Promise((resolve) => setTimeout(resolve, 1200)),
        ]);
      }
      await firebaseSignOut(auth);
      lockBiometricVaultSession(current?.uid || null);
      setHasAdminCustomClaim(false);
      setPendingOnboardingUid(null);
      setUser(null);
      setProfile(null);
      toast.success('Signed out.');
    } catch (err) {
      console.error('Sign out error:', err);
    } finally {
      setIsLoading(false);
    }
  };

  const activeUser: AppUser | null = user;
  const activeProfile: UserProfile | null = profile;

  const checkUsernameAvailability = useCallback(
    async (username: string): Promise<{ isAvailable: boolean; message?: string }> => {
      return checkUsernameAvailabilityInFirestore(username, activeUser?.id);
    },
    [activeUser?.id]
  );

  const updateProfile = async (updates: {
    username?: string;
    display_name?: string;
    avatar_url?: string | null;
    bio?: string | null;
    read_receipts_enabled?: boolean;
  }): Promise<{ success: boolean; error?: string }> => {
    if (!activeUser || !activeUser.emailVerified) {
      return { success: false, error: 'Verified account required.' };
    }

    try {
      const uid = activeUser.uid;
      const oldUsername = activeProfile?.username || '';
      const cleanUsername = (updates.username || oldUsername).toLowerCase().trim();
      const cleanDisplayName = (
        updates.display_name ||
        activeProfile?.display_name ||
        'Silica User'
      )
        .trim()
        .slice(0, 80);
      const fallbackGmailAvatar = (activeUser.photoURL || '').trim();
      const cleanAvatar = (
        updates.avatar_url !== undefined
          ? updates.avatar_url || ''
          : activeProfile?.avatar_url || fallbackGmailAvatar
      )
        .trim()
        .slice(0, 150000);
      const cleanBio = (
        updates.bio !== undefined ? updates.bio || '' : activeProfile?.bio || ''
      )
        .trim()
        .slice(0, 300);
      const nextReadReceipts =
        typeof updates.read_receipts_enabled === 'boolean'
          ? updates.read_receipts_enabled
          : activeProfile?.read_receipts_enabled !== undefined
          ? activeProfile.read_receipts_enabled
          : getLocalReadReceiptsPreference(uid);

      if (!/^[a-z0-9_.]{3,30}$/.test(cleanUsername)) {
        return {
          success: false,
          error: 'Username must be 3-30 lowercase letters, numbers, dots, or underscores.',
        };
      }

      if (!cleanDisplayName) {
        return { success: false, error: 'Display name is required.' };
      }

      if (cleanUsername !== oldUsername) {
        const availability = await checkUsernameAvailabilityInFirestore(cleanUsername, uid);
        if (!availability.isAvailable) {
          toast.error(availability.message || 'Username already taken.');
          return { success: false, error: availability.message || 'Username already taken.' };
        }

        const newClaimRef = doc(db, 'usernames', cleanUsername);
        const existingClaim = await getDoc(newClaimRef);
        if (!existingClaim.exists()) {
          await setDoc(newClaimRef, {
            uid,
            username: cleanUsername,
            createdAt: serverTimestamp(),
          });
        } else if (existingClaim.data()?.uid !== uid) {
          return { success: false, error: 'This username was just claimed by another user.' };
        }
      }

      const publicRef = doc(db, 'publicProfiles', uid);
      await updateDoc(publicRef, {
        username: cleanUsername,
        usernameLower: cleanUsername,
        displayName: cleanDisplayName,
        displayNameLower: cleanDisplayName.toLowerCase(),
        avatarUrl: cleanAvatar,
        bio: cleanBio,
        status: 'online',
        isDiscoverable: true,
        readReceiptsEnabled: nextReadReceipts,
        updatedAt: serverTimestamp(),
      });

      setLocalReadReceiptsPreference(nextReadReceipts, uid);

      if (oldUsername && oldUsername !== cleanUsername) {
        try {
          const oldClaimRef = doc(db, 'usernames', oldUsername);
          const oldSnap = await getDoc(oldClaimRef);
          if (oldSnap.exists() && oldSnap.data()?.uid === uid) {
            await deleteDoc(oldClaimRef);
          }
        } catch {
          // Non-fatal cleanup
        }
      }

      const nowIso = new Date().toISOString();
      const updatedProfile: UserProfile = activeProfile
        ? {
            ...activeProfile,
            username: cleanUsername,
            display_name: cleanDisplayName,
            avatar_url: cleanAvatar || null,
            bio: cleanBio || null,
            read_receipts_enabled: nextReadReceipts,
            updated_at: nowIso,
          }
        : {
            id: uid,
            email: activeUser.email || undefined,
            username: cleanUsername,
            display_name: cleanDisplayName,
            avatar_url: cleanAvatar || null,
            bio: cleanBio || null,
            status: 'online',
            read_receipts_enabled: nextReadReceipts,
            created_at: nowIso,
            updated_at: nowIso,
          };
      setCachedUserProfile(uid, updatedProfile);
      setProfile(updatedProfile);
      setOnboardingPending(uid, false);
      setPendingOnboardingUid((prev) => (prev === uid ? null : prev));

      toast.success('Profile updated.');
      return { success: true };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to update profile.';
      toast.error(msg);
      return { success: false, error: msg };
    }
  };

  const setReadReceiptsEnabled = useCallback(
    async (enabled: boolean): Promise<{ success: boolean; error?: string }> => {
      const uid = activeUser?.uid || null;
      setLocalReadReceiptsPreference(enabled, uid);
      setProfile((prev) =>
        prev
          ? {
              ...prev,
              read_receipts_enabled: enabled,
              updated_at: new Date().toISOString(),
            }
          : prev
      );

      if (!uid || !activeUser?.emailVerified) {
        return { success: true };
      }

      try {
        const publicRef = doc(db, 'publicProfiles', uid);
        await updateDoc(publicRef, {
          readReceiptsEnabled: enabled,
          updatedAt: serverTimestamp(),
        });
        if (activeProfile) {
          setCachedUserProfile(uid, {
            ...activeProfile,
            read_receipts_enabled: enabled,
            updated_at: new Date().toISOString(),
          });
        }
        return { success: true };
      } catch (err: unknown) {
        const msg =
          err instanceof Error ? err.message : 'Failed to sync read receipts preference.';
        return { success: false, error: msg };
      }
    },
    [activeUser?.uid, activeUser?.emailVerified, activeProfile]
  );

  const isAdmin = Boolean(
    hasAdminCustomClaim ||
      profile?.is_admin ||
      (user?.email &&
        user.email.trim().toLowerCase() === SUPER_ADMIN_EMAIL &&
        (user.emailVerified || user.providerIds.includes('google.com')))
  );

  const hasPasswordProvider = Boolean(activeUser?.providerIds.includes('password'));
  const needsEmailVerification = Boolean(
    activeUser && hasPasswordProvider && !activeUser.emailVerified
  );
  const dismissProfileOnboarding = useCallback(() => {
    const uid = activeUser?.uid;
    if (uid) {
      setOnboardingPending(uid, false);
    }
    setPendingOnboardingUid(null);
  }, [activeUser?.uid]);

  const isProfileIncomplete = Boolean(
    !isLoading &&
      activeUser &&
      activeProfile &&
      !needsEmailVerification &&
      (pendingOnboardingUid === activeUser.uid ||
        !activeProfile.username ||
        activeProfile.username.startsWith('user_') ||
        !activeProfile.display_name)
  );

  return (
    <AuthContext.Provider
      value={{
        user: activeUser,
        profile: activeProfile,
        isLoading,
        isProfileIncomplete,
        needsEmailVerification,
        hasPasswordProvider,
        isConfigured: true,
        signInWithGoogle,
        signInWithEmail,
        signUpWithEmail,
        sendPasswordReset,
        resendVerificationEmail,
        checkEmailVerification,
        updateUserPassword,
        signOut,
        updateProfile,
        setReadReceiptsEnabled,
        checkUsernameAvailability,
        refreshProfile,
        dismissProfileOnboarding,
        isAdmin,
        signInAdminConsole,
        signInAdminConsoleWithGoogle,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextType {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
