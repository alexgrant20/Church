# Phase 3 F: Web Check-in, Door Screen, Attendance and Settings Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Members check in their family from Home or at another church; ushers run the door screen on a phone; admins see attendance, switch on pre-check-in, manage ushers, and edit settings and Midtrans accounts; the staff identity field becomes write-only; e2e support for phase 3 exists.

**Architecture:** New feature folders `lib/features/check-in/` (member check-in, door screen) and `lib/features/settings/`. Member screens follow `(member)/DESIGN.md`; the door screen lives in a new `(door)` route group with its own phone layout (no sidebar), built for touch. Built from the shared components; new shared pieces go to `lib/components/`.

**Tech Stack:** as phase 2 web (SvelteKit SPA, Svelte 5 runes, Tailwind 4, shadcn-svelte, Paraglide, Eden Treaty, Playwright).

**Spec:** `docs/specs/2026-12-10-phase-3-design.md` (Decisions 2–7; Calls: Check-in, Usher role, Settings, NIK encryption; Flows 1–4; Screens). Design: `DESIGN.md`, `(admin)/DESIGN.md`, `(member)/DESIGN.md`, `lib/components/DESIGN.md`. Depends on plans A and B. Web plans run in the order **F → H → G**.

## Global Constraints

- All phase 2 web constraints hold: every string from Paraglide (`messages/en.json`; counts use Paraglide plural variants, never "1 people"), no raw controls in routes, loading/empty/error states, toasts for done actions, AlertDialog for destructive ones, keyset lists with `InfiniteList`.
- Glossary words in copy: Check in, Walk-ins, Pre-check-in, Usher, Home Branch.
- Member screens: targets ≥ 48 px, body text 18 px (`(member)/DESIGN.md` §1), works at 200% OS text size.
- Door screen: fits a 360 px wide phone; every control ≥ 48 px; results announced through an `aria-live="polite"` region; after Enter checks in the top result the search clears and keeps focus; after a tap on a row button focus stays on that row (the keyboard does not reopen).
- Landing after login: any `superadmin`/`branch_admin` → `/people`; else any `pastor` → `/my-services` (with a "Door" link in the sidebar when they are also an usher); else any `usher` → `/door`; else `/`.
- Sidebar: branch admin/superadmin gain Settings and Ushers (and Payment accounts for superadmin); ushers alone have no sidebar.
- Timers in e2e use Playwright `page.clock` (as `auth.spec.ts` does), never real waits.
- Files stay under ~200 lines; split components before they pass it.

## Review Focus

- **Home card when the window opens while the page is open** → the Check in button appears within a minute without reload (the card re-reads `GET /me/check-in` every 60 s while visible). Test in Task 3.
- **Member with a 9-person household taps Check in** → all 9 listed, all ticked, one tap, the toast reads "9 people checked in". Test in Task 3.
- **Door search typed fast ("wijaya") then Enter before results load** → Enter acts on the results for "wijaya", never on stale "wij" results. Test in Task 5.
- **Usher's phone loses connection mid check-in** → the row shows "Not saved, try again" and the count does not change. Test in Task 5.
- **Staff opens a person and saves without touching the identity field** → the stored number is unchanged and the field still shows the masked form. Test in Task 2.

---

## File Structure

