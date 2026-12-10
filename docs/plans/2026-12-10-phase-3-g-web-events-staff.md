# Phase 3 G: Web Staff Events, Bookings and Counter Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Branch admins build and publish events and manage their bookings; ushers and admins book people and take payment at the church counter, see their takings, and check booked people in at the event.

**Architecture:** New `lib/features/event-setup/` for the staff editor and bookings, routes under `(admin)/event-setup` (the public `/events` belongs to plan H, as `/worship` and `/services` are split today). The counter and event check-in live in the `(door)` group from plan F, used by ushers and admins alike; the counter adds `mode="counter"` to plan H's `BookingSteps`.

**Tech Stack:** as phase 2 web.

**Spec:** `docs/specs/2026-12-10-phase-3-design.md` (Decisions 9, 12–15, 20; Calls: Events — Event, Per-event limits, Event Session, Ticket type, Add-on, Question, Cancel, Event check-in, Counter; Flows 5, 7, 10; Screens). Design: `(admin)/DESIGN.md` for staff screens; the door shell rules from plan F for counter and check-in. Depends on plans C, D, E, F and H (runs last).

## Global Constraints

- Phase 2 web constraints hold; staff density from `(admin)/DESIGN.md` on `(admin)` screens; door screens keep plan F's 48 px touch rules.
- Money shown and typed through `formatMoney` / `toMinor` with the event's currency; never `toFixed` or bare numbers.
- Sidebar: branch admin/superadmin gain Events (`/event-setup`). In the door shell, a picker lists today's services and Event Sessions; an Event Session opens Check-in and Counter.
- Cancel of a paid booking and every adjustment open an AlertDialog with a required reason.
- Ushers never see Edit, Adjust, Record payment, Cancel or Transfer controls (the API refuses them anyway).
- Files stay under ~200 lines: `EventForm` splits into `DetailsSection`, `LimitsSection`, `BookingWindowSection`, `BranchesSection`; the cropper split is in Task 1.

## Review Focus

- **Admin edits a Ticket Type price after bookings exist** → existing bookings keep their price; the editor warns "Changes apply to new bookings only". Test in Task 1.
- **Publishing fails on a rule** → the API's field error shows next to the field it names (e.g. booking close date), not as a toast only. Test in Task 1.
- **Usher types an amount different from the total** → inline "Must equal the total" and no booking created. Test in Task 3.
- **Refund-due bookings** → a "Refund due" filter chip with a count; Mark refunded clears it. Test in Task 2.
- **Scanning a ticket for another event** → "This ticket is for {event}" and no check-in buttons. Test in Task 4.

---

## File Structure

```
apps/web/src/lib/features/event-setup/
  event-setup.ts, event-setup.test.ts       staff API calls, priceLabel
  EventForm.svelte + DetailsSection, LimitsSection, BookingWindowSection, BranchesSection
  SessionsEditor.svelte, TicketTypesEditor.svelte, AddOnsEditor.svelte, QuestionsEditor.svelte
  PublishBar.svelte, CoverField.svelte
  BookingsTable.svelte, BookingDetail.svelte, AdjustDialog.svelte, CancelDialog.svelte, RecordPaymentDialog.svelte
apps/web/src/lib/features/booking/CounterWho.svelte, CounterPayment.svelte   counter mode for BookingSteps
apps/web/src/lib/features/check-in/EventDoor.svelte, TicketScanner.svelte, TakingsCard.svelte
apps/web/src/lib/components/PhotoCropper.svelte, photo.ts, photo.test.ts      aspect-generic crop
apps/web/src/routes/(admin)/event-setup/+page.svelte, new/+page.svelte, [id]/+page.svelte, [id]/bookings/+page.svelte
apps/web/src/routes/(door)/door/sessions/[sessionId]/+page.svelte             event check-in
apps/web/src/routes/(door)/door/counter/[eventId]/+page.svelte, door/takings/+page.svelte
apps/web/messages/en.json
apps/web/e2e/specs/event-setup.spec.ts, counter.spec.ts, event-door.spec.ts
```

---

### Task 1: Event editor and publish

**Files:** Create `event-setup.ts`, `event-setup.test.ts`, `EventForm.svelte` and its sections, the four part editors, `PublishBar.svelte`, `CoverField.svelte`, routes `(admin)/event-setup/…`; modify `PhotoCropper.svelte`, `photo.ts`, `photo.test.ts` (replace `squareCrop`/`exportSquareJpeg` with `cropRect(image, aspect)` and `exportJpeg(canvas, width, height)`; people photos call them with aspect 1), `staff-sections.ts`, `en.json`; e2e `event-setup.spec.ts`.

**Interfaces:**

