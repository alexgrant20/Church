# Phase 3 E: Payments (Counter and Midtrans) and Event Check-in Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Bookers pay online through Midtrans within their hold; ushers and admins book and take cash or QRIS at the church counter; admins adjust prices and see refunds due; ushers check booked people in at the event.

**Architecture:** `modules/payment/` holds a `PaymentProvider` interface with one Midtrans (Snap) implementation and a counter recorder. One `applyPaid` function is the only code that turns money into a confirmed booking or a refund due, always under plan D's lock order (event → booking → payment) and through plan D's `confirmBooking`/`placeMoves`. The Midtrans notification handler verifies the signature, asks Midtrans for the status before taking any lock, and is idempotent. Event check-in extends the door module.

**Tech Stack:** as phase 2; Midtrans Snap and the status API over `fetch`.

**Spec:** `docs/specs/2026-12-10-phase-3-design.md` (Decisions 12–14, 20, 21; Calls: Events — Statuses (late payment), Counter, Event check-in; Payments; Data row `payments`). Depends on plans A (payment accounts, money), B (`requireUsher`, door module) and D (bookings, `placeMoves`, `confirmBooking`, `lockEventAndBooking`).

## Global Constraints

- Amount due = `total + adjustment − sum(paid payments)`. A booking becomes `confirmed` when amount due reaches 0. When paid amounts exceed `total + adjustment`, the booking gets `refund_due = true`.
- Only a verified Midtrans status or a staff action marks a payment `paid`. The browser's return URL never changes state.
- Online payment only when `event.currency = 'IDR'` (Midtrans charges IDR only) — else `409 error_no_online_payment`.
- Midtrans: `order_id` = payment id; `gross_amount` = amount still due (whole rupiah); `expiry.duration` = **whole minutes left on the hold, rounded down**; fewer than 2 minutes left → `409 error_hold_ending` (the booking expires and the waitlist moves on); `callbacks.finish` = `https://<host>/bookings/<bookingId>?return=1` (no token in it); account from `resolvePaymentAccount(event.branchId)`. The Snap response's `token` and `redirect_url` are stored; `provider_ref` is filled from the notification's `transaction_id`.
- Status check: `GET https://api(.sandbox).midtrans.com/v2/{order_id}/status` with the account's server key, called **before** any lock. Its `order_id` and `gross_amount` must match the payment row; else the notification is logged and ignored (200).
- Signature: `sha512(order_id + status_code + gross_amount + serverKey)` over the **strings exactly as received** (`gross_amount` is `"10000.00"`), compared with `timingSafeEqual`.
- Status mapping: `settlement`, or `capture` with `fraud_status = 'accept'` → paid; `expire`, `cancel`, `deny` → failed; anything else → no change. Repeats change nothing.
- `applyPaid(tx, paymentId)`, under `lockEventAndBooking` then the payment row: mark paid, then by booking status — `pending`: confirm when due reaches 0 (plan D `confirmBooking`); `expired`: `placeMoves.take` if it fits (a unique-index conflict counts as not fitting), then confirm; else `refund_due`, audit `booking.refund_due`; `cancelled`: `refund_due`; `confirmed`: `refund_due` (paid twice). It never throws for a business state, so Midtrans never retries forever.
- At most one open Midtrans payment per booking: partial unique index `(booking_id) where provider = 'midtrans' and status = 'pending' and deleted_at is null`. An adjustment marks the open one `failed` (superseded); if Midtrans still settles it, `applyPaid` handles the money.
- Counter: usher or branch admin of the event's branch; methods `cash`, `qris` (admins also `transfer`); the amount must equal the amount due (`amount: 'error_not_amount_due'`); counter bookings are created `confirmed` in the same transaction as their payment (or with none when free), with no hold; `channel = 'counter'`, `created_by_person_id` = actor.
- Ushers may not adjust, cancel paid bookings, record payments on existing bookings, or edit events. Adjustments: branch admin, `{ amount (may be negative), reason (required, ≤ 300) }`, audited.
- The church absorbs the gateway fee; the recorded amount is the amount the Booker paid.
- Every task extends plan B's usher sweep with the staff-only routes it adds.