```
apps/web/e2e/support/test-hooks.ts              test-only API routes mounted by auth-api.ts
apps/web/e2e/support/mailbox.ts                 waitForMail({ to, match }); replaces positional code()
apps/web/e2e/support/auth-mail.ts, auth-api.ts  use mailbox; mount test hooks
apps/web/e2e/support/phase-3.ts                 branches, usher login, services, events fixtures
apps/web/src/lib/components/IdentityFields.svelte      write-only number, masked display
apps/web/src/lib/features/check-in/
  check-in.ts, check-in.test.ts           API calls, defaultSelection
  FamilyCheckIn.svelte, HomeCheckIn.svelte, ChurchStep.svelte, ServiceStep.svelte, PreCheckIn.svelte
  DoorScreen.svelte, DoorSearch.svelte, DoorRow.svelte, DoorHeader.svelte, WalkIns.svelte
  AttendancePanel.svelte, AttendanceNames.svelte
apps/web/src/lib/features/settings/settings.ts, SettingsForm.svelte, PaymentAccountForm.svelte
apps/web/src/lib/features/staff/UshersList.svelte, GrantUsherForm.svelte
apps/web/src/lib/features/worship/NextServiceBlock.svelte   hosts HomeCheckIn
apps/web/src/lib/components/staff-sections.ts, staff-sections.test.ts
apps/web/src/lib/api/staff-access.ts                    landingPath with pastor/usher rules
apps/web/src/routes/(door)/+layout.svelte, door/+page.svelte
apps/web/src/routes/(member)/check-in/+page.svelte
apps/web/src/routes/(admin)/services/[id]/attendance/+page.svelte
apps/web/src/routes/(admin)/settings/+page.svelte, settings/payment-accounts/+page.svelte, ushers/+page.svelte
apps/web/messages/en.json
apps/web/e2e/specs/identity.spec.ts, check-in.spec.ts, door.spec.ts, settings.spec.ts
```

---

### Task 1: E2E support for phase 3

**Files:** Create `e2e/support/test-hooks.ts`, `mailbox.ts`, `phase-3.ts`; modify `auth-mail.ts`, `auth-api.ts`, every spec that calls `code()`.

**Interfaces:**

