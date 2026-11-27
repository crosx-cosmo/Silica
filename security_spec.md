# Whisper Private Messenger — Firestore Security Specification

## 1. Data Invariants
1. **PII Isolation**: Private email addresses live exclusively in `/users/{userId}` and can only be read or written by `request.auth.uid == userId`. No PII exists in `/publicProfiles/{userId}`.
2. **Verified Identity**: All writes require an authenticated Firebase user with `request.auth.token.email_verified == true`.
3. **Participant Isolation (Master Gate)**: A conversation and all of its subcollections (`members`, `messages`, `reactions`) can only be read or mutated by the two verified participants listed on the parent `/conversations/{conversationId}` document.
4. **Author Integrity & Immutability**: A message can only be created with `senderId == request.auth.uid`, and can only be edited or soft-deleted by its original `senderId`. Core fields (`conversationId`, `senderId`, `participants`, `messageType`, `createdAt`) are immutable.
5. **Terminal State Lock on Deletion**: Once `isDeleted == true`, a message's `content` is cleared to `""`, `attachments` is cleared to `[]`, and no further updates are permitted.
6. **Temporal Integrity**: All `createdAt`, `updatedAt`, `editedAt`, `deletedAt`, and `lastReadAt` timestamps must equal `request.time`.
7. **Volumetric & Key Bounds**: Every string has a strict `.size()` limit, every array is strictly bounded (`participants.size() == 2`, `attachments.size() <= 5`), every document ID matches `^[a-zA-Z0-9_\-]+$`, and ghost/shadow fields are blocked via `hasOnly()`.
8. **Presence Integrity & Privacy**: `/presence/{userId}` documents contain zero PII, can only be created or updated by `isOwner(userId)` with `email_verified == true` and strict server timestamps (`lastSeenAt == request.time`), forbid `list` scraping, and hide presence from other users whenever `isVisible == false`.
9. **Per-Message Read Receipt Integrity**: Individual message `readBy` and `readAt` fields can only be set once (one-way lock) by the non-sender conversation participant (`existing().senderId != request.auth.uid`), with `readBy == request.auth.uid` and `readAt == request.time`, and zero mutation of message content or metadata.
10. **Nested Message Reaction Sub-Collection Integrity**: Reactions stored at `/conversations/{conversationId}/messages/{messageId}/reactions/{reactionId}` must bind strictly to their parent `{conversationId}` and `{messageId}`, require `userId == request.auth.uid`, enforce `emoji.size() >= 1 && emoji.size() <= 32`, forbid updates, and restrict deletion strictly to the reacting user.
11. **Member Preferences & Typing Integrity**: Per-user `isPinned`, `isMuted`, `isArchived`, and `typingAt` fields on `/conversations/{conversationId}/members/{memberId}` may only be updated by `existing().userId == request.auth.uid` via dedicated `affectedKeys().hasOnly(...)` action branches, with `typingAt` strictly bound to `null` or `request.time`.
12. **Group Conversation Integrity & Tiered Admin Control**: Group conversations (`type == 'group'`, ID matching `^grp_[a-zA-Z0-9_\-]+$`) enforce strictly bounded `participants` (`2..20` valid UIDs) and `adminIds` (`1..10` valid UIDs). Only listed admins can rename the group or add/remove participants; regular members may only update `lastMessage*` previews or remove solely themselves (self-leave).
13. **Ephemeral 24h Story & View Integrity**: Stories at `/stories/{storyId}` must set `authorId == request.auth.uid`, enforce `expiresAt` strictly within 25 hours of `request.time`, scope image `storagePath` strictly to `story_${authorId}/...`, restrict deletion strictly to `authorId`, and store views in `/stories/{storyId}/views/{viewerId}` where `viewerId == request.auth.uid` and `list` queries are gated by `storyAuthorId == request.auth.uid || viewerId == request.auth.uid`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **PII Blanket Read**: User B attempts `get(/users/userA)` -> `PERMISSION_DENIED`.
2. **Shadow / Ghost Field Injection**: User A creates `/publicProfiles/userA` with extra field `isAdmin: true` -> `PERMISSION_DENIED`.
3. **Unverified Email Spoof**: User with `email_verified: false` attempts to create a message -> `PERMISSION_DENIED`.
4. **Sender Identity Spoofing**: User A creates a message in `dm_userA_userB` with `senderId: "userB"` -> `PERMISSION_DENIED`.
5. **Unauthorized Conversation Access**: User C (non-participant) attempts `get` or `create` in `/conversations/dm_userA_userB/messages/{id}` -> `PERMISSION_DENIED`.
6. **Cross-User Message Edit**: User B attempts to edit User A's message content -> `PERMISSION_DENIED`.
7. **Post-Delete Tampering (Terminal State Bypass)**: User A attempts to edit a message where `isDeleted == true` -> `PERMISSION_DENIED`.
8. **Soft-Delete Content Leak**: User A sets `isDeleted: true` while leaving `content: "secret"` non-empty -> `PERMISSION_DENIED`.
9. **Client Timestamp Forgery**: User A creates a message with backdated `createdAt: 2020-01-01T00:00:00Z` -> `PERMISSION_DENIED`.
10. **Denial-of-Wallet Oversized String**: User A sends a message with `content` > 4000 characters or oversized `messageId` > 128 chars -> `PERMISSION_DENIED`.
11. **Unbounded Attachment Array Poisoning**: User A attaches 10 items (exceeding max 5) or non-map array element -> `PERMISSION_DENIED`.
12. **Other-User Read Receipt / Reaction Hijack**: User A updates `/conversations/dm_userA_userB/members/userB` or deletes User B's reaction -> `PERMISSION_DENIED`.
13. **Cross-User Presence Spoofing / Scraping**: User B attempts to update `/presence/userA`, list `/presence`, or inject a forged `lastSeenAt` timestamp -> `PERMISSION_DENIED`.
14. **Self-Forged Per-Message Read Receipt**: Sender (User A) attempts to set `readBy`/`readAt` on their own message or recipient attempts to edit `content` while marking a message read -> `PERMISSION_DENIED`.
15. **Mismatched Message Reaction Binding / Emoji Poisoning**: User A creates `/conversations/dm_userA_userB/messages/msg1/reactions/r1` with `messageId: "msg2"` or `emoji` > 32 bytes -> `PERMISSION_DENIED`.
16. **Cross-User Nested Reaction Deletion**: User A attempts to delete User B's reaction at `/conversations/dm_userA_userB/messages/msg1/reactions/userB_2764` -> `PERMISSION_DENIED`.
17. **Cross-User Preference / Typing Hijack**: User A attempts to archive or spoof `typingAt` on `/conversations/dm_userA_userB/members/userB` -> `PERMISSION_DENIED`.
18. **Forged Future Typing Timestamp**: User A sets `typingAt` to a client-provided future timestamp instead of `request.time` -> `PERMISSION_DENIED`.
19. **Non-Admin Group Hijack**: Regular group member (User B) attempts to rename group or promote themselves in `adminIds` on `/conversations/grp_team1` -> `PERMISSION_DENIED`.
20. **Oversized Group Participant List**: User A attempts to create `/conversations/grp_spam` with 25 participants (exceeding max 20) -> `PERMISSION_DENIED`.
21. **Group Member Kicking Others on Self-Leave**: Non-admin member (User B) attempts to remove User C from `participants` -> `PERMISSION_DENIED`.
22. **Story Author Spoofing & Path Hijack**: User B attempts to create `/stories/s1` with `authorId: "userA"` or `storagePath: "story_userA/pic.jpg"` -> `PERMISSION_DENIED`.
23. **Infinite Story Expiration Bypass**: User A creates `/stories/s2` with `expiresAt` set 30 days in the future (exceeding 25h max) -> `PERMISSION_DENIED`.
24. **Cross-User Story Deletion & View Spoofing**: User B attempts to delete User A's story or create `/stories/s1/views/userC` impersonating User C -> `PERMISSION_DENIED`.
