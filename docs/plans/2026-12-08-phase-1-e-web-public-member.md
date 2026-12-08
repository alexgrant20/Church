# Phase 1 E: Web Public Registration and Member Screens Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A family registers from a phone through the QR link; a member signs in, sees their household, edits what they may, changes an email with a code, adds a newborn; a member without an email requests a login.

**Architecture:** `(public)` route group for `/register/[token]` and `/login-request`; `(member)` route group for `/me/*` with a member shell. Both use member density from `apps/web/src/routes/(member)/DESIGN.md` and the plan D `IdentityFields`, `AddressFields`, `SearchSelect` at `density="member"`.

**Tech Stack:** as phase 0 B.

**Spec:** `docs/specs/2026-12-08-phase-1-design.md` (Flows 1, 4, 5; Calls on codes and Login Requests). Depends on plans A–C and plan D Task 1.

## Global Constraints

- All phase 0 B constraints hold, except density: member screens use 18px body, 15px secondary, 24px/600 titles, 48px tap targets, 56px full-width main action, 16px side margins, 640px max column.
- Member shell in phase 1: top bar only (logo tile, title, theme switch, Sign out). No bottom bar until a second destination exists (Home, Worship, Events are later phases); say so in a one-line comment in the shell.
- One task per screen; long forms in steps with "Step 2 of 4" in words.
- Public code screens always show: "No code? If you are already registered, log in or contact the church office." Replies never reveal whether an email exists.
- The registration form copies the registrant's address to each added person; each copy is editable.
- Member edit forms hide locked fields (Member ID, relation, birth date, a set identity number) as read-only text, and show email with a "Change email" action that opens the code flow.

## Review Focus

- **Phone with 200% text size at 360px wide** filling the household step → no clipped labels, buttons stay 56px and full width. Test in Task 6 (style audit at 360px, `html { font-size: 200% }`).
- **Back button in the middle of the registration steps** → returns to the previous step with typed values kept (state in the page, step in `?step=`). Test in Task 2.
- **Closing the tab after the code step and reopening the link** → starts again at the email step; no stale challenge used. Test in Task 2.
- **A 16-year-old member signs in** → sees the household, Edit only on their own card. Test in Task 4.
- **Registering 20 people** → "Add a person" disappears at 20 with "A registration can hold at most 20 people." Test in Task 3.

---

## File Structure

```
apps/web/src/routes/(public)/+layout.svelte                  member-density shell, no sign-in
apps/web/src/routes/(public)/register/[token]/+page.svelte   steps: email, code, people, review, done
apps/web/src/routes/(public)/login-request/+page.svelte      steps: email, code, Member ID + birth date, done
apps/web/src/routes/(member)/+layout.svelte                  guard (signed in) + member shell
apps/web/src/routes/(member)/me/+page.svelte
apps/web/src/routes/(member)/me/people/[id]/+page.svelte
apps/web/src/routes/(member)/me/people/[id]/edit/+page.svelte
apps/web/src/routes/(member)/me/people/[id]/email/+page.svelte
apps/web/src/routes/(member)/me/add/+page.svelte
apps/web/src/lib/components/MemberShell.svelte, StepHeader.svelte, CodeStep.svelte
apps/web/src/lib/features/register/{RegisterPeople,RegisterPersonCard,RegisterReview}.svelte, register-draft.ts
apps/web/src/lib/features/member/{HouseholdCard,MemberPersonForm}.svelte, member.ts
apps/web/src/routes/(auth)/login/+page.svelte                links to /password and /login-request
apps/web/e2e/specs/register.spec.ts, member.spec.ts, login-request.spec.ts
```

---

### Task 1: Member shell, step header, code step, landing by role

**Files:** Create `MemberShell.svelte`, `StepHeader.svelte`, `CodeStep.svelte`, `(public)/+layout.svelte`, `(member)/+layout.svelte`; modify `features/auth/login-challenge.ts` (landing), `(auth)/login/+page.svelte`; e2e `member.spec.ts`.

**Interfaces:**

- `StepHeader`: `{ step: number; total: number; title: string }` → "Step 2 of 4" in words via Paraglide.
- `CodeStep`: `{ email: string; onverify: (code: string) => Promise<void>; onresend: () => Promise<void> }`; six-digit input (`inputmode="numeric"`, `autocomplete="one-time-code"`), resend unlocks after 60 s, the "No code?" line always visible.
- After login verify: `roles.length` → `/people`, else `/me`. `(member)` guard: signed out → `/login`.
- [ ] **Step 1: Failing e2e:** a member account logs in and lands on `/me`; a staff account still lands on `/people` and can open `/me`; signed-out `/me` → `/login`.
- [ ] **Step 2–4:** FAIL → implement → PASS. **Step 5: Commit** `feat(web): member shell and landing by role`.

### Task 2: Registration — email and code steps

**Files:** Create `(public)/register/[token]/+page.svelte`, `features/register/register-draft.ts`; e2e `register.spec.ts`.

**Interfaces:**

