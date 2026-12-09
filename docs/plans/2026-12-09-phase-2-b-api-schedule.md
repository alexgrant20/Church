# Phase 2 B: Services, Templates, Speakers, and Sermon Summaries (API) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Branch admins keep weekly Service Templates that prepare draft Services 13 weeks ahead, place Speakers, publish in bulk, and host Joint Services; a Speaker cannot be double-booked; Speakers are emailed on publish and change; a pastor lists their services and writes the Sermon Summary.

**Architecture:** New module `modules/schedule/` split by job: `template/` (templates and draft generation), `service/` (one service: create, edit, move, remove, joint branches, publish), `speaker/` (speaker search, clash check, speaker emails), `sermon/` (My services, sermon fields). Draft generation is one set-based SQL statement per run (no loop over templates). Double booking is enforced by a Postgres exclusion constraint; the service layer pre-checks only to name the clashing service.

**Tech Stack:** as phase 1 API; Postgres `btree_gist` extension.

**Spec:** `docs/specs/2026-12-09-phase-2-design.md` (Decisions 1–12, Calls "Time zone" to "Visiting Speaker", Data, Roles and scoping, Flows 1–6). Depends on plan A (role `pastor`, `getReadableBranchIds`).

## Global Constraints

- All phase 1 API constraints hold. Audit every mutation in the same transaction.
- Template weekday (`0` = Sunday … `6` = Saturday), start time, "today", and the 13-week horizon (**91 days**, today inclusive … today + 90) are in the **branch's `timezone`**. `starts_at` / `ends_at` are `timestamptz`.
- `language` ∈ `id` | `en` | `zh`. Name ≤ 100, location / worship leader / Visiting Speaker name and church ≤ 150, sermon title / Bible passage ≤ 200, summary ≤ 100,000 characters (Markdown, stored as typed). Duration 15–480 minutes.
- Speaker is **either** a staff person (`speaker_person_id`, the person holds any live role) **or** a Visiting Speaker (`visiting_speaker_name`, optional church), never both.
- Status `draft` | `published`. Published ⇒ has a speaker. Removing the speaker of a published service sets it back to `draft`.
- `edited = true` on any change to a service through the service endpoints (speaker, worship leader, time, anything). Template edits touch only future `draft` rows with `edited = false`.
- Clash: two live services with the same `speaker_person_id` whose `[starts_at, ends_at)` overlap cannot exist (draft or published, any branch). Answer **409** `{ code: 'error_speaker_busy', clash: { branchName, serviceName, startsAt } }`.
- Email: on publish, **one** email per staff speaker listing all services that run published; on a later change of date/time, speaker removal, or service removal of a published service, one email to the affected staff speaker. Visiting Speakers get none. Emails go through `enqueueMail(tx, …)` inside the transaction.
- Joint Service: owned and edited only by its host branch; `service_branches` lists taking-part branches; they read it, never write it.
- Write scope: `assertBranchInScope(actor, service.branchId)` (branch admin / superadmin). A pastor writes only `sermonTitle`, `biblePassage`, `summary`, and only on services where they are the speaker; the branch admin of the host branch may write those on any of its services.
- Lists: services by date range for the grid (range ≤ 98 days, ordered `(starts_at, id)`), not paginated because the range bounds it; My services keyset by `(starts_at, id)`, 50 default, 100 max.
- Audit: `service_template.created/updated/removed`, `service.created/updated/published/removed`, `service.summary_updated` with diff `{ summary: { changed: true } }` (other sermon fields diffed normally).

## Review Focus

- **A branch in `Asia/Jayapura` (UTC+9) and one in `Australia/Sydney` (DST)** → Sunday 08:00 drafts land at local 08:00 on both sides of the Sydney DST change. Test in Task 2.
- **Admin removes the 3rd Sunday's draft, the daily job runs again** → it does not come back. Test in Task 2.
- **Two admins at different branches put the same pastor on overlapping services at the same moment** → one succeeds, the other gets `error_speaker_busy` naming the first. Test in Task 4.
- **Publish 13 weeks where a pastor speaks 6 times** → that pastor gets exactly one email listing 6 services. Test in Task 5.
- **Pastor edits the summary of a service at another branch where they spoke** → allowed; editing the time of that service → 404. Test in Task 6.

---

## File Structure

