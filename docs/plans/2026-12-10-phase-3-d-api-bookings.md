# Phase 3 D: Bookings, Capacity and Waitlist Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Members and Booking Guests book places at an Event Session; limits never overbook under concurrency; full bookings wait in line fairly, get automatic 10-minute offers, and see their position and an estimate; it holds up under a rush.

**Architecture:** `modules/event/booking/` prices and validates a booking outside any lock, then in one short transaction locks the event row, checks `held_count` counters, inserts the booking and moves the counters. `placeMoves` is the only code that changes a booking's status or the counters; every release offers the freed places in the same transaction, so expire, cancel, offer and confirm share one path. A minute job expires holds and closes waitlists.

**Tech Stack:** as phase 2.

**Spec:** `docs/specs/2026-12-10-phase-3-design.md` (Decisions 9–11, 15–18, 23; Calls: Events — Who books, Form, Statuses, Capacity, One booking per person, Waitlist, Waitlist position and estimate, Price, Cancel, Confirmation email, Timed work; Heavy traffic; Data rows `bookings`, `booking_people`, `booking_add_ons`, `booking_answers`). Depends on plans A and C. Plan E adds payment and the counter on top of this plan's `confirmBooking`.

## Global Constraints

- Statuses: `pending`, `confirmed`, `waitlisted`, `cancelled`, `expired`. Places are held by `pending` and `confirmed`.
- Hold length: `events.holdMinutes` (default 10) of the event's branch, for unpaid online bookings, free Booking Guest bookings awaiting confirmation, and waitlist offers.
- Online, total 0, member → `confirmed`; total 0, Booking Guest → `pending` until the guest presses Confirm on the booking page; total > 0 → `pending` (plan E sends it to Midtrans).
- **Lock order, every path:** event row (`select … for update`) → booking row(s) (`for update`) → payment row. Every path that takes, frees or confirms places takes the event lock first and **re-reads the booking status under it**; a status that is no longer what the caller expected is handled explicitly, never overwritten. Network calls never happen inside the lock.
- Counters change only inside `placeMoves`, in the same transaction: `events.held_count`, `event_sessions.held_count`, `ticket_types.held_count`, `event_add_ons.held_count`.
- Pricing, validation, the already-booked pre-check, ticket-code generation and rate-limit counting happen **before** the lock, each outside the booking transaction; under the lock only counter checks, inserts and counter updates. Target: lock held under 20 ms.
- **Fair line:** while a session has any `waitlisted` booking, a new booking for it is inserted as `waitlisted` and the offer step runs at once in the same transaction; it is offered places only if no earlier booking fits (the same rule as every offer).
- Every release (`expire`, `cancel`) runs the offer step for that event in the same transaction. No offers after `booking_closes_at`; at close the job expires every `waitlisted` booking of that event.
- One booking per person: partial unique index `booking_people_one_per_event` on `(event_id, person_id) where unique_person and person_id is not null and deleted_at is null`; `unique_person` set by `placeMoves` with every status change.
- Booking Guests online only on `audience = 'public'`; consent required (`consent_at`); address required iff `ask_address`; email required on `channel = 'online'` only (counter guests may have none).
- Limits: at most 3 live guest bookings per IP per event, counted under the event lock from `bookings.guest_ip_hash`; at most 10 booking attempts a minute per IP and per signed-in person, counted in `ip_throttles` before the lock.
- Database slots: `config.ts` gains `DATABASE_POOL_SIZE` (int, default 20) passed to the postgres client; booking writes run inside `withBookingSlot(work)`, an app-level semaphore of that size whose acquire waits at most 5 seconds, then throws `BusyError` → `503 error_busy` ("Busy, try again"). (postgres.js `connect_timeout` is a TCP timeout, not a pool wait.)
- Guest access: a random token whose SHA-256 is `bookings.access_token_hash`. Each email to a guest mints a fresh token. Rotation saves the outgoing hash as `previous_access_token_hash` so the previous link keeps working until the next rotation. Both hashes are checked in constant time. Production requires `BOOKING_PUBLIC_ORIGIN`. Links carry it in the URL fragment (`/bookings/<id>#t=<token>`), which browsers never send to the server or in `Referer`; the API reads it from the `X-Booking-Token` header. The plain token sits in `email_outbox.body` until the 30-day purge (accepted: the mailbox holds it anyway).
- A booking is never split across waitlist offers.

