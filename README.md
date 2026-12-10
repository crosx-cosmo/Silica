# Silica Messenger (`CrosX Dev Studio`)

Silica Messenger is a privacy-first, real-time messaging and HD audio/video communication platform built by **CrosX Dev Studio**. Every user-facing screen uses friendly, accessible terminology (such as **High Security Protection**, **Live Authentication**, **High Quality Video Call**, **Biometric Vault Lock**, and **Private Cloud Storage**) while running a zero-knowledge cryptographic architecture underneath.

---

## Complete Technology Stack & Why Each Technology Is Used

### 1. Application Framework & UI Layer
| Technology | Purpose & Why It Is Used |
| :--- | :--- |
| **Next.js 15 (App Router)** | Powers both the fast client interface and secure server-side API routes (`/api/r2/*`, `/api/turn-credentials`, `/api/turnstile/verify`, `/api/support/send-email`) so private keys and storage credentials never touch the browser. |
| **React 19 & TypeScript** | Enforces strict type safety across real-time message streams, encrypted attachments, call signaling states, and user profiles (`types/chat.types.ts`, `types/database.types.ts`). |
| **Tailwind CSS v4 & Motion (`motion/react`)** | Renders the responsive 4-column desktop workspace, mobile-first layouts, theme-matched custom dropdowns, and smooth transitions across Obsidian Dark, Pastel Lavender, and Reading Parchment modes. |
| **Lucide React & Sonner** | Provides consistent vector iconography and non-blocking toast notifications across messaging, calling, and administrative workflows. |

---

### 2. Live Authentication, Real-Time Database & Presence
| Technology | Purpose & Why It Is Used |
| :--- | :--- |
| **Firebase Authentication** *(shown in UI as "Live Authentication")* | Manages verified email/password and Google accounts, session tokens, password resets, and custom Super Admin claims (`request.auth.token.admin == true` + `email_verified == true`). |
| **Cloud Firestore** *(shown in UI as "Live Platform Data" & "Strict Access Rules")* | Stores conversations, encrypted message payloads, per-device wrapped keys, friend connections, 24-hour stories, and user profiles with real-time `onSnapshot` synchronization. Protected by `firestore.rules` so only verified conversation participants can read or send messages—even Super Admins cannot read private chat messages. |
| **Firebase Realtime Database (`onDisconnect`)** *(shown in UI as "Live Online Status")* | Tracks instant online/offline presence using `.info/connected` and native server-side `onDisconnect()` hooks, eliminating periodic database polling and writing `lastSeenAt` only when a user disconnects. |

---

### 3. End-to-End Security & Device Biometrics
| Technology | Purpose & Why It Is Used |
| :--- | :--- |
| **WebCrypto API (`ECDH P-256` + `AES-256-GCM`)** *(shown in UI as "High Security Protection" / "Protected")* | Implements true v2 End-to-End Encryption (`lib/crypto/e2ee-service.ts`). Each user device generates a non-extractable ECDH P-256 key pair stored only in browser **IndexedDB** and publishes its public key to `publicProfiles/{uid}/devices/{deviceId}`. Each conversation generates a random 256-bit AES-GCM key wrapped individually for every participant's device and automatically rotates keys whenever group membership changes. |
| **60-Digit Safety Numbers (`SHA-256`)** *(shown in UI as "Security Code" / "High Security Device Verification")* | Computes deterministic 60-digit numeric safety codes and verification emojis from participants' public keys so users can verify device authenticity out-of-band. |
| **Client-Side Encrypted Media & Archival (`PBKDF2` + `AES-256-GCM`)** | Encrypts photos, videos, documents, voice notes, and 24-hour stories inside the browser before upload, and allows users to export password-locked `.enc.json` backups and tamper-sealed `.pdf` transcripts (`lib/services/chat-export-service.ts`). |
| **WebAuthn / FIDO2 Passkeys** *(shown in UI as "Biometric & Passkey Vault Lock")* | Lets users lock their messaging workspace on shared devices using hardware biometrics (Touch ID, Face ID, Windows Hello, Android Fingerprint) via `lib/crypto/passkey-vault.ts`. |

---

