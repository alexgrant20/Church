# Phase 2 Design: Pastors, the Church Schedule, the Warta, and Photos

Status: draft, 2026-12-09, checked by a builder review. Builds on `2026-12-08-phase-1-design.md`;
everything there still holds unless this document changes it. Terms follow
`GLOSSARY.md`.

## Why

Each branch runs regular services (Sunday worship, Wednesday prayer, Saturday
youth) whose times and speakers are set by branch staff and published today in
a weekly warta: a spreadsheet embedded on the branch website
(`pusat.grii.org/publikasi/warta`) that is dense, cuts columns off on a laptop
and is hard to use on a phone. The same sheet is printed with the ringkasan
(sermon summary) every Sunday.

Phase 2 moves that into the app. Admins plan a quarter of services in one
sitting from a weekly template, pastors log in to see where they preach and
write the summary afterwards, and members (and guests) read one clear warta
page per branch, on a phone or printed. Profile photos come in the same phase
so people and speakers have a face next to their name.

## Goals

1. A branch admin plans services and speakers up to about 13 weeks ahead
   without retyping the weekly pattern.
2. A speaker cannot be booked on two overlapping services, at any branch.
3. A pastor logs in, sees their upcoming services, and writes the summary of a
   service they led.
4. Anyone, with or without a login, reads a branch's warta: this week's
   services, current announcements, and recent summaries, on a phone or
   printed on A4.
5. Members and staff have a profile photo, uploaded safely.

## Non-goals

- Confirmation by the speaker. Assigning only notifies them.
- Approval by the speaker's home branch for a service elsewhere.
- Worship check-in, attendance, serving teams, events, and the group admin
  role (later phases).
- Numbered warta issues and a server-generated PDF.
- Translating summaries and announcements (later: machine translation).
- WhatsApp notifications.
- Photos of anything except people.

## Anti-goals

- A child's photo visible to anyone outside their household and branch staff.
- An uploaded file served or stored as sent: it is always decoded and
  re-encoded.
- A pastor able to change register data.
- A deleted or empty-speaker draft showing on the public schedule.

## Decisions made by the user

1. Each branch has regular services. A **branch admin** sets them up with a
   weekly day and time; times differ per service and per branch.
2. The weekly pattern is only a **template**. It creates **draft** dated
   services; the admin places a speaker on each and **submits**. A draft left
   without a speaker is never published: that is how a week "does not
   happen". There is no cancel action; a removed date simply disappears.
3. A single date can be **moved** to another date or time, and **one-off**
   services (e.g. Christmas Eve) are created without a template.
4. The **speaker** of a service is one of: a pastor, another staff member, or
   an **outside guest pastor** with no login, entered by name.
5. `pastor` is a **staff login role** with one **home branch**. A pastor may
   preach at another branch; any branch admin may assign them there.
6. The only check on assignment is **no double booking**: a speaker cannot be
   on two services whose times overlap, at any branch.
7. Assigning a staff speaker **emails** them. No confirmation.
8. An **Ibadah Gabungan** (joint service) is created by the **host branch's
   admin**, who picks which branches take part. It shows on each taking-part
   branch's schedule. Taking-part branches simply leave their own drafts that
   day without a speaker.
9. Planning works a **month or a quarter** at a time.
10. Pastors get **read-only** access to their home branch's register.
11. A service has: name, date, start and end time, language, room or location,
    worship leader (liturgis), speaker, sermon title and Bible passage, and a
    **formatted** summary.
12. The **summary** goes live as soon as it is saved. The speaker writes it
    for their own service; the branch admin may write or edit any summary in
    their branch, including for guest pastors.
13. Summaries and the schedule are **public**, readable by members and
    guests.
14. A simple **warta** per branch: the generated schedule plus announcements
    written by the branch admin. It must **print**.
15. **Profile photos** for members and staff. Upload rights follow the edit
    rules: self, an adult for a household member under 17, the branch admin
    for anyone in their branch.
16. A photo is visible to the person's **household** and **branch staff**
    (admins and pastors). A staff speaker's photo is also shown **publicly**
    next to their name on the schedule and warta.
