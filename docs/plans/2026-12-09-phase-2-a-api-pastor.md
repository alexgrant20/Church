# Phase 2 A: Pastor Role and Read Scope Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A superadmin can make a person a `pastor` at one Serving Branch; a pastor logs in as staff and reads that branch's register but can change nothing.

**Architecture:** The `staff_role` enum gains `pastor`. Scoping splits into two functions: the existing `getAccessibleBranchIds` stays the write scope (superadmin, branch admin) and a new `getReadableBranchIds` adds the pastor's Serving Branch. Person read queries switch to a read filter; every write keeps the write filter, so pastors get 404 on writes with no new checks.

**Tech Stack:** as phase 1 (Bun, Elysia, Drizzle, Postgres 18, zod 4, `bun test`).

**Spec:** `docs/specs/2026-12-09-phase-2-design.md` (Decisions 5 and 10, Calls "Pastors use the staff screens", Roles and scoping). `CLAUDE.md` and the phase 0/1 specs still apply.

## Global Constraints

- All phase 1 API constraints hold (layers, branch scoping answers 404 never 403, audit row per mutation in the same transaction, soft delete, no N+1).
- `pastor` is branch-scoped like `branch_admin` (`branch_id` not null). A person holds `pastor` at **one** branch at most (live rows). A person may hold `pastor` and `branch_admin` together.
- The pastor's branch is their **Serving Branch**; it may differ from their own record's Home Branch. Read access follows the Serving Branch only.
- Only a superadmin grants or removes `pastor` (same as other roles today). Audit actions stay `staff.role_granted` / `staff.role_removed`.
- A pastor-only actor gets 404 on every write endpoint and every staff-only list outside the register (registrations, login requests, staff, branches it does not read): nothing new is exposed.

## Review Focus

- **A pastor whose Serving Branch is Pusat and whose Home Branch is Kebon Jeruk** → people list shows Pusat people, not Kebon Jeruk people; their own record is not in the list. Test in Task 2.
- **A pastor calls `PATCH /people/:id` on a person they can read** → 404, row unchanged, no audit row. Test in Task 2.
- **A pastor opens the registrations queue or login requests** → empty list or 404, never another branch's rows. Test in Task 3.
- **Granting `pastor` twice to the same person at two branches** → second grant answers `fields.role = 'error_role_exists'`. Test in Task 1.
- **A person who is `pastor` at A and `branch_admin` at B** → reads A and B, writes only B. Test in Task 2.

---

## File Structure

```
apps/api/drizzle/0006_phase_2_pastor.sql            enum value + partial unique index
apps/api/src/db/schema/role.ts                      'pastor' in staffRole, index
packages/shared/src/staff.ts                        grantRoleInput accepts pastor
apps/api/src/modules/scope/scope.ts                 getReadableBranchIds, assertBranchReadable
apps/api/src/modules/person/repository.ts           readablePeople(actor) beside livePeople(actor)
apps/api/src/modules/person/list/list-repository.ts, person/household/household-repository.ts,
apps/api/src/modules/audit/history-repository.ts    reads use the read filter
apps/api/src/modules/scope/scope.test.ts, person/pastor.int.test.ts, staff/staff.int.test.ts
```

---

### Task 1: Pastor role in the schema and the grant

**Files:** Modify `db/schema/role.ts`, `packages/shared/src/staff.ts`; generate `drizzle/0006_phase_2_pastor.sql`; tests `db/schema.int.test.ts`, `staff/staff.int.test.ts`, `packages/shared/src/staff.test.ts` (create if missing).

**Interfaces:**

- Produces: `staffRole` = `['superadmin', 'branch_admin', 'pastor']`; unique index `role_assignments_one_pastor` on `(person_id) where role = 'pastor' and deleted_at is null`; `grantRoleInput.role` accepts `'pastor'` and the refine becomes `(role !== 'superadmin') === (branchId !== null)`.
- [ ] **Step 1: Failing tests:**
  - shared: `{ role: 'pastor', branchId: null }` → `branchId` `error_invalid`; `{ role: 'pastor', branchId: <uuid> }` → ok.
  - schema: two live `pastor` rows for one person at two branches → unique violation `role_assignments_one_pastor`; remove the first (set `deleted_at`) → second insert ok; `pastor` + `branch_admin` for one person → ok.
  - staff: superadmin grants `pastor` at JKT → row exists, audit `staff.role_granted` with `role: { after: 'pastor' }`; granting `pastor` again at BDG → `ValidationError` `role: 'error_role_exists'`; a branch admin granting `pastor` → `ForbiddenError` (unchanged rule).