## Review Focus

- **Two bookings for the last place at the same instant** → one `pending`/`confirmed`, the other `waitlisted`; counters equal the live sum. Test in Task 3.
- **The job expires a booking while the guest confirms it** → exactly one wins: confirmed with places counted, or expired with places released; never confirmed without places. Test in Task 5.
- **A cancel frees 2 places while 1-place newcomers keep arriving** → the oldest fitting waitlisted booking gets the offer in the cancel's own transaction; newcomers queue behind it. Test in Task 3 and 4.
- **Offer goes to a booking needing 3 places when only 2 freed and the next needs 2** → the 2-place booking gets the offer; the 3-place keeps its position. Test in Task 4.
- **Ticket age range checked against the session's local start date** → a child turning 2 on the retreat's local start date cannot take "Child under 2", even when the session starts at 06:00 WIB (the previous day in UTC). Test in Task 2.

---

## File Structure

```
apps/api/drizzle/<generated>.sql
apps/api/src/db/schema/booking.ts                 bookings, bookingPeople, bookingAddOns, bookingAnswers, enums
apps/api/src/config.ts                            DATABASE_POOL_SIZE
apps/api/src/db/client.ts                         pool size; booking constraint in uniqueFieldErrors
apps/api/src/errors.ts, http/error-plugin.ts      BusyError → 503
apps/api/src/modules/registration/code/repository.ts   countIpHit gains windowSeconds
packages/shared/src/booking.ts                     bookingInput, BookingView, StaffBookingRow, WaitlistView
packages/shared/src/booking-price.ts, .test.ts     priceBooking() (shared so the web shows the same total)
apps/api/src/modules/event/booking/
  validate.ts, validate.test.ts                    checkPeople(), checkAnswers()
  slot.ts, slot.test.ts                            withBookingSlot()
  repository.ts                                    lockEventAndBooking, counters, inserts, page queries
  place-moves.ts, place-moves.int.test.ts          the only status/counter changer
  service.ts, cancel.ts, routes.ts, booking.int.test.ts
  staff-list.ts, staff-list.int.test.ts            GET /events/:id/bookings
  guest-link.ts, guest-link.int.test.ts
apps/api/src/modules/event/waitlist/
  offer.ts, offer.test.ts                          pickOffers(), offerFreed()
  estimate.ts, estimate.test.ts                    waitlistEstimate()
  job.ts, waitlist.int.test.ts                     runHoldsAndOffers(), offerForEvent(), checkCounters()
apps/api/src/jobs.ts                               minute job with overlap guard; nightly counter check
apps/api/scripts/load-test-bookings.ts             load test
```

---

### Task 1: Booking tables

**Files:** Create `db/schema/booking.ts`, shared `booking.ts`; generate migration; tests in `db/schema.int.test.ts`.

**Interfaces:**

