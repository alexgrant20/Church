# Phase 1 B: Registration API Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A family registers through its branch's Registration Link after proving its email with a code; the branch admin sees matches and approves or declines; notices go out through a retried email outbox.

**Architecture:** New module `apps/api/src/modules/registration/` split by job (`link/`, `code/`, `submit/`, `review/`) plus `modules/outbox/`. Pending data lives only in `registrations.payload` (spec Approaches A); approval writes `households`/`people` through the person module's services in one transaction.

**Tech Stack:** as phase 0.

**Spec:** `docs/specs/2026-12-08-phase-1-design.md` (Flows 1–3, Calls, Data, API). Depends on plan A (`2026-12-08-phase-1-a-api-register-data.md`) complete.

## Global Constraints

- All phase 0 constraints and plan A constraints hold.
- Registration Link token: 32 random bytes base64url, stored plain (`registration_links.token`), one live link per branch; rotate revokes and inserts in one transaction.
- Email codes: 6 digits, HMAC like phase 0, 5-minute life, 5 wrong tries, 3 sends per email per 15 minutes, challenge cookie `grii_challenge` (10 minutes). A verified challenge is usable for 30 minutes and once.
- **Fake send:** when the email already belongs to a live person, the code row is created and the reply is identical, but no mail is sent (user, 2026-12-08). The code screen copy says "No code? If you are already registered, log in or contact the church office."
- IP limits: 10 code sends and 5 submissions per IP per rolling hour, keyed by HMAC of the IP. Client IP is the last `X-Forwarded-For` entry when `TRUST_PROXY=true` (Caddy in production), else the socket address.
- Public replies never depend on whether an email or identity number exists.
- Exactly one `head` and exactly one registrant per `household` Registration; max 20 people; no identity number or email twice in one form.
- Matches: same `(identity_type, identity_number)` as a live person anywhere. Approve allowed only with no matches, or all matches in one household of the Registration's branch ("same family"); matched records untouched; a new `head` into a household that has one blocks approval.
- Outbox retry after 1, 5, 15, 60 minutes, then every 6 hours; give up after 3 days (`status = 'failed'`, logged). Sent rows older than 30 days are hard-deleted by the daily purge.
- Staff routes resolve `requireActor` then `requireStaff` (plan A Task 6).

## Review Focus

- **Two admins approve the same Registration at once** → one 200, one 409; one household created. Test in Task 7.
- **A person's identity number became live between submit and approve** (staff entered them meanwhile) → approval re-checks matches inside its transaction and refuses (409 `error_registration_changed`), no half-written household. Test in Task 7.
- **Rotated link still on an old poster** → `GET /register/<old>` 404 "This link is not valid"; a challenge started on the old link cannot submit. Test in Task 4.
- **Registrant types their email in upper case** (`Cesil@Gmail.com`) → code, payload email, and taken-check all use `cesil@gmail.com`. Test in Task 3.
- **SMTP down for an hour** → approval commits, outbox row retries and is sent when SMTP is back. Test in Task 2.

---

## File Structure

```
apps/api/drizzle/0003_phase_1_registration.sql
apps/api/src/db/schema/registration.ts      registration_links, registrations, email_codes, ip_throttles
apps/api/src/db/schema/outbox.ts            email_outbox
apps/api/src/config.ts                      TRUST_PROXY
apps/api/src/http/client-ip.ts              clientIp(request, server)
apps/api/src/modules/outbox/{repository,service}.ts, outbox.int.test.ts, schedule.test.ts
apps/api/src/modules/registration/
  code/{repository,service}.ts, code.int.test.ts        email codes + IP throttle
  link/{repository,service}.ts, link.int.test.ts
  submit/{repository,service}.ts, submit.int.test.ts
  review/{repository,service,flags}.ts, flags.test.ts, review.int.test.ts
  routes.ts, public-routes.ts
packages/shared/src/registration.ts, registration.test.ts
```

---

### Task 1: Migration

