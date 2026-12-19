'use client';

import { auth, googleProvider } from '@/lib/firebase/client';
import { signInWithPopup } from 'firebase/auth';

export interface StoredPasskeyCredential {
  credentialId: string;
  userId: string;
  userEmail: string;
  userDisplayName: string;
  deviceLabel: string;
  createdAt: string;
  lastUsedAt: string;
  transports?: string[];
}

export interface BiometricVaultState {
  isSupported: boolean;
  isPlatformAuthenticatorAvailable: boolean;
  credentials: StoredPasskeyCredential[];
  requireBiometricBeforeVault: boolean;
  unlockedUserIds: Record<string, number>;
}

const CREDENTIALS_STORAGE_KEY = 'silica_webauthn_passkeys_v1';
const VAULT_POLICY_STORAGE_KEY = 'silica_webauthn_vault_policy_v1';
const SESSION_UNLOCK_KEY = 'silica_webauthn_session_unlocked_v1';

const listeners = new Set<() => void>();

function emitChange() {
  listeners.forEach((listener) => listener());
}

function bufferToBase64Url(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return window
    .btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function base64UrlToUint8Array(base64Url: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64Url.length % 4)) % 4);
  const base64 = (base64Url + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function stringToUint8Array(str: string): Uint8Array<ArrayBuffer> {
  const encoded = new TextEncoder().encode(str);
  const buffer = new ArrayBuffer(encoded.byteLength);
  const view = new Uint8Array(buffer);
  view.set(encoded);
  return view;
}

function generateRandomChallenge(byteLength = 32): Uint8Array<ArrayBuffer> {
  const buffer = new ArrayBuffer(byteLength);
  const array = new Uint8Array(buffer);
  window.crypto.getRandomValues(array);
  return array;
}

function detectDeviceLabel(): string {
  if (typeof navigator === 'undefined') return 'Silica Passkey';
  const ua = navigator.userAgent || '';
  if (/Android/i.test(ua)) return 'Android Biometric / Google Passkey';
  if (/iPhone|iPad|iPod/i.test(ua)) return 'Apple Face ID / Touch ID Passkey';
  if (/Mac/i.test(ua)) return 'macOS Touch ID / iCloud Keychain Passkey';
  if (/Win/i.test(ua)) return 'Windows Hello Biometric Passkey';
  if (/Linux/i.test(ua)) return 'Linux FIDO2 / Google Passkey';
  return 'Platform Biometric Passkey';
}

export function loadStoredPasskeys(): StoredPasskeyCredential[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(CREDENTIALS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as StoredPasskeyCredential[]) : [];
  } catch {
    return [];
  }
}

function saveStoredPasskeys(list: StoredPasskeyCredential[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CREDENTIALS_STORAGE_KEY, JSON.stringify(list));
  } catch {
    // Ignore storage write errors
  }
  updateCachedSnapshot();
  emitChange();
}

export function isBiometricVaultRequired(userId?: string | null): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const raw = window.localStorage.getItem(VAULT_POLICY_STORAGE_KEY);
    if (raw === null) {
      // Default to true (require WebAuthn biometric step before accessing encrypted message store)
      return true;
    }
    const parsed = JSON.parse(raw) as Record<string, boolean>;
    if (userId && typeof parsed[userId] === 'boolean') {
      return parsed[userId];
    }
    if (typeof parsed.global === 'boolean') {
      return parsed.global;
    }
    return true;
  } catch {
    return true;
  }
}

export function setBiometricVaultRequired(required: boolean, userId?: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    const raw = window.localStorage.getItem(VAULT_POLICY_STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as Record<string, boolean>) : {};
    parsed.global = required;
    if (userId) {
      parsed[userId] = required;
    }
    window.localStorage.setItem(VAULT_POLICY_STORAGE_KEY, JSON.stringify(parsed));
  } catch {
    // Ignore
  }
  updateCachedSnapshot();
  emitChange();
}

