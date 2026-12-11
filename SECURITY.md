# Silica Messenger — Security & E2EE v2 Architecture (`SECURITY.md`)

This document describes the cryptographic design, privilege separation, real-time presence, WebRTC TURN authentication, and storage hardening implemented in Silica Messenger.

---

## 1. Real End-to-End Encryption (E2EE v2)

### 1.1 Non-Extractable Per-Device ECDH P-256 Identity Keys
- **Key Generation (`lib/crypto/e2ee-service.ts`)**:
  - Every client device generates an **ECDH P-256** key pair via the browser's native WebCrypto API (`crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveKey', 'deriveBits'])`).
  - The **private key is non-extractable (`extractable: false`)** and persisted solely in local browser IndexedDB (`silica_e2ee_keystore_v2`). Raw private key material can never be exported to JavaScript or transmitted over the network.
  - Only the **public key JWK** is published to Firestore at `publicProfiles/{uid}/devices/{deviceId}` on authentication (`ensureDeviceKeyPairPublished`).

### 1.2 Per-Conversation AES-256-GCM Keys & Multi-Device Wrapping
- For each conversation, the client generates a cryptographically random 256-bit **AES-256-GCM conversation key** (`crypto.getRandomValues(new Uint8Array(32))`).
- The conversation key is wrapped for every participant device's published ECDH P-256 public key using **ECDH key agreement + HKDF-SHA256** (`silica-e2ee-v2-keywrap:{conversationId}:epoch:{epoch}`) and **AES-256-GCM** with a random 96-bit IV.
- Only the wrapped key bundle (`wrappedKeys["{uid}:{deviceId}"]`) is stored in Firestore under `conversations/{conversationId}/keys/epoch_{epoch}` and `conversations/{conversationId}/keys/latest`.
- **Automatic Key Rotation (`rotateConversationKey`)**:
  - Whenever a member is added to or removed from a group conversation (`addGroupParticipants`, `removeGroupParticipant`, `joinGroupViaInviteCode`), the conversation key epoch is incremented, a fresh random 256-bit AES-GCM key is generated, and it is wrapped exclusively for the current membership roster.

### 1.3 Message Payload Format (`e2ee:v2:`) & Legacy Compatibility
- New messages are encrypted with the active epoch's AES-256-GCM conversation key and formatted as:
  ```text
  e2ee:v2:<epoch>:{"iv":"<base64>","ct":"<base64>"}
  ```
- `is_encrypted: true` is persisted on messages **only** when the text and/or attachment payloads were genuinely encrypted with E2EE v2 (`isV2EncryptedPayload`).
- Legacy `e2ee:v1:` messages remain readable via a read-only legacy PBKDF2 fallback path in `decryptTextForConversation`, while all new writes use `e2ee:v2:`.

### 1.4 Client-Side Media Encryption Before Cloudflare R2 Upload
- Attachments, voice notes, and stories are encrypted **on the client before uploading to Cloudflare R2** (`encryptFileForR2Upload`):
  - A random ephemeral 256-bit **AES-256-GCM file key** and 96-bit IV encrypt the raw binary file in the browser.
  - The encrypted binary is prefixed with the 8-byte magic header `SILICA02` (`53494c4943413032`) so server-side magic-number inspection can verify E2EE binary envelopes without seeing plaintext media.
  - For conversation attachments and voice notes, the 256-bit file key is encrypted inside the E2EE v2 conversation envelope (`encryptedFileKey` + `fileIv`).
  -On download, `decryptFileFromR2Download` fetches the ciphertext from R2, unwraps the file key, and decrypts the media in memory into a local `Blob` URL.

### 1.5 60-Digit Safety Number Verification
- Users can verify the authenticity of a peer's identity keys via the **Safety Number Modal** (`components/chat/safety-number-modal.tsx`).
- `computeSafetyNumber(uidA, uidB)` sorts both users' published ECDH P-256 device public keys deterministically and computes an iterative **SHA-256** digest formatted into **12 groups of 5 digits (60 digits total)** alongside per-device SHA-256 key fingerprints.

---

## 2. Super Admin Hardening & Privilege Separation

- **Firebase Custom Claims Only**:
  - All hardcoded admin emails, default passwords, and bridge accounts have been removed from `firestore.rules`, `lib/r2/client.ts`, `components/auth/auth-provider.tsx`, `lib/services/admin-service.ts`, and `components/admin/admin-panel-modal.tsx`.
  - Admin authority requires a verified Firebase ID token with custom claim `request.auth.token.admin == true && request.auth.token.email_verified == true`.
- **Zero Admin Access to Private Messages or Media**:
  - The global `match /{document=**}` admin read/write rule in `firestore.rules` has been removed.
  - `isOwner(uid)` strictly checks `request.auth.uid == uid`.
  - The Cloudflare R2 super-admin path bypass and passwordless account impersonation (`impersonateUserAccount`) have been removed.
  - Admins can **never** read, decrypt, edit, or inject private conversation messages or private R2 media; admin capabilities are scoped strictly to moderating `publicProfiles`, `reports`, and `bans`.

---

## 3. Firestore Security Rules & Automated Tests

- **Participant-Only Conversation Reads**:
  - `/conversations/{conversationId}` `allow get` permits **only** members in `existing().participants` (`|| existing().type == 'group'` removed).
- **Verified Account Requirement (`isVerifiedUser()`)**:
  - Creating messages, conversations, stories, username claims, or calls requires `request.auth.token.email_verified == true` (or Google/phone sign-in provider).
- **Real Conversation Membership for Calls**:
  - `/calls/{callId}` (including group call signaling/relay shards) verifies `isConversationMember(incoming().conversationId)` in Firestore rules.
- **Rules Test Suite (`firestore.rules.test.ts`)**:
  - Automated tests verify:
    1. Non-member cannot read a group conversation.
    2. Unverified user cannot send messages, create conversations, or publish stories.
    3. Admin cannot read messages or non-member conversations, and can only moderate profiles, reports, and bans.

---

## 4. Authenticated WebRTC TURN & Call Reliability

- **Short-Lived Authenticated TURN Credentials (`/app/api/turn-credentials/route.ts`)**:
  - Removed hardcoded public `openrelay.metered.ca` TURN credentials.
  - Client calls `/api/turn-credentials` with a valid Firebase Bearer ID token to receive short-lived TURN credentials generated server-side via Cloudflare Calls TURN, Twilio Network Traversal Service, or HMAC-SHA1 ephemeral coturn/Metered credentials stored strictly in server environment variables.
- **No In-Memory Call Relay Fallback**:
  - Deleted `/app/api/call-relay/route.ts`. When WebRTC peer connectivity fails, `OnlineCallModal` surfaces a clear **"Connection failed, retry"** state with a one-click **Retry Connection** button.

---

## 5. Realtime Presence via Firebase Realtime Database

- Replaced 25-second Firestore heartbeat writes with **Firebase Realtime Database** (`lib/services/presence-service.ts`, `hooks/use-presence.ts`):
  - Monitors `.info/connected` and registers an atomic server-side `onDisconnect(ref(rtdb, 'status/' + uid))` handler.
  - Updates `lastSeenAt` in Firestore **only** on disconnect / offline transitions, eliminating continuous Firestore write amplification.

---

## 6. Hardened R2 Presigned Uploads & Upstash Redis

- **Signed `ContentLength` & Required Magic-Number `headerHex`**:
  - `/app/api/attachments/presign-upload/route.ts` signs the exact `ContentLength` into the S3 `PutObjectCommand` so R2 rejects any payload whose byte length diverges from the authorized size.
  - `headerHex` is mandatory and validated against file magic bytes (`SILICA02` encrypted envelope or valid media signature) before issuing a presigned URL.
- **No Local Filesystem Fallback**:
  - Removed all local `/tmp` filesystem fallback paths across upload, download, sign, and delete routes.
- **Upstash Redis Rate Limiting & Caching (`lib/redis/upstash.ts`, `lib/r2/client.ts`)**:
  - Attachment rate limiting (`checkAttachmentRateLimit`), verified Firebase ID token caching, and conversation membership caching run against Upstash Redis REST pipelines with automatic resilience.
- **Cloudflare Turnstile Bot Protection**:
  - Login and Sign-Up forms in `AuthContainer` render a Cloudflare Turnstile challenge (`components/auth/turnstile-widget.tsx`) verified server-side at `/app/api/auth/verify-turnstile/route.ts`.

---

## 7. Complete List of Files Changed

### Created Files
- `/SECURITY.md`
- `/README.md`
- `/firestore.rules.test.ts`
- `/lib/redis/upstash.ts`
- `/components/chat/safety-number-modal.tsx`
- `/components/auth/turnstile-widget.tsx`
- `/app/api/auth/verify-turnstile/route.ts`
- `/app/api/turn-credentials/route.ts`

### Modified Files
- `/.gitignore`
- `/.env.example`
- `/firestore.rules`
- `/types/chat.types.ts`
- `/lib/crypto/e2ee-service.ts`
- `/lib/r2/client.ts`
- `/lib/firebase/client.ts`
- `/lib/services/presence-service.ts`
- `/hooks/use-presence.ts`
- `/lib/services/attachment-service.ts`
- `/lib/services/message-service.ts`
- `/lib/services/story-service.ts`
- `/lib/services/conversation-service.ts`
- `/lib/services/call-service.ts`
- `/lib/services/admin-service.ts`
- `/app/api/attachments/presign-upload/route.ts`
- `/app/api/attachments/upload/route.ts`
- `/app/api/attachments/download/route.ts`
- `/app/api/attachments/sign/route.ts`
- `/app/api/attachments/delete/route.ts`
- `/components/landing/silica-landing-page.tsx`
- `/components/auth/auth-container.tsx`
- `/components/auth/auth-provider.tsx`
- `/components/admin/admin-panel-modal.tsx`
- `/components/chat/conversation-details-panel.tsx`
- `/components/chat/conversation-list.tsx`
- `/components/chat/message-bubble.tsx`
- `/components/chat/active-conversation-view.tsx`
- `/components/chat/call/online-call-modal.tsx`
- `/components/layout/app-shell.tsx`

### Deleted Files
- `/app/api/call-relay/route.ts`
