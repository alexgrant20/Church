# Phase 4 B: Emails in Each Person's Language and Notifications in the App Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every email arrives in its receiver's language, signed-in people see the same news behind a bell, and branch admins see how many Registrations and Login Requests wait.

**Architecture:** One API module, `modules/notification/`, holds a typed text table per language, the `notifications` table and one `notify()` function that writes the notification and queues the email in the caller's transaction. The API returns finished lines in the language of the request; the web app only shows them. Codes and emails to people without an account use the same text table but never touch `notifications`.

**Tech Stack:** as phase 4 A; no new dependency.

**Spec:** `docs/specs/2026-12-24-notifications-design.md`, which builds on the "Emails" and "Data" parts of `docs/specs/2026-12-23-phase-4-design.md`.

## Global Constraints

- Languages with texts are `id` and `en`. Any other or missing language counts as `id` and never fails a request.
- An account's language wins; without an account, the language stored on the Registration, Login Request or Booking; codes use the language of the request.
- No code, token, amount or Booking Guest ever reaches `notifications`.
- Notifications are deleted 90 days after they were made, read or not.
- Times print `09:30`; Indonesian says "Anda" and uses the words in `GLOSSARY.md` and `id.json` ("Pendaftaran acara", "akses masuk", "kata sandi").
- Bell lines and email subjects are the exact texts in the spec's "Texts" tables.
- The unread number uses `--text`, never `--brand`. Member touch targets are at least 48px.
- Marking as read and creating notifications write no audit row.
- Commits end with the attribution lines from the session. Run ESLint from the repo root with `--config apps/web/eslint.config.js`.

## Review Focus

- **A name of 255 characters in "Penambahan anggota keluarga disetujui: …"** → the approval still works; the subject is cut to 255 characters. The same for a line break in an Event title. Task 3.
- **A Service whose end time moves but not its start** → the line shows both ranges, not "08:00 → 08:00". Task 3.
- **A Member without an email whose free Booking is confirmed at once** → still gets the notification. Task 4.
- **Tapping a line on a bad connection** → the page opens even if marking it read fails. Task 6.
- **Person B signs in on the device after person A** → A's number is never shown, also when A's answer arrives late. Task 6.

---

### Task 1: The text table, the language of a request, and code emails

**Files:** create `apps/api/src/http/request-locale.ts`, `request-locale.test.ts`; `apps/api/src/modules/notification/{when.ts,when.test.ts}`, `modules/notification/texts/{index,id,en}.ts`, `texts/texts.test.ts`; modify `modules/auth/routes.ts`, `auth/login/login-service.ts`, `auth/password/password-service.ts`, `modules/registration/{public-routes.ts,code/service.ts}`, `modules/login-request/{routes,service}.ts`, `modules/member/{routes,email-service}.ts`, `apps/web/src/lib/api/api.ts`, `apps/web/e2e/support/mailbox.ts`.

**Interfaces — produces:**

- `requestLocale(request: Request): Locale` — `pickLocale` over the `Accept-Language` header, each entry cut at `;`. The web app sets this standard header itself, so no custom one is needed.
- `type MailText = { subject: string; body: string }`; `type Texts` with `signInCode(code)`, `passwordCode(code)`, `emailCode(code)`, each returning `MailText`. Later tasks add members.
- `textsFor(locale: Locale | null | undefined): Texts` — `id` for anything without a table.
- `formatWhen(value: Date | string, timezone: string, locale: 'id' | 'en', year = false): string` → `Kam, 24 Des, 14:30`.
- `login(input, ip, locale: Locale = 'id')`, `requestPassword(email, ip, locale = 'id')`, `requestLoginCode(email, ip, locale = 'id')`, `requestEmailChange(actor, personId, email, ip, locale = 'id')`, `requestEmailCode(…, { personId, locale })`. Every route passes `requestLocale(request)`.

- [ ] **Step 1: Failing unit tests.**

