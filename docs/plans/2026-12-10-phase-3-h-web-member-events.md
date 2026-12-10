# Phase 3 H: Web Member Events, Booking Steps and Waitlist Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Members and guests find events from the Events tab and Home, book in clear steps, pay through Midtrans within the hold, wait in line with a position and estimate, cancel, and open their tickets.

**Architecture:** Event pages and booking live in the `(public)` group with `PublicSession`, as `/worship` does, so guests and members share them; My bookings is in `(member)`. `lib/features/booking/` holds `BookingSteps` (member and guest modes; plan G adds counter mode), the hold countdown, ticket and waitlist views; `lib/features/events/public-*` holds the list and page. One booking page, `(public)/bookings/[id]`, serves members (session) and guests (token).

**Tech Stack:** as phase 2 web; `uqr` (already installed) for the ticket QR.

**Spec:** `docs/specs/2026-12-10-phase-3-design.md` (Decisions 9–12, 15–18; Calls: Events — Who books, Form, Statuses, Cancel, Waitlist, Waitlist position and estimate, Confirmation email, Home and bottom bar; Flows 6, 8, 9; Screens). Design: `(member)/DESIGN.md`, `lib/components/DESIGN.md` (BottomBar). Depends on plans C, D, E and plan F Task 1 (e2e support). Runs after F and before G.

## Global Constraints

- Member rules: targets ≥ 48 px, body 18 px, one decision per step, header "Step n of m" (m = 3 when the event has no questions, else 4), Back keeps answers, works at 200% text size.
- Steps exactly: **Who** → **Tickets and add-ons** → **Questions** (skipped when the event has none) → **Review**. On a paid event Review's button "Pay {total}" creates the booking, starts payment and goes straight to Midtrans; on a free event "Book" creates it and opens the booking page.
- Bottom bar: Home, Worship, Events, Me (guests: Home, Worship, Events, Sign in), four columns; Events is current on `/events…` and `/bookings…`.
- Hold countdown: from `holdUntil`, corrected by `serverNow − Date.now()` measured on each read (a wrong phone clock does not matter). At 0 it re-reads the booking; only the server's `expired` ends the booking. The page re-reads on `pageshow` (Back from Midtrans restores a cached page) and on `?return=1`; after a return it polls `GET …/bookings/:id` every 3 s for up to 2 minutes, then shows "Payment not confirmed yet. If you paid, it will show here soon; we also email you."
- Guest token: the email link is `/bookings/<id>#t=<token>`. On load the page reads the fragment, stores it in `sessionStorage` (`grii.booking.<id>`), removes it with `history.replaceState`, and sends it as `X-Booking-Token`. A paid guest booking made in this browser stores the token from the create answer the same way (the API returns `accessToken` only when total > 0; free guest bookings get it only from the email). The API accepts the current and the previous token, so an open page survives one rotation. Booking pages set `<meta name="referrer" content="no-referrer">`. Without a token a guest sees "Open the link in your email".
- Guest confirm is a **Confirm my booking** button (POST), never automatic on load.
- "Book again" keeps the previous choices in memory only (`DESIGN.md` §8), never in storage.
- Money via `formatMoney` with the event's currency; the displayed total comes from the shared `priceBooking` (plan D) and the API's answer wins.
- Every new member/public route passes the style audit and the 200% text check.

## Review Focus

- **Back from Midtrans before paying** → the booking page shows "Waiting for payment" with the countdown and a Pay button that reuses the same Snap link. Test in Task 3.
- **The phone clock is 5 minutes slow and the hold ends** → the countdown still reaches 0 at the server's time, re-reads, and shows "Your places were released" only when the server says expired. Test in Task 3.
- **Waitlisted page left open when an offer arrives** → within 30 s the banner "A place is free: pay within 10 minutes" appears with Pay. Test in Task 4.
- **Guest opens the confirm link twice** → second time shows the confirmed ticket, not an error; the token is gone from the address bar. Test in Task 5.
- **Event with 6 ticket types on a 360 px phone** → each ticket is a full-width row with the price on its own line; nothing overflows. Test in Task 2.

---

## File Structure