- [ ] **Step 2:** `bun run test -- staff schema` → FAIL.
- [ ] **Step 3:** schema + shared change; `bun run db:generate`. `ALTER TYPE ... ADD VALUE` cannot run in the same transaction as a statement that uses the new value: put the index in the same file after a `--> statement-breakpoint` and check `bun run db:migrate` on a fresh `churchapp_test`. Map the `role_assignments_one_pastor` violation to `error_role_exists` where `insertRole` already maps the existing unique index.
- [ ] **Step 4:** `bun run db:migrate && bun run test` → PASS.
- [ ] **Step 5: Commit** `feat(api): pastor staff role`.

### Task 2: Read scope for pastors

**Files:** Modify `scope/scope.ts`, `person/repository.ts`, `person/list/list-repository.ts`, `person/household/household-repository.ts`, `audit/history-repository.ts`; tests `scope/scope.test.ts`, create `person/pastor.int.test.ts`.

**Interfaces:**

- Produces: `getReadableBranchIds(actor: Actor): 'all' | string[]` — `getAccessibleBranchIds` plus the `branchId` of every `pastor` role, de-duplicated; `assertBranchReadable(actor, branchId): void` (404 when not readable); `readablePeople(actor): SQL | undefined` (same shape as `livePeople`, with the read ids).
- Read call sites switch to `readablePeople` / read ids: person list and search, `findPerson` **only when called without `tx`** (the `tx` path locks for an update and stays on the write filter), `householdMembers`, household view reads, person history (`history-repository.ts`). Every insert/update/soft-delete and every `tx`-locked read keeps `livePeople` / `getAccessibleBranchIds`.
- [ ] **Step 1: Failing tests:**
  - unit: pastor at A → `getReadableBranchIds` `['A']`, `getAccessibleBranchIds` `[]`; pastor at A + branch admin at B → readable `['A','B']`, accessible `['B']`; superadmin → `'all'` for both.
  - integration (`pastor.int.test.ts`, seed branches PST and KBJ; pastor's own person record in KBJ, role at PST): list returns PST people only and not the pastor's own record; `GET /people/:id` for a PST person → 200 with household; for a KBJ person → 404; history of a PST person → 200; `PATCH /people/:id`, remove person, create household, add person to household → all 404, the row's `updated_at` unchanged, `audit_logs` count unchanged.
- [ ] **Step 2:** run → FAIL.
- [ ] **Step 3:** implement as in Interfaces. Name the reason once in a comment on `readablePeople`: reads widen to pastors' Serving Branch, writes never do.
- [ ] **Step 4:** `bun run test` → PASS.
- [ ] **Step 5: Commit** `feat(api): pastors read their serving branch's register`.

### Task 3: Pastors see nothing else staff-only

**Files:** Test `apps/api/src/modules/scope/pastor-access.int.test.ts` (create); modify only where a test fails.

**Interfaces:** Consumes Task 1–2. Produces no new code unless a gap is found; any fix uses `getAccessibleBranchIds` (write scope) for staff-only reads.

- [ ] **Step 1: Failing-or-passing sweep test**, a pastor-only actor at PST calls each staff endpoint and gets:
  - `GET /registrations` → `{ items: [] }`; `GET /registrations/:id` (a PST registration) → 404; approve/decline → 404.
  - `GET /login-requests` → `{ items: [] }`; approve → 404.
  - `GET /staff` → `{ items: [] }`; grant/remove role → 403 (superadmin rule) or 404.
  - `GET /branches` → `{ items: [] }`; `GET /branches/:id/registration-link` (PST) → 404; create branch → 403.
- [ ] **Step 2:** run; any endpoint that leaks rows is a finding: switch its repository to the write scope.
- [ ] **Step 3:** `bun run test` → PASS.
- [ ] **Step 4: Commit** `test(api): pastors reach no staff-only data`.