```ts
expect(requestLocale(ask('en-US,en;q=0.9'))).toBe('en');
expect(requestLocale(ask('zh-TW'))).toBe('zh-Hant');
for (const bad of [null, '', '*', ';;,']) expect(requestLocale(ask(bad))).toBe('id');
expect(formatWhen('2026-12-24T07:30:00Z', 'Asia/Jakarta', 'id')).toBe('Kam, 24 Des, 14:30');
expect(formatWhen('2026-12-24T07:30:00Z', 'Asia/Jakarta', 'en', true)).toBe(
	'Thu, 24 Dec 2026, 14:30'
);
expect(textsFor('zh-Hans')).toBe(textsFor('id'));
expect(textsFor(null).signInCode('123456')).toEqual({
	subject: 'Kode masuk GRII',
	body: 'Kode masuk Anda adalah 123456. Kode ini berlaku 5 menit.'
});
```

The English bodies stay as they are today ("Your sign-in code is …"). The Indonesian password and email codes read "Kode kata sandi Anda adalah …" and "Kode Anda adalah …".

- [ ] **Step 2: Failing API tests** in `login.int.test.ts`, `password` and `code.int.test.ts`: the same route with `Accept-Language: en` and without it mails English and Indonesian.
- [ ] **Step 3:** Run `cd apps/api && bun test src/http src/modules/notification src/modules/auth src/modules/registration/code` → FAIL → implement → PASS.
- [ ] **Step 4: Web.** `treaty<App>(location.origin, { parseDate: false, headers: () => ({ 'accept-language': getLocale() }) })`. Browser test in `language.spec.ts`: choose Indonesia, ask for a password code, the email is Indonesian; choose English, it is English; a Booking Guest call still carries `X-Booking-Token` (`booking-guest.spec.ts` stays green).
- [ ] **Step 5:** Test-only API calls send no language, so their codes are now Indonesian: `codePattern` becomes `/^(?:Your (?:(?:sign-in|password) )?code is|Kode (?:masuk |kata sandi )?Anda adalah) (\d{6})\b/m`. Run `language`, `auth` and `register` specs → PASS.
- [ ] **Step 6: Commit** `feat: code emails in the language on screen`.

### Task 2: Registration, Login Request and password emails

**Files:** modify `apps/api/src/db/schema/{registration,login-request}.ts` and their migration; `modules/registration/{public-routes.ts,submit/service.ts,review/decide-service.ts}`, `modules/login-request/{routes,service,repository}.ts`, `modules/account/{service,repository}.ts`, `modules/notification/texts/*`.

**Interfaces:**

- Consumes: `requestLocale`, `textsFor`, `MailText`.
- Produces: `registrations.locale`, `login_requests.locale` (`locale()`, not null, default `'id'`); `submitRegistration(token, challenge, input, ip, locale = 'id')`; `submitLoginRequest(challenge, input, ip, locale = 'id')`; `ensureAccount(tx, actorPersonId, holders, locale?: Locale)` (a new account starts with it, an existing one is untouched); `inviteToSetPassword(tx, emails, locale: Locale)`; `Texts.registrationApproved()`, `.registrationDeclined(reason)`, `.setPassword()`, `.loginRequestDeclined(reason)`.

- [ ] **Step 1: Failing tests.** `decide.int.test.ts`: a Registration sent in English, approved by an admin whose request is Indonesian → "Your registration was approved" and "Set your password", and `accounts.locale` is `en`; declined with reason `Data kurang` → the body has the line `Reason: Data kurang` (Indonesian: `Alasan: Data kurang`). `login-request.int.test.ts`: the same for approve and decline. A Person who already had an account keeps its language. `submit.int.test.ts`: the route stores the header's language; a bad header stores `id`.
- [ ] **Step 2:** `bun run db:generate`, then implement; no `` `…because ${reason}` `` sentence is left. Emails about an addition keep going to `contactEmail` in this task; Task 3 replaces them.
- [ ] **Step 3:** `bun test src/modules/registration src/modules/login-request src/modules/account src/modules/outbox src/modules/member` → PASS. **Step 4: Commit** `feat: registration emails in the registrant's language`.

### Task 3: Notifications, preaching, and decided additions

**Files:** create `apps/api/src/db/schema/notification.ts` and migration, `modules/notification/{kinds,repository,service}.ts`, `notification.int.test.ts`; modify `db/schema/index.ts`, `modules/schedule/speaker/{mail,repository}.ts`, `schedule/service/{publish,service}.ts`, `registration/review/decide-service.ts`, `notification/texts/*`, `jobs.ts`, `GLOSSARY.md`, `AGENTS.md`, `CLAUDE.md`.

**Interfaces — produces:**