- Produces tables as the spec's Data rows `bookings`, `booking_people`, `booking_add_ons`, `booking_answers` (all with timestamps and `deleted_at`), enums `booking_status`, `booking_channel ('online','counter')`; `bookings` also has `refund_due boolean default false`, `guest_ip_hash bytea null`, `access_token_hash bytea null`, and the check `channel = 'counter' or booker_person_id is not null or guest_email is not null`; `ticket_code char(8)` unique, alphabet `23456789ABCDEFGHJKMNPQRSTUVWXYZ`.
- Indexes: `booking_people_one_per_event` (above); `bookings (session_id, status, created_at, id)` (line position, offers); `(event_id, status, created_at, id)` (staff list); `(booker_person_id, created_at, id)` (My bookings); `(event_id, guest_ip_hash)`; `(status, hold_until)` (job).
- Produces (shared): `bookingInput = { sessionId, people: { personId?: uuid; name?: string; birthDate?: date; ticketTypeId; addOns: { addOnId; choice?: string }[]; answers: { questionId; value }[] }[]; answers: { questionId; value }[]; guest?: { name; email?; phone; address?; consent: true } }`.
- [ ] **Step 1: Failing tests:** the unique index blocks a second live row with `unique_person` true and allows it when false or when the first is soft-deleted; `ticket_code` unique; an online booking with neither booker nor guest email → check violation; a counter booking with neither → allowed.
- [ ] **Step 2:** run → FAIL.
- [ ] **Step 3:** implement.
- [ ] **Step 4:** `bun run db:generate && bun run db:migrate && bun run test` → PASS.
- [ ] **Step 5: Commit** `feat(api): booking tables`.

### Task 2: Pricing and validation (no lock)

**Files:** Create `packages/shared/src/booking-price.ts`, `booking-price.test.ts`, `booking/validate.ts`, `validate.test.ts`.

**Interfaces:**

- Produces: `priceBooking(event: EventDetail, input: BookingInput, now: Date): { lines: { index; ticketTypeId; price; addOns: { addOnId; choice; price }[] }[]; total: number; needs: Needs }` where `Needs = { sessionId; people: number; ticketTypes: Record<string, number>; addOns: Record<string, number> }`; `checkPeople(event, input, household: { personId; birthDate }[], who: 'member' | 'guest' | 'counter', timeZone: string): void` (throws `ValidationError` with `people.<i>.<field>` keys); `checkAnswers(event, input): void`.
- Rules: people count 1..`max_people_per_booking`; member bookings take household `personId`s only (plus named guests on `public` events); `names_required` → each non-register person needs `name`; age range → birth date needed and age on the session's **local** start date (branch time zone, as `todayIn` computes dates) within it; add-on `choice` required iff the add-on has choices and must be one of them; required questions answered; `choice` answers must match; `yes_no` is `'yes'|'no'`.
- [ ] **Step 1: Failing tests:** early bird applies at `earlyUntil − 1s` and not at `earlyUntil`; total = tickets + add-ons; child born 2025-08-23, session starting 2027-08-23 06:00 Asia/Jakarta (2027-08-22 23:00 UTC) is 2 → rejected by max age 1; 11 people with max 10 → `people: 'error_too_many'`; missing required per-person answer → `people.1.answers.<qid>: 'error_required'`; a non-household `personId` from a member → `error_not_household`.
- [ ] **Step 2:** run → FAIL.
- [ ] **Step 3:** implement as pure functions.
- [ ] **Step 4:** run → PASS.
- [ ] **Step 5: Commit** `feat(api): booking pricing and validation`.

### Task 3: Create, view, cancel and list bookings under the event lock

