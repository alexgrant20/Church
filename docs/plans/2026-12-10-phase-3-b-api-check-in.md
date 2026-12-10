# Phase 3 B: Usher Role, Check-in, Door Screen, Pre-check-in and Attendance Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Members check in their household at any branch's open service; ushers check people in at the door, a family at once, and count walk-ins; admins switch on pre-check-in and read head counts split by Home Branch.

**Architecture:** The `usher` role joins `staff_role`; `requireStaff` stops admitting usher-only actors and a new `requireUsher` guards door endpoints. A new `modules/attendance/` (`check-in/`, `door/`, `pre-check-in/`, `report/`) owns `attendances` and `pre_check_ins`; the services table gains walk-in counters and the pre-check-in flag. A church-wide **check-in register search** returns only name, Member ID, Home Branch, household name and age (the spec's one exception to branch isolation).

**Tech Stack:** as phase 2.

**Spec:** `docs/specs/2026-12-10-phase-3-design.md` (Decisions 1–7, 19; Calls: Check-in, Usher role; Roles and scoping; Data rows `services`, `attendances`, `pre_check_ins`). Depends on plan A (settings: `checkIn.opensMinutes`).

## Global Constraints

- Window: open from `starts_at − checkIn.opensMinutes` (branch of the service's host) until `ends_at`. Outside it, members and ushers get `409 error_check_in_closed`; branch admins of the host may still add/remove on the attendance endpoints.
- One live check-in per person per service: unique `(service_id, person_id) where deleted_at is null`; a duplicate is not an error, it answers `alreadyCheckedIn: true` for that person.
- A member checks in only themselves and members of their own household (any age).
- Cross-branch fields: the check-in search and attendance name lists return exactly the spec's five facts plus the ids and per-service state the door needs: `CheckInPerson = { personId, fullName, nickname, memberId, homeBranchName, householdId, householdName, householdSize, age, checkedIn }`; nothing else about another branch's person (tests assert the exact key set).
- Ushers: `getCheckInBranchIds(actor)` = `getAccessibleBranchIds` plus every `usher` role's branch. A service's door screen is open to check-in scope of its host or any taking-part branch.
- Only a branch admin of B (or superadmin) grants, lists and removes `usher` at B; `pastor` and `branch_admin` stay superadmin-only.
- Every later plan (C, D, E) extends the usher sweep test of Task 1 with the staff routes it adds.
- `attendances.method`: `home`, `check_in_page`, `door`, `staff`. Every check-in, undo, walk-in change and pre-check-in change writes an audit row in the same transaction.
- Search: name needs ≥ 3 letters (`ilike '%q%'` on `full_name` and `nickname`, served by the existing trigram index as `people/list-repository.ts` does), or an exact Member ID; 20 results, own-branch people first, then by name; keyset by `(rank, full_name, id)`.

## Review Focus

- **An usher-only login calls any staff route** (`/people`, `/registrations`, `/services` grid, `/staff`, `/branches`, photo upload, household removal) → 403 or 404, never data. Test in Task 1.
- **Two ushers tap Family for the same household at once** → each person checked in once, both answers list everyone as checked in. Test in Task 3.
- **Walk-ins at 0 and −1 pressed** → stays 0, answers `walkIns: 0`. Test in Task 3.
- **A member of branch A checks in at branch B's Joint Service hosted by C** → allowed; the attendance split shows A. Test in Task 2 and 5.
- **Home opened at 09:10 during a 08:00–10:00 service** → the member check-in card still shows that service with Check in (the public next-service query drops a service once it starts). Test in Task 2.
- **Pre-check-in after its close time** → `409 error_pre_check_in_closed`; earlier picks unchanged. Test in Task 4.

---

## File Structure

```
apps/api/drizzle/<generated>.sql
apps/api/src/db/schema/role.ts                       'usher'
apps/api/src/db/schema/attendance.ts                 attendances, preCheckIns, attendanceMethod
apps/api/src/db/schema/schedule.ts                   services: preCheckIn, preCheckInClosesAt, walkInCount, expectedWalkInCount
apps/api/src/http/actor-plugin.ts                    requireStaff excludes usher-only; requireUsher
apps/api/src/modules/scope/scope.ts                  getCheckInBranchIds, assertCheckInBranch
apps/api/src/modules/staff/service.ts, ushers.ts      branch admins grant, list and remove usher
apps/api/src/modules/person/household/removal-service.ts   explicit role check
apps/api/src/modules/attendance/
  window.ts, window.test.ts                          checkInWindow(service, opensMinutes)
  search-repository.ts                               church-wide check-in search
  check-in/{repository,service,routes}.ts            member check-in card, /check-in
  door/{service,routes}.ts                           usher door endpoints
  pre-check-in/{repository,service}.ts
  report/{repository,service}.ts                     head count, split, names, last-week compare
  routes.ts                                          one Elysia plugin mounting the above
  *.int.test.ts
packages/shared/src/attendance.ts                    checkInInput, preCheckInInput, walkInInput, CheckInPerson
```

---

### Task 1: Usher role and the staff gate

**Files:** Modify `db/schema/role.ts`, `packages/shared/src/staff.ts`, `http/actor-plugin.ts`, `scope/scope.ts`, `staff/service.ts`, `staff/repository.ts`, `person/household/removal-service.ts`; generate migration; tests `scope.test.ts`, `staff.int.test.ts`, create `attendance/usher-access.int.test.ts`.

**Interfaces:**

- Produces: `staffRole` gains `'usher'` (branch-scoped); `requireStaff` throws `ForbiddenError` when every role is `usher`; `requireUsher({ actor })` admits any actor with a non-empty `getCheckInBranchIds`; `getCheckInBranchIds(actor): 'all' | string[]`; `assertCheckInBranch(actor, branchIds: string[]): void` (404 unless one of `branchIds` is in scope).
- `grantRole`/`removeRole`: role `usher` at B allowed for superadmin or branch admin of B; other roles unchanged (superadmin only). Audit actions unchanged (`staff.role_granted` / `staff.role_removed`).
- `listUshers(actor, branchId, cursor)` → keyset `{ roleId, personId, fullName, memberId, email, grantedAt }` for branches in the actor's write scope; `GET /ushers?branchId=` (`listStaff` stays superadmin-only).
- [ ] **Step 1: Failing tests:** unit: usher at A → check-in ids `['A']`, accessible `[]`; branch admin at B + usher at A → `['A','B']`. Staff: branch admin of B grants usher at B → ok and `GET /ushers?branchId=B` lists it; at C → 404; grants pastor → 403; removes B's usher → ok; lists C → 404. Sweep: an usher-only actor calls each existing staff route group (people list and detail, households, registrations, login requests, staff, branches, services grid, templates, announcements, photo upload/delete, household removal) → 403 or 404 and no rows.
- [ ] **Step 2:** `bun run test -- usher staff scope` → FAIL.
- [ ] **Step 3:** implement; `ALTER TYPE ... ADD VALUE 'usher'` alone before a `--> statement-breakpoint` (same as the phase 2 pastor migration); replace the `roles.length` test in `removal-service.ts` with `isBranchAdminOrSuper(actor)`.
- [ ] **Step 4:** `bun run db:migrate && bun run test` → PASS.
- [ ] **Step 5: Commit** `feat(api): usher role behind its own gate`.

### Task 2: Self check-in (Home and the check-in page)

**Files:** Create `db/schema/attendance.ts`, `attendance/window.ts`, `window.test.ts`, `attendance/check-in/*`, `attendance/routes.ts`, `packages/shared/src/attendance.ts`, `check-in.int.test.ts`; modify `db/schema/schedule.ts`, `app.ts`; generate migration.

**Interfaces:**

- Produces (schema): `attendances(id, service_id FK, person_id FK, method attendance_method, checked_in_by_person_id FK, created_at, updated_at, deleted_at)` with unique `(service_id, person_id) where deleted_at is null`, indexes `(person_id, created_at)`, `(service_id, id)`; `services` gains `pre_check_in boolean default false`, `pre_check_in_closes_at timestamptz null`, `walk_in_count int default 0 check ≥ 0`, `expected_walk_in_count int default 0 check ≥ 0`.
- Produces: `checkInWindow(service: { startsAt: Date; endsAt: Date }, opensMinutes: number): { opensAt: Date; closesAt: Date }` and `isOpen(window, now): boolean`; `openServices(branchId: string, now): Promise<OpenService[]>` (host services of the branch plus Joint Services it takes part in, published, window open); `checkIn(actor, { serviceId, personIds: string[], method: 'home' | 'check_in_page' }): Promise<{ checkedIn: string[]; alreadyCheckedIn: string[] }>`.
- Produces (member, signed in, never cached): `myCheckInCard(actor, now): Promise<MemberServiceCheckIn | null>` for the member's Home Branch — the service whose window is open now, else the next published one (`ends_at > now`, soonest `starts_at`); `memberServiceCheckIn(actor, serviceId, now): Promise<MemberServiceCheckIn>` for any branch's service, where `MemberServiceCheckIn = { service: { id, name, startsAt, endsAt, branchName }; opensAt; closesAt; open: boolean; household: { personId, fullName, nickname, checkedIn: boolean }[]; preCheckIn: { on: boolean; open: boolean; closesAt: string | null; picked: string[] } }` (`preCheckIn` filled by Task 4; until then `on: false`).
- Routes: `GET /me/check-in` (card), `GET /me/check-in/services/:id`, `GET /check-in/branches?q=&cursor=` (code, name; keyset), `GET /check-in/:branchCode/services`, `POST /check-in`. The public Home endpoint is unchanged.
- [ ] **Step 1: Failing tests:** window: service 08:00–10:00, opens 60 → open at 07:00:00, closed at 06:59:59 and 10:00:00. Integration: member checks in self + spouse + child at their branch → 3 rows, method `home`, audit 3× `attendance.created`; again → `alreadyCheckedIn` all, no new rows; a person outside their household → 404; visiting branch B's open service from `/check-in` → ok, method `check_in_page`; Joint Service hosted by C with B taking part appears in B's open list; closed window → 409 `error_check_in_closed`; a draft service never listed; card at 09:10 for a 08:00–10:00 service → that service, `open: true`; at 10:00 → the next service, `open: false`; card household lists `checkedIn` per person after a partial check-in.
- [ ] **Step 2:** run → FAIL.
- [ ] **Step 3:** implement; insert with `on conflict do nothing returning person_id` to compute the two lists in one statement; read `checkIn.opensMinutes` through `getSetting` for the host branch.
- [ ] **Step 4:** `bun run db:generate && bun run db:migrate && bun run test` → PASS.
- [ ] **Step 5: Commit** `feat(api): members check in their household at any branch`.

### Task 3: Door screen endpoints

**Files:** Create `attendance/search-repository.ts`, `attendance/door/*`, `door.int.test.ts`; extend `attendance/routes.ts`, `packages/shared/src/attendance.ts`.

**Interfaces:**

- Consumes: `requireUsher`, `assertCheckInBranch` (Task 1); `checkInWindow` (Task 2).
- Produces: `searchCheckInPeople(actor, { q: string; serviceId: string; cursor? }): Promise<{ items: CheckInPerson[]; nextCursor }>` (rank uses the service's host branch; `checkedIn` is for that service); `doorCheckIn(actor, { serviceId, personIds })` (method `door`); `doorFamilyCheckIn(actor, { serviceId, householdId })`; `undoCheckIn(actor, { serviceId, personId })` (soft delete, inside the window only, audit `attendance.removed`); `changeWalkIns(actor, { serviceId, delta: 1 | -1 }): Promise<{ walkIns: number }>` (atomic `greatest(walk_in_count + delta, 0)`, audit `service.walk_ins_changed`); `doorCounts(actor, serviceId): Promise<{ now: number; lastWeek: number | null }>`.
- Routes under `/door`: `GET /door/services`, `GET /door/people?serviceId=&q=&cursor=`, `POST /door/attendances`, `POST /door/families`, `DELETE /door/attendances`, `POST /door/services/:id/walk-ins`, `GET /door/services/:id/counts`.
- `lastWeek`: the service of the same `template_id` whose local date is 7 days earlier in the branch time zone (not `starts_at − 7×24h`, which drifts across DST for AUD/EUR branches); count its live check-ins with `created_at ≤ that starts_at + (now − this starts_at)`; walk-ins are not compared (the counter has no timestamps); null when none (one-off service). `now` on the door header also counts check-ins only, walk-ins show beside it.
- [ ] **Step 1: Failing tests:** search `'wij'` returns own-branch Wijaya first, then another branch's, each with exactly the `CheckInPerson` keys (assert the key set); `'wija'` finds "Andreas Wijaya" (inner match); `'wi'` → 400 `error_search_too_short`; exact Member ID from another branch → found; family check-in of 4 with one already in → 3 new rows, answer lists all 4; two concurrent family check-ins (`Promise.all`) → 4 rows total; walk-ins −1 at 0 → 0; usher of an unrelated branch → 404; undo after the window → 409; counts: last week's service had 5 check-ins before the same minute and 3 after → `lastWeek: 5`; 2 walk-ins last week do not change it.
- [ ] **Step 2:** run → FAIL.
- [ ] **Step 3:** implement; search is one query joining `people`, `households`, `branches` and a left join to `attendances` for `checkedIn`, rank `(home_branch_id = $branch) desc`; `householdSize` from one grouped join, not per row; Member ID is an exact equality on the existing `member_id` index.
- [ ] **Step 4:** run → PASS.
- [ ] **Step 5: Commit** `feat(api): door screen check-in, families and walk-ins`.

### Task 4: Pre-check-in

**Files:** Create `db` table in `schema/attendance.ts`, `attendance/pre-check-in/*`, `pre-check-in.int.test.ts`; extend service update (schedule service fields) for the flag; generate migration.

**Interfaces:**

- Produces: `pre_check_ins(id, service_id, person_id, by_person_id, timestamps, deleted_at)` unique `(service_id, person_id) where deleted_at is null`; schedule service update accepts `preCheckIn: boolean`, `preCheckInClosesAt: string | null` (branch admin); `setPreCheckIn(actor, serviceId, personIds: string[])` replaces the member's household picks (soft-delete removed, insert added, audit per change); `PUT /services/:id/pre-check-in`; fills `MemberServiceCheckIn.preCheckIn` (Task 2) — member endpoints only, never the public service detail, so nothing per member is ever cached.
- [ ] **Step 1: Failing tests:** flag off → 409 `error_pre_check_in_off`; on, member picks 3 then 2 → 2 live rows, audit 3 created + 1 removed; after `preCheckInClosesAt` (default `starts_at`) → 409 `error_pre_check_in_closed`; a person outside the household → 404; pre-check-ins never appear in head counts.
- [ ] **Step 2:** run → FAIL.
- [ ] **Step 3:** implement.
- [ ] **Step 4:** run → PASS.
- [ ] **Step 5: Commit** `feat(api): pre-check-in for chosen services`.

### Task 5: Attendance report and staff corrections

**Files:** Create `attendance/report/*`, `report.int.test.ts`; extend `attendance/routes.ts`; modify the schedule grid list response.

**Interfaces:**

- Produces: `serviceAttendance(actor, serviceId): Promise<{ checkedIn: number; walkIns: number; total: number; expected: number | null; byHomeBranch: { branchId, branchName, count }[] }>` (read scope of host or taking-part branch; `expected` = pre-check-ins + `expected_walk_in_count` when the flag is on); `attendanceNames(actor, serviceId, cursor)` → keyset page of `CheckInPerson` plus `method`, `checkedInAt`; `staffCheckIn` / `staffUndo` (branch admin of the host, any time, method `staff`); `setExpectedWalkIns(actor, serviceId, count)`; the planning grid rows gain `headCount: number` (one grouped query for the page, no N+1).
- Routes: `GET /services/:id/attendance`, `GET /services/:id/attendance/people`, `POST/DELETE /services/:id/attendance`, `PUT /services/:id/expected-walk-ins`.
- [ ] **Step 1: Failing tests:** a Joint Service hosted by C with B taking part, people of A, B and D checked in, and 2 walk-ins → `byHomeBranch` A, B and D counts, `total` = check-ins + 2, same answer for admins of B and C; admin of A (neither host nor taking part) → 404; a pastor of B reads it; staff check-in after the window → ok, method `staff`; grid page of 30 services → one query for head counts (assert with a query counter or by checking the repository is called once).
- [ ] **Step 2:** run → FAIL.
- [ ] **Step 3:** implement.
- [ ] **Step 4:** `bun run test` → PASS.
- [ ] **Step 5: Commit** `feat(api): service attendance with home-branch split`.