## Review Focus

- **A forged notification with a valid-looking body but wrong signature** → 403, nothing changes. Test in Task 2.
- **Settlement arrives while the minute job expires the same booking** → either confirmed with places counted, or expired with `refund_due`; never confirmed without places. Test in Task 2.
- **Settlement for a booking the Booker cancelled, or whose places went to someone else, or whose person rebooked** → stays as is, payment `paid`, `refund_due` true, notification answered 200. Test in Task 3.
- **Booker presses Pay in two tabs at once** → one payment row, one Snap transaction, both tabs get the same `redirectUrl`. Test in Task 1.
- **Usher records Rp 1.900.000 cash for a Rp 2.000.000 counter booking** → `amount: 'error_not_amount_due'`, nothing created. Test in Task 4.

---

## File Structure

```
apps/api/drizzle/<generated>.sql
apps/api/src/db/schema/payment.ts                 payments, enums
apps/api/src/modules/payment/
  provider.ts                                     PaymentProvider interface
  midtrans/client.ts, client.test.ts              midtransProvider(), verifySignature()
  midtrans/notify.ts, notify.int.test.ts          handleNotification()
  apply-paid.ts, apply-paid.int.test.ts           applyPaid()
  pay-service.ts, pay.int.test.ts                 startOnlinePayment()
  counter-service.ts, counter.int.test.ts         counterBooking(), recordPayment(), myTakings()
  adjust-service.ts, adjust.int.test.ts           adjustBooking()
  routes.ts
apps/api/src/modules/attendance/door/event-service.ts, event-routes.ts, event-door.int.test.ts
packages/shared/src/payment.ts                     counterBookingInput, recordPaymentInput, adjustInput, PaymentView
```

---

### Task 1: Payments table and online payment start

**Files:** Create `db/schema/payment.ts`, `payment/provider.ts`, `payment/midtrans/client.ts`, `client.test.ts`, `payment/pay-service.ts`, `pay.int.test.ts`, `payment/routes.ts`; modify `app.ts`; generate migration.

**Interfaces:**

- Produces: `payments` as the spec's Data row plus `snap_token`, `redirect_url`, timestamps and `deleted_at`, and the one-open-Midtrans-payment index above; `interface PaymentProvider { start(args: { paymentId; amount; expiresInMinutes; finishUrl; customer: { name; email } }): Promise<{ token: string; redirectUrl: string }>; status(orderId: string): Promise<{ state: 'paid' | 'failed' | 'pending'; orderId: string; grossAmount: string; transactionId: string | null }> }`; `midtransProvider(account): PaymentProvider` (Snap `https://app(.sandbox).midtrans.com/snap/v1/transactions`; Basic auth with the server key); `verifySignature(body: { order_id: string; status_code: string; gross_amount: string; signature_key: string }, serverKey): boolean`; `providerFor(account)` — returns the fake provider when `PAYMENT_PROVIDER=fake` and `NODE_ENV` is not `production` (used by plan F's e2e support).
- Produces: `startOnlinePayment(bookingId, who: { actor: Actor } | { token: string }): Promise<{ redirectUrl }>` — booking must be `pending` with ≥ 2 minutes left; returns the open Midtrans payment's `redirectUrl` when one exists for the same amount; else inserts the payment row (the unique index makes a concurrent second insert fail → re-read and return the first), commits, then calls Snap outside the transaction and stores `token`/`redirect_url`. Routes `POST /bookings/:id/pay` (Booker) and `POST /public/bookings/:id/pay` (guest, `X-Booking-Token`).
- [ ] **Step 1: Failing tests:** client (with `fetch` stubbed): body has `transaction_details.order_id`, `gross_amount` 1900000, `expiry.unit 'minute'`, `expiry.duration` 6 when 6m50s are left, `callbacks.finish` without any token; signature true for body strings `order_id "abc"`, `status_code "200"`, `gross_amount "10000.00"` and a known key (expected hash computed in the test with `createHash('sha512')` over the concatenation), false when one char changes or when `gross_amount` is `"10000"`. Integration (provider stubbed): pending booking → payment `pending` with `redirect_url`; second call → same row; two calls in `Promise.all` → one row, one Snap call, same URL; 1m30s left → 409 `error_hold_ending`; past the hold → 409 `error_booking_expired`; SGD event → 409 `error_no_online_payment`; guest with the right token → ok, wrong token → 404.
- [ ] **Step 2:** run → FAIL.
- [ ] **Step 3:** implement.
- [ ] **Step 4:** `bun run db:generate && bun run db:migrate && bun run test` → PASS.
- [ ] **Step 5: Commit** `feat(api): online payment through Midtrans Snap`.