**Files:** Create `booking/slot.ts`, `slot.test.ts`, `booking/repository.ts`, `booking/place-moves.ts`, `place-moves.int.test.ts`, `booking/service.ts`, `booking/cancel.ts`, `booking/routes.ts`, `booking.int.test.ts`, `booking/staff-list.ts`, `staff-list.int.test.ts`; modify `app.ts`, `config.ts`, `db/client.ts`, `errors.ts`, `http/error-plugin.ts`, `registration/code/repository.ts` (`countIpHit(tx, keyHash, action, windowSeconds = 3600)`, new action `'booking'`; a person's limit uses `keyedHash('person:' + id)` as the key), plan C's `removeEvent`/`unpublishEvent` (now checking bookings).

**Interfaces:**

- Consumes: `priceBooking`, `checkPeople`, `checkAnswers` (Task 2); `getSetting('events.holdMinutes')` (plan A); `onlinePayment` (plan C).
- Produces: `withBookingSlot<T>(work: () => Promise<T>): Promise<T>`; `lockEventAndBooking(tx, bookingId): Promise<{ event; booking }>` (event first, then booking); `placeMoves.take(tx, booking, needs, status: 'pending' | 'confirmed')`, `placeMoves.release(tx, booking, to: 'expired' | 'cancelled', now)` (frees counters, then `offerFreed(tx, eventId, now)` — a stub returning 0 until Task 4), `placeMoves.waitlist(tx, booking)`, `placeMoves.confirm(tx, booking)` (only from `pending`; throws otherwise) — each updates `status`, `hold_until`, `unique_person`, the counters, and audits `booking.<status>`; `fits(counters, limits, needs): boolean`.
- Produces: `createBooking(actor: Actor | null, eventId, input, ip): Promise<{ bookingId; status; holdUntil: string | null; ticketCode; accessToken?: string }>` (return `accessToken` only for guest bookings with a positive total); `POST /events/:id/bookings`; `GET /bookings/:id` (Booker, or staff of the event's branch) → `BookingView` (includes `serverNow` so the web can correct a wrong phone clock); `GET /me/bookings?cursor=`; `POST /bookings/:id/cancel` (Booker while `pending` or `waitlisted`; branch admin any status, with `reason`). A cancelled booking with paid amounts > 0 gets `refund_due = true`.
- Produces: `listEventBookings(actor, eventId, { status?, refundDue?: boolean, q?, cursor })` → `{ items: StaffBookingRow[]; nextCursor; counts: { all, pending, confirmed, waitlisted, cancelled, expired, refundDue } }` where `StaffBookingRow = { id, ticketCode, bookerName, people: number, total, paid, currency, status, channel, refundDue, checkedIn: number, createdAt }` (read scope of the event's branch; one page query, one grouped query for `paid` and `checkedIn` over the page's ids, one grouped count query); `GET /events/:id/bookings`.
- Order inside `createBooking`: rate limits (own transaction, 429 `error_too_many_attempts`) → load event, price, validate → already-booked pre-check (`people.<i>.personId: 'error_already_booked'`) → total > 0 online and `!onlinePayment` → `409 error_no_online_payment` → generate ticket code → `withBookingSlot` + one transaction: lock event, guest-per-IP count (`429 error_too_many_bookings`), fit check or fair-line rule, batch inserts, `placeMoves`. Outside the booking window → `409 error_booking_closed`. `uniqueFieldErrors` maps `booking_people_one_per_event` to `{ people: 'error_already_booked' }` as the backstop; a `ticket_code` collision retries the transaction once with a new code.
- [ ] **Step 1: Failing tests:** member books 3 free → `confirmed`, counters +3 on event, session, each ticket type; paid → `pending`, `hold_until` = now + 10 min; full → `waitlisted`, counters unchanged; same household person twice → `people.0.personId: 'error_already_booked'`, and with the pre-check bypassed the backstop gives `people: 'error_already_booked'`; with `one_booking_per_person` off → allowed; 20 concurrent single bookings for 5 places (`Promise.all`) → exactly 5 holding, 15 waitlisted, counters = 5; session with one waitlisted 2-place booking and 1 free place, newcomer needing 1 → newcomer is waitlisted and then offered (the 2-place one does not fit), the 2-place one keeps position 1; guest on a `members` event → 404 `error_members_only`; guest without consent → `guest.consent: 'error_required'`; 4th guest booking from one IP for the event → 429 `error_too_many_bookings`; 11th attempt in a minute from one IP → 429, allowed again after the minute; paid event at a branch with no Midtrans account, or an SGD event → 409 `error_no_online_payment`, counters unchanged; Booker cancels while pending → `cancelled`, counters −n; Booker cancels confirmed paid → 403; admin cancels a paid booking with reason → `cancelled`, `refund_due` true, audit has the reason; `withBookingSlot` with every slot busy for 5 s → 503 `error_busy`; staff list counts and the `refundDue` filter; `removeEvent` and `unpublishEvent` with a live booking → 409 `error_event_has_bookings`; an usher-only actor on `GET /events/:id/bookings` and admin cancel → 403/404 (plan B sweep).
- [ ] **Step 2:** run → FAIL.
- [ ] **Step 3:** implement; read the event's counters without a lock first for the fail-fast path; inside the transaction lock the event row, then read session/ticket/add-on counters `for update` in id order (deadlock-free), check, insert booking + people + add-ons + answers in batch inserts, call `placeMoves`.
- [ ] **Step 4:** run → PASS.
- [ ] **Step 5: Commit** `feat(api): bookings without overbooking`.

### Task 4: Waitlist offers, holds expiry and position estimate

**Files:** Create `waitlist/offer.ts`, `offer.test.ts`, `waitlist/estimate.ts`, `estimate.test.ts`, `waitlist/job.ts`, `waitlist.int.test.ts`; modify `jobs.ts`, `booking/place-moves.ts` (real `offerFreed`), `booking/routes.ts`, plan C's capacity and quota updates.

**Interfaces:**

- Produces: `pickOffers(free: Counters, limits, waiting: { id; needs; createdAt }[]): string[]` (oldest first; skip any that does not fit whole; continue with later ones; recompute free after each pick); `offerFreed(tx, eventId, now): Promise<number>` — under the caller's event lock, and only while `now < booking_closes_at`: loads waiting bookings (one query, oldest first, at most 200), picks, moves each to `pending` with a new hold (or `confirmed` when the total is 0 and the Booker is a member), and enqueues the offer email (Task 5 `sendBookingEmail`) in the same transaction.
- Produces: `waitlistEstimate(position: { placesAhead: number; ownPlaces: number }, holds: { holdUntil: Date; places: number }[], free: number): Date | null`; `GET /bookings/:id/waitlist` → `{ position: number; placesAhead: number; estimate: string | null }`.
- Produces: `runHoldsAndOffers(now: Date): Promise<{ expired: number; offered: number; closed: number }>` — one query finds events with `pending` past `hold_until` or `waitlisted` past `booking_closes_at`; per event, one transaction: lock, re-read those bookings `for update`, expire them in batches of 500 through `placeMoves.release` (which offers), and expire every `waitlisted` booking once booking has closed. `offerForEvent(eventId: string, now: Date)` — lock and `offerFreed`; plan C's capacity and quota updates call it after their commit. An expired booking with paid amounts > 0 (a partial counter payment) gets `refund_due = true`.
- `jobs.ts`: minute timer with an in-process guard (a tick is skipped while the previous run is still going); nightly `checkCounters()` — per event, under its lock, recompute every counter from live bookings, `console.error` any drift and fix it.
- [ ] **Step 1: Failing tests:** pickOffers: free 2, waiting [3,2,1] → offers the 2; free 3 → offers the 3. Estimate: ahead needs 2, own 1, holds at 10:05 (1 place) and 10:08 (2 places), free 0 → 10:08; holds cover only 2 → null. Integration: expired pending frees places and the oldest fitting waitlisted becomes pending with a fresh hold and an outbox mail, in the same run; a Booker cancel frees 2 places and the waitlisted booking is offered in that same request; an offer not paid in 10 minutes expires and the next is offered; running the job twice changes nothing more; admin raises session capacity → `offerForEvent` offers; at `booking_closes_at` waitlisted bookings become `expired` and nothing is offered; `checkCounters` fixes a hand-broken counter; an expired booking with a partial counter payment → `refund_due`.
- [ ] **Step 2:** run → FAIL.
- [ ] **Step 3:** implement.
- [ ] **Step 4:** run → PASS.
- [ ] **Step 5: Commit** `feat(api): waitlist offers and hold expiry`.

### Task 5: Confirmation email, guest access and confirm

**Files:** Create `booking/guest-link.ts`, `guest-link.int.test.ts`; extend `booking/service.ts`, `routes.ts`.

**Interfaces:**

- Produces: `sendBookingEmail(tx, booking, kind: 'confirmed' | 'confirm_link' | 'offer')` (plain text via `enqueueMail`: event, session, people with tickets and add-ons, total, ticket code; link `https://<host>/bookings/<id>` for members, `https://<host>/bookings/<id>#t=<token>` for guests with a freshly minted token whose hash replaces `access_token_hash` and moves its prior value to `previous_access_token_hash` in the same transaction). Counter bookings with no email send nothing.
- Produces: `confirmBooking(tx, bookingId): Promise<'confirmed' | 'already' | 'gone'>` (exported for plan E) — `lockEventAndBooking`; `pending` → `placeMoves.confirm` + `sendBookingEmail('confirmed')` → `'confirmed'`; `confirmed` → `'already'`; `expired`/`cancelled`/`waitlisted` → `'gone'` (callers decide; plan E handles money).
- Produces (guest, token in `X-Booking-Token`): `GET /public/bookings/:id` (`BookingView`), `POST /public/bookings/:id/confirm` (free guest `pending` booking: `'confirmed'` or `'already'` → 200 with the view, `'gone'` → `409 error_booking_expired`), `GET /public/bookings/:id/waitlist`, `POST /public/bookings/:id/cancel`. A wrong or missing token → 404. Confirm is a POST the guest's button sends, never a GET, so mail link scanners cannot confirm.
- [ ] **Step 1: Failing tests:** free guest booking → `pending`, outbox has a confirm-link mail whose link has `#t=`; confirm with the right token inside 10 minutes → `confirmed` and a confirmed mail; confirm twice → 200 both times, one confirmed mail; wrong token → 404; an offer mail rotates the token: the previous token still works and a token two rotations old returns 404; after expiry → 409; **race:** `confirmBooking` and `runHoldsAndOffers(after the hold)` together in `Promise.all`, 20 rounds → each round ends confirmed with counters including it, or expired with counters excluding it; member free booking → confirmed mail at once; mail body contains the ticket code and never the token hash.
- [ ] **Step 2:** run → FAIL.
- [ ] **Step 3:** implement.
- [ ] **Step 4:** run → PASS.
- [ ] **Step 5: Commit** `feat(api): booking emails and guest access`.

### Task 6: Load test

**Files:** Create `apps/api/scripts/load-test-bookings.ts`; add `"load:bookings"` to `apps/api/package.json`.

**Interfaces:**

- Consumes: the API started against `churchapp_test` with `TRUST_PROXY=true` (the script refuses other databases, like the tests).
- Produces: a script that seeds one published event with one session of 500 places, one free and one paid ticket type, and a stub payment account; fires 2,000 bookings from 200 concurrent clients at a public event, 80% members (one person each, distinct households) and 20% guests (distinct email, street and IP addresses), 30% paid; meanwhile calls `runHoldsAndOffers` with a clock 11 minutes ahead every 5 seconds. Asserts: counters equal live sums and holding bookings ≤ 500 at every 1-second sample; no 5xx except `503 error_busy`, and those under 1%; p95 < 1000 ms; every waitlisted booking's position equals its rank by `(created_at, id)` among the session's waitlisted bookings. Prints the timings and the time held under the lock.
- [ ] **Step 1:** write the script with the assertions above; run `bun run load:bookings` → it reports pass or the failing number.
- [ ] **Step 2:** if p95 ≥ 1000 ms, profile the lock section and fix inside this plan's code; do not add a waiting room.
- [ ] **Step 3: Commit** `test(api): booking load test`.
