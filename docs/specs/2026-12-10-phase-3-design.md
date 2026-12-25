# Phase 3 Design: Check-in, Events and Bookings, Settings, and NIK Encryption

Status: approved by the user, 2026-12-10, after a builder review and
a grilling round against the project documents. Builds on
`2026-12-09-phase-2-design.md`; everything there still holds unless this
document changes it. Terms follow `GLOSSARY.md` (Booking, Booker, Event
Session, Walk-in, Booking Guest, Usher, Check-in, Pre-check-in are added
there). Background research on how GRII congregations run events is in
`docs/research/2026-12-10-grii-branch-events.md`.

## Why

Branches want to know **how many people came to each service**, counted per
person so the same data can later show who has stopped coming. Some services
also need a **head count in advance** (to order food), which is a different
number from who actually came.

Branches also run events: retreats with lodging, seminars, Christmas concerts,
children's holiday programmes, trips. Sign-up is scattered across Google
Forms, ChMeetings, WhatsApp, phone calls and paper; payment is by transfer,
QRIS or cash, checked by hand. Phase 3 brings bookings, quotas, waitlists and
online payment (Midtrans first) into the app, and lets ushers book and take
payment at the church counter.

Identity numbers (NIK, passport) are stored as plain text since phase 1.
Phase 3 encrypts them at rest.

Several settings differ per branch. Phase 3 adds one settings table with a
church-wide value and a per-branch override.

## Goals

1. A member checks in themselves and their household from Home in one tap,
   at their own branch or at any other branch they are visiting.
2. An **Usher** at the door checks in people who do not use the app, fast,
   by name or Member ID, a whole family at once, and counts **Walk-ins**.
3. For services that need it, members **pre-check-in** beforehand; staff see
   the expected count next to the actual count.
4. Staff see the head count per service, split by Home Branch.
5. A branch admin creates an **Event** with Event Sessions, ticket types,
   add-ons, questions, quotas and a waitlist; members and guests **book**
   online and pay through Midtrans.
6. Ushers and admins book people at the church counter and record cash or
   QRIS payment on the spot.
7. Bookers get a confirmation email with a ticket code and a link to a QR
   ticket; ushers check them in at the event.
8. Branch settings are editable church-wide and per branch, with defaults in
   code.
9. No NIK or passport number is readable in a database dump or backup.

## Non-goals

- The **"stopped coming"** list (user, 2026-12-10: later). Check-ins are
  stored per person so it can be built from the same data.
- Ministry rosters (who ushers which week). Any usher may work any service.
- "Book now, pay at church later". Paying at church means booking at church.
- Seat maps, assigned seats, student or ID-document checks.
- Refunds through the gateway. A refund is done outside the app and noted.
- Payment providers other than Midtrans (Xendit, Stripe later, behind the same
  interface).
- One booking covering a series of classes.
- Group check-in for `group_admin` (with Groups, later).
- Baptism, sidi and marriage as their own feature (open in PRODUCT.md; a
  branch may still use an ordinary event for sign-ups).
- A treasurer role (with Finance, later).
- Retention or anonymising of Booking Guest data.
- WhatsApp messages; key rotation tooling for the NIK key.

## Anti-goals

- An usher able to see or change anything beyond the door screen and counter
  bookings.
- Another branch's staff seeing a person's phone, email, address, NIK,
  history or photo, or editing them.
- A full NIK or passport number sent to a browser after it is saved.
- A payment marked paid because the browser said so. Only staff or a
  verified gateway notification marks a payment paid.
- More people booked than a quota allows, even under concurrent bookings.
- A gateway secret key stored in plain text or shown back on any screen.

## Decisions made by the user

1. Check-in records **each person**.
2. **No QR scan for check-in.** Home's next-service card has **Check in**
   (whole household preselected, one tap, toast). "At another church?" opens
   `/check-in`: pick the church, then its open service. Check-ins are trusted;
   nothing proves the person is in the building.
3. **Cross-branch visibility for check-in and attendance only** (the branch
   isolation rule is narrowed): staff and ushers at any branch can find any
   member and see name, Member ID, Home Branch, household and age, and see
   visitors by name on attendance. Phone, email, address, NIK, history,
   photos and every edit stay with the person's own branch.
4. **Pre-check-in** is switched on per service by the branch admin. It is a
   food estimate only and never counts as attendance.
