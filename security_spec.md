# Firestore Security Specification (ramen)

## 1. Data Invariants
1. **Strict Ownership & Email Verification**: Every document under `/users/{userId}` and its subcollections (`collection`, `activities`) can only be read or mutated by the authenticated user whose `request.auth.uid == userId` AND whose email is verified (`request.auth.token.email_verified == true`).
2. **Master Gate & Atomic Quota Sync**: Every `collection/{volumeId}` (`create`, `update`, `delete`) and `activities/{activityId}` (`create`, `delete`) write MUST occur inside an atomic `writeBatch` that also updates `/users/{userId}` with valid `quotaDay == currentUtcDay()`, `1 <= quotaCount <= 300`, and `lastWriteAt == request.time`.
3. **Server-Enforced Daily Write Quota (300/day) & Cooldown**:
   - `/users/{userId}` cannot be deleted (`allow delete: if false`) to prevent resetting daily quota counters.
   - `quotaDay` must match server UTC date (`request.time.year() * 10000 + request.time.month() * 100 + request.time.day()`).
   - On the same UTC day, `quotaCount` must strictly increase (`incoming().quotaCount > existing().quotaCount`) and never exceed `300`.
   - `quota_tick` updates enforce a minimum `1s` cooldown on `lastWriteAt`; `profile_edit` updates enforce a minimum `3s` cooldown on `updatedAt`; per-volume collection updates enforce a minimum `1s` cooldown on `updatedAt`.
4. **Immutable Identity & Timestamps**: `uid`, `volumeId` (on collection items), and `createdAt` can never be changed after creation. Every `createdAt`, `updatedAt`, and `lastWriteAt` timestamp written must equal `request.time`.
5. **No Shadow Fields or Oversized Strings**: Every document write is strictly bounded by `keys().hasAll(...) && keys().hasOnly(...)`, explicit type checks, and `.size()` caps matching `firebase-blueprint.json`.
6. **Append-Only Activities**: Documents in `/users/{userId}/activities/{activityId}` cannot be updated after creation (`allow update: if false`).
7. **Zero PII Exposure**: No email addresses, phone numbers, or addresses are stored in Firestore; user profiles are owner-only (`isOwner(userId)`).
8. **Scoped Community Comments with Quota & Moderation**:
   - Comments live under `/commentThreads/{threadId}/comments/{commentId}` and require verified email (`isVerifiedUser()`) to read or write.
   - `list` queries MUST match `resource.data.threadId == threadId`.
   - Comment `create`, `update`, and `delete` MUST pair atomically with a valid `quota_tick` on `/users/$(request.auth.uid)` (`hasAtomicQuotaCommit(request.auth.uid)`), enforcing the 300 writes/day limit and cooldowns.
   - Comment text MUST be between 10 and 1000 non-whitespace-trimmed characters (`data.text.size() >= 10 && data.text.trim().size() >= 10 && data.text.size() <= 1000`).
   - Only the comment author (`existing().uid == request.auth.uid`) may edit `text`/`hasSpoiler`/`edited`/`updatedAt` within the first 10 minutes after creation (`request.time <= existing().createdAt + duration.value(10, 'm')`, with 3s edit cooldown); only the author or a console-assigned verified admin (`exists(/databases/$(database)/documents/admins/$(request.auth.uid))`) may delete a comment at any time.
9. **Admin RBAC & Isolation (`/admins/{userId}`)**:
   - Users may only `get` their own `/admins/{userId}` document (`isOwner(userId)`); `list`, `create`, `update`, and `delete` are strictly `false` so additional moderators can only be granted inside the Firebase Console.
   - `isAdmin()` requires `isVerifiedUser()` (`request.auth.token.email_verified == true`) and an `/admins/{uid}` marker document managed exclusively via the Firebase Console.
10. **Live Catalog Volume Overlay (`/catalogVolumes/{volumeId}`)**:
   - Verified users may `get` and `list` ONLY published documents (`resource.data.isPublished == true`); unauthenticated or unverified users are denied.
   - Only verified admins (`isAdmin()`) may `create`, `update`, or `delete` documents, and every write must pass `isValidCatalogVolume(incoming(), volumeId)` with strict key whitelisting (`hasAll` + `hasOnly`), bounded strings/arrays (`a.size() <= 20`, `g.size() <= 25`), URL/path validation, immutable `id` and `createdAt`, and server `request.time` timestamps.
11. **Live Catalog Series Overlay (`/catalogSeries/{seriesId}`)**:
   - Verified users may `get` and `list` ONLY published documents (`resource.data.isPublished == true`).
   - Only verified admins (`isAdmin()`) may `create`, `update`, or `delete` documents, passing `isValidCatalogSeries(incoming(), seriesId)` with strict key checks, size caps, immutable `id`/`createdAt`, and server `request.time`.