```
apps/api/drizzle/0007_phase_2_schedule.sql     tables, enums, btree_gist, exclusion constraint
apps/api/src/db/schema/schedule.ts              serviceTemplates, services, serviceBranches, enums
packages/shared/src/schedule.ts                 templateInput, serviceInput, servicePatch, sermonInput, rangeQuery
apps/api/src/errors.ts, http/error-plugin.ts    SpeakerBusyError → 409 with clash
apps/api/src/modules/schedule/
  routes.ts                                     one Elysia plugin for the module
  template/{repository,service}.ts, template.int.test.ts, dates.ts, dates.test.ts
  service/{repository,service}.ts, service.int.test.ts
  speaker/{repository,service}.ts, speaker.int.test.ts, mail.ts
  sermon/{repository,service}.ts, sermon.int.test.ts
apps/api/src/jobs.ts                            daily ensureDrafts
```

---

### Task 1: Schema and shared schemas

**Files:** Create `db/schema/schedule.ts`, `packages/shared/src/schedule.ts` (+ `.test.ts`); modify `db/schema/index.ts`, `packages/shared/src/index.ts`; generate `drizzle/0007_phase_2_schedule.sql`; test `db/schema.int.test.ts`.

**Interfaces:**

- Produces tables exactly as the spec Data table (`service_templates` with `generated_until date not null`; `services` with `visiting_speaker_name`, `visiting_speaker_church`, `edited boolean not null default false`; `service_branches`), enums `service_language`, `service_status`.
- Hand-written SQL appended to the migration: `create extension if not exists btree_gist;` before the table, and `alter table services add constraint services_speaker_no_overlap exclude using gist (speaker_person_id with =, tstzrange(starts_at, ends_at) with &&) where (deleted_at is null and speaker_person_id is not null);`. Checks: `services_time_order` (`ends_at > starts_at`), `services_one_speaker_kind` (not both), `services_published_has_speaker`.
- Shared: `templateInput { name, weekday 0–6, startTime 'HH:MM', durationMinutes 15–480, language, location? }`; `serviceInput { name, date 'YYYY-MM-DD', startTime, endTime, language, location?, worshipLeader?, speakerPersonId?, visitingSpeakerName?, visitingSpeakerChurch?, jointBranchIds?: uuid[] }` (end after start; not both speaker kinds); `servicePatch` = partial of the same plus `updatedAt`; `sermonInput { sermonTitle?, biblePassage?, summary? }`; `rangeQuery { from, to }` (dates, ≤ 98 days apart).
- [ ] **Step 1: Failing tests:** schema — overlapping live rows for one speaker → violation `services_speaker_no_overlap`; touching ranges (`10:00–12:00`, `12:00–13:00`) → ok; soft-deleted one + overlapping → ok; published without speaker → `services_published_has_speaker`. Shared — `endTime` ≤ `startTime` → `endTime` `error_invalid`; both speaker kinds → `visitingSpeakerName` `error_invalid`; range of 99 days → `to` `error_invalid`.
- [ ] **Step 2:** FAIL. **Step 3:** implement; `bun run db:generate`, append the SQL. **Step 4:** `bun run db:migrate && bun run test` → PASS.
- [ ] **Step 5: Commit** `feat(api): schedule schema`.

### Task 2: Templates and draft generation

**Files:** Create `schedule/template/{dates.ts,dates.test.ts,repository.ts,service.ts,template.int.test.ts}`, the template part of `schedule/routes.ts`; modify `app.ts`, `jobs.ts`.

**Interfaces:**