- Consumes: plan C endpoints.
- Produces: events list (keyset, status pill, first date, booked/limit); editor sections Details, Sessions, Tickets, Add-ons, Questions, Shown on branches, Cover (`PhotoCropper aspect={16 / 9}`); Publish/Unpublish bar listing what is missing; Remove refused with the API's "has bookings" message.
- [ ] **Step 1: Failing tests:** unit: `priceLabel(ticket, currency, now)` shows early price with "until 12 Jul" before the date; `cropRect` for aspect 16/9 on a 4000×1000 image is centred 1778×1000; existing square-photo tests still pass. E2E: admin creates "Retret 2027" with one 3-day session, tickets "Room for 4" (early bird), "Room for 2" (quota 20), "Child under 2" (free, max age 1), add-on "Church bus", per-person question "Allergies", uploads a cover, publishes → list shows Published; booking close after the session end → error under that field; editing a price on an event with bookings shows the warning; the people photo flow (`me-photo.spec.ts`) still passes.
- [ ] **Step 2:** run → FAIL.
- [ ] **Step 3:** implement.
- [ ] **Step 4:** run → PASS.
- [ ] **Step 5: Commit** `feat(web): event editor and publish`.

### Task 2: Bookings table and booking detail

**Files:** Create `BookingsTable.svelte`, `BookingDetail.svelte`, `AdjustDialog.svelte`, `CancelDialog.svelte`, `RecordPaymentDialog.svelte`, route `(admin)/event-setup/[id]/bookings/`; e2e.

**Interfaces:**

- Consumes: `GET /events/:id/bookings` with `counts` (plan D Task 3), cancel (plan D), adjust, record payment, mark refunded (plan E).
- Produces: table (keyset) with ticket code, Booker, people, total, paid, status, channel, checked in; filter chips All, Pending, Confirmed, Waitlisted, Cancelled, Expired, Refund due — each with its count from `counts`; search by name or ticket code; detail sheet with people, tickets, add-ons, answers, payments, Adjust, Record payment (pending only), Cancel, Mark refunded (when refund due).
- [ ] **Step 1: Failing e2e:** admin adjusts −100.000 with reason → total due updates and history shows it; cancels a paid booking with a reason → Cancelled and counted under Refund due; Mark refunded → leaves the chip; records a partial cash payment on a pending booking → paid updates; a pastor sees the table without action buttons.
- [ ] **Step 2:** run → FAIL.
- [ ] **Step 3:** implement.
- [ ] **Step 4:** run → PASS.
- [ ] **Step 5: Commit** `feat(web): event bookings table`.

### Task 3: Counter booking and takings

**Files:** Create `CounterWho.svelte`, `CounterPayment.svelte`, `TakingsCard.svelte`, routes `(door)/door/counter/[eventId]/`, `(door)/door/takings/`; modify `BookingSteps.svelte` (add `'counter'` mode), the door picker (Counter link per event); e2e `counter.spec.ts`.

**Interfaces:**

- Consumes: plan E Task 4; plan B check-in search; plan H `BookingSteps`.
- Produces: counter mode — Who step searches the check-in register (any branch) or adds Booking Guests by name (email and phone optional, no consent step); no Questions skip rule change; Review shows the total and the payment step: method Cash / QRIS (Transfer only for branch admins), amount prefilled with the total and must equal it; result toast with the ticket code. "My takings today" per branch and currency (cash, QRIS, transfer, count).
- [ ] **Step 1: Failing e2e (usher, 360 px):** books a family on a members-only event, cash 1.900.000 → toast with the ticket code, takings show Rp 1.900.000 cash, 1 booking; amount 1.800.000 → "Must equal the total", nothing created; Transfer is not offered; full event → "This event is full"; a branch admin at the same counter sees Transfer.
- [ ] **Step 2:** run → FAIL.
- [ ] **Step 3:** implement.
- [ ] **Step 4:** run → PASS.
- [ ] **Step 5: Commit** `feat(web): counter bookings and takings`.

### Task 4: Event check-in at the door

**Files:** Create `EventDoor.svelte`, `TicketScanner.svelte`, route `(door)/door/sessions/[sessionId]/`; modify the door picker to list Event Sessions; e2e `event-door.spec.ts`.

**Interfaces:**

- Consumes: plan E Task 5 (`/door/tickets/:code?sessionId=`).
- Produces: **Scan ticket** — camera via `BarcodeDetector` when `'BarcodeDetector' in window`, `getUserMedia({ video: { facingMode: 'environment' } })` with `playsinline`, tracks stopped on leaving the page or closing the scanner; denied or unsupported camera → the ticket-code field (always shown below); name search over the session's bookings; a ticket card listing people with tick boxes and **Check in selected**; a wrong-event answer shows "This ticket is for {event}" and no buttons.
- [ ] **Step 1: Failing e2e:** typing a confirmed ticket code shows its 3 people; ticking 2 → "2 people checked in"; a pending ticket shows its status and no button; another event's code → "This ticket is for {event}"; with camera permission denied (Playwright context without permission) → the code field is focused.
- [ ] **Step 2:** run → FAIL.
- [ ] **Step 3:** implement (camera scanning checked by hand on an Android phone over HTTPS; iOS Safari has no `BarcodeDetector`, so it uses the code field).
- [ ] **Step 4:** `bun run check && bun run lint && bun run test:e2e` → PASS.
- [ ] **Step 5: Commit** `feat(web): event check-in at the door`.