12. **Global Recent Comments Mirror (`/recentComments/{commentId}`)**:
   - Verified users may `get` documents where `resource.data.isPublic == true`, and `list` documents matching either `resource.data.isPublic == true` (global feed) or `resource.data.uid == request.auth.uid` (profile comment archive).
   - `create` requires `isValidRecentCommentItem(incoming())` (`isPublic == true`, strict 14-field whitelist, 10..1000 trimmed text), atomic `quota_tick`, AND `existsAfter` verification that the corresponding `/commentThreads/$(incoming().threadId)/comments/$(commentId)` document is committed in the same batch.
   - `update` is author-only within the first 10 minutes after creation (`request.time <= existing().createdAt + duration.value(10, 'm')`) with a 3s cooldown and restricted to `['text', 'hasSpoiler', 'edited', 'updatedAt']` + atomic `quota_tick`; `delete` is author-or-admin at any time + atomic `quota_tick`.

## 2. Adversarial Attack Payloads (Must Return PERMISSION_DENIED)
1. **Unauthenticated Read** (`GET /users/userA`) — `auth: null`.
2. **Unverified Email Write** (`CREATE /users/userA`) — `auth: { uid: 'userA', email_verified: false }`.
3. **Cross-User Profile Read** (`GET /users/userB`) — `auth: { uid: 'userA', email_verified: true }`.
4. **Identity Spoofing on Create** (`CREATE /users/userA`) — payload has `uid: 'userB'`.
5. **Shadow Field Injection** (`CREATE /users/userA`) — payload includes extra key `isAdmin: true`.
6. **Oversized String / Resource Poisoning** (`UPDATE /users/userA`) — `bio` length 5000 chars (> 400).
7. **Malformed Path ID Poisoning** (`CREATE /users/userA/collection/bad..id$`) — invalid regex ID.
8. **Orphaned / Non-Atomic Subcollection Write** (`CREATE /users/userA/collection/vol-1`) — without atomic `quota_tick` update on `/users/userA`.
9. **Rating Out of Bounds / Value Poisoning** (`UPDATE /users/userA/collection/vol-1`) — `rating: 99` or `rating: "ten"`.
10. **Immutable Field Tampering** (`UPDATE /users/userA/collection/vol-1`) — changing `createdAt` or `volumeId`.
11. **Forged Client Timestamp** (`CREATE /users/userA/collection/vol-1`) — `createdAt` set to past date instead of `request.time`.
12. **Activity Mutation Tampering** (`UPDATE /users/userA/activities/act-1`) — attempting to rewrite an immutable activity log entry.
13. **Daily Quota Exhaustion Bypass** (`UPDATE /users/userA`) — setting `quotaCount: 301` (> 300 daily limit).
14. **Quota Counter Reset / Decrement** (`UPDATE /users/userA`) — lowering `quotaCount` from `50` to `1` on the same UTC day, or forging `quotaDay` to tomorrow.
15. **Rapid Burst Spam (Cooldown Violation)** (`UPDATE /users/userA`) — committing a second `quota_tick` within `< 1s` of `existing().lastWriteAt`.
16. **Quota Reset via Profile Deletion** (`DELETE /users/userA`) — attempting to delete `/users/userA` to recreate it with `quotaCount: 0`.
17. **Oversized Comment Spam / Non-Atomic Comment Create** (`CREATE /commentThreads/series_abc/comments/c_1`) — comment text > 1000 chars or without atomic `quota_tick`.
18. **Cross-User Comment Hijack** (`UPDATE` / `DELETE /commentThreads/series_abc/comments/c_1`) — non-author non-admin attempting to edit or delete another user's comment.
19. **Low-Effort / Too-Short Comment Spam** (`CREATE /commentThreads/series_abc/comments/c_2`) — comment text shorter than 10 trimmed chars (e.g. `"ok"` or `"a         "`).
20. **Admin Privilege Self-Escalation** (`CREATE /admins/userA` or `GET /admins/userB`) — attempting to self-grant admin role or inspect another user's admin document.
21. **Non-Admin Catalog Volume Injection** (`CREATE /catalogVolumes/fake-vol-1`) — verified non-admin user attempting to publish a fake volume.
22. **Unverified Admin Session** (`CREATE /catalogVolumes/spoof-vol`) — `auth: { uid: 'spoofUid', email_verified: false }` attempting catalog write without verified email.
23. **Catalog Volume Shadow Field & Oversized Description** (`CREATE /catalogVolumes/bad-vol`) — admin payload with extra `evilFlag: true` or `desc` > 4000 chars or `javascript:` cover URL.
24. **Non-Admin Catalog Series Status Tampering** (`UPDATE /catalogSeries/chainsaw-man`) — non-admin user attempting to flip a series status to `Завершена` to unlock medals.
25. **Arbitrary Third-Party Avatar URL / IP-Logger Injection** (`UPDATE /users/userA` or `CREATE /commentThreads/.../comments/...`) — setting `avatarUrl` / `authorAvatarUrl` to an unapproved third-party host (`https://tracker.example/pixel.png`).
26. **Orphaned Recent Comment Feed Forgery** (`CREATE /recentComments/c_999`) — creating a `/recentComments` document without committing the matching `/commentThreads/{threadId}/comments/c_999` document in the same batch, or with `isPublic: false`.
27. **Cross-User Recent Comment Hijack** (`UPDATE` / `DELETE /recentComments/c_1`) — non-author non-admin attempting to edit or delete another user's recent comment mirror entry.
28. **Expired Comment Edit Window** (`UPDATE /commentThreads/series_abc/comments/c_old` or `UPDATE /recentComments/c_old`) — author attempting to edit a comment more than 10 minutes after `existing().createdAt`.