```ts
type Spot = { startsAt: string; endsAt: string };
export type NotificationData = {
	booking_confirmed: { bookingId: string; event: string };
	booking_offer: { bookingId: string; event: string; holdUntil: string; timezone: string };
	preaching_scheduled: {
		serviceId: string;
		count: number;
		startsAt: string;
		service: string;
		branch: string;
		timezone: string;
	};
	preaching_changed: {
		serviceId: string;
		before: Spot;
		after: Spot;
		branch: string;
		timezone: string;
	};
	preaching_removed: { startsAt: string; service: string; branch: string; timezone: string };
	addition_approved: { name: string };
	addition_declined: { name: string; reason: string };
};
export type NotificationKind = keyof NotificationData;
export type Notification = {
	[K in NotificationKind]: { kind: K; data: NotificationData[K] };
}[NotificationKind];
export type Line = { title: string; detail: string | null };
// Texts gains: lines: { [K in NotificationKind]: (data: NotificationData[K], now: Date) => Line }
export function lineFor(notification: Notification, texts: Texts, now?: Date): Line;
export function mailSubject(title: string): string; // white space collapsed, at most 255 characters
export type Notice = Notification & { personId: string; body?: (texts: Texts) => string };
export function notify(tx: Tx, notices: Notice[]): Promise<void>;
export function purgeNotifications(cutoff: Date): Promise<void>;
```

- Table `notifications`: `id` uuidv7, `personId` → `people`, `kind` enum with the seven kinds, `data` jsonb, `readAt` null, `createdAt`. Indexes `(person_id, id)`, `(person_id) where read_at is null`, `(created_at)`.
- `notify` loads email and account language of all receivers in one query, skips removed People, inserts one row per notice, and queues an email for each receiver with an address: subject `mailSubject(line.title)`, body from `body` or title and detail on two lines.

- [ ] **Step 1: Failing unit tests** in `texts.test.ts`: all seven lines in both languages against the spec's table, and:

```ts
// free place, before and after its deadline
expect(id.lines.booking_offer(offer, before).detail).toBe('Selesaikan sebelum Kam, 24 Des, 14:30.');
expect(id.lines.booking_offer(offer, after).detail).toBeNull();
// changed: same day, another day, only the end moved
('Min, 3 Jan, 08:00 → 10:00 · GRII Pusat');
('Min, 3 Jan, 08:00 → Sen, 4 Jan, 08:00 · GRII Pusat');
('Min, 3 Jan, 08:00–09:30 → 08:00–10:00 · GRII Pusat');
// several services published at once
('5 ibadah, mulai Min, 3 Jan, 08:00');
```

- [ ] **Step 2: Failing API tests** in `notification.int.test.ts`: one row and one email per notice; both gone after a rollback; a receiver with no email gets only the row; a removed Person gets neither; `zh-Hant` account → Indonesian email; two receivers with different languages in one call; `purgeNotifications` at 90 days keeps a row made 89 days ago. `speaker.int.test.ts`: the existing cases, now Indonesian by default and English for an English account, each with its row; publishing five Services → one row, one email with five lines. `addition.int.test.ts`: approve and decline give the submitter a row and an email in the account's language; a 255-character name works; a new Household gives none.
- [ ] **Step 3:** FAIL → implement → PASS. `speakerEmails` and `speakerMail` go away. In `decide-service.ts`, a Registration with `submittedByPersonId` uses `notify` instead of an email to `contactEmail`. The daily `purge()` calls `purgeNotifications` with 90 days.
- [ ] **Step 4: Docs.** `GLOSSARY.md`: **Notification**, "A short message in the app for one Person about something that concerns them, usually also sent by email", avoid "notice, alert"; Indonesian "Notifikasi". `AGENTS.md` and `CLAUDE.md`: `notifications` older than 90 days joins the hard-delete list (`AGENTS.md` also gets the rows it lacks compared with `CLAUDE.md`); marking a Notification read is the one change without an audit row; Notification lines are the one text the API returns finished.
- [ ] **Step 5: Commit** `feat(api): notifications for preaching and family additions`.

### Task 4: Bookings

**Files:** modify `apps/api/src/db/schema/booking.ts` and migration; `modules/event/booking/{routes,service,prepare,repository,guest-link,mail-repository,insert-repository,counter-service}.ts`, `modules/payment/{routes,counter-service}.ts`, `modules/notification/texts/*`; `apps/web/e2e/specs/{booking-guest,waitlist}.spec.ts`.

