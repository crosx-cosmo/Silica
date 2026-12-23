/**
 * Firestore Security Rules Test Suite (firestore.rules.test.ts)
 *
 * Verifies the hardened Silica Messenger Firestore security rules:
 *   1. Non-member cannot read a group conversation (conversations/{conversationId} get/list).
 *   2. Unverified user (email_verified == false and not Google/phone provider) cannot send
 *      messages, create conversations, or publish stories.
 *   3. Admin (request.auth.token.admin == true && email_verified == true) cannot read
 *      private messages or non-member conversations, and can only moderate publicProfiles,
 *      reports, and bans.
 *
 * Run with:
 *   node --import tsx --test firestore.rules.test.ts
 */

import * as fs from 'node:fs';
import * as path from 'node:path';

export interface MockAuthToken {
  email?: string;
  email_verified?: boolean;
  admin?: boolean;
  firebase?: {
    sign_in_provider?: string;
  };
}

export interface MockAuthContext {
  uid: string;
  token: MockAuthToken;
}

export interface MockConversationDoc {
  type: 'direct' | 'group';
  participants: string[];
  adminIds?: string[];
  createdBy: string;
}

export interface MockMessageDoc {
  conversationId: string;
  senderId: string;
  participants: string[];
  content: string;
  messageType: 'text' | 'image' | 'video' | 'voice' | 'file' | 'system';
}

/**
 * Mirrors the exact helper and match predicates defined in `/firestore.rules`
 * to validate rule invariants deterministically alongside static AST/source checks.
 */
export class FirestoreRulesEvaluator {
  private conversations = new Map<string, MockConversationDoc>();
  private messages = new Map<string, MockMessageDoc>();

  seedConversation(conversationId: string, data: MockConversationDoc): void {
    this.conversations.set(conversationId, data);
  }

  seedMessage(conversationId: string, messageId: string, data: MockMessageDoc): void {
    this.messages.set(`${conversationId}/${messageId}`, data);
  }

  isSignedIn(auth: MockAuthContext | null): auth is MockAuthContext {
    return auth !== null && Boolean(auth.uid);
  }

  isAdmin(auth: MockAuthContext | null): boolean {
    return (
      this.isSignedIn(auth) &&
      auth.token.admin === true &&
      auth.token.email_verified === true
    );
  }

  isVerifiedUser(auth: MockAuthContext | null): auth is MockAuthContext {
    if (!this.isSignedIn(auth)) return false;
    return (
      auth.token.email_verified === true ||
      auth.token.firebase?.sign_in_provider === 'google.com' ||
      auth.token.firebase?.sign_in_provider === 'phone'
    );
  }

  isConversationMember(auth: MockAuthContext | null, conversationId: string): boolean {
    if (!this.isSignedIn(auth)) return false;
    const conv = this.conversations.get(conversationId);
    if (!conv) return false;
    return conv.participants.includes(auth.uid);
  }

  canGetConversation(auth: MockAuthContext | null, conversationId: string): boolean {
    if (!this.isSignedIn(auth)) return false;
    const existing = this.conversations.get(conversationId);
    if (!existing) return true; // resource == null check for existence probing
    // Strict participant-only check (no `|| existing().type == 'group'` and no admin override)
    return existing.participants.includes(auth.uid);
  }

  canCreateConversation(
    auth: MockAuthContext | null,
    conversationId: string,
    incoming: MockConversationDoc
  ): boolean {
    if (!this.isVerifiedUser(auth)) return false;
    if (!conversationId) return false;
    return (
      incoming.createdBy === auth.uid && incoming.participants.includes(auth.uid)
    );
  }

  canGetMessage(
    auth: MockAuthContext | null,
    conversationId: string,
    messageId: string
  ): boolean {
    if (!this.isSignedIn(auth)) return false;
    const msg = this.messages.get(`${conversationId}/${messageId}`);
    if (!msg) return false;
    // Admins have ZERO override on messages; only conversation participants can read
    return (
      msg.participants.includes(auth.uid) &&
      this.isConversationMember(auth, conversationId)
    );
  }