### Task 2: Midtrans notifications and applying payments

**Files:** Create `payment/midtrans/notify.ts`, `notify.int.test.ts`, `payment/apply-paid.ts`, `apply-paid.int.test.ts`; extend `payment/routes.ts`.

**Interfaces:**

- Consumes: `lockEventAndBooking`, `confirmBooking`, `placeMoves` (plan D), `resolvePaymentAccount` (plan A).
- Produces: `handleNotification(body: unknown): Promise<void>` — parse; load the payment and its account; verify the signature (403 on failure); `status(order_id)` (no lock held); check `order_id`/`gross_amount` match; then one transaction: `lockEventAndBooking`, lock the payment row, set `provider_ref`, and either `applyPaid` (paid), mark `failed` (failed), or nothing. `POST /payments/midtrans/notify` (no login; 200 on handled or repeated, 403 on a bad signature, 404 on an unknown order).
- Produces: `applyPaid(tx, paymentId): Promise<'confirmed' | 'partly_paid' | 'refund_due' | 'already'>` as in Global Constraints; audit `payment.paid` and, when it applies, `booking.refund_due`.
- [ ] **Step 1: Failing tests:** valid `settlement` with status API `settlement` → payment `paid`, booking `confirmed`, confirmed mail queued, audit `payment.paid`; same notification again → no new audit row; bad signature → 403, nothing changes; body `settlement` but status API `pending` → nothing changes; status API `gross_amount` different from the payment → nothing changes; `expire` → payment `failed`, booking untouched (its hold decides); `capture` with `fraud_status 'challenge'` → nothing changes; **race:** notification handling and `runHoldsAndOffers(after the hold)` in `Promise.all`, 20 rounds → each ends confirmed with counters including it, or expired-then-retaken, or expired with `refund_due`; counters always equal live sums.
- [ ] **Step 2:** run → FAIL.
- [ ] **Step 3:** implement.
- [ ] **Step 4:** run → PASS.
- [ ] **Step 5: Commit** `feat(api): verified Midtrans notifications`.

### Task 3: Late payments, refunds due and adjustments

**Files:** Create `payment/adjust-service.ts`, `adjust.int.test.ts`; tests in `apply-paid.int.test.ts`.

**Interfaces:**

- Produces: `adjustBooking(actor, bookingId, { amount, reason })` (branch admin only; under `lockEventAndBooking`; marks an open Midtrans payment `failed`; amount due recomputed; a `pending` booking whose due reaches 0 is confirmed through `confirmBooking`; audit `booking.adjusted` with `adjustment` and `adjustmentReason`); `POST /bookings/:id/adjust`; `markRefunded(actor, bookingId, note)` (branch admin; `refund_due` false, audit `booking.refunded`); `POST /bookings/:id/refunded`.
- [ ] **Step 1: Failing tests:** expired booking, places still free → settlement retakes and confirms, counters +n; places taken → stays expired, `refund_due` true; Booker cancelled while Snap was open → settlement leaves it cancelled, `refund_due` true, 200; expired booking whose person has since a confirmed booking elsewhere in the event → retake hits the unique index → `refund_due` true, no 500; a superseded (adjusted) payment settles → paid, booking over-paid → `refund_due`; usher calls adjust → 403; admin adjusts −100000 with reason → amount due drops, open Midtrans payment `failed`, audit diff has `adjustment` and `adjustmentReason`; adjusting a pending booking to due 0 → confirmed; mark refunded → flag cleared, audited.
- [ ] **Step 2:** run → FAIL.
- [ ] **Step 3:** implement.
- [ ] **Step 4:** run → PASS.
- [ ] **Step 5: Commit** `feat(api): late payments, refunds due and adjustments`.

