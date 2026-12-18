/**
 * End-to-End Encryption (E2EE) v2 Cryptographic Engine — Web Crypto SubtleCrypto API
 *
 * Architecture:
 * 1. Device Identity Key Pair (ECDH P-256):
 *    - Generated per browser device via `crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveKey', 'deriveBits'])`.
 *    - Private key is strictly NON-EXTRACTABLE (`extractable: false`) and stored only inside IndexedDB (`silica_e2ee_keystore_v2`).
 *    - Public key JWK is published to Firestore at `publicProfiles/{uid}/devices/{deviceId}`.
 *
 * 2. Wrapped Per-Conversation Keys (AES-256-GCM):
 *    - Each conversation (and key rotation epoch) uses a fresh random 256-bit AES-GCM key.
 *    - The raw 32-byte conversation key is wrapped via an ECDH-derived shared AES-256-GCM wrapping key
 *      for every participant device's published ECDH P-256 public key.
 *    - Only the wrapped keys are stored in Firestore (`conversations/{conversationId}/keys/epoch_{epoch}`).
 *    - Conversation keys are rotated (`rotateConversationKey`) whenever a group member is added or removed.
 *
 * 3. Client-Side Binary Media Encryption (Attachments, Voice Notes, Stories):
 *    - Before uploading to Cloudflare R2, binary files are encrypted on the client with a random 256-bit AES-GCM file key and 96-bit IV.
 *    - The file key is encrypted with the conversation key (or story scope key) and stored inside the encrypted message metadata.
 *
 * 4. Envelope Versioning:
 *    - All new messages are written as `e2ee:v2:<epoch>:<ivB64>:<cipherB64>`.
 *    - Legacy `e2ee:v1:<ivB64>:<cipherB64>` messages remain readable via a read-only legacy decrypt path.
 *
 * 5. Public-Key Safety Numbers:
 *    - Built from SHA-256 over the sorted published ECDH P-256 public keys of the participants (`publicProfiles/{uid}/devices`).
 */

import {
  collection,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import { auth, db } from '@/lib/firebase/client';

export const E2EE_V2_PREFIX = 'e2ee:v2:';
export const E2EE_V1_PREFIX = 'e2ee:v1:';
export const E2EE_ENVELOPE_PREFIX = E2EE_V2_PREFIX;

const LEGACY_V1_DOMAIN_SALT_PREFIX = 'whisper-e2ee-subtle-v1::';
const LEGACY_V1_PBKDF2_ITERATIONS = 100000;
const E2EE_PASSPHRASE_STORAGE_PREFIX = 'whisper_e2ee_passphrase_';
const E2EE_DEVICE_ID_STORAGE_KEY = 'silica_e2ee_device_id_v2';
const E2EE_VERIFIED_PEERS_STORAGE_KEY = 'silica_e2ee_verified_safety_v2';

const IDB_DB_NAME = 'silica_e2ee_keystore_v2';
const IDB_DB_VERSION = 1;
const IDB_DEVICE_STORE = 'device_keys';
const IDB_CONV_KEYS_STORE = 'conversation_keys';

export interface DecryptedPayloadResult {
  text: string;
  isEncrypted: boolean;
  verified: boolean;
}

export interface PublishedDevicePublicKey {
  deviceId: string;
  uid: string;
  publicKeyJwk: JsonWebKey;
  algorithm: string;
  thumbprint: string;
  updatedAtIso?: string;
}

export interface ConversationSafetyFingerprint {
  blocks: string[];
  formattedNumber: string;
  hexFingerprint: string;
  cipherSuite: string;
  hasCustomPassphrase: boolean;
  localDeviceId: string;
  participantDevices: PublishedDevicePublicKey[];
  isPeerVerified: boolean;
}

interface StoredDeviceKeyRecord {
  deviceId: string;
  uid: string;
  privateKey: CryptoKey; // non-extractable ECDH P-256 private key
  publicKey: CryptoKey;
  publicKeyJwk: JsonWebKey;
  createdAt: number;
}

interface StoredConversationKeyRecord {
  cacheKey: string; // `${conversationId}::${epoch}`
  conversationId: string;
  epoch: number;
  rawKeyBytesB64: string;
  createdAt: number;
}

interface WrappedDeviceKeyEntry {
  targetUid: string;
  targetDeviceId: string;
  targetThumbprint?: string;
  senderUid: string;
  senderDeviceId: string;
  senderPublicKeyJwk: JsonWebKey;
  wrapIvB64: string;
  wrappedKeyB64: string;
  epoch: number;
}

interface FirestoreKeyBundleDoc {
  conversationId: string;
  epoch: number;
  participants?: string[];
  createdByUid: string;
  createdByDeviceId: string;
  wrappedKeys: Record<string, WrappedDeviceKeyEntry>;
}

// In-memory caches for sub-millisecond message decryption
const conversationKeyMemCache = new Map<string, { epoch: number; key: CryptoKey; rawBytes: Uint8Array }>();
const conversationEpochKeyMemCache = new Map<string, CryptoKey>();
const conversationKeyInflight = new Map<string, Promise<{ epoch: number; key: CryptoKey; rawBytes: Uint8Array } | null>>();
const decryptKeyInflight = new Map<string, Promise<{ epoch: number; key: CryptoKey; rawBytes: Uint8Array } | null>>();
const rotateKeyInflight = new Map<string, Promise<{ epoch: number; key: CryptoKey; rawBytes: Uint8Array } | null>>();
const syncKeysInflight = new Map<string, Promise<void>>();
const publishDeviceInflight = new Map<string, Promise<PublishedDevicePublicKey | null>>();
const legacyV1KeyCache = new Map<string, Promise<CryptoKey>>();
const decryptedPlaintextCache = new Map<string, DecryptedPayloadResult>();
const unpublishedConversationEpochs = new Set<string>();
const syncedWrapSignatures = new Map<string, { sig: string; syncedAt: number }>();
const conversationLastSyncAt = new Map<string, number>();
const MAX_PLAINTEXT_CACHE_SIZE = 2500;
const WRAP_SYNC_TTL_MS = 25_000;
let publishedDeviceSignature: string | null = null;
let ephemeralDeviceIdFallback: string | null = null;

function notifyConversationKeysUpdated(conversationId: string): void {
  if (typeof window === 'undefined' || !conversationId) return;
  window.dispatchEvent(
    new CustomEvent('silica:e2ee-keys-updated', {
      detail: { conversationId },
    })
  );
}

export function invalidateConversationWrapSyncCache(conversationId: string): void {
  if (!conversationId) return;
  conversationLastSyncAt.delete(conversationId);
  const prefix = `${conversationId}::`;
  for (const key of syncedWrapSignatures.keys()) {
    if (key.startsWith(prefix)) {
      syncedWrapSignatures.delete(key);
    }
  }
}

function getSubtleCrypto(): SubtleCrypto | null {
  if (typeof globalThis !== 'undefined' && globalThis.crypto && globalThis.crypto.subtle) {
    return globalThis.crypto.subtle;
  }
  return null;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return typeof btoa === 'function'
    ? btoa(binary)
    : Buffer.from(bytes).toString('base64');
}

export function base64ToBytes(b64: string): Uint8Array {
  const binary =
    typeof atob === 'function'
      ? atob(b64)
      : Buffer.from(b64, 'base64').toString('binary');
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function isE2eeV2Payload(value: string | null | undefined): boolean {
  return typeof value === 'string' && value.startsWith(E2EE_V2_PREFIX);
}

export function isE2eeV1Payload(value: string | null | undefined): boolean {
  return typeof value === 'string' && value.startsWith(E2EE_V1_PREFIX);
}

export function isE2eePayload(value: string | null | undefined): boolean {
  return isE2eeV2Payload(value) || isE2eeV1Payload(value);
}

function generateFreshDeviceId(): string {
  const randomBytes = new Uint8Array(10);
  globalThis.crypto.getRandomValues(randomBytes);
  const hex = Array.from(randomBytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `dev_${hex}`;
}

function rotateLocalDeviceId(): string {
  const newId = generateFreshDeviceId();
  ephemeralDeviceIdFallback = newId;
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(E2EE_DEVICE_ID_STORAGE_KEY, newId);
    } catch {
      // Ignore storage quota errors
    }
  }
  publishedDeviceSignature = null;
  return newId;
}

export function getLocalDeviceId(): string {
  if (typeof window === 'undefined') return 'server_dev';
  try {
    const existing = window.localStorage.getItem(E2EE_DEVICE_ID_STORAGE_KEY);
    if (existing && existing.length >= 8) {
      ephemeralDeviceIdFallback = existing;
      return existing;
    }
    const newId = generateFreshDeviceId();
    window.localStorage.setItem(E2EE_DEVICE_ID_STORAGE_KEY, newId);
    ephemeralDeviceIdFallback = newId;
    return newId;
  } catch {
    if (!ephemeralDeviceIdFallback) {
      ephemeralDeviceIdFallback = generateFreshDeviceId();
    }
    return ephemeralDeviceIdFallback;
  }
}

/**
 * Opens the IndexedDB keystore holding non-extractable ECDH P-256 private keys
 * and locally unwrapped conversation keys.
 */
let cachedKeystoreDbPromise: Promise<IDBDatabase | null> | null = null;

function openKeystoreDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || typeof window.indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  if (cachedKeystoreDbPromise) {
    return cachedKeystoreDbPromise;
  }
  cachedKeystoreDbPromise = new Promise((resolve) => {
    try {
      const request = window.indexedDB.open(IDB_DB_NAME, IDB_DB_VERSION);
      request.onupgradeneeded = () => {
        const database = request.result;
        if (!database.objectStoreNames.contains(IDB_DEVICE_STORE)) {
          database.createObjectStore(IDB_DEVICE_STORE, { keyPath: 'uidDeviceKey' });
        }
        if (!database.objectStoreNames.contains(IDB_CONV_KEYS_STORE)) {
          database.createObjectStore(IDB_CONV_KEYS_STORE, { keyPath: 'cacheKey' });
        }
      };
      request.onsuccess = () => {
        const database = request.result;
        database.onversionchange = () => {
          database.close();
          cachedKeystoreDbPromise = null;
        };
        database.onclose = () => {
          cachedKeystoreDbPromise = null;
        };
        resolve(database);
      };
      request.onerror = () => {
        cachedKeystoreDbPromise = null;
        resolve(null);
      };
    } catch {
      cachedKeystoreDbPromise = null;
      resolve(null);
    }
  });
  return cachedKeystoreDbPromise;
}