**Interfaces:**

- Consumes: `notify`, `textsFor`, `mailSubject`, `requestLocale`, `formatWhen`.
- Produces: `bookings.locale` not null default `'id'`; `createBooking(actor, eventId, body, ip, now = new Date(), locale: Locale = 'id')`; `counterBooking(actor, eventId, body, now = new Date(), locale: Locale = 'id')`; `bookingMessage(booking, kind, details, toEmail, texts: Texts, token?)`; `Texts.completeBooking()` and `.waitlisted()` (subjects), `.bookingBody(details)`, `.guest(number)` ("Tamu 1", "Guest 1").

- Body lines in order: Event, Event Session, one per Person, the deadline line for `offer` only, `Total`, `Sudah dibayar`/`Paid`, `Kode tiket`/`Ticket code`, link.
- `bookingHousehold` also returns the Booker's account language, so a Booking still takes the same number of queries.
- A free Member Booking is written in one statement with its email. `NewBooking` gains `locale` and `notification?: Notification & { personId: string }`, inserted as one more part of that statement.
- `sendBookingEmails`: Members go through `notify`, Booking Guests get an email only, in `bookings.locale`.

- [ ] **Step 1: Failing tests.** `guest-link.int.test.ts`: a Guest who booked in English gets all four emails in English, one from the counter gets the usher's language, neither creates a row; a free Member Booking gives one row and one email in the account's language, and with no email address only the row. `waitlist.int.test.ts`: an offer gives the Member a `booking_offer` row whose `holdUntil` equals the Booking's, and the email contains "Selesaikan sebelum"; a free place gives `booking_confirmed`. `notify.int.test.ts`: the same payment reported twice gives one row. Existing subject checks move to the new texts; `like '%offer%'` in `waitlist.int.test.ts` becomes the kind of the rows.
- [ ] **Step 2:** FAIL → `bun run db:generate`, implement → `bun test src/modules/event src/modules/payment src/modules/attendance` PASS.
- [ ] **Step 3:** Update the two browser specs' subjects (`/Complete your booking|Selesaikan pendaftaran acara Anda/`, `/You are on the waitlist|Anda masuk daftar tunggu/`) and run them with `booking-pay`, `counter` and `support` → PASS.
- [ ] **Step 4: Commit** `feat: booking emails in the booker's language, with notifications`.

### Task 5: Reading notifications

**Files:** create `apps/api/src/modules/notification/{routes,routes.int.test}.ts`; modify `modules/notification/{repository,service}.ts`, `app.ts`; create `packages/shared/src/notification.ts` (query and body inputs) and export it.

**Interfaces — produces** (all need sign-in; answers are `no-store`):

- `GET /me/notifications?cursor&limit` → `{ items: { id, title, detail: string | null, path: string | null, read: boolean, createdAt }[], nextCursor }`, newest first, by id; default 50, at most 100.
- `GET /me/notifications/unread` → `{ count: number }`.
- `POST /me/notifications/:id/read` → `{}`; 404 for an unknown id or someone else's; repeating it is fine.
- `POST /me/notifications/read` with `{ upTo: uuid }` → `{}`; marks the caller's unread ones with an id up to `upTo`.
- `pathFor(notification: Notification, roles: Actor['roles']): string | null`: Bookings `/bookings/{id}`; additions `/me`; preaching scheduled or changed `/my-services/{serviceId}` for a superadmin, branch admin or pastor, and for `count > 1` `/my-services` for a pastor, otherwise null; removed null.

- [ ] **Step 1: Failing tests:** both languages by header for the same row; two pages with no gap or repeat; the unread number before and after; person B cannot read, count or mark person A's (404 for the id, no effect for `upTo`); a notification made after `upTo` stays unread; signed out → 401; `pathFor` for each kind, with and without a role.
- [ ] **Step 2:** FAIL → implement → PASS. **Step 3: Commit** `feat(api): list and read notifications`.

### Task 6: The bell and the list