**Files:** Create `db/schema/registration.ts`, `db/schema/outbox.ts`; modify `db/schema/index.ts`; generate `0003_phase_1_registration.sql`. Test: `db/schema.int.test.ts`.

**Interfaces:**

- Produces tables (phase 0 conventions):
  - `registration_links`: `branch_id` FK, `token` varchar(64) unique, `created_by_person_id` FK, `revoked_at` null, `created_at`; unique `branch_id where revoked_at is null`.
  - `registrations`: as spec Data (`kind` enum `household`|`addition`; `target_household_id` check `= (kind = 'addition')`); index `(branch_id, status, created_at, id)`.
  - `email_codes`: `purpose` enum (`registration`, `login_request`, `email_change`), `email` varchar(255) (normalized; `consumeVerifiedEmail` returns it), `email_hash` char(64) (rate-limit key), `person_id` FK null (set only for `email_change`, plan C), `code_hash`, `challenge_hash` unique, `attempts`, `expires_at`, `verified_at` null, `consumed_at` null, `created_at`; index `(email_hash, purpose, created_at)`.
  - `ip_throttles`: PK `(ip_hash, action)`, `action` enum (`code`, `submit`), `count` smallint, `window_started_at`.
  - `email_outbox`: as spec Data.
- [ ] **Step 1: Failing test:** two live links for one branch → violation; `kind 'addition'` without target → check violation.
- [ ] **Step 2:** run → FAIL. **Step 3:** schema + `bun run db:generate && bun run db:migrate`. **Step 4:** PASS.
- [ ] **Step 5:** Add `email_codes`, `ip_throttles` (older than 1 day) and sent `email_outbox` rows (older than 30 days) to `purgeAuthData` (rename `purgeExpiredData`); update the hard-delete list in `CLAUDE.md`. **Commit** `feat(api): registration tables`.

### Task 2: Email outbox and job

**Files:** Create `modules/outbox/{repository,service}.ts`, `schedule.test.ts`, `outbox.int.test.ts`; modify `apps/api/src/jobs.ts`.

**Interfaces:**

- Produces: `enqueueMail(tx: Tx, to: string, subject: string, text: string): Promise<void>`; `nextAttemptAt(attempts: number, createdAt: Date): Date | null` (null = give up); `deliverDue(now: Date): Promise<{ sent: number; failed: number }>` — claims due `pending` rows with `for update skip locked`, calls `sendMail`, marks `sent` or bumps `attempts`/`next_attempt_at`/`last_error` ('delivery failed', never the SMTP text). `startJobs` also runs `deliverDue` every 60 s.
- [ ] **Step 1: Failing tests:** `nextAttemptAt` for attempts 1,2,3,4 → +1, +5, +15, +60 minutes; attempt 5 → +6 h; an attempt past `createdAt + 3 days` → null. Integration: with `sendMail` mocked to throw, `deliverDue` leaves the row `pending` with `attempts 1`; mocked to succeed on the next due run → `sent`, `sent_at` set; two concurrent `deliverDue` calls send a row once.
- [ ] **Step 2:** FAIL. **Step 3:** implement. **Step 4:** PASS. **Step 5: Commit** `feat(api): email outbox with retries`.

### Task 3: Email codes and IP throttle

**Files:** Create `registration/code/{repository,service}.ts`, `code.int.test.ts`, `http/client-ip.ts`; modify `config.ts` (`TRUST_PROXY: z.stringbool().default(false)`).

**Interfaces:**