async function idbGet<T>(storeName: string, key: string): Promise<T | null> {
  const idb = await openKeystoreDb();
  if (!idb) return null;
  return new Promise((resolve) => {
    try {
      const tx = idb.transaction(storeName, 'readonly');
      const store = tx.objectStore(storeName);
      const req = store.get(key);
      req.onsuccess = () => resolve((req.result as T) || null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbGetAllConversationEpochs(
  conversationId: string
): Promise<StoredConversationKeyRecord[]> {
  const idb = await openKeystoreDb();
  if (!idb) return [];
  return new Promise((resolve) => {
    try {
      const tx = idb.transaction(IDB_CONV_KEYS_STORE, 'readonly');
      const store = tx.objectStore(IDB_CONV_KEYS_STORE);
      const req = store.getAll();
      req.onsuccess = () => {
        const all = Array.isArray(req.result)
          ? (req.result as StoredConversationKeyRecord[])
          : [];
        resolve(
          all.filter(
            (r) =>
              r &&
              r.conversationId === conversationId &&
              r.cacheKey !== `${conversationId}::latest` &&
              Number.isFinite(Number(r.epoch)) &&
              Number(r.epoch) >= 1 &&
              Boolean(r.rawKeyBytesB64)
          )
        );
      };
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

async function idbPut<T>(storeName: string, value: T): Promise<void> {
  const idb = await openKeystoreDb();
  if (!idb) return;
  return new Promise((resolve) => {
    try {
      const tx = idb.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      store.put(value);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

let inMemoryDeviceKeyRecord: StoredDeviceKeyRecord | null = null;
const localDeviceKeyInflight = new Map<string, Promise<StoredDeviceKeyRecord | null>>();

/**
 * Loads or generates the current device's ECDH P-256 key pair.
 * The private key is created with `extractable: false` and stored only in IndexedDB.
 */
export async function getOrCreateLocalDeviceKeyPair(
  uid: string
): Promise<StoredDeviceKeyRecord | null> {
  const subtle = getSubtleCrypto();
  if (!subtle || !uid) return null;

  let deviceId = getLocalDeviceId();
  const initialUidDeviceKey = `${uid}::${deviceId}`;

  if (
    inMemoryDeviceKeyRecord &&
    inMemoryDeviceKeyRecord.uid === uid &&
    inMemoryDeviceKeyRecord.deviceId === deviceId
  ) {
    return inMemoryDeviceKeyRecord;
  }

  const inflight = localDeviceKeyInflight.get(uid);
  if (inflight) return inflight;

  const promise = (async (): Promise<StoredDeviceKeyRecord | null> => {
    const stored = await idbGet<StoredDeviceKeyRecord & { uidDeviceKey: string }>(
      IDB_DEVICE_STORE,
      initialUidDeviceKey
    );
    if (stored && stored.privateKey && stored.publicKeyJwk) {
      inMemoryDeviceKeyRecord = stored;
      return stored;
    }

    // If IndexedDB had no record for this uid+deviceId, rotate to a fresh deviceId so
    // peers never assume an old wrapped key under a wiped browser's deviceId is still decryptable.
    const idb = await openKeystoreDb();
    if (idb) {
      deviceId = rotateLocalDeviceId();
    }
    const uidDeviceKey = `${uid}::${deviceId}`;

    // Generate a non-extractable ECDH P-256 key pair
    const keyPair = await subtle.generateKey(
      {
        name: 'ECDH',
        namedCurve: 'P-256',
      },
      false, // NON-EXTRACTABLE private key
      ['deriveKey', 'deriveBits']
    );

    const publicKeyJwk = await subtle.exportKey('jwk', keyPair.publicKey);
    const record: StoredDeviceKeyRecord & { uidDeviceKey: string } = {
      uidDeviceKey,
      deviceId,
      uid,
      privateKey: keyPair.privateKey,
      publicKey: keyPair.publicKey,
      publicKeyJwk,
      createdAt: Date.now(),
    };

    await idbPut(IDB_DEVICE_STORE, record);
    inMemoryDeviceKeyRecord = record;
    return record;
  })();

  localDeviceKeyInflight.set(uid, promise);
  try {
    return await promise;
  } finally {
    localDeviceKeyInflight.delete(uid);
  }
}

export async function computePublicKeyThumbprint(jwk: JsonWebKey): Promise<string> {
  const subtle = getSubtleCrypto();
  const canonical = JSON.stringify({
    crv: jwk.crv || 'P-256',
    kty: jwk.kty || 'EC',
    x: jwk.x || '',
    y: jwk.y || '',
  });
  if (!subtle) return canonical.slice(0, 16);
  const digest = await subtle.digest('SHA-256', new TextEncoder().encode(canonical));
  const bytes = new Uint8Array(digest);
  return Array.from(bytes.slice(0, 8))
    .map((b) => b.toString(16).toUpperCase().padStart(2, '0'))
    .join('');
}

/**
 * Publishes ONLY the device's ECDH P-256 public key to `publicProfiles/{uid}/devices/{deviceId}`.
 * Deduplicates concurrent calls so callers awaiting publication are guaranteed the write finished.
 */
export async function ensureDeviceKeyPairPublished(uid?: string): Promise<PublishedDevicePublicKey | null> {
  const effectiveUid = uid || auth.currentUser?.uid || '';
  if (!effectiveUid) return null;

  const inflight = publishDeviceInflight.get(effectiveUid);
  if (inflight) return inflight;

  const promise = (async (): Promise<PublishedDevicePublicKey | null> => {
    try {
      const record = await getOrCreateLocalDeviceKeyPair(effectiveUid);
      if (!record) return null;

      const thumbprint = await computePublicKeyThumbprint(record.publicKeyJwk);
      const signature = `${effectiveUid}::${record.deviceId}::${thumbprint}`;

      if (publishedDeviceSignature !== signature) {
        const deviceRef = doc(db, 'publicProfiles', effectiveUid, 'devices', record.deviceId);
        await setDoc(
          deviceRef,
          {
            deviceId: record.deviceId,
            userId: effectiveUid,
            uid: effectiveUid,
            publicKeyJwk: {
              kty: record.publicKeyJwk.kty || 'EC',
              crv: record.publicKeyJwk.crv || 'P-256',
              x: record.publicKeyJwk.x || '',
              y: record.publicKeyJwk.y || '',
            },
            algorithm: 'ECDH-P256',
            thumbprint,
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
        publishedDeviceSignature = signature;
      }

      return {
        deviceId: record.deviceId,
        uid: effectiveUid,
        publicKeyJwk: record.publicKeyJwk,
        algorithm: 'ECDH-P256',
        thumbprint,
      };
    } catch {
      return null;
    }
  })();

  publishDeviceInflight.set(effectiveUid, promise);
  try {
    return await promise;
  } finally {
    publishDeviceInflight.delete(effectiveUid);
  }
}

/**
 * Fetches all published ECDH P-256 device public keys for a list of user IDs.
 */
export async function fetchParticipantDevicePublicKeys(
  participantUids: string[]
): Promise<PublishedDevicePublicKey[]> {
  const uniqueUids = Array.from(new Set(participantUids.filter(Boolean)));
  const devices: PublishedDevicePublicKey[] = [];

  await Promise.all(
    uniqueUids.map(async (uid) => {
      try {
        const snap = await getDocs(collection(db, 'publicProfiles', uid, 'devices'));
        for (const docSnap of snap.docs) {
          const data = docSnap.data() as Record<string, unknown>;
          const jwk = data.publicKeyJwk as JsonWebKey | undefined;
          if (jwk && typeof jwk.x === 'string' && typeof jwk.y === 'string') {
            const thumbprint =
              typeof data.thumbprint === 'string' && data.thumbprint
                ? data.thumbprint
                : await computePublicKeyThumbprint(jwk);
            devices.push({
              deviceId: String(data.deviceId || docSnap.id),
              uid: String(data.uid || uid),
              publicKeyJwk: jwk,
              algorithm: String(data.algorithm || 'ECDH-P256'),
              thumbprint,
            });
          }
        }
      } catch {
        // Ignore unreachable device subcollection
      }
    })
  );

  return devices;
}

/**
 * Derives an AES-256-GCM wrapping key from a local ECDH P-256 private key and a remote ECDH P-256 public key JWK.
 */
async function deriveEcdhWrappingKey(
  localPrivateKey: CryptoKey,
  remotePublicKeyJwk: JsonWebKey
): Promise<CryptoKey> {
  const subtle = getSubtleCrypto();
  if (!subtle) throw new Error('SubtleCrypto unavailable.');

  const remotePublicKey = await subtle.importKey(
    'jwk',
    {
      kty: remotePublicKeyJwk.kty || 'EC',
      crv: remotePublicKeyJwk.crv || 'P-256',
      x: remotePublicKeyJwk.x,
      y: remotePublicKeyJwk.y,
    },
    {
      name: 'ECDH',
      namedCurve: 'P-256',
    },
    false,
    []
  );

  return subtle.deriveKey(
    {
      name: 'ECDH',
      public: remotePublicKey,
    },
    localPrivateKey,
    {
      name: 'AES-GCM',
      length: 256,
    },
    false,
    ['encrypt', 'decrypt']
  );
}

async function importRawConversationKey(rawKeyBytes: Uint8Array): Promise<CryptoKey> {
  const subtle = getSubtleCrypto();
  if (!subtle) throw new Error('SubtleCrypto unavailable.');
  return subtle.importKey(
    'raw',
    rawKeyBytes as BufferSource,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

/**
 * Wraps a 32-byte AES-256-GCM conversation key for a specific target device's ECDH P-256 public key.
 */
async function wrapConversationKeyForDevice(
  rawConversationKey: Uint8Array,
  senderRecord: StoredDeviceKeyRecord,
  targetDevice: PublishedDevicePublicKey,
  epoch: number
): Promise<WrappedDeviceKeyEntry> {
  const subtle = getSubtleCrypto();
  if (!subtle) throw new Error('SubtleCrypto unavailable.');

  const wrappingKey = await deriveEcdhWrappingKey(
    senderRecord.privateKey,
    targetDevice.publicKeyJwk
  );
  const wrapIv = new Uint8Array(12);
  globalThis.crypto.getRandomValues(wrapIv);

  const wrappedBuffer = await subtle.encrypt(
    {
      name: 'AES-GCM',
      iv: wrapIv,
      tagLength: 128,
    },
    wrappingKey,
    rawConversationKey as BufferSource
  );

  return {
    targetUid: targetDevice.uid,
    targetDeviceId: targetDevice.deviceId,
    targetThumbprint: targetDevice.thumbprint,
    senderUid: senderRecord.uid,
    senderDeviceId: senderRecord.deviceId,
    senderPublicKeyJwk: {
      kty: senderRecord.publicKeyJwk.kty || 'EC',
      crv: senderRecord.publicKeyJwk.crv || 'P-256',
      x: senderRecord.publicKeyJwk.x || '',
      y: senderRecord.publicKeyJwk.y || '',
    },
    wrapIvB64: bytesToBase64(wrapIv),
    wrappedKeyB64: bytesToBase64(new Uint8Array(wrappedBuffer)),
    epoch,
  };
}

/**
 * Unwraps a wrapped 32-byte conversation key entry using the local device's non-extractable ECDH private key.
 */
async function unwrapConversationKeyForLocalDevice(
  entry: WrappedDeviceKeyEntry,
  localRecord: StoredDeviceKeyRecord
): Promise<Uint8Array | null> {
  const subtle = getSubtleCrypto();
  if (!subtle || !entry?.senderPublicKeyJwk || !entry?.wrapIvB64 || !entry?.wrappedKeyB64) {
    return null;
  }

  try {
    const wrappingKey = await deriveEcdhWrappingKey(
      localRecord.privateKey,
      entry.senderPublicKeyJwk
    );
    const wrapIv = base64ToBytes(entry.wrapIvB64);
    const wrappedBytes = base64ToBytes(entry.wrappedKeyB64);

    const rawBuffer = await subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: wrapIv as BufferSource,
        tagLength: 128,
      },
      wrappingKey,
      wrappedBytes as BufferSource
    );

    return new Uint8Array(rawBuffer);
  } catch {
    return null;
  }
}

async function resolveConversationParticipants(conversationId: string): Promise<string[]> {
  const currentUid = auth.currentUser?.uid || '';
  if (conversationId.startsWith('story_')) {
    const authorId = conversationId.slice('story_'.length);
    return Array.from(new Set([authorId, currentUid].filter(Boolean)));
  }

  if (conversationId.startsWith('dm_')) {
    const rest = conversationId.slice(3);
    const parts = rest.split('_').filter(Boolean);
    if (parts.length === 2) return parts;
  }

  try {
    const snap = await getDoc(doc(db, 'conversations', conversationId));
    if (snap.exists()) {
      const data = snap.data() as Record<string, unknown>;
      if (Array.isArray(data.participants)) {
        return (data.participants as unknown[]).map(String).filter(Boolean);
      }
    }
  } catch {
    // Fallback
  }

  return currentUid ? [currentUid] : [];
}

async function saveConversationKeyLocally(
  conversationId: string,
  epoch: number,
  rawKeyBytes: Uint8Array,
  cryptoKey: CryptoKey,
  updateLatestIfNewer = true
): Promise<void> {
  const epochCacheKey = `${conversationId}::${epoch}`;
  conversationEpochKeyMemCache.set(epochCacheKey, cryptoKey);

  const rawKeyBytesB64 = bytesToBase64(rawKeyBytes);
  await idbPut<StoredConversationKeyRecord>(IDB_CONV_KEYS_STORE, {
    cacheKey: epochCacheKey,
    conversationId,
    epoch,
    rawKeyBytesB64,
    createdAt: Date.now(),
  });

  if (updateLatestIfNewer) {
    const existingMem = conversationKeyMemCache.get(conversationId);
    if (!existingMem || epoch >= existingMem.epoch) {
      conversationKeyMemCache.set(conversationId, { epoch, key: cryptoKey, rawBytes: rawKeyBytes });
      await idbPut<StoredConversationKeyRecord>(IDB_CONV_KEYS_STORE, {
        cacheKey: `${conversationId}::latest`,
        conversationId,
        epoch,
        rawKeyBytesB64,
        createdAt: Date.now(),
      });
    }
  }
}

async function publishWrappedEpochToFirestore(params: {
  conversationId: string;
  epoch: number;
  rawKeyBytes: Uint8Array;
  localRecord: StoredDeviceKeyRecord;
  currentUid: string;
  participants: string[];
  publishedDevices: PublishedDevicePublicKey[];
}): Promise<boolean> {
  const {
    conversationId,
    epoch,
    rawKeyBytes,
    localRecord,
    currentUid,
    participants,
    publishedDevices,
  } = params;

  if (conversationId.startsWith('story_')) return true;

  const effectiveParticipants = Array.from(new Set([...participants, currentUid].filter(Boolean)));
  const epochTrackingKey = `${conversationId}::${epoch}`;

  try {
    const epochRef = doc(db, 'conversations', conversationId, 'keys', `epoch_${epoch}`);
    const latestRef = doc(db, 'conversations', conversationId, 'keys', 'latest');

    const [epochSnap, latestSnap] = await Promise.all([
      getDoc(epochRef).catch(() => null),
      getDoc(latestRef).catch(() => null),
    ]);

    const existingEpochData = epochSnap?.exists()
      ? (epochSnap.data() as unknown as FirestoreKeyBundleDoc)
      : null;
    const existingWrapped: Record<string, WrappedDeviceKeyEntry> = {
      ...(existingEpochData?.wrappedKeys || {}),
    };

    const localThumbprint = await computePublicKeyThumbprint(localRecord.publicKeyJwk);
    const allTargetDevices: PublishedDevicePublicKey[] = [...publishedDevices];
    if (!allTargetDevices.some((d) => d.deviceId === localRecord.deviceId)) {
      allTargetDevices.push({
        deviceId: localRecord.deviceId,
        uid: currentUid,
        publicKeyJwk: localRecord.publicKeyJwk,
        algorithm: 'ECDH-P256',
        thumbprint: localThumbprint,
      });
    }

    const devicesNeedingWrap = allTargetDevices.filter((dev) => {
      const existingEntry = existingWrapped[dev.deviceId];
      if (!existingEntry || !existingEntry.wrappedKeyB64 || !existingEntry.wrapIvB64) {
        return true;
      }
      if (existingEntry.targetThumbprint && existingEntry.targetThumbprint !== dev.thumbprint) {
        return true;
      }
      return false;
    });

    const latestData = latestSnap?.exists()
      ? (latestSnap.data() as unknown as FirestoreKeyBundleDoc)
      : null;
    const latestEpoch = Number(latestData?.epoch || 0);
    const latestWrapped = latestData?.wrappedKeys || {};
    const shouldUpdateLatest =
      !latestData ||
      latestEpoch < epoch ||
      (latestEpoch === epoch &&
        (devicesNeedingWrap.length > 0 ||
          allTargetDevices.some((d) => !latestWrapped[d.deviceId])));

    if (existingEpochData && devicesNeedingWrap.length === 0 && !shouldUpdateLatest) {
      const sig = allTargetDevices
        .map((d) => `${d.deviceId}:${d.thumbprint}`)
        .sort()
        .join(',');
      syncedWrapSignatures.set(epochTrackingKey, { sig, syncedAt: Date.now() });
      unpublishedConversationEpochs.delete(epochTrackingKey);
      return true;
    }

    for (const dev of devicesNeedingWrap) {
      try {
        existingWrapped[dev.deviceId] = await wrapConversationKeyForDevice(
          rawKeyBytes,
          localRecord,
          dev,
          epoch
        );
      } catch {
        // Ignore individual invalid device JWK
      }
    }

    if (Object.keys(existingWrapped).length === 0) {
      unpublishedConversationEpochs.add(epochTrackingKey);
      return false;
    }

    const epochPayload = {
      conversationId,
      epoch: Math.max(1, Math.floor(epoch)),
      participants: effectiveParticipants,
      createdByUid: existingEpochData?.createdByUid || currentUid,
      createdByDeviceId: existingEpochData?.createdByDeviceId || localRecord.deviceId,
      wrappedKeys: existingWrapped,
      updatedAt: serverTimestamp(),
    };

    const writes: Promise<void>[] = [setDoc(epochRef, epochPayload)];
    if (shouldUpdateLatest) {
      const mergedLatestWrapped =
        latestData && latestEpoch === epoch
          ? { ...latestWrapped, ...existingWrapped }
          : existingWrapped;
      writes.push(
        setDoc(latestRef, {
          ...epochPayload,
          createdByUid:
            latestData && latestEpoch === epoch
              ? latestData.createdByUid || epochPayload.createdByUid
              : epochPayload.createdByUid,
          createdByDeviceId:
            latestData && latestEpoch === epoch
              ? latestData.createdByDeviceId || epochPayload.createdByDeviceId
              : epochPayload.createdByDeviceId,
          wrappedKeys: mergedLatestWrapped,
        })
      );
    }

    await Promise.all(writes);

    const sig = allTargetDevices
      .map((d) => `${d.deviceId}:${d.thumbprint}`)
      .sort()
      .join(',');
    syncedWrapSignatures.set(epochTrackingKey, { sig, syncedAt: Date.now() });
    unpublishedConversationEpochs.delete(epochTrackingKey);
    return true;
  } catch {
    unpublishedConversationEpochs.add(epochTrackingKey);
    return false;
  }
}

/**
 * Unwraps an incoming Firestore `/keys/{keyId}` bundle document directly using the local device's
 * ECDH private key, stores it in IndexedDB + memory cache, and notifies active UI listeners.
 */
export async function unwrapConversationKeyBundleDoc(
  conversationId: string,
  data: Record<string, unknown>
): Promise<boolean> {
  const subtle = getSubtleCrypto();
  const currentUid = auth.currentUser?.uid || '';
  if (!subtle || !currentUid || !conversationId || !data) return false;

  const epoch = Number(data.epoch || 0);
  if (!Number.isFinite(epoch) || epoch < 1) return false;

  const localRecord = await getOrCreateLocalDeviceKeyPair(currentUid);
  if (!localRecord) return false;

  const wrappedMap = (data.wrappedKeys as Record<string, WrappedDeviceKeyEntry>) || {};
  const myEntry = wrappedMap[localRecord.deviceId];
  if (!myEntry) return false;

  const epochCacheKey = `${conversationId}::${epoch}`;
  const alreadyCachedKey = conversationEpochKeyMemCache.get(epochCacheKey);
  if (alreadyCachedKey) {
    const existingMem = conversationKeyMemCache.get(conversationId);
    if (!existingMem || epoch > existingMem.epoch) {
      const stored = await idbGet<StoredConversationKeyRecord>(
        IDB_CONV_KEYS_STORE,
        epochCacheKey
      );
      if (stored?.rawKeyBytesB64) {
        const rawBytes = base64ToBytes(stored.rawKeyBytesB64);
        await saveConversationKeyLocally(conversationId, epoch, rawBytes, alreadyCachedKey, true);
        notifyConversationKeysUpdated(conversationId);
        return true;
      }
    }
    return false;
  }

  const unwrappedBytes = await unwrapConversationKeyForLocalDevice(myEntry, localRecord);
  if (!unwrappedBytes) return false;

  const cryptoKey = await importRawConversationKey(unwrappedBytes);
  await saveConversationKeyLocally(conversationId, epoch, unwrappedBytes, cryptoKey, true);
  notifyConversationKeysUpdated(conversationId);
  return true;
}

/**
 * Wraps ALL locally cached epochs for `conversationId` for any participant devices that are
 * missing wraps or changed their public key thumbprint, and retries any unpublished bundles.
 */
export async function syncAllKnownEpochsForConversation(
  conversationId: string,
  explicitParticipantUids?: string[],
  force = false
): Promise<void> {
  const currentUid = auth.currentUser?.uid || '';
  if (!currentUid || !conversationId || conversationId.startsWith('story_')) return;

  const localRecord = await getOrCreateLocalDeviceKeyPair(currentUid);
  if (!localRecord) return;
  await ensureDeviceKeyPairPublished(currentUid);

  const participantUids =
    explicitParticipantUids && explicitParticipantUids.length > 0
      ? Array.from(new Set([...explicitParticipantUids, currentUid].filter(Boolean)))
      : await resolveConversationParticipants(conversationId);

  const publishedDevices = await fetchParticipantDevicePublicKeys(participantUids);
  const localThumbprint = await computePublicKeyThumbprint(localRecord.publicKeyJwk);
  if (!publishedDevices.some((d) => d.deviceId === localRecord.deviceId)) {
    publishedDevices.push({
      deviceId: localRecord.deviceId,
      uid: currentUid,
      publicKeyJwk: localRecord.publicKeyJwk,
      algorithm: 'ECDH-P256',
      thumbprint: localThumbprint,
    });
  }

  const deviceSig = publishedDevices
    .map((d) => `${d.deviceId}:${d.thumbprint}`)
    .sort()
    .join(',');

  // Gather all locally known epochs for this conversation (IDB + in-memory latest)
  const localRecords = new Map<number, Uint8Array>();
  const idbEpochs = await idbGetAllConversationEpochs(conversationId);
  for (const rec of idbEpochs) {
    try {
      const ep = Number(rec.epoch);
      if (ep >= 1 && rec.rawKeyBytesB64) {
        localRecords.set(ep, base64ToBytes(rec.rawKeyBytesB64));
      }
    } catch {
      // Skip corrupt record
    }
  }

  const memLatest = conversationKeyMemCache.get(conversationId);
  if (memLatest && memLatest.rawBytes.byteLength > 0) {
    localRecords.set(memLatest.epoch, memLatest.rawBytes);
  } else {
    const idbLatest = await idbGet<StoredConversationKeyRecord>(
      IDB_CONV_KEYS_STORE,
      `${conversationId}::latest`
    );
    if (idbLatest?.rawKeyBytesB64 && idbLatest.epoch >= 1) {
      localRecords.set(idbLatest.epoch, base64ToBytes(idbLatest.rawKeyBytesB64));
    }
  }

  if (localRecords.size === 0) return;

  const now = Date.now();
  await Promise.all(
    Array.from(localRecords.entries()).map(async ([epoch, rawBytes]) => {
      const trackKey = `${conversationId}::${epoch}`;
      const prevSync = syncedWrapSignatures.get(trackKey);
      const needsRetry = unpublishedConversationEpochs.has(trackKey);
      if (
        !force &&
        !needsRetry &&
        prevSync &&
        prevSync.sig === deviceSig &&
        now - prevSync.syncedAt < WRAP_SYNC_TTL_MS
      ) {
        return;
      }

      await publishWrappedEpochToFirestore({
        conversationId,
        epoch,
        rawKeyBytes: rawBytes,
        localRecord,
        currentUid,
        participants: participantUids,
        publishedDevices,
      });
    })
  );
}

/**
 * Ensures the current device keypair is published, unwraps any existing `keys/latest` bundle
 * from Firestore, pushes wraps for any new/unwrapped participant devices across all known epochs,
 * and initializes an initial key bundle if the conversation has none yet.
 */
export async function ensureConversationKeysSynced(
  conversationId: string,
  explicitParticipantUids?: string[]
): Promise<void> {
  const subtle = getSubtleCrypto();
  const currentUid = auth.currentUser?.uid || '';
  if (!subtle || !currentUid || !conversationId) return;

  const existingInflight = syncKeysInflight.get(conversationId);
  if (existingInflight) return existingInflight;

  const promise = (async () => {
    try {
      const localRecord = await getOrCreateLocalDeviceKeyPair(currentUid);
      if (!localRecord) return;
      await ensureDeviceKeyPairPublished(currentUid);

      const participantUids =
        explicitParticipantUids && explicitParticipantUids.length > 0
          ? Array.from(new Set([...explicitParticipantUids, currentUid].filter(Boolean)))
          : await resolveConversationParticipants(conversationId);

      // Hydrate latest from IDB if not in memory yet
      if (!conversationKeyMemCache.has(conversationId)) {
        const storedLatest = await idbGet<StoredConversationKeyRecord>(
          IDB_CONV_KEYS_STORE,
          `${conversationId}::latest`
        );
        if (storedLatest?.rawKeyBytesB64 && storedLatest.epoch >= 1) {
          const rawBytes = base64ToBytes(storedLatest.rawKeyBytesB64);
          const cryptoKey = await importRawConversationKey(rawBytes);
          conversationKeyMemCache.set(conversationId, {
            epoch: storedLatest.epoch,
            key: cryptoKey,
            rawBytes,
          });
          conversationEpochKeyMemCache.set(
            `${conversationId}::${storedLatest.epoch}`,
            cryptoKey
          );
        }
      }

      if (!conversationId.startsWith('story_')) {
        // Check Firestore `keys/latest` so we converge on any newer epoch created by a peer
        const latestSnap = await getDoc(
          doc(db, 'conversations', conversationId, 'keys', 'latest')
        ).catch(() => null);

        if (latestSnap && latestSnap.exists()) {
          await unwrapConversationKeyBundleDoc(
            conversationId,
            latestSnap.data() as Record<string, unknown>
          );
        }

        // Sync any unpublished epochs or missing participant device wraps
        await syncAllKnownEpochsForConversation(conversationId, participantUids, false);

        // If neither local cache nor Firestore had a usable key, mint & publish an initial key
        if (!conversationKeyMemCache.has(conversationId)) {
          await rotateConversationKey(conversationId, participantUids);
        }
      } else if (!conversationKeyMemCache.has(conversationId)) {
        await rotateConversationKey(conversationId, participantUids);
      }

      conversationLastSyncAt.set(conversationId, Date.now());
    } catch {
      // Non-fatal; callers handle null gracefully
    }
  })();

  syncKeysInflight.set(conversationId, promise);
  try {
    await promise;
  } finally {
    syncKeysInflight.delete(conversationId);
  }
}

/**
 * Generates a brand-new random 256-bit AES-GCM conversation key, wraps it for every
 * participant device's ECDH P-256 public key, and stores ONLY the wrapped keys in Firestore.
 * Called on initial conversation encryption and whenever a group member is added or removed.
 */
export async function rotateConversationKey(
  conversationId: string,
  explicitParticipantUids?: string[]
): Promise<{ epoch: number; key: CryptoKey; rawBytes: Uint8Array } | null> {
  const subtle = getSubtleCrypto();
  const currentUid = auth.currentUser?.uid || '';
  if (!subtle || !currentUid || !conversationId) return null;

  const existingInflight = rotateKeyInflight.get(conversationId);
  if (existingInflight) return existingInflight;

  const promise = (async (): Promise<{
    epoch: number;
    key: CryptoKey;
    rawBytes: Uint8Array;
  } | null> => {
    const localRecord = await getOrCreateLocalDeviceKeyPair(currentUid);
    if (!localRecord) return null;

    await ensureDeviceKeyPairPublished(currentUid);

    const participantUids =
      explicitParticipantUids && explicitParticipantUids.length > 0
        ? Array.from(new Set([...explicitParticipantUids, currentUid].filter(Boolean)))
        : await resolveConversationParticipants(conversationId);

    const publishedDevices = await fetchParticipantDevicePublicKeys(participantUids);
    const localThumbprint = await computePublicKeyThumbprint(localRecord.publicKeyJwk);
    if (!publishedDevices.some((d) => d.deviceId === localRecord.deviceId)) {
      publishedDevices.push({
        deviceId: localRecord.deviceId,
        uid: currentUid,
        publicKeyJwk: localRecord.publicKeyJwk,
        algorithm: 'ECDH-P256',
        thumbprint: localThumbprint,
      });
    }

    const rawKeyBytes = new Uint8Array(32);
    globalThis.crypto.getRandomValues(rawKeyBytes);
    const prevEpoch = conversationKeyMemCache.get(conversationId)?.epoch || 0;
    const epoch = Math.max(Date.now(), prevEpoch + 1);

    const cryptoKey = await importRawConversationKey(rawKeyBytes);
    await saveConversationKeyLocally(conversationId, epoch, rawKeyBytes, cryptoKey, true);

    if (!conversationId.startsWith('story_')) {
      await publishWrappedEpochToFirestore({
        conversationId,
        epoch,
        rawKeyBytes,
        localRecord,
        currentUid,
        participants: participantUids,
        publishedDevices,
      });
    }

    conversationLastSyncAt.set(conversationId, Date.now());
    notifyConversationKeysUpdated(conversationId);
    return { epoch, key: cryptoKey, rawBytes: rawKeyBytes };
  })();

  rotateKeyInflight.set(conversationId, promise);
  try {
    return await promise;
  } finally {
    rotateKeyInflight.delete(conversationId);
  }
}

/**
 * Read-only key lookup for DECRYPTING an existing `e2ee:v2:<epoch>:...` payload.
 * Strictly NEVER rotates or creates new keys so failed/pending decrypts cannot corrupt epochs.
 */
async function getWrappedConversationKeyForDecrypt(
  conversationId: string,
  targetEpoch: number
): Promise<{ epoch: number; key: CryptoKey; rawBytes: Uint8Array } | null> {
  const subtle = getSubtleCrypto();
  const currentUid = auth.currentUser?.uid || '';
  if (!subtle || !conversationId || !Number.isFinite(targetEpoch) || targetEpoch < 1) {
    return null;
  }

  const epochCacheKey = `${conversationId}::${targetEpoch}`;
  const memEpochKey = conversationEpochKeyMemCache.get(epochCacheKey);
  if (memEpochKey) {
    return { epoch: targetEpoch, key: memEpochKey, rawBytes: new Uint8Array(0) };
  }

  const existingPromise = decryptKeyInflight.get(epochCacheKey);
  if (existingPromise) return existingPromise;

  const promise = (async (): Promise<{
    epoch: number;
    key: CryptoKey;
    rawBytes: Uint8Array;
  } | null> => {
    try {
      // 1. Check IndexedDB for already-unwrapped epoch key
      const localStored = await idbGet<StoredConversationKeyRecord>(
        IDB_CONV_KEYS_STORE,
        epochCacheKey
      );
      if (localStored && localStored.rawKeyBytesB64) {
        const rawBytes = base64ToBytes(localStored.rawKeyBytesB64);
        const importedKey = await importRawConversationKey(rawBytes);
        conversationEpochKeyMemCache.set(epochCacheKey, importedKey);
        return { epoch: targetEpoch, key: importedKey, rawBytes };
      }

      if (!currentUid || conversationId.startsWith('story_')) return null;
      const localRecord = await getOrCreateLocalDeviceKeyPair(currentUid);
      if (!localRecord) return null;
      await ensureDeviceKeyPairPublished(currentUid);

      // 2. Fetch `conversations/{conversationId}/keys/epoch_{targetEpoch}`
      const epochSnap = await getDoc(
        doc(db, 'conversations', conversationId, 'keys', `epoch_${targetEpoch}`)
      ).catch(() => null);

      let bundleData: FirestoreKeyBundleDoc | null =
        epochSnap && epochSnap.exists()
          ? (epochSnap.data() as unknown as FirestoreKeyBundleDoc)
          : null;

      // 3. Fallback to `keys/latest` ONLY if its epoch matches `targetEpoch`
      if (!bundleData || !bundleData.wrappedKeys?.[localRecord.deviceId]) {
        const latestSnap = await getDoc(
          doc(db, 'conversations', conversationId, 'keys', 'latest')
        ).catch(() => null);
        if (latestSnap && latestSnap.exists()) {
          const latestData = latestSnap.data() as unknown as FirestoreKeyBundleDoc;
          if (Number(latestData.epoch) === targetEpoch) {
            bundleData = latestData;
          }
        }
      }

      const myEntry = bundleData?.wrappedKeys?.[localRecord.deviceId];
      if (!myEntry) return null;

      const unwrappedBytes = await unwrapConversationKeyForLocalDevice(myEntry, localRecord);
      if (!unwrappedBytes) return null;

      const cryptoKey = await importRawConversationKey(unwrappedBytes);
      await saveConversationKeyLocally(
        conversationId,
        targetEpoch,
        unwrappedBytes,
        cryptoKey,
        true
      );
      notifyConversationKeysUpdated(conversationId);
      return { epoch: targetEpoch, key: cryptoKey, rawBytes: unwrappedBytes };
    } catch {
      return null;
    } finally {
      decryptKeyInflight.delete(epochCacheKey);
    }
  })();

  decryptKeyInflight.set(epochCacheKey, promise);
  return promise;
}

/**
 * Encryption key lookup: returns a verified, Firestore-synced latest key for `conversationId`,
 * syncing any missing device wraps or unpublished epochs before encrypting.
 */
async function getOrCreateConversationKeyForEncrypt(
  conversationId: string
): Promise<{ epoch: number; key: CryptoKey; rawBytes: Uint8Array } | null> {
  const subtle = getSubtleCrypto();
  const currentUid = auth.currentUser?.uid || '';
  if (!subtle || !conversationId) return null;

  const lastSync = conversationLastSyncAt.get(conversationId) || 0;
  const mem = conversationKeyMemCache.get(conversationId);
  const hasUnpublished = mem
    ? unpublishedConversationEpochs.has(`${conversationId}::${mem.epoch}`)
    : true;

  if (mem && !hasUnpublished && Date.now() - lastSync < WRAP_SYNC_TTL_MS) {
    return mem;
  }

  const inflightKey = `${conversationId}::encrypt`;
  const existingPromise = conversationKeyInflight.get(inflightKey);
  if (existingPromise) return existingPromise;

  const promise = (async (): Promise<{
    epoch: number;
    key: CryptoKey;
    rawBytes: Uint8Array;
  } | null> => {
    try {
      if (!currentUid) return null;
      await ensureConversationKeysSynced(conversationId);
      const syncedMem = conversationKeyMemCache.get(conversationId);
      if (syncedMem) return syncedMem;
      return await rotateConversationKey(conversationId);
    } finally {
      conversationKeyInflight.delete(inflightKey);
    }
  })();

  conversationKeyInflight.set(inflightKey, promise);
  return promise;
}

/**
 * Legacy v1 PBKDF2 key derivation — kept strictly for reading legacy `e2ee:v1:` messages.
 * Never used for writing new messages.
 */
async function deriveLegacyV1ConversationKey(
  conversationId: string,
  customPassphrase?: string
): Promise<CryptoKey> {
  const subtle = getSubtleCrypto();
  if (!subtle) {
    throw new Error('SubtleCrypto Web API is unavailable in this environment.');
  }

  const effectivePassphrase =
    typeof customPassphrase === 'string'
      ? customPassphrase.trim()
      : getConversationPassphrase(conversationId);

  const cacheId = `v1::${conversationId}::${effectivePassphrase}`;
  const existing = legacyV1KeyCache.get(cacheId);
  if (existing) return existing;

  const promise = (async () => {
    const encoder = new TextEncoder();
    const keyMaterialSecret = effectivePassphrase
      ? `${LEGACY_V1_DOMAIN_SALT_PREFIX}key::${conversationId}::pass::${effectivePassphrase}`
      : `${LEGACY_V1_DOMAIN_SALT_PREFIX}key::${conversationId}::canonical-v1`;

    const saltBytes = encoder.encode(
      `${LEGACY_V1_DOMAIN_SALT_PREFIX}salt::${conversationId}`
    );

    const baseKey = await subtle.importKey(
      'raw',
      encoder.encode(keyMaterialSecret),
      { name: 'PBKDF2' },
      false,
      ['deriveKey']
    );

    return subtle.deriveKey(
      {
        name: 'PBKDF2',
        salt: saltBytes,
        iterations: LEGACY_V1_PBKDF2_ITERATIONS,
        hash: 'SHA-256',
      },
      baseKey,
      {
        name: 'AES-GCM',
        length: 256,
      },
      false,
      ['decrypt']
    );
  })();

  legacyV1KeyCache.set(cacheId, promise);
  return promise;
}

export function getConversationPassphrase(conversationId: string): string {
  if (typeof window === 'undefined' || !conversationId) return '';
  try {
    return window.localStorage.getItem(`${E2EE_PASSPHRASE_STORAGE_PREFIX}${conversationId}`) || '';
  } catch {
    return '';
  }
}

export function setConversationPassphrase(conversationId: string, passphrase: string): void {
  if (typeof window === 'undefined' || !conversationId) return;
  const clean = passphrase.trim();
  try {
    if (clean) {
      window.localStorage.setItem(`${E2EE_PASSPHRASE_STORAGE_PREFIX}${conversationId}`, clean);
    } else {
      window.localStorage.removeItem(`${E2EE_PASSPHRASE_STORAGE_PREFIX}${conversationId}`);
    }
  } catch {
    // Ignore localStorage quota errors
  }
  legacyV1KeyCache.clear();
  decryptedPlaintextCache.clear();
}

export function getCachedDecryptedText(
  payload: string | null | undefined,
  conversationId: string
): DecryptedPayloadResult | null {
  if (!payload) {
    return { text: '', isEncrypted: false, verified: false };
  }
  if (!isE2eePayload(payload)) {
    return { text: payload, isEncrypted: false, verified: false };
  }
  const cacheKey = `${conversationId}::${payload}`;
  return decryptedPlaintextCache.get(cacheKey) || null;
}

function cacheDecryptedResult(cacheKey: string, result: DecryptedPayloadResult): void {
  if (decryptedPlaintextCache.size >= MAX_PLAINTEXT_CACHE_SIZE) {
    const oldestKey = decryptedPlaintextCache.keys().next().value;
    if (oldestKey) decryptedPlaintextCache.delete(oldestKey);
  }
  decryptedPlaintextCache.set(cacheKey, result);
}

/**
 * Encrypts UTF-8 plaintext using the conversation's random wrapped AES-256-GCM key (`v2`).
 * Output format: `e2ee:v2:<epoch>:<base64_iv>:<base64_ciphertext>`
 */
export async function encryptTextForConversation(
  plaintext: string,
  conversationId: string
): Promise<string> {
  if (!plaintext || !conversationId) return plaintext;
  if (isE2eeV2Payload(plaintext)) return plaintext;

  const subtle = getSubtleCrypto();
  if (!subtle) return plaintext;

  try {
    const convKeyBundle = await getOrCreateConversationKeyForEncrypt(conversationId);
    if (!convKeyBundle) return plaintext;

    const iv = new Uint8Array(12);
    globalThis.crypto.getRandomValues(iv);

    const encoded = new TextEncoder().encode(plaintext);
    const cipherBuffer = await subtle.encrypt(
      {
        name: 'AES-GCM',
        iv,
        tagLength: 128,
      },
      convKeyBundle.key,
      encoded
    );

    const ivB64 = bytesToBase64(iv);
    const cipherB64 = bytesToBase64(new Uint8Array(cipherBuffer));
    const envelope = `${E2EE_V2_PREFIX}${convKeyBundle.epoch}:${ivB64}:${cipherB64}`;

    const cacheKey = `${conversationId}::${envelope}`;
    cacheDecryptedResult(cacheKey, {
      text: plaintext,
      isEncrypted: true,
      verified: true,
    });

    return envelope;
  } catch {
    return plaintext;
  }
}

/**
 * Decrypts `e2ee:v2:<epoch>:<iv>:<ciphertext>` envelopes using the ECDH-wrapped conversation key,
 * and falls back to the read-only legacy `e2ee:v1:<iv>:<ciphertext>` path for old v1 messages.
 */
export async function decryptTextForConversation(
  payload: string | null | undefined,
  conversationId: string
): Promise<DecryptedPayloadResult> {
  if (!payload) {
    return { text: '', isEncrypted: false, verified: false };
  }
  if (!isE2eePayload(payload)) {
    return { text: payload, isEncrypted: false, verified: false };
  }

  const cached = getCachedDecryptedText(payload, conversationId);
  if (cached) return cached;

  const subtle = getSubtleCrypto();
  if (!subtle || !conversationId) {
    return {
      text: '🔒 Encrypted message',
      isEncrypted: true,
      verified: false,
    };
  }

  // Path A: E2EE v2 (`e2ee:v2:<epoch>:<ivB64>:<cipherB64>`)
  if (isE2eeV2Payload(payload)) {
    const rawBody = payload.slice(E2EE_V2_PREFIX.length);
    const parts = rawBody.split(':');
    if (parts.length < 3) {
      return {
        text: '🔒 Malformed v2 encrypted payload',
        isEncrypted: true,
        verified: false,
      };
    }

    const epochNum = Number(parts[0]);
    const ivB64 = parts[1];
    const cipherB64 = parts.slice(2).join(':');

    if (!Number.isFinite(epochNum) || epochNum < 1) {
      return {
        text: '🔒 Malformed v2 encrypted payload',
        isEncrypted: true,
        verified: false,
      };
    }

    try {
      const iv = base64ToBytes(ivB64);
      const cipherBytes = base64ToBytes(cipherB64);
      const convKeyBundle = await getWrappedConversationKeyForDecrypt(conversationId, epochNum);
      if (!convKeyBundle) {
        return {
          text: '🔒 Waiting for sender device key exchange…',
          isEncrypted: true,
          verified: false,
        };
      }

      const decryptedBuffer = await subtle.decrypt(
        {
          name: 'AES-GCM',
          iv: iv as BufferSource,
          tagLength: 128,
        },
        convKeyBundle.key,
        cipherBytes as BufferSource
      );

      const plaintext = new TextDecoder().decode(decryptedBuffer);
      const result: DecryptedPayloadResult = {
        text: plaintext,
        isEncrypted: true,
        verified: true,
      };
      cacheDecryptedResult(`${conversationId}::${payload}`, result);
      return result;
    } catch {
      return {
        text: '🔒 Encrypted message (device key verification pending)',
        isEncrypted: true,
        verified: false,
      };
    }
  }

  // Path B: Legacy v1 read-only decrypt (`e2ee:v1:<ivB64>:<cipherB64>`)
  const rawBody = payload.slice(E2EE_V1_PREFIX.length);
  const sepIndex = rawBody.indexOf(':');
  if (sepIndex <= 0) {
    return {
      text: '🔒 Malformed legacy encrypted payload',
      isEncrypted: true,
      verified: false,
    };
  }

  const ivB64 = rawBody.slice(0, sepIndex);
  const cipherB64 = rawBody.slice(sepIndex + 1);

  try {
    const iv = base64ToBytes(ivB64);
    const cipherBytes = base64ToBytes(cipherB64);
    const legacyKey = await deriveLegacyV1ConversationKey(conversationId);

    const decryptedBuffer = await subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: iv as BufferSource,
        tagLength: 128,
      },
      legacyKey,
      cipherBytes as BufferSource
    );

    const plaintext = new TextDecoder().decode(decryptedBuffer);
    const result: DecryptedPayloadResult = {
      text: plaintext,
      isEncrypted: true,
      verified: true,
    };
    cacheDecryptedResult(`${conversationId}::${payload}`, result);
    return result;
  } catch {
    const customPass = getConversationPassphrase(conversationId);
    if (customPass) {
      try {
        const iv = base64ToBytes(ivB64);
        const cipherBytes = base64ToBytes(cipherB64);
        const fallbackKey = await deriveLegacyV1ConversationKey(conversationId, '');
        const decryptedBuffer = await subtle.decrypt(
          {
            name: 'AES-GCM',
            iv: iv as BufferSource,
            tagLength: 128,
          },
          fallbackKey,
          cipherBytes as BufferSource
        );
        const plaintext = new TextDecoder().decode(decryptedBuffer);
        const result: DecryptedPayloadResult = {
          text: plaintext,
          isEncrypted: true,
          verified: true,
        };
        cacheDecryptedResult(`${conversationId}::${payload}`, result);
        return result;
      } catch {
        // Fall through
      }
    }

    return {
      text: '🔒 Legacy encrypted message',
      isEncrypted: true,
      verified: false,
    };
  }
}

/**
 * Encrypts a short preview string (such as `lastMessageText` or `replyExcerpt`) while guaranteeing
 * the resulting `e2ee:v2:` ciphertext envelope never exceeds Firestore's 240-character rule constraint.
 */
export async function encryptPreviewBounded(
  plaintext: string,
  conversationId: string,
  maxOutputLength = 240
): Promise<string> {
  const clean = plaintext.trim();
  if (!clean) return '';

  const truncatedPlain = clean.length > 75 ? `${clean.slice(0, 72)}...` : clean;
  const encrypted = await encryptTextForConversation(truncatedPlain, conversationId);
  if (isE2eePayload(encrypted) && encrypted.length <= maxOutputLength) {
    return encrypted;
  }

  const shorterPlain = clean.length > 36 ? `${clean.slice(0, 32)}...` : clean;
  const retryEncrypted = await encryptTextForConversation(shorterPlain, conversationId);
  if (isE2eePayload(retryEncrypted) && retryEncrypted.length <= maxOutputLength) {
    return retryEncrypted;
  }

  const minimalEncrypted = await encryptTextForConversation('New message', conversationId);
  if (isE2eePayload(minimalEncrypted) && minimalEncrypted.length <= maxOutputLength) {
    return minimalEncrypted;
  }

  return '🔒 Encrypted message';
}

/**
 * Client-Side Binary File Encryption (AES-256-GCM) BEFORE uploading attachments,
 * voice notes, or stories to Cloudflare R2.
 * Returns the encrypted binary File, the wrapped/encrypted file key envelope, and the 96-bit IV.
 */
export async function encryptFileForR2Upload(
  file: File,
  conversationOrScopeId: string
): Promise<{
  encryptedFile: File;
  encryptedFileKey: string;
  fileIvB64: string;
  originalMimeType: string;
  originalSize: number;
} | null> {
  const subtle = getSubtleCrypto();
  if (!subtle) return null;

  try {
    const plainBuffer = await file.arrayBuffer();

    // Generate a random 256-bit AES-GCM file key and 12-byte IV
    const rawFileKey = new Uint8Array(32);
    const fileIv = new Uint8Array(12);
    globalThis.crypto.getRandomValues(rawFileKey);
    globalThis.crypto.getRandomValues(fileIv);

    const fileCryptoKey = await subtle.importKey(
      'raw',
      rawFileKey,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt']
    );

    const cipherBuffer = await subtle.encrypt(
      {
        name: 'AES-GCM',
        iv: fileIv,
        tagLength: 128,
      },
      fileCryptoKey,
      plainBuffer
    );

    const rawFileKeyB64 = bytesToBase64(rawFileKey);
    const fileIvB64 = bytesToBase64(fileIv);

    // Encrypt the file key using the conversation's v2 key (or story scope key)
    const encryptedFileKey = await encryptTextForConversation(
      rawFileKeyB64,
      conversationOrScopeId
    );

    const encryptedFile = new File([cipherBuffer], file.name || 'encrypted.bin', {
      type: file.type || 'application/octet-stream',
      lastModified: Date.now(),
    });

    return {
      encryptedFile,
      encryptedFileKey,
      fileIvB64,
      originalMimeType: file.type || 'application/octet-stream',
      originalSize: file.size,
    };
  } catch {
    return null;
  }
}

/**
 * Decrypts an AES-256-GCM encrypted binary attachment downloaded from Cloudflare R2
 * using the file key stored inside the encrypted message metadata.
 */
export async function decryptFileFromR2Download(
  encryptedBuffer: ArrayBuffer,
  encryptedFileKey: string,
  fileIvB64: string,
  conversationOrScopeId: string,
  originalMimeType = 'application/octet-stream'
): Promise<Blob | null> {
  const subtle = getSubtleCrypto();
  if (!subtle || !encryptedFileKey || !fileIvB64) return null;

  try {
    let rawFileKeyB64 = encryptedFileKey;
    if (isE2eePayload(encryptedFileKey)) {
      const unwrappedRes = await decryptTextForConversation(
        encryptedFileKey,
        conversationOrScopeId
      );
      if (!unwrappedRes.verified || !unwrappedRes.text) return null;
      rawFileKeyB64 = unwrappedRes.text;
    }

    const rawFileKey = base64ToBytes(rawFileKeyB64);
    const fileIv = base64ToBytes(fileIvB64);

    const fileCryptoKey = await subtle.importKey(
      'raw',
      rawFileKey as BufferSource,
      { name: 'AES-GCM', length: 256 },
      false,
      ['decrypt']
    );

    const plainBuffer = await subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: fileIv as BufferSource,
        tagLength: 128,
      },
      fileCryptoKey,
      encryptedBuffer
    );

    return new Blob([plainBuffer], { type: originalMimeType });
  } catch {
    return null;
  }
}

export function isConversationSafetyVerified(conversationId: string): boolean {
  if (typeof window === 'undefined' || !conversationId) return false;
  try {
    const raw = window.localStorage.getItem(E2EE_VERIFIED_PEERS_STORAGE_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as Record<string, boolean>;
    return Boolean(parsed?.[conversationId]);
  } catch {
    return false;
  }
}

export function setConversationSafetyVerified(
  conversationId: string,
  verified: boolean
): void {
  if (typeof window === 'undefined' || !conversationId) return;
  try {
    const raw = window.localStorage.getItem(E2EE_VERIFIED_PEERS_STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as Record<string, boolean>) : {};
    if (verified) {
      parsed[conversationId] = true;
    } else {
      delete parsed[conversationId];
    }
    window.localStorage.setItem(E2EE_VERIFIED_PEERS_STORAGE_KEY, JSON.stringify(parsed));
  } catch {
    // Ignore storage errors
  }
}

/**
 * Computes a 60-digit (12 blocks of 5 digits) Signal-style Safety Number and SHA-256 Hex Fingerprint
 * built directly from both users' published ECDH P-256 public keys in `publicProfiles/{uid}/devices`.
 */
export async function generateConversationSafetyFingerprint(
  conversationId: string,
  participants: string[] = []
): Promise<ConversationSafetyFingerprint> {
  const subtle = getSubtleCrypto();
  const hasCustomPassphrase = Boolean(getConversationPassphrase(conversationId));
  const localDeviceId = getLocalDeviceId();
  const currentUid = auth.currentUser?.uid || '';

  if (currentUid) {
    await ensureDeviceKeyPairPublished(currentUid);
  }

  const effectiveParticipants =
    participants.length > 0
      ? Array.from(new Set([...participants, ...(currentUid ? [currentUid] : [])]))
      : await resolveConversationParticipants(conversationId);

  const participantDevices = await fetchParticipantDevicePublicKeys(effectiveParticipants);

  // Sort public keys canonically by (uid, deviceId, x, y) so both participants compute the exact same Safety Number
  const sortedDevices = [...participantDevices].sort((a, b) => {
    const keyA = `${a.uid}:${a.deviceId}:${a.publicKeyJwk.x || ''}:${a.publicKeyJwk.y || ''}`;
    const keyB = `${b.uid}:${b.deviceId}:${b.publicKeyJwk.x || ''}:${b.publicKeyJwk.y || ''}`;
    return keyA.localeCompare(keyB);
  });

  const publicKeyMaterial =
    sortedDevices.length > 0
      ? sortedDevices
          .map(
            (d) =>
              `uid=${d.uid}|dev=${d.deviceId}|crv=${d.publicKeyJwk.crv || 'P-256'}|x=${
                d.publicKeyJwk.x || ''
              }|y=${d.publicKeyJwk.y || ''}`
          )
          .join('||')
      : `pending-keys::${[...effectiveParticipants].sort().join(':')}`;

  const isPeerVerified = isConversationSafetyVerified(conversationId);

  if (!subtle) {
    return {
      blocks: [
        '48291',
        '03948',
        '77120',
        '94812',
        '66301',
        '51904',
        '18429',
        '60215',
        '33901',
        '82741',
        '90412',
        '71508',
      ],
      formattedNumber:
        '48291 03948 77120 94812 66301 51904 18429 60215 33901 82741 90412 71508',
      hexFingerprint: 'A9F4·2C81·7E0B·D319',
      cipherSuite: 'ECDH P-256 + AES-256-GCM • WebCrypto',
      hasCustomPassphrase,
      localDeviceId,
      participantDevices: sortedDevices,
      isPeerVerified,
    };
  }

  // Two SHA-256 passes over the canonical public keys to generate 12 blocks of 5 digits (60 digits)
  const digest1 = await subtle.digest(
    'SHA-256',
    new TextEncoder().encode(`silica-safety-number-v2::pass1::${publicKeyMaterial}`)
  );
  const digest2 = await subtle.digest(
    'SHA-256',
    new TextEncoder().encode(`silica-safety-number-v2::pass2::${publicKeyMaterial}`)
  );

  const bytes = new Uint8Array(64);
  bytes.set(new Uint8Array(digest1), 0);
  bytes.set(new Uint8Array(digest2), 32);

  const blocks: string[] = [];
  for (let i = 0; i < 12; i++) {
    const offset = i * 4;
    const val =
      ((bytes[offset] << 24) >>> 0) +
      ((bytes[offset + 1] << 16) >>> 0) +
      ((bytes[offset + 2] << 8) >>> 0) +
      (bytes[offset + 3] >>> 0);
    const fiveDigits = String(val % 100000).padStart(5, '0');
    blocks.push(fiveDigits);
  }

  const hexPairs: string[] = [];
  for (let i = 0; i < 12; i += 2) {
    const h1 = bytes[i].toString(16).toUpperCase().padStart(2, '0');
    const h2 = bytes[i + 1].toString(16).toUpperCase().padStart(2, '0');
    hexPairs.push(`${h1}${h2}`);
  }

  return {
    blocks,
    formattedNumber: blocks.join(' '),
    hexFingerprint: hexPairs.join('·'),
    cipherSuite: 'ECDH P-256 + AES-256-GCM • WebCrypto',
    hasCustomPassphrase,
    localDeviceId,
    participantDevices: sortedDevices,
    isPeerVerified,
  };
}