```
apps/web/src/lib/features/events/public-events.ts, EventList.svelte, EventCard.svelte, EventPage.svelte, UpcomingEventsBlock.svelte
apps/web/src/lib/features/booking/
  booking.ts, booking.test.ts              API calls, draft state, token storage helpers
  BookingSteps.svelte                      mode: 'member' | 'guest' (plan G adds 'counter')
  WhoStep.svelte, GuestDetails.svelte, TicketsStep.svelte, QuestionsStep.svelte, ReviewStep.svelte
  HoldCountdown.svelte, TicketView.svelte, WaitlistView.svelte, CancelBooking.svelte, MyBookings.svelte
apps/web/src/lib/components/BottomBar.svelte, bottom-bar.ts, bottom-bar.test.ts
apps/web/src/lib/features/worship/HomeDashboard.svelte   UpcomingEventsBlock
apps/web/src/routes/(public)/events/+page.svelte, events/[id]/+page.svelte, events/[id]/book/+page.svelte
apps/web/src/routes/(public)/bookings/[id]/+page.svelte    members (session) and guests (token)
apps/web/src/routes/(member)/bookings/+page.svelte         My bookings
apps/web/messages/en.json
apps/web/e2e/specs/events-member.spec.ts, booking-pay.spec.ts, booking-guest.spec.ts, waitlist.spec.ts
```

---

### Task 1: Events tab, list, page and Home block

**Files:** Create the `features/events/public-*` files, `UpcomingEventsBlock.svelte`, routes `(public)/events/`, `events/[id]/`; modify `BottomBar.svelte` (4 columns), `bottom-bar.ts`, `bottom-bar.test.ts`, `HomeDashboard.svelte`, `en.json`; e2e `events-member.spec.ts`.

**Interfaces:**

- Consumes: plan C Task 3 public endpoints (`onlinePayment`, `counterInstructions` included).
- Produces: Events list (InfiniteList) of `EventCard` (cover, title, first date, location, "From Rp 850.000" or "Free", "Members only", "Full · join the waitlist"); event page with description, sessions with places left, tickets with prices and age ranges, and one action: **Book**; "Sign in to book" for guests on members-only events; on a paid event with `onlinePayment` false, the `counterInstructions` (MarkdownView) instead of Book; Home "Upcoming events" (3, See all).
- [ ] **Step 1: Failing tests:** unit `bottom-bar`: four items; Events current for `/events`, `/events/123` and `/bookings/9`; guests get Sign in last. E2E: a guest (not signed in) sees the Events tab and a published event; members-only event shows "Sign in to book"; SGD paid event shows the counter instructions; Home shows the soonest 3; style audit and 200% text on `/events` and `/events/[id]`.
- [ ] **Step 2:** run → FAIL.
- [ ] **Step 3:** implement.
- [ ] **Step 4:** run → PASS.
- [ ] **Step 5: Commit** `feat(web): Events tab and event page`.

### Task 2: Booking steps (member and guest)

**Files:** Create `booking.ts`, `booking.test.ts`, `BookingSteps.svelte`, the step components, `GuestDetails.svelte`, route `(public)/events/[id]/book/`; e2e.

**Interfaces:**

- Consumes: `POST /events/:id/bookings` (plan D), `POST /bookings/:id/pay` and `POST /public/bookings/:id/pay` (plan E), the member household API.
- Produces: `<BookingSteps event mode onCreated />` where `mode: 'member' | 'guest'` and the component keeps each step in its own file (`BookingSteps` only sequences them); `stepCount(event): 3 | 4`; Who: household checkboxes (member), "Add someone" (name, birth date when an age range needs it), guest details and consent (guest); Tickets: one ticket select per person (only types fitting their age), add-ons with choices; Questions: per booking, then per person; Review: lines and total from `priceBooking`, "Pay {total}" or "Book".
- API field errors (`people.1.ticketTypeId`, `people.0.personId: 'error_already_booked'`) map to their step and field and jump there; "Already booked" shows next to that person.
- [ ] **Step 1: Failing tests:** unit: `stepCount` 3 without questions; the shared `priceBooking` gives the same totals as plan D's tests. E2E: member books household of 3 with the bus and allergies on a free event → booking page shows the ticket; header reads "Step 1 of 3" on an event without questions; Back from Review keeps choices; 6 ticket types at 360 px render without horizontal scroll; a household person already booked → after Book, the Who step shows "Already booked" next to them.
- [ ] **Step 2:** run → FAIL.
- [ ] **Step 3:** implement.
- [ ] **Step 4:** run → PASS.
- [ ] **Step 5: Commit** `feat(web): booking steps`.