17. Photos are **sanitized** by re-encoding, **compressed**, stored **on the
    VPS disk**, with a **thumbnail**. Uploads are at most **5 MB**.

## Approaches (chosen by the user)

1. **Template to dated services.**
   - **A (chosen):** the template creates real draft rows; a daily job keeps
     drafts about 13 weeks ahead. Each date is its own row the admin fills,
     moves or removes.
   - B: compute dates on the fly from a repeat rule plus exception rows.
     Harder to reason about, and the speaker, room and summary still need a
     row per date. Rejected.
2. **Formatted summaries.**
   - **A (chosen):** Markdown, written with a small toolbar (bold, italic,
     headings, lists, quote). Stored as text, rendered with raw HTML disabled
     and sanitized. Prints well and suits later machine translation.
   - B: a rich-text editor (e.g. TipTap) saving HTML. Heavier dependency;
     pasting from Word brings messy formatting. Rejected.
3. **Print.**
   - **A (chosen):** a print stylesheet on the same warta page; the browser
     prints A4 or saves a PDF.
   - B: the server renders a PDF. Needs a PDF engine on the VPS and a second
     layout. Rejected.

## Calls I made (check these)

- **Drafts are created per template, not per branch:** each template creates
  its own draft for each matching date. Each template records
  `generated_until`; the job only creates dates after it, so a draft the
  admin removed or moved never comes back.
- **"Changed by hand"** means any edit to a draft in the grid, including
  setting a speaker or worship leader. Editing a template (time, weekday,
  room, language, length) soft-deletes its future drafts that are neither
  published nor changed by hand and creates them again from the new pattern.
  Removing a template does the same soft-delete and creates nothing more.
  Published or hand-changed services are never touched by a template.
- **13 weeks ahead**, created by the existing scheduled-job runner once a day
  and right after a template is created or changed.
- **Clashes count drafts too:** any non-removed service with a staff speaker,
  draft or published, takes part in the overlap check, so a second admin
  sees the clash while planning, not at Submit.
- **Emails go out on publish, not on draft.** One Submit sends each speaker
  one email listing all their newly published services. A later change to the
  date or time of a published service, taking the speaker off it, or removing
  it sends that speaker one email each.
- **Submit** publishes every selected draft that has a speaker. A published
  service can still be edited; removing a speaker from it, or removing it,
  takes it off the schedule.
- **End time** is required. A template has a default length; a one-off service
  sets its own. The overlap check uses `[start, end)` in absolute time, so it
  works across branches in different time zones.
- **Guest pastor** is free text on the service (name, optional church), not a
  person in the register. The clash check does not apply to guests.
- **Worship leader** is free text too, so it can be a member or a guest.
- **Language** is one of `id`, `en`, `zh` (Indonesian, English, Mandarin).
- **A joint service** has one host branch that owns and edits it. Taking-part
  branches see it read-only on their admin grid and on their warta.
- **Announcements** have a title, a Markdown body, optional event date, optional
  link, and a show-from / show-until date. There are no numbered issues: the
  warta page always shows what is current. A branch admin manages their own
  branch's announcements.
- **Warta page** (`/warta/<branch code>`, public): services from today to the
  end of the coming Sunday-to-Saturday week, current announcements, and
  summaries of the past 14 days. Each summary also has its own page.
- Guests (outside speakers) get no email.
- **Pastor without email** cannot exist: a pastor logs in, so they have one.
- **Photos:** the browser crops to a square and shrinks before upload, and
  always sends JPEG (the canvas re-encodes whatever the phone gave it,
  including HEIC on iPhone Safari). The server accepts only JPEG, PNG and
  WebP, because sharp's prebuilt binaries cannot decode HEIC; it still
  trusts nothing from the browser.
- **Pastors use the staff screens** with the same login as everyone. A
  person may hold `pastor` at one branch only (partial unique index on
  `person_id where role = 'pastor'`), and may also hold `branch_admin`.
  A pastor-only login lands on "My services"; their own member profile stays
  in the member screens, like any staff member's.