5. **Door screen:** Enter checks in the top result, **Family** checks in the
   whole household, a live count next to last week's count at the same
   minute, Walk-ins with +1 and −1, phone-sized layout.
6. A new **`usher`** staff role, given by a branch admin; no weekly roster.
7. The check-in window (default 1 hour before start) is a setting.
8. A **settings table** with church-wide values and per-branch overrides.
9. **Events** have Event Sessions, ticket types (free or paid, early bird, age
   range, quota), **add-ons**, questions, an overall quota and a **waitlist**.
   One booking covers several people. Per-event limits decide how many
   tickets one booking holds and whether a person may book more than once.
10. **Booking Guests** (non-members booking online) give name, email and
    phone; address only when the event asks for it. Email is **not verified
    with a code**; a free guest booking is confirmed only when the guest
    clicks the link in its email. At most 3 guest bookings per IP per event.
    A consent checkbox; no retention job.
11. **Holds last 10 minutes** (a setting): unpaid bookings, waitlist offers
    and the guest email link.
12. **Online payment is Midtrans only.** To pay at church, a person books at
    the counter: an usher or admin books them and records cash or QRIS at
    once. A branch without Midtrans offers only free events online.
13. **Ushers** may book people at the counter for their branch's events and
    record those payments, and see their own takings for the day. They may
    not adjust prices, cancel paid bookings or edit events.
14. **Branch admins** record payments and adjustments; no treasurer role.
15. **Cancel:** the Booker only before paying; a branch admin any booking,
    with a reason. Refunds happen outside the app.
16. **Waitlist offers are automatic**, by email and a banner on the waitlist
    page. An offer not taken in 10 minutes leaves the waitlist (expired) and
    the next booking is offered. The waitlist page shows position and a
    "possibly by …" estimate.
17. **Members-only events** take anyone in a signed-in member's household
    (with or without a Member ID); Booking Guests only through the counter.
18. **No minimum age** to book or pay. Ticket age ranges apply to each person
    booked.
19. **Joint services:** the host owns one head count; the attendance page
    splits it by Home Branch.
20. **Midtrans:** one church-wide account by default; a branch may override
    it with its own.
21. The church **absorbs the gateway fee**.
22. **Currency per branch** (IDR default); DESIGN.md changes to match.
23. **Heavy traffic:** prepare for a popular event opening to many people at
    once.
24. NIK encryption: application-level encryption plus a keyed hash.

## Approaches (chosen by the user)

1. **Settings storage.**
   - **A (chosen):** key-value table `settings (key, branch_id null, value
jsonb)`. Keys, zod schemas and defaults live in `packages/shared`.
     Lookup: branch row, then church-wide row, then code default.
   - B: one typed column per setting. Every new setting is a migration.
     Rejected.
2. **Payment gateway.**
   - **A (chosen):** a small `PaymentProvider` interface; Midtrans first.
   - B: Xendit first (Indonesia plus Singapore, Malaysia, Hong Kong).
     Deferred: the church likely already uses Midtrans.
   - C: Stripe. Indonesia is only a private preview. Later, for Australia,
     Europe and Japan.
3. **NIK at rest.**
   - **A (chosen):** the API encrypts with AES-256-GCM (key from env) and
     stores an HMAC-SHA256 of the normalized number (second key) for the
     unique index and matching, plus the masked form for display.
   - B: `pgcrypto` in SQL. The key travels in queries and can reach logs.
     Rejected.
   - C: disk encryption only. Dumps and backups stay readable. Rejected.

## Calls I made (check these)

### Settings

- Keys and defaults: `checkIn.opensMinutes` 60 (0 to 240),
  `events.holdMinutes` 10 (5 to 60), `payments.currency` `IDR` (ISO 4217),
  `payments.counterInstructions` empty (Markdown, up to 2000 characters:
  where and when to book and pay at church, shown on paid events when the
  branch has no Midtrans account).
- A superadmin edits church-wide values; a branch admin edits their own
  branch's overrides and can reset one to the church-wide value (soft delete
  of the override row). Every change is audited.
- **Midtrans accounts are not settings.** `payment_accounts` holds at most
  one church-wide account (`branch_id` null) and one per branch, entered by a
  superadmin; the server key is encrypted (`SECRETS_ENCRYPTION_KEY`). The
  screen shows only whether a key is set and its last 4 characters. A
  branch's events use its own account, else the church-wide one, else no
  online payment. Each payment records the account that took it.