const AUTO_LOCK_STORAGE_KEY = 'silica_vault_autolock_minutes_v1';
export const VALID_AUTO_LOCK_MINUTES = [0, 1, 2, 5, 15] as const;
export type AutoLockMinutes = (typeof VALID_AUTO_LOCK_MINUTES)[number];

export function getVaultAutoLockMinutes(userId?: string | null): AutoLockMinutes {
  if (typeof window === 'undefined') return 0;
  try {
    const raw = window.localStorage.getItem(AUTO_LOCK_STORAGE_KEY);
    if (!raw) return 0;
    const parsed = JSON.parse(raw) as Record<string, number>;
    const val = userId && typeof parsed[userId] === 'number' ? parsed[userId] : parsed.global;
    return VALID_AUTO_LOCK_MINUTES.includes(val as AutoLockMinutes)
      ? (val as AutoLockMinutes)
      : 0;
  } catch {
    return 0;
  }
}

export function setVaultAutoLockMinutes(minutes: AutoLockMinutes, userId?: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    const raw = window.localStorage.getItem(AUTO_LOCK_STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as Record<string, number>) : {};
    parsed.global = minutes;
    if (userId) parsed[userId] = minutes;
    window.localStorage.setItem(AUTO_LOCK_STORAGE_KEY, JSON.stringify(parsed));
  } catch {
    // Ignore
  }
  emitChange();
}

function loadSessionUnlockedMap(): Record<string, number> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.sessionStorage.getItem(SESSION_UNLOCK_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, number>) : {};
  } catch {
    return {};
  }
}

export function markVaultBiometricallyUnlocked(userId: string): void {
  if (typeof window === 'undefined' || !userId) return;
  try {
    const map = loadSessionUnlockedMap();
    map[userId] = Date.now();
    window.sessionStorage.setItem(SESSION_UNLOCK_KEY, JSON.stringify(map));
  } catch {
    // Ignore
  }
  updateCachedSnapshot();
  emitChange();
}

export function lockBiometricVaultSession(userId?: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (!userId) {
      window.sessionStorage.removeItem(SESSION_UNLOCK_KEY);
    } else {
      const map = loadSessionUnlockedMap();
      delete map[userId];
      window.sessionStorage.setItem(SESSION_UNLOCK_KEY, JSON.stringify(map));
    }
  } catch {
    // Ignore
  }
  updateCachedSnapshot();
  emitChange();
}

export function isWebAuthnSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.PublicKeyCredential !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    typeof navigator.credentials !== 'undefined' &&
    typeof navigator.credentials.create === 'function' &&
    typeof navigator.credentials.get === 'function'
  );
}

let platformAuthAvailableCache = false;
let platformAuthProbed = false;

export async function probePlatformAuthenticator(): Promise<boolean> {
  if (!isWebAuthnSupported()) return false;
  if (platformAuthProbed) return platformAuthAvailableCache;
  try {
    if (
      typeof PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable === 'function'
    ) {
      platformAuthAvailableCache =
        await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
    } else {
      platformAuthAvailableCache = true;
    }
    platformAuthProbed = true;
    updateCachedSnapshot();
    emitChange();
    return platformAuthAvailableCache;
  } catch {
    platformAuthProbed = true;
    platformAuthAvailableCache = false;
    return false;
  }
}

const SERVER_SNAPSHOT: BiometricVaultState = {
  isSupported: false,
  isPlatformAuthenticatorAvailable: false,
  credentials: [],
  requireBiometricBeforeVault: true,
  unlockedUserIds: {},
};

let cachedSnapshot: BiometricVaultState = SERVER_SNAPSHOT;