**Files:** create `apps/web/src/lib/features/notifications/{notifications.svelte.ts,NotificationBell.svelte,NotificationList.svelte}`, `apps/web/src/lib/utils/keep-fresh.svelte.ts`, `apps/web/src/routes/(member)/notifications/+page.svelte`, `apps/web/e2e/specs/notifications.spec.ts`; modify `lib/components/{MemberShell,TopBar}.svelte`, `messages/{en,id}.json`, `e2e/specs/all-screens.spec.ts`.

**Interfaces:**

- Consumes: Task 5's routes; `InfiniteList`, `StaffSheet`, `TextLink`, `formatHistoryDate`.
- Produces: `keepFresh(load: () => void): void` — called in a component; runs `load` at the start, on every change of `page.url.pathname`, and when the page becomes visible again. `notifications.unread: number` (0 unless the stored number belongs to `session.actor`), `notifications.refresh(): Promise<void>` (no message on failure, never sends anyone to sign-in).

- Bell: before `LanguageSwitch`; in `MemberShell` only when `signedIn`, a link to `/notifications`; in `TopBar` a button that opens `StaffSheet` with the list and closes it when a line is opened. Label `m.notifications_unread({ count })`, or `m.notifications()` at zero; `99+` above 99.
- List: `resetKey` holds the language, so a change of language loads it again. Tapping calls the read route without waiting for it. "Tandai semua dibaca" sends the newest id shown, then loads the list again, and is hidden with nothing unread. The time beside a line uses the app's existing "Hari ini 14:30 / Kemarin 09:10" format.

- [ ] **Step 1: Failing browser tests** in `notifications.spec.ts`: a waitlisted Member sees `1`, opens the list, taps "Tempat tersedia: …", lands on the Booking, and the number is gone, also after going back; the same tap with the read route blocked still opens the Booking; mark all; switching language changes old lines; a pastor's bell opens the sheet over the current page and a line opens the Service; A signs out and B signs in with A's number answer held back → B never sees it; the session ends elsewhere and a public page stays open; an empty list; a failed list with a retry. Layout with `auditPage` at 360px and 200% text for both headers, Me with "Keluar", and the list, in both languages.
- [ ] **Step 2:** FAIL → implement, with every text in both message files → PASS. Look at the screenshots in light and dark, not only at the results.
- [ ] **Step 3: Commit** `feat(web): bell and notification list`.

### Task 7: Waiting Registrations and Login Requests

**Files:** modify `packages/shared/src/registration.ts`, `apps/api/src/modules/registration/{routes.ts,review/{repository,service}.ts}`, `modules/login-request/{repository,service}.ts`, `apps/web/src/lib/components/{AppShell,Sidebar,PhoneMenu,TopBar}.svelte`, `lib/features/registrations/{registrations.ts,DecisionBar,LoginRequestRow}.svelte`, `routes/(admin)/registrations/+page.svelte`, `messages/{en,id}.json`, `PRODUCT.md`; create `lib/features/registrations/pending.svelte.ts`.

**Interfaces — produces:**

- `GET /registrations/pending-count?branchId` → `{ registrations: number; loginRequests: number }`. `pendingWhere(actor, branchId)` in each repository is used by both the list and the count, so they cannot differ.
- `pending.registrations`, `pending.loginRequests`, `pending.total`, `pending.refresh(): Promise<void>`; zero for anyone who is not a superadmin or branch admin, and no call is made for them.

- [ ] **Step 1: Failing API tests** in `review.int.test.ts`: superadmin, branch admin of one branch, pastor (zeros), member (403); with and without `branchId`; another branch's id gives zeros; a Login Request whose Person was removed or already has an email is not counted; the numbers equal the lengths of the two lists.
- [ ] **Step 2:** FAIL → implement → PASS.
- [ ] **Step 3: Failing browser tests** in `registrations.spec.ts`: "Registrations (2)" in the menu and each tab's own number; declining one Registration and approving one Login Request lower them at once; choosing another branch changes them; at 360px the menu button has a dot and its label says how many wait; a pastor sees none of it.
- [ ] **Step 4:** FAIL → implement with `keepFresh`, also refreshing when `session.currentBranchId` changes → PASS. `PRODUCT.md`: Phase 4 gains one line about Notifications and the count.
- [ ] **Step 5: Whole check.** `bun run check`, `bun run lint`, `bun run test`, and the full Playwright suite → all pass; `git checkout -- apps/web/e2e/screens` if the style guide tests touched it. **Step 6: Commit** `feat: number of waiting registrations in the staff menu`.
