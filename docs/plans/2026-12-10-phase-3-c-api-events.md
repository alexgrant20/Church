# Phase 3 C: Events Setup Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A branch admin creates and publishes an Event with Event Sessions, Ticket Types, Add-ons, questions and a cover image, shown on chosen branches; members and guests list and read published events.

**Architecture:** New `modules/event/setup/` owns `events`, `event_branches`, `event_sessions`, `ticket_types`, `event_add_ons`, `event_questions`. Each part is edited through its own small service under the branch write scope, audited per change. The cover reuses the photo pipeline with a 16:9 variant. Public reads mirror the bulletin's public endpoints.

**Tech Stack:** as phase 2.

**Spec:** `docs/specs/2026-12-10-phase-3-design.md` (Decisions 9, 17, 22; Calls: Events — Event, Per-event limits, Event Session, Ticket type, Add-on, Question, Home and bottom bar; Data rows for these tables and `attachments`). Depends on plan A (`payments.currency`, currency table).

## Global Constraints

- Every table has `created_at`, `updated_at`, `deleted_at`; every mutation audits (`event.created/updated/published/removed`, `event_session.*`, `ticket_type.*`, `event_add_on.*`, `event_question.*`).
- Money: integers in the currency's unit (`currencies` from `packages/shared/src/money.ts`); an event's `currency` is copied from the branch's `payments.currency` at creation and never changes after the first booking exists.
- Defaults: `audience 'public'`, `max_people_per_booking 10` (1–50), `one_booking_per_person true`, `names_required true`, `ask_address false`, `status 'draft'`.
- Publish requires: at least one live Event Session, at least one live Ticket Type, `booking_opens_at < booking_closes_at`, and `booking_closes_at ≤` the last session's `ends_at`.
- After a booking exists for an event (plan D), removing a Ticket Type, Add-on, Event Session or question that a booking uses is a soft delete that hides it from new bookings only; prices on existing bookings never change.
- `held_count` columns exist from this plan (default 0) and are only written by plan D.
- Public list/detail show only `published`, not removed events whose branch or `event_branches` includes the asked branch; `members` events are listed for guests with "Members only" and cannot be booked by them.
- Cover image: 16:9, written as 1200 px and 400 px wide WebP; served publicly only for published events, with `Cache-Control: public, max-age=30` (the page's own value), so an unpublished cover stops showing within 30 seconds.
- `removeEvent` and `unpublishEvent` refuse with `409 error_event_has_bookings` while any `pending`, `confirmed` or `waitlisted` booking exists; the admin cancels those first (plan D).
- Online payment is possible only when `event.currency = 'IDR'` (Midtrans charges IDR only) and `hasPaymentAccount(event.branchId)` (plan A); otherwise paid tickets are sold at the counter only.
- Task 1 extends plan B's usher sweep test with every `/events` staff route.

## Review Focus

- **Publishing an event whose only session ends before booking closes** → `ValidationError` `bookingClosesAt: 'error_after_last_session'`. Test in Task 1.
- **Early-bird end after the session starts, or early price ≥ normal price** → `error_invalid` on the field. Test in Task 2.
- **Ticket Type min age 5, max age 2** → `maxAge: 'error_invalid'`. Test in Task 2.
- **An event shown on branch B, read by B's guest** → listed; branch C's guest → not listed. Test in Task 3.
- **A 4000×1000 panorama uploaded as cover** → stored 1200×675 cropped centre, never stretched. Test in Task 4.

---

## File Structure

```
apps/api/drizzle/<generated>.sql
apps/api/src/db/schema/event.ts                 events, eventBranches, eventSessions, ticketTypes, eventAddOns, eventQuestions, enums
apps/api/src/db/schema/attachment.ts            owner 'event_cover'
packages/shared/src/event.ts                    eventInput, sessionInput, ticketTypeInput, addOnInput, questionInput, EventSummary, EventDetail
packages/shared/src/event.test.ts
apps/api/src/modules/event/setup/
  repository.ts, event-service.ts, parts-service.ts, publish.ts, routes.ts, public-routes.ts
  event.int.test.ts, parts.int.test.ts, public.int.test.ts
apps/api/src/modules/attachment/process.ts      processCover()
apps/api/src/modules/attachment/cover-service.ts, cover.int.test.ts
```

---

### Task 1: Events table, create, edit, publish

**Files:** Create `db/schema/event.ts` (events, event_branches), shared `event.ts` (event part), `event/setup/{repository,event-service,publish,routes}.ts`, `event.int.test.ts`; modify `app.ts`; generate migration.

**Interfaces:**

- Produces: `events(id, branch_id, title varchar(200), description text, location varchar(200), currency char(3), audience event_audience, quota int null, max_people_per_booking smallint, one_booking_per_person bool, names_required bool, ask_address bool, held_count int default 0, booking_opens_at, booking_closes_at, status event_status, timestamps, deleted_at)`, index `(branch_id, booking_closes_at, id)`, check closes > opens; `event_branches(event_id, branch_id)` PK both, index `(branch_id)`.
- Produces: `createEvent(actor, input: EventInput): Promise<{ id }>`; `updateEvent(actor, id, input)`; `removeEvent(actor, id)`; `publishEvent(actor, id)`; `unpublishEvent(actor, id)`; `listBranchEvents(actor, branchId, cursor)` (staff, keyset); `getEventForStaff(actor, id): EventDetail` (with parts). Routes under `/events` (staff).
- [ ] **Step 1: Failing tests:** create in own branch → draft, currency `'IDR'` (or the branch's setting), audit `event.created` after-only; other branch → 404; pastor → 404 on writes, reads own Serving Branch's events; publish without a session → `error_needs_session`; without a ticket type → `error_needs_ticket_type`; closes after the last session's end → `error_after_last_session`; publish ok → status `published`, audit `event.published`; `event_branches` set replaced on update, own branch never stored there; an usher-only actor on every `/events` staff route → 403/404 (added to the plan B sweep). (The `error_event_has_bookings` test lives in plan D Task 3, where bookings exist.)
- [ ] **Step 2:** `bun run test -- event` → FAIL.
- [ ] **Step 3:** implement (Markdown description stored as text, rendered with the phase 2 safe Markdown renderer on read).
- [ ] **Step 4:** `bun run db:generate && bun run db:migrate && bun run test` → PASS.
- [ ] **Step 5: Commit** `feat(api): events with draft and publish`.

### Task 2: Event Sessions, Ticket Types, Add-ons, questions

**Files:** Extend `db/schema/event.ts`, shared `event.ts`; create `event/setup/parts-service.ts`, `parts.int.test.ts`; extend routes; generate migration.

**Interfaces:**

- Produces tables exactly as the spec's Data rows `event_sessions`, `ticket_types`, `event_add_ons` (`choices text[] null`), `event_questions` (`kind event_question_kind ('text','choice','yes_no')`), each with `held_count int default 0` where listed and `sort smallint`.
- Produces: for each part `add<Part>(actor, eventId, input)`, `update<Part>(actor, id, input)`, `remove<Part>(actor, id)`, and `reorder<Part>s(actor, eventId, ids: string[])` for ticket types, add-ons and questions. Routes `/events/:id/sessions|ticket-types|add-ons|questions` and `/event-parts/:kind/:id`.
- Validation (shared zod): session `endsAt > startsAt`, `capacity` null or ≥ 1; ticket `price ≥ 0`, early price and `earlyUntil` both or neither, `earlyPrice < price`, `earlyUntil` before the first session start, `minAge ≤ maxAge`, `quota` null or ≥ 1; add-on `price ≥ 0`, `stock` null or ≥ 1, `choices` null or 2–20 unique non-empty strings; question `choices` required iff `kind = 'choice'`.
- [ ] **Step 1: Failing tests:** each validation above with its field and `error_invalid` (or `error_required`); add/update/remove audited with only changed fields; a part of another branch's event → 404; reorder with a foreign id → 404; removing the last session of a published event → `error_needs_session`.
- [ ] **Step 2:** run → FAIL.
- [ ] **Step 3:** implement.
- [ ] **Step 4:** run → PASS.
- [ ] **Step 5: Commit** `feat(api): event sessions, ticket types, add-ons and questions`.

### Task 3: Public and member event reads

**Files:** Create `event/setup/public-routes.ts`, `public.int.test.ts`; modify the public Home endpoint (`bulletin` module) to add `upcomingEvents`.

**Interfaces:**

- Produces: `GET /public/branches/:code/events?cursor=` → `{ items: EventSummary[]; nextCursor }` where `EventSummary = { id, title, coverUrl | null, firstStartsAt, location, audience, priceFrom: number | null, currency, bookingOpen: boolean, full: boolean }` (published, own or shown-on branch, sessions not all ended; order by first session start, keyset); `GET /public/events/:id` → `EventDetail` minus staff fields (sessions with `placesLeft: number | null`, ticket types with current price and age range, add-ons, questions, limits) plus `onlinePayment: boolean` (see Global Constraints) and `counterInstructions: string` (the event branch's `payments.counterInstructions`); Home response gains `upcomingEvents: EventSummary[]` (3).
- `priceFrom` = lowest current ticket price (early price while before `earlyUntil`); `full` from `held_count` against quota/capacity; `placesLeft` = capacity − held (null when unlimited). Response header `Cache-Control: public, max-age=30`.
- [ ] **Step 1: Failing tests:** draft not listed; removed not listed; shown-on branch lists it; past event (all sessions ended) not listed; early price shown before `earlyUntil` and normal after (inject `now`); `members` event listed with `audience: 'members'`; Home shows at most 3, soonest first; detail `onlinePayment` false for an SGD event or a branch with no account, true for IDR with a church-wide account; `counterInstructions` is the branch's setting.
- [ ] **Step 2:** run → FAIL.
- [ ] **Step 3:** implement with one query for the page plus one `inArray` query for sessions and tickets (no N+1).
- [ ] **Step 4:** run → PASS.
- [ ] **Step 5: Commit** `feat(api): public event list and detail`.

### Task 4: Event cover image

**Files:** Modify `attachment/process.ts`, `db/schema/attachment.ts`; create `attachment/cover-service.ts`, `cover.int.test.ts`; extend attachment routes; generate migration.

**Interfaces:**

- Produces: `processCover(bytes: Uint8Array): Promise<{ full: Buffer; thumb: Buffer; width: 1200; height: 675 }>` (same signature checks, pixel limit and errors as `processPhoto`; `resize(1200, 675, { fit: 'cover' })` and `resize(400, 225, …)`); `setEventCover(actor, eventId, file: File)`, `deleteEventCover(actor, eventId)`; `PUT/DELETE /events/:id/cover`; `GET /public/events/:id/cover?size=thumb|full` (404 unless the event is published); `EventSummary.coverUrl`.
- [ ] **Step 1: Failing tests:** 4000×1000 PNG → stored WebP 1200×675; non-image → `error_photo_type`; cover of a draft event via the public route → 404, via staff → 200; replacing soft-deletes the old attachment row; EXIF GPS stripped (reuse the photo fixture).
- [ ] **Step 2:** run → FAIL.
- [ ] **Step 3:** implement, sharing the private helpers of `processPhoto` rather than copying them.
- [ ] **Step 4:** run → PASS.
- [ ] **Step 5: Commit** `feat(api): event cover images`.