- Consumes Task 1; `assertBranchInScope`.
- Produces API (staff): `GET /branches/:id/service-templates`, `POST /branches/:id/service-templates`, `PATCH /service-templates/:id`, `DELETE /service-templates/:id`.
- Produces `ensureDrafts(templateId?: string): Promise<number>` (rows created), called by the daily job (no id) and after a template create (its id). One `insert … select` over `service_templates t join branches b cross join generate_series(greatest(t.generated_until + 1, today_b), today_b + 90, '1 day') d where extract(dow from d) = t.weekday`, with `today_b = (now() at time zone b.timezone)::date`, `starts_at = (d + t.start_time) at time zone b.timezone`, `ends_at = starts_at + duration`; then `update service_templates set generated_until = today_b + 90`. Both in one transaction. Template rows created with `generated_until = today_b - 1`.
- Template edit (`PATCH`): in one transaction, update the template and **update in place** its future `draft`, `edited = false`, live rows: new name, language, location, and new `starts_at`/`ends_at` from each row's local date shifted by `(new weekday − old weekday)` days within the same week plus the new start time. It never deletes and recreates, so dates the admin removed stay removed. Template delete: soft-delete the template and its future `draft`, `edited = false` rows. Published and edited rows are never touched.
- `dates.ts`: `shiftToWeekday(localDate: string, fromWeekday: number, toWeekday: number): string` (pure, used to build the update and tested alone).
- [ ] **Step 1: Failing tests:**
  - unit: `shiftToWeekday('2027-02-07', 0, 3) === '2027-02-10'`; `('2027-02-10', 3, 0) === '2027-02-07'`.
  - int (dates asserted relative to `current_date`, no clock mocking): a Sunday 08:00 template at an `Asia/Jakarta` branch creates 13 Sunday drafts (14 when today is a Sunday), each `starts_at` = local 08:00 (`to_char(starts_at at time zone 'Asia/Jakarta', 'HH24:MI') = '08:00'`); an `Australia/Sydney` branch template spanning the DST change keeps local 08:00 on every row; running `ensureDrafts()` twice creates nothing the second time; soft-delete one draft, run again → still deleted, no replacement; edit the template to Wednesday 19:00 → unedited drafts move to the same week's Wednesday 19:00, an edited draft and a published one stay; delete the template → its unedited future drafts are soft-deleted; audit rows `service_template.created/updated/removed`; another branch's admin → 404.
- [ ] **Step 2:** FAIL. **Step 3:** implement; add `ensureDrafts()` to the daily `purge` job run in `jobs.ts` (own `try/catch` and log line "Service draft run failed").
- [ ] **Step 4:** `bun run test` → PASS. **Step 5: Commit** `feat(api): service templates prepare 13 weeks of drafts`.

### Task 3: One service — create, edit, move, remove, joint, grid list

**Files:** Create `schedule/service/{repository,service}.ts`, `service.int.test.ts`; extend `schedule/routes.ts`.

**Interfaces:**

- Produces API (staff): `GET /branches/:id/services?from&to` → `{ items: GridService[] }` where `GridService = { id, name, startsAt, endsAt, language, location, worshipLeader, status, edited, templateId, hostBranchId, hostBranchName, joint: boolean, editable: boolean, speaker: { personId, fullName } | { visitingName, church } | null }` (includes joint services the branch takes part in, `editable: false` for them); `POST /branches/:id/services` (one-off, `draft`; `jointBranchIds` writes `service_branches`); `PATCH /services/:id` (`servicePatch` with `updatedAt` optimistic check → 409 `error_conflict`); `DELETE /services/:id` (soft delete).
- Produces for Task 5: `applyServicePatch(tx, actor, id, patch)` returning `{ before, after }` so the speaker-email step can compare.
- Date and time in inputs are branch-local; the service converts with the branch `timezone` in SQL (`(date + time) at time zone tz`).
- Rules: every successful `PATCH` sets `edited = true`; clearing the speaker of a `published` service sets `status = 'draft'` in the same update; taking-part branches' admins get 404 on `PATCH`/`DELETE` of a joint service; `jointBranchIds` may not include the host and must be live branches (`error_invalid`).
- [ ] **Step 1: Failing tests:** one-off create at Pusat with `jointBranchIds [KBJ]` → KBJ admin's grid lists it with `joint: true, editable: false`; KBJ admin `PATCH` → 404; Pusat admin moves it to another time → `starts_at` changed, `edited = true`, audit `service.updated` diff only `startsAt`/`endsAt`; clearing the speaker of a published service → `status = 'draft'`; stale `updatedAt` → 409; `DELETE` → soft-deleted, gone from the grid; range of 99 days → 400.
- [ ] **Step 2–4:** FAIL → implement → `bun run test` PASS. **Step 5: Commit** `feat(api): services, joint services, planning grid list`.

### Task 4: Speakers and the clash check

**Files:** Create `schedule/speaker/{repository,service}.ts`, `speaker.int.test.ts`; modify `errors.ts`, `http/error-plugin.ts`, `service/service.ts`.

**Interfaces:**

