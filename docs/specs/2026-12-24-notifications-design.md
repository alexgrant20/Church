# Notifications Design: One Event, an Email and a Notification in the App

Status: concept approved by the user, 2026-12-24; this document waits for
approval. It extends build step 3 of `2026-12-23-phase-4-design.md` ("Emails in
Indonesian and English"). Everything there still holds unless this document
changes it. Terms follow `GLOSSARY.md`.

## Why

Emails are the only way the app tells anyone anything, and all 14 are in
English. A member who rarely opens email misses that a place on a waitlist came
free, and that place is lost when the Hold ends. Branch admins are told nothing
at all: they find a new Registration only by opening the page.

The emails are being rewritten in each person's language anyway. Doing both at
once means each message is described once instead of twice.

## Goals

1. Every email arrives in the language of the person who receives it.
2. A signed-in person sees the same news inside the app, behind a bell, in the
   language on screen.
3. The email and the notification about one event never disagree.
4. A branch admin sees from any staff screen how many Registrations and Login
   Requests are waiting.

## Non-goals

- Notifications on the phone while the app is closed (web push), and WhatsApp.
- Settings to turn kinds off. Email therefore keeps being sent for everything.
- Reminders ("your event is tomorrow") and messages written by staff.
- Waiting refunds in the menu count.
- A bell on the door screen: ushers work fast there, often on a shared device.
- Chinese texts. They are added in Phase 4 step 4, with the Chinese screens.

## Anti-goals

- A sign-in, password or email code ever shown in the app.
- One person seeing another's notifications, also within one Household or on a
  shared device.
- A notification for something that was rolled back.
- A bell so full of routine lines that people stop looking at it.

## Decisions made by the user (2026-12-24)

1. Email and in-app notifications are one concept.
2. The approach is one record for both channels (below).
3. Branch admins get a number in the menu, not lines in the bell.

## Approaches

1. **One record for both channels (chosen).** The event is stored as a kind plus
   its facts; the text is made from those per language. Email and bell cannot
   disagree, old notifications follow a change of language, and a new kind is
   added in one place.
2. **The bell shows a copy of each email.** Quicker to build, but the text is
   long and stays in the language it was written in.
3. **Two separate systems.** The most freedom, but every message is written
   twice and the two drift apart.

## Who gets what

| Event                                                      | Email | Bell    |
| ---------------------------------------------------------- | ----- | ------- |
| Sign-in, password and email codes                          | yes   | no      |
| A new Household's Registration approved, declined          | yes   | no      |
| Set your password; Login Request declined                  | yes   | no      |
| Booking Guest: complete, waitlisted, confirmed, place free | yes   | no      |
| Member's Booking confirmed; a place is free                | yes   | yes     |
| Preaching: scheduled, changed, removed                     | yes   | yes     |
| **A Member's request to add a Person approved, declined**  | yes   | **yes** |

The last row is **new since the concept**. The concept said decisions on
Registrations go by email only because their receivers cannot sign in yet. That
is true for new Households, but someone adding a Person to their own Household
is already signed in.

A receiver without an email address still gets the notification.

## What people see

**The bell** sits before the language button in the member and staff headers,
only when signed in. It shows the unread number, `99+` above 99, and nothing at
zero. Its spoken label includes the number ("Notifikasi, 3 belum dibaca"). The
number uses the text colour, not brand red, which `DESIGN.md` keeps for four
other places.

**The list:**

```
Notifikasi                     Tandai semua dibaca
● Tempat tersedia: Retret 2027             5 menit
  Selesaikan sebelum Kam, 24 Des, 14:30.
● Jadwal khotbah berubah                     2 jam
  Min, 3 Jan, 08:00 → 10:00 · GRII Pusat
  Pendaftaran acara terkonfirmasi: Seminar Iman   Kemarin
```

- Members get a page, `/notifications`. Staff get the same list in the side
  sheet the staff screens already use, so they keep their place.
- Newest first, loaded in pages like every other list. Unread lines have a dot
  and heavier text, so it does not depend on colour, and "belum dibaca" for
  screen readers.
- Opening the list marks nothing. Tapping a line marks it read and opens its
  page. "Tandai semua dibaca" marks what was on screen, so one that arrives
  meanwhile stays unread.
- Empty: "Belum ada notifikasi."
- A failed load shows the usual error with a retry. A failed number shows no
  number and no error.

**The number refreshes** when the app opens, on every change of page, and on
returning to the app. Nothing runs in the background.

**The staff menu** shows "Pendaftaran (3)": pending Registrations plus Login
Requests in the branch chosen in the menu, or in all accessible branches when
none is chosen. The page's two tabs show their own numbers. On phones the menu
button shows a dot when the number is above zero, because the menu is closed
there. Only superadmins and branch admins see any of this. It refreshes like the
bell, and at once after approving or declining.

## Texts

Bell lines. `{…}` is filled in; names the church typed are never translated.

| Kind                | Indonesian                                                             | English                                                        | Opens       |
| ------------------- | ---------------------------------------------------------------------- | -------------------------------------------------------------- | ----------- |
| Booking confirmed   | Pendaftaran acara terkonfirmasi: {event}                               | Booking confirmed: {event}                                     | the Booking |
| Place free          | Tempat tersedia: {event} / Selesaikan sebelum {time}.                  | A place is free: {event} / Complete it before {time}.          | the Booking |
| Preaching scheduled | Anda dijadwalkan berkhotbah / {when} · {service} · {branch}            | You are scheduled to preach / …                                | the Service |
| Preaching changed   | Jadwal khotbah berubah / {before} → {after} · {branch}                 | Your preaching schedule changed / …                            | the Service |
| Preaching removed   | Anda tidak lagi dijadwalkan berkhotbah / {when} · {service} · {branch} | You are no longer scheduled to preach / …                      | nothing     |
| Addition approved   | Penambahan anggota keluarga disetujui: {name}                          | Adding a family member was approved: {name}                    | Me          |
| Addition declined   | Penambahan anggota keluarga ditolak: {name} / Alasan: {reason}         | Adding a family member was declined: {name} / Reason: {reason} | Me          |

- Publishing several Services at once stays one message per Speaker. The bell
  says "{count} ibadah, mulai {when}"; the email lists them all.
- "Pendaftaran acara" and "akses masuk" are the words the screens already use for
  Booking and login; the concept said "pemesanan".
- A preaching change that stays on one day repeats only the time.
- After the deadline of a free place has passed, its second line is dropped.

Email subjects:

| Email                  | Indonesian                                        | English                             |
| ---------------------- | ------------------------------------------------- | ----------------------------------- |
| Sign-in code           | Kode masuk GRII                                   | GRII sign-in code                   |
| Password code          | Kode kata sandi GRII                              | GRII password code                  |
| Email code             | Kode email GRII                                   | GRII email code                     |
| Registration approved  | Pendaftaran Anda disetujui                        | Your registration was approved      |
| Registration declined  | Pendaftaran Anda belum dapat disetujui            | Your registration was not approved  |
| Set your password      | Buat kata sandi Anda                              | Set your password                   |
| Login Request declined | Permintaan akses masuk Anda belum dapat disetujui | Your login request was not approved |
| Complete your Booking  | Selesaikan pendaftaran acara Anda                 | Complete your booking               |
| Waitlisted             | Anda masuk daftar tunggu                          | You are on the waitlist             |

The other five use the first line of their bell text. An approved or declined
addition also uses its bell text, because "your registration" is wrong for it.
The email about a free place now says when it must be completed; today it does
not.

## Calls I made (check these)

- **Kept 90 days**, read or not, then deleted daily. The Booking, Service or
  Registration itself stays; only the message goes.
- **Marking as read writes no audit row.** It changes nothing about the church's
  data and would fill the history with noise. Creating a notification writes
  none either, like a queued email today: the event behind it is audited.
- **Facts are fixed at the time of the event.** "Moved from 08:00 to 10:00" stays
  true even if the Service moves again. Only the language follows the screen.
- **Only what the line shows is stored**, plus the id of the page it opens; never
  a code, link token or amount.
- **A line only opens a page its reader may open.** Someone whose role has ended
  still sees the line, but it opens nothing.

## Data

New table `notifications`: `id` (UUID v7), `person_id`, `kind`, `data` (typed per
kind), `read_at` null, `created_at`. Indexes: person with id for the list, person
where unread for the number, `created_at` for the daily deletion. It joins the
short list of tables in `AGENTS.md` and `CLAUDE.md` whose rows are really deleted.

`registrations.locale`, `login_requests.locale` and `bookings.locale` are added
as the Phase 4 design describes.

## API

- One function takes the events and the caller's transaction, loads the
  receivers' emails and languages in one query, then writes the notifications and
  queues the emails. A rollback removes both.
- One typed text table per language holds the wording of emails and bell lines.
  The API returns finished lines in the language the web app sends. This is the
  one exception to "the API returns keys, never translated text": two copies of
  the wording could disagree. The list reloads when the language changes.
- A language without texts yet counts as Indonesian.
- `GET /me/notifications` (keyset pages: id, title, detail, path or none, read,
  time), `GET /me/notifications/unread`, `POST /me/notifications/:id/read`,
  `POST /me/notifications/read` with the newest id on screen. All act only on the
  signed-in person; someone else's id is 404.
- `GET /registrations/pending-count`, same roles, branch rules and filters as the
  two lists, so the number always equals what the lists show.
- A session that has ended must not send someone away from a public page just
  because the number was being refreshed.

## Testing

- **API:** every email in both languages, and who gets which language, as listed
  in the Phase 4 design; each event writes exactly one notification and one email;
  neither exists after a rollback; no code, Booking Guest or new Household ever
  creates one; a receiver without email gets only the notification; another
  person's list, number and read calls are refused; mark-all leaves a newer one
  unread; deletion at 90 days; the pending number per role and branch, equal to
  the lists, moot Login Requests left out.
- **Browser:** a waitlisted Member sees the number, opens the list, taps the line
  and lands on the Booking, and the number drops; switching language changes old
  lines; a second person on the same device sees none of the first one's; a branch
  admin declines a Registration and the menu number drops; an ended session on a
  public page stays there.
- **Layout:** both headers and the list at 360px and at 200% text, in both
  languages. The member header on Me also holds "Keluar" and may take two rows.

## Build order

1. Emails in Indonesian and English, with each receiver's language.
2. Notifications stored and served, for the seven kinds above.
3. The bell and the list, for members and staff.
4. The number of waiting Registrations and Login Requests.

One plan in `docs/plans/` covers all four; each can be merged on its own.

## Left to the builder

- Names of files, components and message keys, and the wording inside emails.
- How the bell and the menu share the refresh.