### 4. High Quality Audio/Video Calls & Vocal Processing
| Technology | Purpose & Why It Is Used |
| :--- | :--- |
| **WebRTC (`RTCPeerConnection`)** *(shown in UI as "High Quality Video Call")* | Delivers low-latency peer-to-peer 1:1 and group HD video calls, screen sharing, and real-time call quality diagnostics (`components/chat/call/online-call-modal.tsx`). |
| **Cloudflare Calls TURN (`/api/turn-credentials`)** | Generates short-lived, authenticated TURN relay credentials on the server so calls connect reliably across strict NATs, mobile carrier firewalls, and enterprise networks without exposing static credentials. |
| **Web Audio API Vocal Clarity Engine** | Applies a high-pass rumble filter, presence clarity boost, and dynamics compressor to incoming and outgoing voice streams for crisp vocal intelligibility. |

---

### 5. Private Cloud Media Storage, Rate Limiting & Bot Protection
| Technology | Purpose & Why It Is Used |
| :--- | :--- |
| **Cloudflare R2 (`@aws-sdk/client-s3`)** *(shown in UI as "Private Cloud Storage")* | Stores encrypted chat attachments, voice notes, avatars, and 24-hour stories with zero egress fees. Uploads use short-lived presigned `PutObject` URLs (`/api/r2/presign-upload`) with strict `ContentLength` signing and file magic-byte (`headerHex`) validation. |
| **30-Day Automatic Media Lifecycle & 24-Hour Story Expiry** | Automatically purges expired 24-hour stories and media older than 30 days from both Cloud Firestore and Cloudflare R2 (`lib/services/media-retention-service.ts`), replacing expired media with the notice: *"The Media Has Been Deleted Due To Database Storage Shortage Issue"*. |
| **Upstash Redis** | Provides distributed serverless rate limiting and Firebase ID token verification caching across API routes (`lib/redis/rate-limit.ts`). |
| **Cloudflare Turnstile** *(shown in UI as "Smart Security Verification")* | Protects authentication flows against automated credential stuffing and bot abuse (`/api/turnstile/verify`). |

---

## Core Platform Features
- **1:1 & Group High Security Messaging**: Real per-device ECDH P-256 + AES-256-GCM encryption, disappearing timers, star-marked messages, pinned messages, clear chat history, message forwarding, emoji reactions, and click-and-hold **"Who Seen My Message"** read-receipt rosters.
- **WhatsApp-Style Group Administration**: Group owners/admins can delete groups, manage invite links, promote/demote admins, remove members, and toggle group permissions (*Only admins can send messages* / *Only admins can edit group info & photo*) with automatic system action pills in the chat feed.
- **Friend & Chat List Controls**: Add/accept/remove friends, delete friend chats from the chat list, and enforce bi-directional contact blocking.
- **24-Hour Stories & 30-Day Media Retention**: Automatic database + Cloudflare R2 cleanup for expired stories and 30-day-old media attachments for all users.
- **Zero-Knowledge Super Admin Moderation & GDPR Data Erasure**: Custom-claim Super Admins can review abuse reports, manage account bans, and execute full user data erasure requests without ever having read access to private messages.

---

## Environment Variables (`.env.example`)

Configure the following variables in your environment:

- **Firebase Client & Admin**:
  - `NEXT_PUBLIC_FIREBASE_API_KEY`, `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN`, `NEXT_PUBLIC_FIREBASE_PROJECT_ID`, `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET`, `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID`, `NEXT_PUBLIC_FIREBASE_APP_ID`, `NEXT_PUBLIC_FIREBASE_DATABASE_URL`, `NEXT_PUBLIC_FIRESTORE_DATABASE_ID`
  - `FIREBASE_ADMIN_PROJECT_ID`, `FIREBASE_ADMIN_CLIENT_EMAIL`, `FIREBASE_ADMIN_PRIVATE_KEY`
- **Cloudflare R2 Private Storage**:
  - `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`
- **Cloudflare Calls TURN Server**:
  - `TURN_KEY_ID`, `TURN_API_TOKEN`
- **Upstash Redis (Rate Limiting & Token Cache)**:
  - `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`
- **Cloudflare Turnstile (Smart Security Verification)**:
  - `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY`

---

## Development & Verification Scripts

```bash
# Start development server on port 3000
npm run dev

# Run TypeScript & ESLint verification
npm run lint

# Build production bundle
npm run build

# Run automated Firestore Security Rules unit tests
npx tsx firestore.rules.test.ts
```