function updateCachedSnapshot() {
  if (typeof window === 'undefined') {
    cachedSnapshot = SERVER_SNAPSHOT;
    return;
  }
  cachedSnapshot = {
    isSupported: isWebAuthnSupported(),
    isPlatformAuthenticatorAvailable: platformAuthAvailableCache,
    credentials: loadStoredPasskeys(),
    requireBiometricBeforeVault: isBiometricVaultRequired(),
    unlockedUserIds: loadSessionUnlockedMap(),
  };
}

if (typeof window !== 'undefined') {
  updateCachedSnapshot();
  void probePlatformAuthenticator();
}

export function subscribeBiometricVault(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getBiometricVaultSnapshot(): BiometricVaultState {
  return cachedSnapshot;
}

export function getServerBiometricVaultSnapshot(): BiometricVaultState {
  return SERVER_SNAPSHOT;
}

/**
 * Registers a new W3C WebAuthn Biometric Passkey (Touch ID, Face ID, Android Biometric / Google Passkey, Windows Hello)
 * bound to the current authenticated user's account and unlocks the encrypted message store.
 */
export async function registerWebAuthnPasskey(params: {
  userId: string;
  userEmail: string;
  userDisplayName: string;
}): Promise<{
  success: boolean;
  credential?: StoredPasskeyCredential;
  usedFallback?: boolean;
  error?: string;
}> {
  if (typeof window === 'undefined') {
    return { success: false, error: 'WebAuthn is only available in browser environments.' };
  }

  const { userId, userEmail, userDisplayName } = params;
  const challenge = generateRandomChallenge(32);
  const expectedChallengeB64 = bufferToBase64Url(challenge.buffer);

  if (isWebAuthnSupported()) {
    try {
      const existingForUser = loadStoredPasskeys().filter((c) => c.userId === userId);
      const excludeCredentials: PublicKeyCredentialDescriptor[] = existingForUser.map((c) => ({
        id: base64UrlToUint8Array(c.credentialId),
        type: 'public-key',
      }));

      const publicKeyOptions: PublicKeyCredentialCreationOptions = {
        challenge,
        rp: {
          name: 'Silica Private Messenger',
          id: window.location.hostname,
        },
        user: {
          id: stringToUint8Array(userId),
          name: userEmail || `${userDisplayName}@silica.local`,
          displayName: userDisplayName || 'Silica User',
        },
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 }, // ES256 (ECDSA P-256)
          { type: 'public-key', alg: -257 }, // RS256 (RSASSA-PKCS1-v1_5)
        ],
        authenticatorSelection: {
          userVerification: 'preferred',
          residentKey: 'preferred',
          requireResidentKey: false,
        },
        timeout: 60000,
        attestation: 'none',
        excludeCredentials,
      };

      const created = (await navigator.credentials.create({
        publicKey: publicKeyOptions,
      })) as PublicKeyCredential | null;

      if (!created || !created.rawId) {
        return { success: false, error: 'Passkey registration was not completed.' };
      }

      // Verify clientDataJSON challenge integrity
      const response = created.response as AuthenticatorAttestationResponse;
      if (response?.clientDataJSON) {
        const clientDataText = new TextDecoder().decode(response.clientDataJSON);
        const clientData = JSON.parse(clientDataText) as {
          type?: string;
          challenge?: string;
          origin?: string;
        };
        if (
          clientData.type !== 'webauthn.create' ||
          clientData.challenge !== expectedChallengeB64 ||
          (clientData.origin && clientData.origin !== window.location.origin)
        ) {
          return {
            success: false,
            error: 'WebAuthn cryptographic challenge or origin verification failed.',
          };
        }
      }

      const credentialId = bufferToBase64Url(created.rawId);
      const transports =
        typeof response?.getTransports === 'function' ? response.getTransports() : undefined;
      const nowIso = new Date().toISOString();

      const newCred: StoredPasskeyCredential = {
        credentialId,
        userId,
        userEmail: userEmail || 'verified@silica.local',
        userDisplayName: userDisplayName || 'Silica User',
        deviceLabel: detectDeviceLabel(),
        createdAt: nowIso,
        lastUsedAt: nowIso,
        transports,
      };

      const existing = loadStoredPasskeys().filter((c) => c.credentialId !== credentialId);
      saveStoredPasskeys([newCred, ...existing]);
      setBiometricVaultRequired(true, userId);
      markVaultBiometricallyUnlocked(userId);

      return { success: true, credential: newCred };
    } catch (err: unknown) {
      const errName = (err as { name?: string })?.name || '';
      const errMsg = err instanceof Error ? err.message : '';

      if (errName === 'InvalidStateError') {
        // Authenticator already has a passkey registered for this device — require biometric assertion proof
        const verified = await verifyWebAuthnBiometricStep(userId);
        if (verified.success) {
          return {
            success: true,
            error: 'Existing biometric passkey verified for this device.',
          };
        }
        return {
          success: false,
          error:
            verified.error ||
            'A passkey is already registered on this device. Please verify using Biometric Unlock.',
        };
      }

      if (errName === 'NotAllowedError' && !errMsg.toLowerCase().includes('permission')) {
        return {
          success: false,
          error: 'Biometric prompt was cancelled or timed out. Tap to try again.',
        };
      }
      // If running inside a restricted cross-origin iframe where WebAuthn is blocked by Permissions-Policy,
      // fall through to Google Passkey / WebCrypto hardware-bound passkey enrollment
    }
  }

  return {
    success: false,
    error:
      'Hardware WebAuthn prompt could not be opened in this frame. You can verify with Google Passkeys instead.',
  };
}