- Produces: `clientIp(request: Request, server: Server | null): string`; `hitIpLimit(tx, ip, action: 'code' | 'submit'): Promise<void>` (throws `TooManyRequestsError`; 10 / 5 per hour); `requestEmailCode(purpose, rawEmail, ip, deliver: (email: string) => Promise<boolean>): Promise<{ challengeToken: string }>` — normalizes the email, applies both limits (over the per-email limit: return a fresh unusable token, same reply), stores the code, and sends mail only when `deliver(email)` resolves true; `verifyEmailCode(challengeToken, code, purpose): Promise<void>` (sets `verified_at`; wrong code → `UnauthorizedError('error_code_invalid')`, attempt counted); `consumeVerifiedEmail(tx, challengeToken, purpose): Promise<string>` (verified within 30 min, not consumed → returns email and sets `consumed_at`; else `UnauthorizedError('error_code_invalid')`).
- [ ] **Step 1: Failing tests:** `Cesil@Gmail.com` → stored/returned `cesil@gmail.com`; `deliver` returning false → no `sendMail` call, same reply shape; 11th code from one IP within an hour → 429; 4th code for one email in 15 minutes → reply ok but token verifies never; verified challenge consumed twice → second 401; verified 31 minutes ago → 401.
- [ ] **Step 2:** FAIL. **Step 3:** implement (reuse `codeHash`, `tokenHash`, `newToken` from `auth/identifier.ts`). **Step 4:** PASS. **Step 5: Commit** `feat(api): email codes for people without accounts`.

### Task 4: Registration Links

**Files:** Create `registration/link/{repository,service}.ts`, `link.int.test.ts`.

**Interfaces:**

- Produces: `getLink(actor, branchId): Promise<{ token: string; createdAt: Date }>` (creates on first read, audit `registration_link.created`); `rotateLink(actor, branchId)` (audit `registration_link.rotated`, diff `{}` — never the token); `resolveLink(token): Promise<{ linkId: string; branchId: string; branchName: string } | null>`. Branch out of scope → 404.
- [ ] **Step 1: Failing tests:** first `getLink` creates, second returns the same token; `rotateLink` → new token, old `resolveLink` → null; branch admin of branch A on branch B → 404; audit rows contain no token.
- [ ] **Step 2–4:** FAIL → implement → PASS. **Step 5: Commit** `feat(api): registration links`.

### Task 5: Registration payload schema and submit

**Files:** Create `packages/shared/src/registration.ts`, `registration.test.ts`, `registration/submit/{repository,service}.ts`, `submit.int.test.ts`.

**Interfaces:**

- Consumes: plan A `personInput` (identity + location), Task 3 `consumeVerifiedEmail`, `hitIpLimit`, Task 4 `resolveLink`.
- Produces: `registrationPerson = personInput.extend({ isRegistrant: z.boolean() })`; `registrationInput = z.object({ people: z.array(registrationPerson).min(1).max(20) })` refined: exactly one `isRegistrant` (`fields.people = 'error_one_registrant'`), exactly one `head` (`error_one_head`), no repeated identity pair or email (`fields['people.N.identityNumber'] = 'error_duplicate_in_form'`, same for `email`). `submitRegistration(token, challengeToken, input, ip): Promise<{ id: string }>` — resolves the link (404 when invalid), applies the submit IP limit, consumes the challenge, sets the registrant's `email` and `contact_email` to the verified email, inserts `pending`, audits `registration.submitted` (entity `registration`, diff `{}`).
- [ ] **Step 1: Failing tests:** schema rules above with exact keys; submit with a challenge from `login_request` purpose → 401; submit stores the verified email even if the payload typed another for the registrant; a NIK that already exists → still 201 (nothing revealed); 6th submit from one IP in an hour → 429.
- [ ] **Step 2–4:** FAIL → implement → PASS. **Step 5: Commit** `feat(api): families submit registrations`.

### Task 6: Review queue and flags

**Files:** Create `registration/review/{repository,flags,service}.ts`, `flags.test.ts`, `review.int.test.ts`.

**Interfaces:**

