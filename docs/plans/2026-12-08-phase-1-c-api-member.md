# Phase 1 C: Member API Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A signed-in member sees their household, edits what the editing rule allows, changes an email only with a code, asks to add a person, and a member without an email asks for a login.

**Architecture:** New module `apps/api/src/modules/member/` (household view, edit, email change, additions) and `modules/login-request/`. Member routes resolve `requireActor` only; every query filters by the actor's own live household, never by branch scope.

**Tech Stack:** as phase 0.

**Spec:** `docs/specs/2026-12-08-phase-1-design.md` (Decisions 9–10, Calls "Setting or changing an email", "Request a login", "Adding a person", Flows 5, API). Depends on plans A and B.

## Global Constraints

- All phase 0, plan A, and plan B constraints hold.
- Editing rule `canEditPerson(actor, target)`: same live household and (actor is target, or actor is 17+ and target is under 17). Ages by birth date in the branch's time zone.
- Members never change: Member ID, household relation, branch, birth date, an identity number that is set. They may fill an empty identity number. Email changes only through the code flow.
- Outside the actor's household → 404. Inside but forbidden by the rule → 403 `error_forbidden`.
- Email change: a taken address answers 400 `fields.email = 'error_email_unavailable'` at once, no code sent (user, 2026-12-08).
- Login Request: public, identical 202 reply always; creates a row only when Member ID + birth date match a live person with no email and the requested email is free. Decline emails the reason to the requested address.
- Additions: any adult of the household; one person; goes to the plan B queue as `kind = 'addition'`.

## Review Focus

- **A child's 17th birthday** (today in the branch's zone) → from that day the child can no longer be edited by a parent and can edit siblings under 17. Test in Task 1.
- **Two Login Requests for the same person** → the second is not created while one is pending (unique partial index), same public reply. Test in Task 4.
- **A parent sets a baby's email, then the baby's record is approved elsewhere with the same email** → the unique index answers `error_email_unavailable`, not 500. Test in Task 3.
- **A member PATCH that only sends locked fields** → 403 field errors, nothing saved, no audit row. Test in Task 2.
- **Staff who are also members** open `/me` → see their own household, not branch data. Test in Task 1.

---

## File Structure

```
apps/api/drizzle/0004_phase_1_login_requests.sql
apps/api/src/db/schema/login-request.ts
apps/api/src/modules/member/
  access.ts, access.test.ts                 canEditPerson, ageOn
  repository.ts                             own-household queries
  household-service.ts, edit-service.ts, email-service.ts, addition-service.ts
  member.int.test.ts, routes.ts
apps/api/src/modules/login-request/{repository,service,routes}.ts, login-request.int.test.ts
packages/shared/src/member.ts               memberUpdateInput, emailChangeInput, additionInput
```

---

### Task 1: Editing rule and household view

**Files:** Create `member/access.ts`, `access.test.ts`, `member/repository.ts`, `member/household-service.ts`; test `member.int.test.ts`.

**Interfaces:**

- Produces: `ageOn(birthDate: string, today: string): number`; `canEditPerson(actor: { personId; birthDate; householdId }, target: { id; birthDate; householdId }, today: string): boolean`; `todayIn(timeZone: string, now?: Date): string`; `getMyHousehold(actor)` → `{ householdId, people: { id, memberId, fullName, nickname, birthDate, householdRelation, identityMasked: string | null, missingIdentity: boolean, canEdit: boolean }[] }` (one query for the household, branch time zone joined); `getMyPerson(actor, id)` → full fields with `identityMasked`, 404 outside household.
- [ ] **Step 1: Failing tests:** `ageOn('2009-12-08','2026-12-08') === 17`, `ageOn('2009-12-09','2026-12-08') === 16`; rule: own → true; 40 on 10 → true; 10 on 40 → false; 40 on 43 → false; 17 on 16 → true; different household → false. Integration: a staff member's `/me` household lists their household only; another household's person id → 404; `missingIdentity` true for a 2-year-old with no number.
- [ ] **Step 2–4:** FAIL → implement → PASS. **Step 5: Commit** `feat(api): member household view and editing rule`.

### Task 2: Member edits

**Files:** Create `packages/shared/src/member.ts`, `member/edit-service.ts`; test `member.int.test.ts`.

**Interfaces:**