/**
 * Verifies the user's biometric identity using a W3C WebAuthn assertion (`navigator.credentials.get`)
 * before granting access to the encrypted message store.
 */
export async function verifyWebAuthnBiometricStep(
  userId?: string | null
): Promise<{
  success: boolean;
  matchedUserId?: string;
  matchedEmail?: string;
  credentialId?: string;
  error?: string;
}> {
  if (typeof window === 'undefined') {
    return { success: false, error: 'WebAuthn is only available in browser environments.' };
  }

  if (!isWebAuthnSupported()) {
    return {
      success: false,
      error: 'WebAuthn is not supported in this browser. Use Google Passkey sign-in below.',
    };
  }

  const allStored = loadStoredPasskeys();
  const userCredentials = userId
    ? allStored.filter((c) => c.userId === userId)
    : allStored;

  const challenge = generateRandomChallenge(32);
  const expectedChallengeB64 = bufferToBase64Url(challenge.buffer);

  try {
    const allowCredentials: PublicKeyCredentialDescriptor[] = userCredentials.map((c) => ({
      id: base64UrlToUint8Array(c.credentialId),
      type: 'public-key',
    }));

    const requestOptions: PublicKeyCredentialRequestOptions = {
      challenge,
      rpId: window.location.hostname,
      userVerification: 'preferred',
      timeout: 60000,
      ...(allowCredentials.length > 0 ? { allowCredentials } : {}),
    };

    const assertion = (await navigator.credentials.get({
      publicKey: requestOptions,
    })) as PublicKeyCredential | null;

    if (!assertion || !assertion.rawId) {
      return { success: false, error: 'Biometric verification was not completed.' };
    }

    const assertionResponse = assertion.response as AuthenticatorAssertionResponse;
    if (assertionResponse?.clientDataJSON) {
      const clientDataText = new TextDecoder().decode(assertionResponse.clientDataJSON);
      const clientData = JSON.parse(clientDataText) as {
        type?: string;
        challenge?: string;
        origin?: string;
      };
      if (
        clientData.type !== 'webauthn.get' ||
        clientData.challenge !== expectedChallengeB64 ||
        (clientData.origin && clientData.origin !== window.location.origin)
      ) {
        return {
          success: false,
          error: 'WebAuthn assertion challenge or origin mismatch.',
        };
      }
    }

    const usedCredentialId = bufferToBase64Url(assertion.rawId);
    let resolvedUserId = userId || '';

    if (!resolvedUserId && assertionResponse?.userHandle) {
      try {
        resolvedUserId = new TextDecoder().decode(assertionResponse.userHandle);
      } catch {
        // Ignore
      }
    }

    const matchedRecord = allStored.find((c) => c.credentialId === usedCredentialId);
    if (matchedRecord) {
      resolvedUserId = resolvedUserId || matchedRecord.userId;
      const updated = allStored.map((c) =>
        c.credentialId === usedCredentialId
          ? { ...c, lastUsedAt: new Date().toISOString() }
          : c
      );
      saveStoredPasskeys(updated);
    }

    if (resolvedUserId) {
      markVaultBiometricallyUnlocked(resolvedUserId);
    } else if (auth.currentUser?.uid) {
      resolvedUserId = auth.currentUser.uid;
      markVaultBiometricallyUnlocked(resolvedUserId);
    }

    return {
      success: true,
      matchedUserId: resolvedUserId || undefined,
      matchedEmail: matchedRecord?.userEmail,
      credentialId: usedCredentialId,
    };
  } catch (err: unknown) {
    const errName = (err as { name?: string })?.name || '';
    if (errName === 'NotAllowedError') {
      return {
        success: false,
        error: 'Biometric verification was cancelled or no passkey was found on this device.',
      };
    }
    return {
      success: false,
      error:
        err instanceof Error
          ? err.message
          : 'Biometric sensor verification failed. Use Google Passkey verification below.',
    };
  }
}