## Data

Phase 0 and 1 conventions apply (uuid v7, `created_at`/`updated_at`, soft
delete, snake_case, audit row per mutation).

| Table | Change | Indexes and checks |
| --- | --- | --- |
| `role_assignments` | `staff_role` enum gains `pastor` (branch-scoped like `branch_admin`) | existing check `(role = 'superadmin') = (branch_id is null)` covers it; unique `person_id where role = 'pastor' and deleted_at is null` |
| `service_templates` | new: `branch_id` FK, `name` varchar(100), `weekday` smallint (0 = Sunday), `start_time` time, `duration_minutes` smallint, `language` enum, `location` varchar(150) null, `generated_until` date, `deleted_at` | index `(branch_id)` |
| `services` | new: `branch_id` FK (host), `template_id` FK null, `name`, `starts_at` timestamptz, `ends_at` timestamptz, `language`, `location` null, `worship_leader` varchar(150) null, `speaker_person_id` FK null, `guest_speaker_name` varchar(150) null, `guest_speaker_church` varchar(150) null, `sermon_title` varchar(200) null, `bible_passage` varchar(200) null, `summary` text null, `summary_updated_at` null, `status` enum (`draft`, `published`), `edited` boolean (changed by hand, so template edits skip it), `deleted_at` | `(branch_id, starts_at, id)`; `(speaker_person_id, starts_at)`;  check `ends_at > starts_at`; check not both speaker kinds; check `published` has a speaker; exclusion constraint on `speaker_person_id` with `tstzrange(starts_at, ends_at)` `&&` where not deleted (needs `btree_gist`) |
| `service_branches` | new: `service_id` FK, `branch_id` FK — the taking-part branches of a joint service (host not repeated) | PK `(service_id, branch_id)`; index `(branch_id)` |
| `announcements` | new: `branch_id` FK, `title` varchar(200), `body` text (Markdown), `event_date` date null, `link_url` varchar(500) null, `show_from` date, `show_until` date, `deleted_at` | `(branch_id, show_until)`; check `show_until >= show_from`; `link_url` must be `https://` |
| `attachments` | new: `owner_type` enum (`person_photo`), `owner_id` uuid, `file_key` uuid (filename on disk), `thumb_key` uuid, `mime` varchar(50), `bytes` int, `width` smallint, `height` smallint, `uploaded_by_person_id` FK, `deleted_at` | unique `(owner_type, owner_id) where deleted_at is null`; index `(owner_id)` |

Clash rule: the exclusion constraint is the source of truth (a race between two
admins cannot slip past it); the service checks first only to give a friendly
error naming the other service.

Audit actions added: `service_template.created/updated/removed`,
`service.created/updated/published/removed`, `service.summary_updated`
(diff stores `{ summary: { changed: true } }`, not the text),
`announcement.created/updated/removed`, `person.photo_set/removed`,
`role.assigned/removed` already exist and now cover `pastor`.

## Roles and scoping

- `getAccessibleBranchIds(actor)` stays the **write** scope: superadmin or
  `branch_admin` branches. Pastors get nothing from it, so every existing write
  path keeps them out with 404.
- New `getReadableBranchIds(actor)`: write scope plus the pastor's home branch.
  The person list, person detail and history reads use it.
- A pastor may edit a service only to set its sermon title, Bible passage and
  summary, and only when they are its speaker.
- A superadmin gives the `pastor` role on the existing staff screen.

## Flows

1. **Template.** Admin adds "Kebaktian Umum 1, Sunday 08:00, 120 min,
   Indonesian, Auditorium". Drafts appear for the next 13 weeks.
2. **Plan a quarter.** The planning grid shows dates down the side and the
   branch's services across. The admin picks a speaker per cell (search
   staff across branches, or type a guest), sets the worship leader, and
   submits. Drafts with a speaker publish; empty ones stay hidden. A clash is
   shown on the cell with the other service's branch, name and time.