- Produces: test hooks mounted only in `auth-api.ts` (never in `apps/api/src/app.ts`): `POST /api/test/jobs/holds { now }` → `runHoldsAndOffers(new Date(now))`; `POST /api/test/payments/:paymentId/settle` → builds a correctly signed `settlement` notification and posts it to the real notify route (the API runs with `PAYMENT_PROVIDER=fake`, whose `status()` answers `settlement` for orders settled here and whose `start()` returns `redirectUrl` = `/api/test/fake-snap/:paymentId`, a page with **Pay** and **Back** buttons that redirect to the booking's finish URL).
- Produces: `mailbox` — collects every JSON mail line the test API prints; `waitForMail({ to, match }: { to: string; match: RegExp }): Promise<{ text; link?: string }>` waits up to 5 s for the first unseen matching mail; `code(recipient)` becomes `waitForMail({ to: recipient, match: /\b\d{6}\b/ })`.
- Produces (`phase-3.ts`): `seedPhase3(request)` — branches JKT, SBY plus "GRII Pondok Indah" (PI) and "GRII Kelapa Gading" (KG); a member household of 3 at KG and one of 9; an usher account at KG (`usherLogin(page)`, using the existing staff sign-in helper); a published service per branch whose window is open now.
- [ ] **Step 1:** write a spec `support.spec.ts` that signs in twice in a row with a booking mail sent in between and passes; settles a fake payment through the hook; runs the holds hook.
- [ ] **Step 2:** run → FAIL.
- [ ] **Step 3:** implement; existing specs keep passing (`bun run test:e2e`).
- [ ] **Step 4:** run → PASS.
- [ ] **Step 5: Commit** `test(web): e2e support for phase 3`.

### Task 2: Write-only identity field for staff

**Files:** Modify `IdentityFields.svelte`, `people/[id]/+page.svelte`, household and registration review screens that show or edit `identityNumber` (all callers found with `grep -rn identityNumber src`), `RegisterReview.svelte` (the member's own just-typed number may still show masked from the form value), e2e specs `person-detail.spec.ts`, `household-form.spec.ts`, `registrations.spec.ts`, `identity.spec.ts`.

**Interfaces:**

- Consumes: plan A Task 4 (`identityMasked`, write rule).
- Produces: staff field shows "NIK •••••••••••• 0001 · Change"; Change opens an empty input; leaving it untouched sends no `identityNumber`; changing the type requires a number (inline `error_required`); "Remove" sends both null after an AlertDialog.
- [ ] **Step 1: Failing e2e:** staff saves a person without touching identity → masked form unchanged; changes the number → new last 4 shown; changes type without a number → error under the field; page source never contains a full NIK.
- [ ] **Step 2:** run → FAIL.
- [ ] **Step 3:** implement.
- [ ] **Step 4:** run → PASS (and the three updated specs).
- [ ] **Step 5: Commit** `feat(web): write-only identity numbers`.

### Task 3: Family check-in on Home

**Files:** Create `check-in.ts`, `check-in.test.ts`, `FamilyCheckIn.svelte`, `HomeCheckIn.svelte`; modify `NextServiceBlock.svelte`, `en.json`; e2e `check-in.spec.ts`.

**Interfaces:**

- Consumes: `GET /me/check-in`, `GET /me/check-in/services/:id`, `POST /check-in` (plan B Task 2).
- Produces: `checkIn(serviceId, personIds, method: 'home' | 'check_in_page'): Promise<{ checkedIn: string[]; alreadyCheckedIn: string[] }>`; `defaultSelection(household): string[]` (everyone not yet checked in); `<FamilyCheckIn card: MemberServiceCheckIn method onDone />`. `HomeCheckIn` shows only for signed-in members, reads `GET /me/check-in` (not the public Home data), and refreshes every 60 s while the tab is visible.
- [ ] **Step 1: Failing tests:** unit: `defaultSelection` skips checked-in people. E2E: Home shows "Check in" on the card; tap → toast "3 people checked in"; reload → each shows "Checked in", button reads "Checked in"; at 09:10 during a 08:00–10:00 service the card still shows it; window closed → no button; with `page.clock`, opening time passes → button appears after 60 s; 9-person household → 9 rows ticked; 200% text size → no horizontal scroll.
- [ ] **Step 2:** `bun run test:e2e -- check-in` → FAIL.
- [ ] **Step 3:** implement; untick before tapping is allowed.
- [ ] **Step 4:** run → PASS.
- [ ] **Step 5: Commit** `feat(web): family check-in from Home`.

### Task 4: Check in at another church

**Files:** Create `ChurchStep.svelte`, `ServiceStep.svelte`, `routes/(member)/check-in/+page.svelte`; modify `HomeCheckIn.svelte` (link "At another church?"); e2e.

**Interfaces:**

- Consumes: `GET /check-in/branches`, `GET /check-in/:branchCode/services`, `GET /me/check-in/services/:id` (plan B Task 2); `FamilyCheckIn` (Task 3).
- Produces: `/check-in` with the step in the URL (`?branch=<code>`); the last chosen branch code in `localStorage` (`grii.checkInBranch`, a public code, nothing personal) shown first.
- [ ] **Step 1: Failing e2e:** from Home tap "At another church?" → church search → pick "GRII Pondok Indah" → its one open service is selected directly → family list → Check in → toast → back on Home; no open service → "No service open for check-in at GRII Pondok Indah right now"; next visit lists Pondok Indah first; style audit passes on `/check-in`.
- [ ] **Step 2:** run → FAIL.
- [ ] **Step 3:** implement.
- [ ] **Step 4:** run → PASS.
- [ ] **Step 5: Commit** `feat(web): check in at another church`.

### Task 5: Door screen

**Files:** Create `(door)/+layout.svelte` (loads the session like `(admin)/+layout.svelte`, requires check-in scope, phone shell with a top bar only), `(door)/door/+page.svelte`, `DoorScreen.svelte`, `DoorSearch.svelte`, `DoorRow.svelte`, `DoorHeader.svelte`, `WalkIns.svelte`; modify `staff-access.ts`, `en.json`; e2e `door.spec.ts`.

**Interfaces:**

- Consumes: plan B Task 3 `/door/*` endpoints.
- Produces: `/door?serviceId=` — service picker when none is chosen; header "Checked in {n} · Last week {m}" (m hidden when null) plus walk-ins, refreshed every 15 s and after each action; search (≥ 3 letters or a Member ID) with rows showing name, age, Home Branch, **Check in** and **Family ({n})**; Walk-ins − / + with the number between; a checked-in row offers Undo.
- Stale-result rule: every search carries a sequence number; results and Enter act only on the latest sequence, and Enter before its results arrive waits for them.
- [ ] **Step 1: Failing e2e (usher account, viewport 360×740):** usher signs in → lands on `/door`, no sidebar, `/people` → not found/forbidden screen; picks the service; types "wija", Enter → top result checked in, search cleared and focused, count +1; Family (4) with one already in → +3; Walk-ins + twice and − once → 1; Undo → count −1; offline (route abort) → row shows "Not saved, try again", count unchanged; type "wijaya" + Enter at once → the "wijaya" top result is checked in; every button ≥ 48 px (style audit); the live region announces the result count; header refresh uses `page.clock`.
- [ ] **Step 2:** run → FAIL.
- [ ] **Step 3:** implement.
- [ ] **Step 4:** run → PASS.
- [ ] **Step 5: Commit** `feat(web): door screen for ushers`.

### Task 6: Attendance page and pre-check-in

**Files:** Create `AttendancePanel.svelte`, `AttendanceNames.svelte`, `PreCheckIn.svelte`, `routes/(admin)/services/[id]/attendance/+page.svelte`; modify the services grid row (head count), the service sheet (pre-check-in toggle and close time), `HomeCheckIn`/`FamilyCheckIn` (pre-check-in picker when `preCheckIn.open`); e2e.

**Interfaces:**

- Consumes: plan B Tasks 4–5; `MemberServiceCheckIn.preCheckIn`.
- Produces: attendance page with total (28 px), "Expected {n}" when pre-check-in is on, split by Home Branch, names list (keyset) with method and time, staff add/undo, expected walk-ins field; grid cell shows head count; member card shows "Who is coming?" with household checkboxes until the close time, then read-only.
- [ ] **Step 1: Failing e2e:** admin turns on pre-check-in for a service; member ticks 2 of 3 → saved toast; admin attendance shows "Expected 2"; after check-ins the page shows "GRII Kelapa Gading 2 · GRII Pondok Indah 1"; a pastor of the branch opens it read-only (no add/undo).
- [ ] **Step 2:** run → FAIL.
- [ ] **Step 3:** implement.
- [ ] **Step 4:** run → PASS.
- [ ] **Step 5: Commit** `feat(web): attendance page and pre-check-in`.

### Task 7: Ushers, settings and payment accounts

**Files:** Create `features/settings/*`, `features/staff/UshersList.svelte`, `GrantUsherForm.svelte`, routes `(admin)/settings/`, `settings/payment-accounts/`, `ushers/`; modify `staff-sections.ts`, `staff-sections.test.ts`, `staff-access.ts`; e2e `settings.spec.ts`.

**Interfaces:**

- Consumes: plan A Tasks 2–3, plan B Task 1 (`/ushers`).
- Produces: Settings page with a branch picker (branch admins: their branches; superadmin: "Church-wide" plus every branch); each setting shows its value and source ("Branch", "Church-wide", "Default") with Reset for overrides; check-in minutes, hold minutes, currency select, counter instructions (MarkdownEditor). Payment accounts (superadmin): church-wide and per branch; client key; server key field empty with "Set · ends in 1a2b" (blank keeps it); sandbox/production; Remove (AlertDialog) for a branch account. Ushers page: list per branch, Add usher (person search within the branch), Remove (AlertDialog).
- [ ] **Step 1: Failing tests:** unit `staff-sections`: branch admin sees Settings and Ushers; superadmin also Payment accounts; usher-only gets no sections; `landingPath`: pastor+usher → `/my-services`. E2E: branch admin sets check-in minutes 90 → source "Branch"; Reset with no church-wide row → 60 "Default"; with a seeded church-wide 75 → Reset shows 75 "Church-wide"; superadmin saves a server key → field shows "Set · ends in …" and the key never appears in the page; switching to production without retyping the key keeps it; branch admin adds an usher → Ushers list shows them; removes → gone.
- [ ] **Step 2:** run → FAIL.
- [ ] **Step 3:** implement.
- [ ] **Step 4:** `bun run check && bun run lint && bun run test:e2e` → PASS.
- [ ] **Step 5: Commit** `feat(web): settings, payment accounts and ushers`.