- Produces `SpeakerBusyError(clash: { branchName: string; serviceName: string; startsAt: string })` → 409 body `{ code: 'error_speaker_busy', clash }`.
- Produces API (staff, write scope): `GET /speakers?q=` → `{ items: { personId, fullName, roles: { role, branchName }[] }[] }` — live people with any live role, any branch, name `ilike %q%`, at most 20, ordered by name. Setting `speakerPersonId` to a person without a live role → `fields.speakerPersonId = 'error_invalid'`.
- `assertSpeakerFree(tx, personId, startsAt, endsAt, exceptServiceId)` — one query for an overlapping live service; throws `SpeakerBusyError`. Called by create and patch when speaker or time changes. Also catch the exclusion violation (`23P01`, constraint `services_speaker_no_overlap`) from the write and map it to `SpeakerBusyError` with the clash looked up after rollback, so a race still gets the friendly answer.
- [ ] **Step 1: Failing tests:** speaker search finds a pastor of another branch by part of the name; a member without a role is not found; overlap at another branch → 409 with `clash.branchName` of that branch; back-to-back services → ok; two concurrent patches (two transactions started together with `Promise.all`) putting one pastor on overlapping services → exactly one 409 `error_speaker_busy`.
- [ ] **Step 2–4:** FAIL → implement → PASS. **Step 5: Commit** `feat(api): speaker search and double-booking guard`.

### Task 5: Publish and speaker emails

**Files:** Create `schedule/speaker/mail.ts`; extend `service/service.ts`, `routes.ts`; test `speaker.int.test.ts`.

**Interfaces:**

- Produces API (staff): `POST /branches/:id/services/publish` body `{ ids: uuid[] }` (1–500) → `{ published: number, skipped: number }`. Publishes the listed `draft` services of that branch that have a speaker; others are skipped. One transaction; audit `service.published` per row (diff `status`).
- `speakerMail` builders in `mail.ts`, English copy (subject lines exact): `published(services[])` → subject "You are scheduled to preach", body one line per service "Sun 8 Feb 2027, 08:00 · Kebaktian Umum 1 · GRII Pusat · Auditorium"; `changed(before, after)` → "Your preaching schedule changed"; `removed(service)` → "You are no longer scheduled to preach". Times in the service's branch time zone.
- Mail rules (Global Constraints): publish groups by `speaker_person_id` → one `enqueueMail` each; `applyServicePatch` on a **published** service sends `changed` when date/time changed for the same speaker, `removed` to the old speaker and `published([after])` to a new one when the speaker changed; `DELETE` of a published service sends `removed`. Drafts never send mail. Speakers without an email address are skipped (staff should have one; log nothing).
- [ ] **Step 1: Failing tests:** publish 13 weeks where pastor P speaks on 6 → `email_outbox` has exactly 1 row to P listing 6 lines; skipped drafts without speaker are counted; moving a published service → 1 `changed` mail; changing a draft's time → 0 mails; replacing P by Q on a published service → `removed` to P, `published` to Q; Visiting Speaker publish → 0 mails.
- [ ] **Step 2–4:** FAIL → implement → PASS. **Step 5: Commit** `feat(api): publish services and email speakers`.

### Task 6: My services and the sermon fields

**Files:** Create `schedule/sermon/{repository,service}.ts`, `sermon.int.test.ts`; extend `routes.ts`.

**Interfaces:**

- Produces API: `GET /me/services?cursor&limit&when=upcoming|past` (any signed-in actor; returns services where `speaker_person_id = actor.personId`, live, any branch: `{ id, name, startsAt, endsAt, branchName, branchTimezone, status, hasSummary }`; upcoming ascending by `(starts_at, id)`, past descending). `PATCH /services/:id/sermon` body `sermonInput` + `updatedAt`.
- Rule: allowed when the actor is the service's `speaker_person_id`, or the service's host branch is in `getAccessibleBranchIds(actor)`; otherwise 404. Sets `summary_updated_at` when `summary` changes; does **not** set `edited`. Audit `service.summary_updated` (summary as `{ changed: true }`, title/passage diffed).
- [ ] **Step 1: Failing tests:** pastor (Serving Branch KBJ) speaking at Pusat edits the summary → 200, audit diff has `summary: { changed: true }` and no text; same pastor `PATCH /services/:id` (time) → 404; another pastor → 404 on the sermon route; Pusat branch admin writes the summary of a Visiting Speaker's service → 200; `/me/services?when=past` lists newest first with `hasSummary`.
- [ ] **Step 2–4:** FAIL → implement → PASS. **Step 5: Commit** `feat(api): my services and sermon summaries`.