- Consumes plan B `GET /register/:token`, `POST /register/:token/code`, `/code/verify`.
- `register-draft.ts`: `RegisterDraft = { email: string; people: RegistrationPersonDraft[] }`, `emptyPerson(copyFrom?)`, `toPayload(draft)` → plan B `registrationInput` shape (registrant first, `isRegistrant: true`).
- Invalid token → full-page "This link is not valid. Ask your church office for the current QR code." Steps: 1 Email, 2 Code, 3 People, 4 Review. Step in `?step=`; draft held in page state only (never `localStorage`: shared devices).
- [ ] **Step 1: Failing e2e:** open the link, enter email, read the code from the API log (`e2e/support/auth-mail.ts`), verify → step 3; wrong code shows `error_code_invalid`; old (rotated) token shows the invalid page; reload after step 2 → back at step 1.
- [ ] **Step 2–4:** FAIL → implement → PASS. **Step 5: Commit** `feat(web): registration email and code steps`.

### Task 3: Registration — people, review, done

**Files:** Create `features/register/{RegisterPeople,RegisterPersonCard,RegisterReview}.svelte`; e2e `register.spec.ts`.

**Interfaces:**

- Consumes plan B `POST /register/:token`; plan D `IdentityFields`, `AddressFields` at member density; `personInput` for per-field validation.
- People step: the registrant's card first (email shown read-only, already verified), then "Add a person" (copies the registrant's address); each card collapsible with name + relation summary; "I am the head of the household" / relation radio with exactly one head enforced in the form (`error_one_head` under the relation group). Max 20. Review step lists everyone with masked identity numbers and an Edit link per person. Done step: "Thank you. Your branch will review your registration and reply by email."
- [ ] **Step 1: Failing e2e:** register a family of three (registrant, spouse, 3-month-old without NIK) → done screen; staff sees it in the queue (plan D); two heads → error under the second relation; 20th person hides "Add a person".
- [ ] **Step 2–4:** FAIL → implement → PASS. **Step 5: Commit** `feat(web): families register their household`.

### Task 4: Member household and person screens

**Files:** Create `(member)/me/+page.svelte`, `me/people/[id]/+page.svelte`, `features/member/{HouseholdCard,member.ts}`; e2e `member.spec.ts`.

**Interfaces:**

- Consumes plan C `GET /me/household`, `GET /me/people/:id`.
- `/me`: title "My household"; one `HouseholdCard` per person (name, Member ID, age, relation, "No identity number" pill when flagged, Edit when `canEdit`); "Add a person" (adults only) at the bottom as the 56px main action.
- Person screen: all fields as text, identity masked, Edit when allowed.
- [ ] **Step 1: Failing e2e:** parent sees Edit on own and child's cards, not on the spouse's; a 16-year-old sees Edit only on their own; a missing NIK pill on a 2-year-old.
- [ ] **Step 2–4:** FAIL → implement → PASS. **Step 5: Commit** `feat(web): member household screens`.

### Task 5: Member edit, email change, add a person

**Files:** Create `me/people/[id]/edit/+page.svelte`, `me/people/[id]/email/+page.svelte`, `me/add/+page.svelte`, `features/member/MemberPersonForm.svelte`; e2e `member.spec.ts`.

**Interfaces:**

- Consumes plan C `PATCH /me/people/:id`, `/email/code`, `/email`, `POST /me/additions`.
- Edit: `MemberPersonForm` with editable fields only; locked fields as read-only rows with "Ask your church office to change this."; empty identity number editable; 409 → reload toast as staff screens.
- Email: step 1 new address (`error_email_unavailable` shown at once), step 2 `CodeStep`, then toast "Email saved. You can now sign in with it."
- Add: one person form (identity required unless under 1), submit → "Sent for approval. Your branch will review it."
- [ ] **Step 1: Failing e2e:** parent edits child's phone → saved toast and history shows the parent; taken email → error, no code step; a baby added → appears in the staff queue as "New person"; under-17 member does not see "Add a person".
- [ ] **Step 2–4:** FAIL → implement → PASS. **Step 5: Commit** `feat(web): members edit, change email, add a person`.

### Task 6: Login Request screen and audit

**Files:** Create `(public)/login-request/+page.svelte`; modify `(auth)/login/+page.svelte` (link "No email on record? Request a login"); e2e `login-request.spec.ts`, `style-audit.spec.ts`, `all-screens.spec.ts`.

**Interfaces:**

- Consumes plan C `POST /login-requests/code`, `POST /login-requests`.
- Steps: email → `CodeStep` → Member ID (Plex Mono input, `GRII-` prefix shown) + birth date (`DateField`) → done "Your request was sent. Your branch will reply by email." The done screen also says "If you already have an email with us but forgot it, contact the church office."
- [ ] **Step 1: Failing e2e:** full request for a seeded person without email → staff sees it in the Login Requests tab; wrong birth date → same done screen, nothing in the tab. Add every new screen to the style audit (both themes, 1280 / 390 / 360 at 200% text).
- [ ] **Step 2–4:** FAIL → implement → PASS. `bun run check && bun run lint && bun run test && bun run test:e2e` clean.
- [ ] **Step 5: Commit** `feat(web): login request screen; audit member screens`.