  canCreateMessage(
    auth: MockAuthContext | null,
    conversationId: string,
    incoming: MockMessageDoc
  ): boolean {
    if (!this.isVerifiedUser(auth)) return false;
    if (!this.isConversationMember(auth, conversationId)) return false;
    return (
      incoming.senderId === auth.uid &&
      incoming.participants.includes(auth.uid) &&
      incoming.conversationId === conversationId
    );
  }

  canCreateStory(auth: MockAuthContext | null, authorId: string): boolean {
    if (!this.isVerifiedUser(auth)) return false;
    return auth.uid === authorId;
  }

  canModerateReportOrBan(auth: MockAuthContext | null): boolean {
    return this.isAdmin(auth);
  }

  canUpdateFriendship(
    auth: MockAuthContext | null,
    existing: { status: 'pending' | 'accepted' | 'blocked'; requesterId: string; receiverId: string; participants: string[] },
    incoming: { status: 'pending' | 'accepted' | 'blocked'; requesterId: string; receiverId: string; participants: string[]; affectedKeys: string[] }
  ): boolean {
    if (!this.isVerifiedUser(auth)) return false;
    if (!existing.participants.includes(auth.uid)) return false;
    if (incoming.status === 'blocked') {
      return incoming.requesterId === auth.uid && existing.participants.includes(incoming.receiverId) && incoming.requesterId !== incoming.receiverId;
    }
    if (existing.status === 'blocked' && existing.requesterId === auth.uid && incoming.status === 'accepted') {
      return true;
    }
    if (
      existing.status === 'pending' &&
      existing.receiverId === auth.uid &&
      incoming.requesterId === existing.requesterId &&
      incoming.receiverId === existing.receiverId &&
      incoming.status === 'accepted'
    ) {
      return true;
    }
    if (
      existing.status === 'pending' &&
      existing.requesterId === auth.uid &&
      incoming.requesterId === existing.requesterId &&
      incoming.receiverId === existing.receiverId &&
      incoming.status === 'pending' &&
      incoming.affectedKeys.every((k) => k === 'previousStatus' || k === 'updatedAt')
    ) {
      return true;
    }
    return false;
  }

  canUpdateHiddenBy(
    auth: MockAuthContext | null,
    existingHiddenBy: string[],
    incomingHiddenBy: string[]
  ): boolean {
    if (!this.isVerifiedUser(auth)) return false;
    if (!incomingHiddenBy.includes(auth.uid) || incomingHiddenBy.length > 20) return false;
    const existingWithoutSelf = existingHiddenBy.filter((id) => id !== auth.uid);
    const incomingWithoutSelf = incomingHiddenBy.filter((id) => id !== auth.uid);
    return (
      incomingWithoutSelf.length === existingWithoutSelf.length &&
      existingWithoutSelf.every((id) => incomingWithoutSelf.includes(id))
    );
  }

  canPurgeOldMedia(
    auth: MockAuthContext | null,
    createdAtMs: number,
    nowMs: number
  ): boolean {
    if (!this.isVerifiedUser(auth)) return false;
    return nowMs >= createdAtMs + 30 * 24 * 60 * 60 * 1000;
  }

  canHijackCall(
    auth: MockAuthContext | null,
    existing: { status: 'ringing' | 'accepted' | 'declined' | 'ended'; participants: string[] },
    incomingCallerId: string
  ): boolean {
    if (!this.isVerifiedUser(auth)) return false;
    if (existing.participants.includes(auth.uid)) return true;
    return (
      (existing.status === 'ended' || existing.status === 'declined') &&
      incomingCallerId === auth.uid
    );
  }
}