### Task 3: Pay, hold countdown, ticket, cancel and My bookings

**Files:** Create `HoldCountdown.svelte`, `TicketView.svelte`, `CancelBooking.svelte`, `MyBookings.svelte`, routes `(public)/bookings/[id]/`, `(member)/bookings/`; e2e `booking-pay.spec.ts`.

**Interfaces:**

- Consumes: `GET /bookings/:id`, `GET /public/bookings/:id`, pay routes, `POST /bookings/:id/cancel`, `POST /public/bookings/:id/cancel`, `GET /me/bookings` (plans D, E).
- Produces: booking page by status — `pending`: countdown + Pay (reuses `redirectUrl`); `confirmed`: `TicketView` with ticket code, QR (`uqr`, encodes the ticket code), people and session; `waitlisted`: Task 4 view; `expired`/`cancelled`: message, and "Book again" (same choices, from memory) when the event still takes bookings. Cancel (Booker, while `pending` or `waitlisted`) with an AlertDialog naming the event and people. My bookings list (upcoming first).
- [ ] **Step 1: Failing e2e (fake provider from plan F Task 1):** member pays → fake Snap page → Pay → settle hook → back with `?return=1` → "Paid" within the poll → ticket shows QR and code; Back on the fake page → countdown and Pay reusing the link; with `page.clock` set 5 minutes behind the server and the holds hook run past the hold → page reaches 0, re-reads, shows "Your places were released" and Book again with the choices kept; return without settling → after 2 minutes (`page.clock`) the "not confirmed yet" message; member cancels a waitlisted booking → Cancelled; My bookings lists the new booking first.
- [ ] **Step 2:** run → FAIL.
- [ ] **Step 3:** implement.
- [ ] **Step 4:** run → PASS.
- [ ] **Step 5: Commit** `feat(web): pay within the hold, tickets and cancel`.

### Task 4: Waitlist view

**Files:** Create `WaitlistView.svelte`; e2e `waitlist.spec.ts`.

**Interfaces:**

- Consumes: `GET /bookings/:id/waitlist`, `GET /public/bookings/:id/waitlist` (plan D Tasks 4–5).
- Produces: "You are number {position} in line · {placesAhead} places needed ahead of you"; estimate "Possibly by {time}, if unpaid places are released" or "No estimate yet: it depends on cancellations"; refresh every 30 s; when the booking turns `pending` the banner "A place is free: pay within 10 minutes" with Pay replaces the view.
- [ ] **Step 1: Failing e2e:** full event → booking shows position 1; another booking's hold expires (holds hook) → after 30 s (`page.clock`) the offer banner shows and Pay works; a guest's waitlist view works with the token.
- [ ] **Step 2:** run → FAIL.
- [ ] **Step 3:** implement.
- [ ] **Step 4:** run → PASS.
- [ ] **Step 5: Commit** `feat(web): waitlist position and offers`.

### Task 5: Guest booking, confirm and pay

**Files:** e2e `booking-guest.spec.ts`; extend `(public)/bookings/[id]/+page.svelte` and `booking.ts` (token helpers).

**Interfaces:**

- Consumes: guest create; `GET`/`POST …/confirm` public booking routes (plan D Task 5); guest pay (plan E Task 1).
- Produces: after a guest books a free event, "Check your email: confirm within 10 minutes"; the link opens the booking page, strips the token from the address bar and shows **Confirm my booking**; pressing it shows the ticket; opening it again shows the ticket; expired → "This booking expired" and a link to the event. A paid public event as guest goes to Midtrans like a member and returns to the same page with the token from `sessionStorage`.
- [ ] **Step 1: Failing e2e:** guest books 2 free concert tickets with consent → `waitForMail` gives the link → open → address bar has no `#t=` → Confirm → ticket; open the link again → ticket; the page's referrer policy is `no-referrer`; guest books a paid public event → fake Snap → settle → ticket; same booking page opened in a fresh context without the token → "Open the link in your email".
- [ ] **Step 2:** run → FAIL.
- [ ] **Step 3:** implement.
- [ ] **Step 4:** `bun run check && bun run lint && bun run test:e2e` → PASS.
- [ ] **Step 5: Commit** `feat(web): guest bookings with confirm and pay`.