3. **Move or remove one date.** Edit the service's date or time (re-checks
   clashes, emails the speaker), or remove it.
4. **One-off service.** "New service" with no template.
5. **Joint service.** The host admin creates a one-off service and ticks the
   taking-part branches. It appears on their grids (read-only) and warta.
6. **Pastor.** Logs in, lands on "My services": upcoming and past services
   they speak at, any branch. Opens one to fill in the sermon title and
   passage beforehand, and the summary afterwards. Saving publishes.
7. **Warta.** Public page per branch, phone-first; a Print button uses the
   print stylesheet (A4, two columns, no navigation, brand header).
8. **Photo.** On the profile (member) or the person page (admin): pick an
   image, crop square in the browser, upload. Shown as a round avatar.

## Photos: pipeline

1. Accept `image/jpeg`, `image/png`, `image/webp`, up to **5 MB**,
   decided by the file's magic bytes, not its name or the claimed type.
2. Decode with `sharp` (libvips); a file that fails to decode is rejected.
   Limit input pixels (e.g. 40 MP) against decompression bombs.
3. Re-encode from pixels: auto-rotate by EXIF, then strip all metadata
   (including GPS). Write a 512 px and a 128 px WebP.
4. Store in `UPLOAD_DIR` (env, e.g. `/var/lib/grii/uploads/`), outside the
   web root, named by random UUID. Write to a temp name, then rename, so a
   crash leaves no half file. Insert the `attachments` row and soft-delete
   the old one in one transaction.
5. Serve only through the API (`GET /api/people/:id/photo?size=thumb|full`)
   after the visibility check, with `Content-Type: image/webp`,
   `X-Content-Type-Options: nosniff`, and private caching. Public speaker
   photos come from the public schedule endpoint's own photo route, which
   checks that the person is the speaker of a published service.
6. Removed photos stay on disk (soft delete). The nightly backup also copies
   `UPLOAD_DIR`.

## API (outline)

- Staff, branch-scoped: templates CRUD; services list by range (grid), create,
  update, remove, bulk publish; announcements CRUD; speaker search.
- Pastor: `GET /api/me/services`; `PATCH /api/services/:id/sermon` (title,
  passage, summary).
- Public, no login: `GET /api/public/branches/:code/warta`,
  `GET /api/public/services/:id`, speaker photo route.
- Photos: `PUT /api/people/:id/photo` (multipart), `DELETE`, `GET`.

## Screens

- Admin: Services (planning grid, 3 months, keyset by date), Templates,
  Announcements, person page photo.
- Pastor: My services, service sermon editor (Markdown toolbar), people
  (read-only).
- Member: profile photo; Warta link on home.
- Public: warta page, service page with summary, print view.

## Testing

- Unit: template to draft dates across a time-zone boundary and a DST-free
  zone; overlap rule; Markdown rendering strips raw HTML and `javascript:`
  links; photo pipeline rejects a non-image, an oversize file, a renamed
  file, and strips EXIF GPS.
- Integration: exclusion constraint blocks a concurrent double booking; a
  draft without speaker never shows publicly; template edit skips hand-edited
  and published services; pastor reads register but every write is 404; pastor
  edits only their own service's sermon; joint service visible on taking-part
  branches only; photo visibility (household, branch staff, public only for a
  published speaker); audit rows for each mutation, summary diff without text.
- E2E: create a template, plan and publish a month, see the clash error, a
  pastor writes a summary, a guest opens the warta and prints it; a member
  uploads a photo.

## Left to the builder

- Module split: probably `modules/schedule/` (with `template/`, `service/`),
  `modules/warta/`, `modules/attachment/`, following the phase 1 layout.
- Markdown library (prefer a small one with HTML disabled, e.g. `marked` plus
  a sanitizer, or `markdown-it` with `html: false`).
- Email copy in base-locale English messages.
- Grid layout details within the admin `DESIGN.md`.
- Plans: about four, in this order: pastor role and read scope; templates,
  services and joint service; speakers, clash check, email and My services;
  summaries, announcements, warta, print, and photos (photos may be a fifth
  plan).