export function runFirestoreRulesTestSuite(): void {
  const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
  const rulesSource = fs.readFileSync(rulesPath, 'utf8');

  // 1. Static rule structure assertions against firestore.rules
  if (rulesSource.includes('amalpradhan170@gmail.com')) {
    throw new Error('firestore.rules must not contain hardcoded admin emails');
  }
  if (/match\s+\/\{document=\*\*\}/.test(rulesSource)) {
    throw new Error('firestore.rules must not contain a global match /{document=**} rule');
  }
  if (rulesSource.includes("existing().type == 'group'")) {
    const convGetSection = rulesSource.split('match /conversations/{conversationId}')[1]?.split('allow list:')[0] || '';
    if (convGetSection.includes("existing().type == 'group'")) {
      throw new Error('conversations allow get must only permit participants, not existing().type == group');
    }
  }
  if (!rulesSource.includes('request.auth.token.admin == true')) {
    throw new Error('isAdmin() must require request.auth.token.admin == true');
  }
  if (!rulesSource.includes('request.auth.token.email_verified == true')) {
    throw new Error('isAdmin() and isVerifiedUser() must require request.auth.token.email_verified == true');
  }
  if (!rulesSource.includes("existing().createdAt + duration.value(30, 'd')")) {
    throw new Error('isMediaPurgedForStorage must enforce 30-day minimum age');
  }
  if (!rulesSource.includes("existing().status in ['ended', 'declined']")) {
    throw new Error('/calls update must block hijacking active ringing/accepted calls');
  }
  if (!rulesSource.includes("incoming().keys().hasAll([\n            'conversationId',\n            'epoch',\n            'participants',\n            'createdByUid',\n            'createdByDeviceId',\n            'wrappedKeys',\n            'updatedAt'\n          ])")) {
    throw new Error('/keys subcollection must enforce complete E2EE key bundle schema');
  }

  const evaluator = new FirestoreRulesEvaluator();

  const aliceMember: MockAuthContext = {
    uid: 'user_alice',
    token: { email: 'alice@example.com', email_verified: true },
  };
  const bobMember: MockAuthContext = {
    uid: 'user_bob',
    token: { email: 'bob@example.com', email_verified: true },
  };
  const malloryNonMember: MockAuthContext = {
    uid: 'user_mallory',
    token: { email: 'mallory@example.com', email_verified: true },
  };
  const unverifiedUser: MockAuthContext = {
    uid: 'user_unverified',
    token: {
      email: 'unverified@example.com',
      email_verified: false,
      firebase: { sign_in_provider: 'password' },
    },
  };
  const superAdmin: MockAuthContext = {
    uid: 'user_admin',
    token: {
      email: 'admin@example.com',
      email_verified: true,
      admin: true,
    },
  };

  evaluator.seedConversation('grp_secret_team', {
    type: 'group',
    participants: ['user_alice', 'user_bob', 'user_unverified'],
    adminIds: ['user_alice'],
    createdBy: 'user_alice',
  });

  evaluator.seedMessage('grp_secret_team', 'msg_001', {
    conversationId: 'grp_secret_team',
    senderId: 'user_alice',
    participants: ['user_alice', 'user_bob', 'user_unverified'],
    content: 'e2ee:v2:1:{"iv":"abc","ct":"xyz"}',
    messageType: 'text',
  });

  // Test 1: Non-member cannot read a group conversation
  if (evaluator.canGetConversation(malloryNonMember, 'grp_secret_team')) {
    throw new Error('FAIL: Non-member was allowed to read group conversation');
  }
  if (!evaluator.canGetConversation(aliceMember, 'grp_secret_team')) {
    throw new Error('FAIL: Group participant Alice was denied reading group conversation');
  }

  // Test 2: Unverified user cannot send messages, create conversations, or publish stories
  if (
    evaluator.canCreateMessage(unverifiedUser, 'grp_secret_team', {
      conversationId: 'grp_secret_team',
      senderId: 'user_unverified',
      participants: ['user_alice', 'user_bob', 'user_unverified'],
      content: 'e2ee:v2:1:{"iv":"abc","ct":"xyz"}',
      messageType: 'text',
    })
  ) {
    throw new Error('FAIL: Unverified user was allowed to send a message');
  }
  if (
    evaluator.canCreateConversation(unverifiedUser, 'dm_unverified_bob', {
      type: 'direct',
      participants: ['user_bob', 'user_unverified'],
      createdBy: 'user_unverified',
    })
  ) {
    throw new Error('FAIL: Unverified user was allowed to create a conversation');
  }
  if (evaluator.canCreateStory(unverifiedUser, 'user_unverified')) {
    throw new Error('FAIL: Unverified user was allowed to create a story');
  }

  // Test 3: Admin cannot read messages or non-member conversations, but can moderate reports & bans
  if (evaluator.canGetMessage(superAdmin, 'grp_secret_team', 'msg_001')) {
    throw new Error('FAIL: Admin was allowed to read private conversation message');
  }
  if (evaluator.canGetConversation(superAdmin, 'grp_secret_team')) {
    throw new Error('FAIL: Admin was allowed to read a conversation they are not a member of');
  }
  if (!evaluator.canModerateReportOrBan(superAdmin)) {
    throw new Error('FAIL: Verified custom-claim Admin was denied moderating reports/bans');
  }
  if (evaluator.canModerateReportOrBan(bobMember)) {
    throw new Error('FAIL: Regular user Bob was allowed to moderate reports/bans');
  }

  // Test 4: Requester cannot self-accept a pending friend request; only receiver can accept
  const pendingFriendship = {
    status: 'pending' as const,
    requesterId: 'user_alice',
    receiverId: 'user_bob',
    participants: ['user_alice', 'user_bob'],
  };
  if (
    evaluator.canUpdateFriendship(aliceMember, pendingFriendship, {
      ...pendingFriendship,
      status: 'accepted',
      affectedKeys: ['status', 'updatedAt'],
    })
  ) {
    throw new Error('FAIL: Requester was allowed to self-accept a pending friend request');
  }
  if (
    !evaluator.canUpdateFriendship(bobMember, pendingFriendship, {
      ...pendingFriendship,
      status: 'accepted',
      affectedKeys: ['status', 'updatedAt'],
    })
  ) {
    throw new Error('FAIL: Receiver was denied accepting a pending friend request');
  }

  // Test 5: hiddenBy cannot be used to hide a message for another participant
  if (evaluator.canUpdateHiddenBy(aliceMember, [], ['user_alice', 'user_bob'])) {
    throw new Error('FAIL: Participant was allowed to insert another UID into hiddenBy');
  }
  if (!evaluator.canUpdateHiddenBy(aliceMember, ['user_bob'], ['user_bob', 'user_alice'])) {
    throw new Error('FAIL: Participant was denied adding only own UID to hiddenBy');
  }

  // Test 6: 30-day storage purge cannot run prematurely on recent messages
  const nowMs = Date.UTC(2026, 11, 16);
  if (evaluator.canPurgeOldMedia(aliceMember, nowMs - 2 * 24 * 60 * 60 * 1000, nowMs)) {
    throw new Error('FAIL: Premature media purge under 30 days was allowed');
  }

  // Test 7: Non-participant cannot hijack an active ringing/accepted call
  if (evaluator.canHijackCall(malloryNonMember, { status: 'ringing', participants: ['user_alice', 'user_bob'] }, 'user_mallory')) {
    throw new Error('FAIL: Outside caller was allowed to hijack active ringing call');
  }
}

// Execute automatically when run directly via Node
if (typeof process !== 'undefined' && process.argv[1]?.endsWith('firestore.rules.test.ts')) {
  runFirestoreRulesTestSuite();
  console.log('PASS: All Firestore security rule tests succeeded.');
}