- Produces: `memberUpdateInput` = `personUpdateInput` without `householdRelation`, `birthDate`, `email` (strict: unknown keys → `error_invalid`); `updateMyPerson(actor, id, input)` — 404/403 per rule; an `identityNumber` sent for a person whose number is set → 403 `fields.identityNumber = 'error_locked'`; otherwise reuse the plan A person update path inside a transaction with `actorPersonId = actor.personId`, audit `person.updated`.
- [ ] **Step 1: Failing tests:** parent edits child phone → 200, audit actor is the parent; child edits parent → 403; send `birthDate` → 400 `error_invalid`; fill a baby's empty NIK → 200 with masked value and `{ identityNumber: { changed: true } }` audit; change a set NIK → 403 `error_locked`, no audit row; stale `updatedAt` → 409.
- [ ] **Step 2–4:** FAIL → implement → PASS. **Step 5: Commit** `feat(api): members edit their household records`.

### Task 3: Email change with a code

**Files:** Create `member/email-service.ts`; test `member.int.test.ts`.

**Interfaces:**

- Consumes: plan B `requestEmailCode`, `consumeVerifiedEmail` (purpose `email_change`); plan A `ensureAccount`.
- Produces: `requestEmailChange(actor, personId, rawEmail, ip): Promise<{ challengeToken }>` — rule check (404/403), taken → `ValidationError({ email: 'error_email_unavailable' })` without a send; else send the code. `confirmEmailChange(actor, personId, challengeToken, code)` — verify + consume (the challenge's email must still be free; else `error_email_unavailable`), set `people.email`, `ensureAccount`, audit `person.updated`. The challenge is bound to the person through `email_codes.person_id` (plan B Task 1); `requestEmailCode` gains an optional `personId` argument.
- [ ] **Step 1: Failing tests:** parent sets child email → code mail to the child's address, confirm → account exists; taken address → 400, `sendMail` not called; confirming a challenge issued for another person → 401 `error_code_invalid`; address taken between request and confirm → 400 `error_email_unavailable`.
- [ ] **Step 2–4:** FAIL → implement → PASS. **Step 5: Commit** `feat(api): member email change with a code`.

### Task 4: Login Requests

**Files:** Create `db/schema/login-request.ts`, migration `0004_phase_1_login_requests.sql`, `login-request/{repository,service,routes}.ts`, `login-request.int.test.ts`.

**Interfaces:**

- Produces table `login_requests` (spec Data) with unique `person_id where status = 'pending' and deleted_at is null`.
- `requestLoginCode(rawEmail, ip)` → plan B `requestEmailCode('login_request', …, deliver = isEmailFree)`; `submitLoginRequest(challengeToken, { memberId, birthDate }, ip)` → consume the challenge, find a live person by `member_id` + `birth_date` with `email is null`; insert pending only when found and no pending request exists; audit `login_request.submitted`; always 202. `listLoginRequests(actor, query)` (keyset, in scope by the person's branch), `approveLoginRequest(actor, id)` (requested email still free → set `people.email`, `ensureAccount`, enqueue "set your password", audit `login_request.approved`; else 409 `error_email_unavailable`), `declineLoginRequest(actor, id, { reason })` (enqueue reason to the requested email).
- [ ] **Step 1: Failing tests:** matching Member ID + birth date → one pending row; wrong birth date → none, same 202 body; person already has an email → none; second request while one is pending → none; approve → person can request a password code and log in; decline → outbox has the reason; staff of another branch → 404.
- [ ] **Step 2–4:** FAIL → implement → PASS. **Step 5: Commit** `feat(api): login requests`.

### Task 5: Additions and routes

**Files:** Create `member/addition-service.ts`, `member/routes.ts`; modify `app.ts`; test `member.int.test.ts`.

**Interfaces:**

- Produces: `additionInput = personInput` (identity required unless baby, no `isRegistrant`); `requestAddition(actor, input)` — actor 17+ else 403; inserts `registrations` row `kind 'addition'`, `target_household_id` = actor's household, `branch_id` = household branch, `contact_email` = actor's email, `submitted_by_person_id` = actor, payload `{ people: [{ ...input, isRegistrant: false }] }`; audit `registration.submitted`. Routes: the spec API rows for `/me/*` and `/login-requests*` (public ones without actor; staff ones with `requireStaff`).
- [ ] **Step 1: Failing tests:** adult adds a newborn → pending addition visible in the plan B queue with `kind 'addition'`; approving it (plan B) adds the baby to the actor's household with a Member ID; under-17 member → 403; a head in an addition when the household has one → plan B `head_conflict` blocks approval.
- [ ] **Step 2–4:** FAIL → implement → PASS. `bun run check && bun run lint && bun run test` clean.
- [ ] **Step 5: Commit** `feat(api): member routes and household additions`.