- Produces: `PersonFlag = { type: 'match'; personId; fullName; memberId; householdId } | { type: 'other_branch'; branchName } | { type: 'email_in_use' } | { type: 'head_conflict' } | { type: 'no_identity' }`; `decideApproval(input: { branchId: string; targetHouseholdId: string | null; people: { householdRelation: string; matches: { householdId: string; branchId: string }[] }[]; householdsWithHead: Set<string> }): { approvable: boolean; householdId: string | null; reason?: 'matches_split' | 'other_branch' | 'head_conflict' }` (pure, in `flags.ts`; `targetHouseholdId` is set for additions); `listRegistrations(actor, query)` → keyset `{ items: { id, kind, createdAt, registrantName, peopleCount }[], nextCursor }`, oldest first, pending only, in scope; `getRegistration(actor, id)` → `{ id, kind, status, branchId, people: { submitted, flags, stored? }[], approvable, householdId }` where `stored` is the matched record's current fields (for the side-by-side view). One `inArray` query for all identity pairs of a Registration, one for all emails; no per-person query.
- [ ] **Step 1: Failing tests (pure):** no matches → approvable, `householdId null`; two matches in household X of this branch → approvable, `householdId X`; matches in X and Y → not approvable `matches_split`; one match in another branch → `other_branch`, flag carries `branchName` only; new head into X that has a head → `head_conflict`. Integration: queue excludes other branches' Registrations; detail for another branch → 404; the list never contains identity numbers; the detail shows submitted identity numbers in full (the admin compares them) and stored ones masked with `maskIdentity`.
- [ ] **Step 2–4:** FAIL → implement → PASS. **Step 5: Commit** `feat(api): registration queue with match flags`.

### Task 7: Approve and decline

**Files:** Modify `registration/review/service.ts`, `review.int.test.ts`; use `person/household/household-service.ts` internals (export `addMembers` for in-transaction use, signature `(tx, actor, householdId, branchId, members)`).

**Interfaces:**

- Consumes: plan A `ensureAccount`, Task 2 `enqueueMail`, Task 6 `decideApproval`.
- Produces: `approveRegistration(actor, id, { householdId: string | null }): Promise<{ householdId: string }>`; `declineRegistration(actor, id, { reason: string })` (reason 1–1000 chars, `error_required`). Both: lock the row, require `status = 'pending'` (else 409 `error_conflict`), re-run flags inside the transaction and require the same `householdId` the admin saw (else 409 `error_registration_changed`). Approve: create household (`household`, no matches) or use the matched/target one, `addMembers` for unmatched people (Member IDs from the DB default), drop an email flagged `email_in_use` to null, `ensureAccount` per new person with email, set `status`, `household_id`, `decided_*`, audit `registration.approved`, enqueue "approved" to `contact_email` and "set your password" to each new person with an email. Decline: set reason, audit `registration.declined` (diff has `declineReason`), enqueue "Your registration was not approved because <reason>".
- [ ] **Step 1: Failing tests:** approve → household + people with `GRII-` ids + accounts + 2 outbox rows + audit rows, all-or-nothing (force a failure after people insert → nothing persisted); concurrent approve → one 409; same-family approve leaves matched person's `updatedAt` unchanged and adds the baby to X; a staff-entered NIK appearing after the detail was read → 409 `error_registration_changed`; decline without reason → 400; decline enqueues the reason text.
- [ ] **Step 2–4:** FAIL → implement → PASS. **Step 5: Commit** `feat(api): approve and decline registrations`.

### Task 8: Routes

**Files:** Create `registration/routes.ts` (staff), `registration/public-routes.ts`; modify `app.ts`. Test: `registration/routes.int.test.ts`.

**Interfaces:**

- Produces the spec API rows for `/register/*`, `/branches/:id/registration-link`, `/registrations*`. Public `POST /register/:token/code` passes `deliver = (email) => isEmailFree(email)` (plan A people email lookup) and always replies 202 `{}`; sets `grii_challenge`. `POST /register/:token/code/verify` body `{ code }`. `POST /register/:token` body `registrationInput` → 201 `{}` (no id to the public).
- [ ] **Step 1: Failing tests:** end-to-end through `app.handle`: code (read from mocked `sendMail`) → verify → submit → staff lists it → approve → `GET /people?q=` finds the people; a member session on `/registrations` → 403; the 202 reply for a taken email equals the one for a free email byte-for-byte.
- [ ] **Step 2–4:** FAIL → implement → PASS. `bun run check && bun run lint` clean.
- [ ] **Step 5: Commit** `feat(api): registration routes`.