### Check-in

- **Window:** from `checkIn.opensMinutes` before `starts_at` until `ends_at`,
  for Home, `/check-in` and the door screen alike. After the window, a branch
  admin can still add or remove check-ins on the service's attendance page.
- **Home:** the next-service card of the member's Home Branch shows **Check
  in** while the window is open. One tap checks in the whole household,
  preselected; anyone can be unticked first. A toast confirms. People
  already checked in are shown as such.
- **`/check-in`** (from "At another church?" on the same card): step 1 picks
  the church (search, last pick first); step 2 lists that church's services
  open now (the host's and the joint services it takes part in), with the
  same preselected household and toast. When none is open it says so.
- **Who a member can check in:** themselves and everyone in their household,
  any age. One check-in per person per service (unique).
- **Door screen** (`/door`, phone-sized): pick an open service; a search box
  that stays focused; results from the whole register (decision 3), own
  branch first, by name (3 letters or more) or exact Member ID, 20 at a time.
  Each row: name, age, Home Branch, **Check in**, **Family (n)**. Enter
  checks in the top result and clears the search. Header: live count and
  last week's count at the same minute (same template, previous date; blank
  when there is none). **Walk-ins** −1 / +1. A mistaken check-in can be
  undone within the window (soft delete). No photos, NIK, phone, email or
  address.
- **Joint services:** ushers of the host and taking-part branches can run its
  door screen.
- **Pre-check-in:** a service flag set by the branch admin, plus an optional
  close time (default: the service start). Members tick who in their
  household is coming and can change it until the close time. Staff see
  "Expected" (pre-check-ins plus an expected walk-in number the admin may
  type) next to "Came" (check-ins plus Walk-ins).
- **Head count** = check-ins + Walk-ins, on the staff services grid and on a
  per-service attendance page: the total, a split by Home Branch, and the
  names (keyset), visitors from other branches included (decision 3).
- **Audit:** every check-in, undo, Walk-in change and pre-check-in change
  writes an audit row (CLAUDE.md rule).

### Usher role

- `staff_role` gains `usher`, branch-scoped. A person may be usher at several
  branches. A **branch admin** may give and remove `usher` in their own
  branch (a new right; other roles stay superadmin-only).
- Ushers log in like other staff. A login whose only staff role is `usher`
  lands on the door screen.
- **Ushers must not pass the staff gate.** Today `requireStaff`
  (`http/actor-plugin.ts`) admits any role, and some services test
  `actor.roles.length`. Phase 3 makes `requireStaff` require a role other
  than `usher`, adds `requireUsher` for the door and counter endpoints, and
  replaces every `roles.length` test with an explicit role check. An
  integration test calls each staff route as an usher-only actor and expects
  403 or 404.
- Scope helpers: `getCheckInBranchIds(actor)` = write scope plus usher
  branches, for which services' door screens and which events' counters an
  actor may use. The **register search** for check-in is church-wide by
  decision 3, returning only the fields listed above.

### Events

- **Event:** branch-owned; title, Markdown description, location, cover image
  (same sanitizing pipeline as profile photos, cropped **16:9** in the
  browser, written as 1200 px and 400 px wide WebP, `attachments.owner_type`
  `event_cover`, served publicly only for published events), currency (the
  branch's `payments.currency` at creation), `audience` (`public` or
  `members`), overall quota (null = none), booking opens and closes
  (absolute times), status `draft` or `published`, `ask_address`. It may be
  shown on other branches, like announcements; only its branch edits it.