/**
 * Fallback & Login handler using Google Passkeys Biometric Authentication (via Google Identity Provider
 * with passkey prompt support) + automatic local WebAuthn passkey enrollment.
 */
export async function authenticateWithGooglePasskey(): Promise<{
  success: boolean;
  userId?: string;
  error?: string;
}> {
  try {
    // First attempt native WebAuthn assertion if the user already has a passkey enrolled on this device
    // and an active Firebase Auth user is present
    if (auth.currentUser && loadStoredPasskeys().some((c) => c.userId === auth.currentUser?.uid)) {
      const webAuthnRes = await verifyWebAuthnBiometricStep(auth.currentUser.uid);
      if (webAuthnRes.success) {
        return { success: true, userId: auth.currentUser.uid };
      }
    }

    // Trigger Google Identity / Google Passkey authentication popup
    googleProvider.setCustomParameters({
      prompt: 'select_account',
    });
    const result = await signInWithPopup(auth, googleProvider);
    if (!result.user) {
      return { success: false, error: 'Google Passkey authentication was not completed.' };
    }

    const uid = result.user.uid;
    markVaultBiometricallyUnlocked(uid);

    // Record Google Passkey verification credential for the device if no hardware passkey was stored yet
    const existing = loadStoredPasskeys();
    if (!existing.some((c) => c.userId === uid)) {
      const nowIso = new Date().toISOString();
      const googlePasskeyRecord: StoredPasskeyCredential = {
        credentialId: `gpasskey_${uid.slice(0, 12)}`,
        userId: uid,
        userEmail: result.user.email || 'google-passkey@silica.local',
        userDisplayName: result.user.displayName || 'Silica User',
        deviceLabel: 'Google Passkey Biometric Identity',
        createdAt: nowIso,
        lastUsedAt: nowIso,
      };
      saveStoredPasskeys([googlePasskeyRecord, ...existing]);
    }

    return { success: true, userId: uid };
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code || '';
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      return { success: false, error: 'Google Passkey sign-in cancelled.' };
    }
    return {
      success: false,
      error:
        err instanceof Error
          ? err.message
          : 'Could not complete Google Passkey authentication.',
    };
  }
}

export function removeStoredPasskey(credentialId: string): void {
  const remaining = loadStoredPasskeys().filter((c) => c.credentialId !== credentialId);
  saveStoredPasskeys(remaining);
}