### Task 4: Counter bookings and takings

**Files:** Create `payment/counter-service.ts`, `counter.int.test.ts`; extend routes.

**Interfaces:**

- Consumes: plan D internals (`priceBooking`, `checkPeople(..., 'counter')`, `placeMoves.take(..., 'confirmed')`, `withBookingSlot`), `requireUsher`, `assertCheckInBranch`, the check-in register search (plan B).
- Produces: `counterBooking(actor, eventId, input: BookingInput & { payment?: { method: 'cash' | 'qris' | 'transfer'; amount: number; note? } }): Promise<{ bookingId; ticketCode }>` — validates and prices like an online booking (members-only events allowed; guests need no email or consent at the counter); when total > 0, `payment.amount` must equal the total (`amount: 'error_not_amount_due'`); `transfer` only for branch admins; full → `409 error_full` (no waitlist at the counter); creates `confirmed`, payment `paid` with `recorded_by_person_id`, in one transaction; sends the confirmed mail when an email is known. `recordPayment(actor, bookingId, { method, amount, note })` for an existing `pending` booking (branch admin only; amount ≤ amount due; `applyPaid`). `myTakings(actor, date)` → `{ branchId, branchName, currency, cash, qris, transfer, count }[]` — one row per branch and currency for payments the actor recorded that local date (branch time zone). Routes `POST /events/:id/counter-bookings`, `POST /bookings/:id/payments`, `GET /me/takings?date=`.
- [ ] **Step 1: Failing tests:** usher books a family on a `members` event with cash 1.900.000 for a 1.900.000 total → confirmed, payment paid, counters +n, audit `booking.created` (channel counter) and `payment.recorded`; amount 1.800.000 or 2.000.000 → `error_not_amount_due`, nothing created; guest without email → ok, no mail; usher with `transfer` → 403; usher of another branch → 404; usher calls `recordPayment` → 403; full → 409 `error_full`; takings after two cash and one QRIS → sums per method in one row; an usher-only actor on every route of this plan other than counter booking and takings → 403/404.
- [ ] **Step 2:** run → FAIL.
- [ ] **Step 3:** implement.
- [ ] **Step 4:** run → PASS.
- [ ] **Step 5: Commit** `feat(api): counter bookings and usher takings`.

### Task 5: Event check-in at the door

**Files:** Create `attendance/door/event-service.ts`, `event-routes.ts`, `event-door.int.test.ts`.

**Interfaces:**

- Produces: `GET /door/event-sessions` (sessions of the actor's check-in branches whose `starts_at − checkIn.opensMinutes ≤ now < ends_at`); `GET /door/tickets/:code?sessionId=` → `{ bookingId, eventTitle, sessionName, status, people: { bookingPersonId, name, ticketTypeName, checkedIn }[] }` for a ticket of that session; a ticket of another session or event in scope → `409 error_wrong_event` with `{ eventTitle, sessionName }`; unknown or out of scope → 404; `GET /door/event-sessions/:id/people?q=` (name search over its confirmed bookings, `%q%`); `POST /door/event-check-ins` `{ bookingPersonIds }` sets `checked_in_at`/`checked_in_by_person_id`, audit `booking.checked_in`; `DELETE` undoes.
- [ ] **Step 1: Failing tests:** confirmed ticket → people listed, check-in sets time; pending or cancelled ticket → listed with status, check-in → 409 `error_not_confirmed`; ticket of another event of the same branch → 409 `error_wrong_event` with its title; usher of another branch → 404; double check-in → unchanged, no second audit row.
- [ ] **Step 2:** run → FAIL.
- [ ] **Step 3:** implement.
- [ ] **Step 4:** `bun run test` → PASS.
- [ ] **Step 5: Commit** `feat(api): event check-in at the door`.