- **Per-event limits:** `max_people_per_booking` (default 10);
  `one_booking_per_person` (default on: a named register person may be on
  only one live booking of the event; off for e.g. concerts);
  `names_required` (default on; when off, extra tickets show as "Guest 2 of
  Andreas Wijaya", though a ticket type with an age range still asks that
  person's birth date).
- **Event Session:** name, `starts_at`, `ends_at`, location override,
  capacity (null = none). An event needs at least one. A booking is for one
  Event Session; a retreat is one Event Session over 3 days.
- **Ticket type:** name, price (integer, see Money), optional early-bird
  price and end time, optional min and max age (age on the Event Session's
  start date), optional quota, sort order. Each person's ticket type must fit
  their age.
- **Add-on:** name, price (may be 0), optional stock, optional choices (e.g.
  T-shirt sizes, then one is required). Picked per person; stock counts
  across the event.
- **Question:** label, kind (`text`, `choice`, `yes_no`), choices, required,
  `per_person` (allergies per person; "how did you hear" per booking).
- **Removing:** an event, an Event Session or a ticket type with live bookings
  (`pending`, `confirmed` or `waitlisted`) cannot be removed; staff cancel
  those bookings first.
- **Who books:**
  - A **member** (any age) picks people from their household and, on
    `public` events, may add Booking Guests by name.
  - A **Booking Guest** online (no login, `public` events only) gives name,
    email, phone, and address when `ask_address` is on, ticks consent, then
    adds people. Email is not verified with a code.
  - **At the counter**, an usher or branch admin books anyone: register
    people found by search, or Booking Guests by name, for any event of the
    branch, `members` events included.
- **Form:** steps, as `(member)/DESIGN.md` requires: who → tickets and
  add-ons → questions → review and pay.
- **Statuses:** `pending` (holds places until `hold_until`), `confirmed`,
  `waitlisted` (holds nothing), `cancelled`, `expired`.
  - Online, total 0, member: `confirmed`.
  - Online, total 0, Booking Guest: `pending` until the guest clicks the
    email link (`hold_until` = now + `events.holdMinutes`).
  - Online, total above 0: `pending`; the Booker goes straight to Midtrans.
    The Snap transaction's custom expiry is the time left on the hold.
  - Counter: created `confirmed` in the same transaction that records the
    payment (or with no payment when free); no hold.
  - An expired hold frees its places (job, every minute).
  - **Late payment** (settlement after the hold expired): under the event
    lock, confirmed if the places still fit; otherwise it stays `expired`,
    the payment stays `paid`, and the booking is flagged `refund_due`. The
    app never overbooks to honour a payment.
- **Capacity:** each person uses one place in the Event Session capacity,
  the event quota and their ticket type quota; add-on stock separately. The
  check runs in the booking transaction with the **event row** locked
  (`select ... for update`); every path that takes or frees places (book,
  expire, offer, cancel, late payment, quota change) takes the same lock.
- **One booking per person** is a DB constraint: `booking_people` carries
  `event_id` and `unique_person` (true while the booking is `pending`,
  `confirmed` or `waitlisted` and the event has `one_booking_per_person`;
  set in the same transaction as every status change), with a partial unique
  index on `(event_id, person_id) where unique_person and person_id is not
null`.
- **Waitlist:** a booking that does not fit any limit joins the waitlist in
  order of arrival. Places free up when a hold expires, a booking is
  cancelled, a guest does not click the link, or an admin raises a limit.
  The job then offers them to the oldest waitlisted booking that now fits
  (never split): it becomes `pending` with a new 10-minute hold, or
  `confirmed` if free and booked by a member. The Booker is emailed, and the
  waitlist page shows a banner. An offer not taken expires the booking, and
  the next one is offered.
- **Waitlist position and estimate:** the waitlist page shows how many
  waitlisted bookings of the same Event Session are ahead and how many places
  they need, and the earliest time enough places could free up: pending
  holds walked in `hold_until` order until the places needed are covered,
  shown as "possibly by 14:20, if unpaid places are released", or "no
  estimate yet" when the holds cannot cover it. The page refreshes every 30
  seconds.
- **Price** is computed and stored per line at booking time (ticket, early
  bird if before its end, add-ons). The booking stores the total. A branch
  admin **adjustment** (amount and reason) changes the amount due; audited.
- **Cancel:** the Booker while `pending` or `waitlisted`; a branch admin any
  booking with a reason (a paid one records the refund note there).
- **Confirmation email** (outbox, plain text as today): event, Event
  Session, people with tickets and add-ons, total paid, an 8-character
  **ticket code**, and a link to the booking page, which draws the QR code
  with `uqr` (already in `apps/web`). Members also reach it from My
  bookings; a Booking Guest's link carries a token, stored hashed. The same
  link confirms a free guest booking.
- **Event check-in** reuses the door screen: pick an Event Session, scan the
  ticket QR with the camera (`BarcodeDetector` where available, otherwise
  type the ticket code) or search by name, then tick who arrived.
- **Counter:** the event's staff page has **New booking** for ushers and
  admins, then **Record payment** (cash or QRIS, amount defaults to the
  total). Each usher sees "My takings today" per method, for hand-over.
- **Home and bottom bar:** the bar becomes **Home, Worship, Events, Me**
  (guests: Home, Worship, Events, Sign in). Home gains an "Upcoming events"
  block (3 items, See all). Events lists published events of the member's
  Home Branch (or the guest's chosen branch) and events shown on it, plus My
  bookings for members. `routes/(member)/DESIGN.md` and
  `lib/components/DESIGN.md` (BottomBar) change to match.
- **Timed work:** hold expiry and waitlist offers run in a new job every
  minute (the existing runner does non-mail work only daily), under the event
  lock, idempotent.

### Heavy traffic

Assumed peak, to be confirmed: one popular event opening to up to 20,000
people, about 100 booking attempts a second for the first minutes, on the
single VPS.

- **Counters, not counts:** `held_count` on events, Event Sessions, ticket
  types and add-ons, updated in the same transaction as each status change.
  A nightly job recomputes them and logs any drift.
- **Short lock:** validate and price **before** taking the event lock; under
  it only check counters, insert, update counters. Midtrans is called after
  commit. Target: lock held under 20 ms.
- **Fail fast when full:** a full event answers "join the waitlist" from the
  counters without the lock.
- **Limits:** per IP and per account, at most 10 booking attempts a minute;
  Booking Guests at most 3 bookings per IP per event (phase 1 IP throttle
  mechanism).
- **Pool:** database pool size from env; a request that cannot get a
  connection within 5 seconds answers "busy, try again".
- **Cheap reads:** public event pages send `Cache-Control: public,
max-age=30`.
- **Load test** before the phase is done: a Bun script fires 2,000 bookings
  at one event with 500 places from concurrent clients and checks no
  overbooking, every request answered, p95 under 1 second, waitlist
  positions continuous.
- A virtual waiting room is added only if the load test misses its target.

### Payments

- **Money:** integers in the smallest unit people pay with, per currency,
  from a table in `packages/shared`: IDR and JPY 0 decimals (whole rupiah,
  matching Midtrans `gross_amount`), SGD, MYR, AUD, EUR 2. Display and input
  use the same table. Amounts of different currencies are never summed.
- `payments` belong to a booking. **Counter:** an usher or branch admin
  records `cash` or `qris` (admins also `transfer`), amount and optional
  note; `paid` at once. A booking is `confirmed` when paid amounts reach the
  amount due. When an adjustment raises the price of a `confirmed` booking, a
  branch admin records the extra payment the same way; it stays `confirmed`.
- **Refunds:** the money is returned outside the app. **Mark refunded** takes
  the amount (at most what is refundable: everything paid on a `cancelled` or
  `expired` booking, otherwise what is above the price) and a note, stores a
  `payments` row with method `refund` and a negative amount, and clears
  `refund_due`. Paid amounts are therefore net of refunds. "My takings" leaves
  refunds out.
- **Midtrans (Snap):** the API creates a payment row (`pending`) and a Snap
  transaction with `order_id` = payment id, `gross_amount` = amount still
  due, and custom expiry = whole minutes left on the hold, rounded down
  (under 2 minutes left, payment is refused and the hold runs out), then
  returns the redirect URL. Online payment is offered only for IDR events.
  Every path that confirms a booking or applies a payment locks the event,
  then the booking, then the payment. Money that arrives for a booking that
  is cancelled, already paid, or whose places are gone sets `refund_due`. Midtrans calls `POST /api/payments/midtrans/notify`. The handler
  checks `signature_key` (SHA-512 of order id, status code, gross amount and
  server key), **asks Midtrans for the transaction status** before acting,
  and is idempotent. `settlement`, and `capture` with fraud status `accept`,
  mark the payment `paid`; `expire`, `cancel` and `deny` mark it `failed`.
- The church absorbs the gateway fee: the Booker pays the total, the app
  records the total as paid.
- Sandbox vs production is a field on `payment_accounts`.

### NIK encryption

- Env: `IDENTITY_ENCRYPTION_KEY`, `IDENTITY_HASH_KEY` and
  `SECRETS_ENCRYPTION_KEY` (32 random bytes each, base64), validated in
  `config.ts` at startup.
- `people` loses `identity_number` and gains `identity_cipher` bytea
  (version byte, 12-byte IV, ciphertext, tag), `identity_hash` bytea (HMAC of
  `type:number` after the existing normalization) and `identity_masked`
  varchar(20) (from `maskIdentity`, which now keeps only the last 4
  characters: NIK digits 7–12 are the birth date). The unique index moves to
  `(identity_type, identity_hash)` where live; the pair check covers them.
- The household Registration `payload` stores each person's identity as
  `{ type, cipher, hash, masked }`. Match flags compare hashes.
- **The full number never leaves the API after it is saved.** Responses carry
  `identityMasked`. Staff edit forms treat the number as write-only: blank
  keeps it, a new value replaces it. Members still cannot change it once set
  (phase 1 rule). Phase 3 decrypts nowhere except a round-trip test.
- Audit stays `{ identityNumber: { changed: true } }` (the phase 1 code's
  redaction key).
- Not deployed, so no data migration; seed and fixtures write encrypted
  values.

## Data

Phase 0 to 2 conventions apply (uuid v7, `created_at`/`updated_at`, **soft
delete on every table**, snake_case, audit row per mutation). Money is
`bigint` in the currency's unit.

| Table              | Change                                                                                                                                                                                                                                                                                                                                                                                                      | Indexes and checks                                                                                                                                                      |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `settings`         | new: `key` varchar(100), `branch_id` FK null, `value` jsonb                                                                                                                                                                                                                                                                                                                                                 | unique `(key, branch_id) nulls not distinct where deleted_at is null`                                                                                                   |
| `payment_accounts` | new: `branch_id` FK null (null = church-wide), `provider` enum (`midtrans`), `is_production`, `client_key`, `server_key_cipher` bytea, `server_key_last4`                                                                                                                                                                                                                                                   | unique `(branch_id, provider) nulls not distinct where deleted_at is null`                                                                                              |
| `role_assignments` | `staff_role` gains `usher`                                                                                                                                                                                                                                                                                                                                                                                  | existing branch check covers it                                                                                                                                         |
| `services`         | new: `pre_check_in` bool, `pre_check_in_closes_at` null, `walk_in_count` int default 0, `expected_walk_in_count` int default 0                                                                                                                                                                                                                                                                              | counts ≥ 0                                                                                                                                                              |
| `attendances`      | new: `service_id` FK, `person_id` FK, `method` enum (`home`, `check_in_page`, `door`, `staff`), `checked_in_by_person_id` FK                                                                                                                                                                                                                                                                                | unique `(service_id, person_id) where deleted_at is null`; `(person_id, created_at)`; `(service_id, id)`                                                                |
| `pre_check_ins`    | new: `service_id` FK, `person_id` FK, `by_person_id` FK                                                                                                                                                                                                                                                                                                                                                     | unique `(service_id, person_id) where deleted_at is null`                                                                                                               |
| `events`           | new: `branch_id` FK, `title`, `description`, `location`, `currency` char(3), `audience` enum, `quota` null, `max_people_per_booking`, `one_booking_per_person`, `names_required`, `ask_address`, `held_count`, `booking_opens_at`, `booking_closes_at`, `status` enum                                                                                                                                       | `(branch_id, booking_closes_at, id)`; closes > opens                                                                                                                    |
| `event_branches`   | new: other branches the event shows on                                                                                                                                                                                                                                                                                                                                                                      | PK `(event_id, branch_id)`; `(branch_id)`                                                                                                                               |
| `event_sessions`   | new: `event_id` FK, `name`, `starts_at`, `ends_at`, `location` null, `capacity` null, `held_count`                                                                                                                                                                                                                                                                                                          | `(event_id, starts_at)`; ends > starts                                                                                                                                  |
| `ticket_types`     | new: `event_id` FK, `name`, `price`, `early_price` null, `early_until` null, `min_age` null, `max_age` null, `quota` null, `held_count`, `sort`                                                                                                                                                                                                                                                             | `(event_id)`; early price and date both or neither; prices ≥ 0                                                                                                          |
| `event_add_ons`    | new: `event_id` FK, `name`, `price`, `stock` null, `held_count`, `choices` text[] null, `sort`                                                                                                                                                                                                                                                                                                              | `(event_id)`                                                                                                                                                            |
| `event_questions`  | new: `event_id` FK, `label`, `kind` enum, `choices` text[] null, `required`, `per_person`, `sort`                                                                                                                                                                                                                                                                                                           | `(event_id)`                                                                                                                                                            |
| `bookings`         | new: `event_id` FK, `session_id` FK, `booker_person_id` null, `guest_name`, `guest_email`, `guest_phone`, `guest_address` null, `consent_at` null, `channel` enum (`online`, `counter`), `created_by_person_id` null, `status` enum, `hold_until` null, `total`, `adjustment` default 0, `adjustment_reason` null, `refund_due` bool, `ticket_code` char(8), `access_token_hash` null, `cancel_reason` null | unique `ticket_code`; `(event_id, status, created_at, id)`; `(session_id, status, created_at, id)`; `(booker_person_id)`; `(status, hold_until)`; booker or guest email |
| `booking_people`   | new: `booking_id` FK, `event_id` FK, `person_id` FK null, `name` null, `birth_date` null, `ticket_type_id` FK, `price`, `unique_person`, `checked_in_at` null, `checked_in_by_person_id` null                                                                                                                                                                                                               | `(booking_id)`; `(ticket_type_id)`; unique `(event_id, person_id) where unique_person and person_id is not null`                                                        |
| `booking_add_ons`  | new: `booking_person_id` FK, `add_on_id` FK, `choice` null, `price`                                                                                                                                                                                                                                                                                                                                         | `(add_on_id)`                                                                                                                                                           |
| `booking_answers`  | new: `booking_id` FK, `booking_person_id` FK null, `question_id` FK, `value` text                                                                                                                                                                                                                                                                                                                           | `(booking_id)`                                                                                                                                                          |
| `payments`         | new: `booking_id` FK, `payment_account_id` FK null, `provider` enum (`counter`, `midtrans`), `method` varchar(30), `amount`, `status` enum (`pending`, `paid`, `failed`), `provider_ref` null, `redirect_url` null, `note` null, `recorded_by_person_id` null, `paid_at` null                                                                                                                               | `(booking_id)`; `(recorded_by_person_id, paid_at)`; unique `provider_ref` where not null                                                                                |
| `people`           | `identity_number` replaced by `identity_cipher`, `identity_hash`, `identity_masked`                                                                                                                                                                                                                                                                                                                         | unique `(identity_type, identity_hash) where deleted_at is null`; pair check                                                                                            |
| `attachments`      | `owner_type` gains `event_cover`                                                                                                                                                                                                                                                                                                                                                                            | as before                                                                                                                                                               |

Every new table has `deleted_at`; unique indexes are partial
`where deleted_at is null` in addition to the conditions shown.

Audit actions added: `setting.set/reset`, `payment_account.set`,
`attendance.created/removed`, `service.walk_ins_changed`,
`pre_check_in.created/removed`, `event.*`, `event_session.*`,
`ticket_type.*`, `event_add_on.*`, `event_question.*`,
`booking.created/confirmed/waitlisted/offered/expired/cancelled/adjusted/checked_in`,
`payment.recorded/paid/failed`. Gateway keys and access tokens are never in a
diff.

## Roles and scoping

- Write scope (`getAccessibleBranchIds`) is unchanged: events, settings
  overrides, adjustments, cancels, attendance corrections.
- Read scope (`getReadableBranchIds`): pastors read attendance and bookings of
  their Serving Branch.
- Check-in scope (`getCheckInBranchIds`): write scope plus usher branches, for
  door screens and counter bookings.
- **Narrowed branch isolation:** the check-in register search and attendance
  name lists are church-wide and return only name, Member ID, Home Branch,
  household name and age. Everything else follows the existing scoping.
  PRODUCT.md and CLAUDE.md are updated to state this exception.
- Superadmin: church-wide settings and payment accounts.

## Flows

1. **Check in from Home.** Sunday 07:40, a member opens the app; the
   next-service card shows Check in; one tap checks in the family of four; a
   toast confirms.
2. **Visiting.** A Kelapa Gading member at Pondok Indah taps "At another
   church?", picks Pondok Indah, sees Kebaktian Umum 2 open, taps Check in.
3. **Door.** An usher types "wija", presses Enter for Andreas Wijaya, taps
   Family (4) for the Halim family, taps +1 for a walk-in. The header reads
   "Now 214 · Last week 198".
4. **Pre-check-in.** The admin turns it on for the Christmas service; members
   tick who is coming; the admin sees "Expected 312 · Came 287".
5. **Create an event.** "Retret 2027", one 3-day Event Session, ticket types
   "Room for 4" (early bird), "Room for 2" (quota 20), "Child under 2"
   (free, max age 1), add-on "Church bus", per-person question "Allergies".
6. **Book online.** A member picks their household, tickets and the bus,
   answers allergies, reviews the total and pays with Midtrans within 10
   minutes. The confirmation email arrives.
7. **Book at church.** A member without online payment comes to the counter;
   the usher makes the booking and records Rp 1.900.000 cash. At the end of
   the day the usher's takings show Rp 4.200.000 cash, 3 QRIS.
8. **Waitlist.** "Room for 2" is full; a booking joins the waitlist at
   position 3. A hold expires; the oldest fitting booking gets a 10-minute
   offer by email and banner.
9. **Guest.** A non-member books two free concert tickets, ticks consent,
   clicks the email link within 10 minutes; the booking is confirmed.
10. **Event check-in.** At the bus, an usher scans the ticket QR and ticks
    three people.

## API (outline)

- Member: `GET /api/check-in/branches`, `GET /api/check-in/:branchCode/services`,
  `POST /api/check-in`, `PUT /api/services/:id/pre-check-in`.
- Door and counter (check-in scope): open services, register search,
  attendances add and undo, walk-ins ±1, Event Session check-in and
  `GET /api/door/tickets/:code`, counter booking and record payment, my
  takings.
- Staff: attendance per service, events and their parts CRUD, bookings list
  (keyset), adjust, cancel, settings get/set/reset, usher role give/remove,
  payment accounts (superadmin).
- Public and member: branch events, event detail, `POST /api/events/:id/bookings`
  (member or guest), `POST /api/bookings/:id/pay`, `GET /api/me/bookings`,
  booking by token (guest view, confirm, pay, cancel, waitlist position; the
  token travels in the email link's URL fragment and the `X-Booking-Token`
  header, never in a query string), waitlist position, `GET /api/me/check-in`.
- Gateway: `POST /api/payments/midtrans/notify` (no login, signature checked).

## Screens

- Admin: Settings, Payment accounts, Ushers (on the branch's staff screen),
  service attendance page and pre-check-in toggle, Events list, event editor
  (details, Event Sessions, tickets, add-ons, questions), bookings table,
  booking detail with payments.
- Usher: door screen (services and Event Sessions; search; QR scan), counter
  booking, my takings.
- Member and guest: Home check-in, `/check-in`, pre-check-in on a service,
  Events tab, event page, booking steps, payment result, waitlist page, My
  bookings, guest booking page.

## Testing

- Unit: settings resolution and zod rejection; check-in window edges;
  age-to-ticket fit; early-bird boundary; totals with add-ons and adjustment;
  waitlist offer picks the oldest that fits and never splits; estimate walk;
  Midtrans signature check; encrypt and decrypt round trip; same NIK same
  hash; masked form; money formatting per currency.
- Integration: one check-in per person per service; cross-branch check-in and
  search return only the allowed fields; usher-only actor refused on every
  staff route; usher counter booking and payment, but no adjustment or paid
  cancel; joint service split by Home Branch; pre-check-in closes on time;
  concurrent bookings never exceed any quota; expired hold frees places and
  offers them; missed offer expires and moves on; unclicked guest booking
  expires; guest IP limit; duplicated Midtrans notification pays once;
  forged notification rejected; late settlement with no room sets
  `refund_due`; NIK uniqueness and Registration match flags through the hash;
  no response contains a full identity number; audit rows without secrets.
- Load: the booking load test above.
- E2E: Home family check-in; check-in at another church; door Enter, Family
  and walk-ins; admin builds an event; member books (Midtrans sandbox,
  skipped in CI without keys); counter booking with cash; guest confirms by
  link; waitlist page when full.

## Left to the builder

- Module split, probably `modules/settings/`, `modules/attendance/`
  (`check-in/`, `door/`), `modules/event/` (`setup/`, `booking/`,
  `waitlist/`), `modules/payment/` (`counter/`, `midtrans/`), and the crypto
  helper (`lib/crypto` or `modules/person/identity/`).
- Midtrans client: plain `fetch` against the Snap and status APIs.
- Email and screen copy in base-locale English messages.
- Plans, in this order: settings and NIK encryption; usher role, check-in,
  door screen, pre-check-in and attendance pages; events setup; bookings,
  capacity and waitlist (with the load test); payments (counter and
  Midtrans) and event check-in; then web: check-in and settings (with e2e
  support), member events, staff events. Plan review fixes (2026-12-10) are in
  the plans themselves.
