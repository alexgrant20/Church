# Phase 2 C: Announcements, Public Bulletin and Home, and Photos (API) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Branch admins write Announcements (optionally shown on other branches); anyone reads a branch's Bulletin, Home data, Worship lists, and a service's Sermon Summary without logging in; people get a sanitized, compressed profile photo with a thumbnail, shown only to those allowed.

**Architecture:** `modules/announcement/` for CRUD; `modules/bulletin/` for the public read endpoints (bulletin, home, worship lists, service page, branch list) under `/api/public`; `modules/attachment/` for photos: a pure `processPhoto` (sharp) pipeline, a disk store under `UPLOAD_DIR`, and per-owner access checks. Markdown is stored as typed and rendered only in the browser through the sanitizer from plan D; the API only bounds its length.

**Tech Stack:** as phase 1 API, plus `sharp` (libvips, prebuilt binaries; no HEIC).

**Spec:** `docs/specs/2026-12-09-phase-2-design.md` (Decisions 13–19, Calls "Announcements", "Bulletin page", "Home", "Guest branch choice", "Photos", Data `announcements`/`announcement_branches`/`attachments`, Photos: pipeline, API). Depends on plan A (`getReadableBranchIds`) and plan B (services, speakers, summaries).

## Global Constraints

- All phase 1 API constraints hold. Public endpoints need no actor and return only published, live data.
- Code and copy say **bulletin** (`/api/public/branches/:code/bulletin`), never warta.
- Announcement: title ≤ 200, body Markdown ≤ 20,000, `eventDate` optional, `linkUrl` optional `https://…` ≤ 500, `showFrom` ≤ `showUntil`, at most 180 days apart. "Current" = `show_from ≤ today ≤ show_until` in the **viewing branch's** time zone.
- Bulletin week = today … the coming Saturday (branch time zone; on a Sunday, Sunday … Saturday). Summaries shown: published services of the branch (host or taking part) with a summary, `starts_at` within the past 14 days, newest first.
- Home: `nextService` (first published service from now, the branch's or a joint one it takes part in), up to 3 current announcements (newest `show_from` first), `latestSummary` (newest published service with a summary, past 60 days), with `branch { code, name, timezone }`.
- Photo upload: at most **5 MB** (5,242,880 bytes); format decided by sharp's header read: `jpeg`, `png`, `webp` only; `limitInputPixels: 40_000_000`; `.rotate()` then resize cover to **512×512** and **128×128**, WebP quality 80, all metadata stripped (sharp default; never call `withMetadata`). Errors: `fields.photo = 'error_photo_too_large' | 'error_photo_type' | 'error_photo_unreadable'`.
- Files: `UPLOAD_DIR/<uuid>.webp`, written as `<uuid>.webp.tmp` then renamed; never the uploaded name. Rows in `attachments` (`owner_type = 'person_photo'`); one live row per person.
- Who uploads or removes a person's photo: the person themselves, an Adult in the same household for a member under 17 (phase 1 `canEditPerson`), or write scope over the person's Home Branch.
- Who sees it: the person, anyone in the same live household, anyone whose `getReadableBranchIds` covers the person's Home Branch (superadmin, branch admin, pastor). Publicly only when the person is the staff speaker of a live published service, and only through the public speaker route.
- Photo responses: `Content-Type: image/webp`, `X-Content-Type-Options: nosniff`, `Cache-Control: private, max-age=3600` (public speaker route: `public, max-age=3600`); `ETag` = attachment id.
- Audit: `announcement.created/updated/removed`, `person.photo_set` (diff `{ photo: { changed: true } }`), `person.photo_removed`.

## Review Focus

- **A PNG renamed `photo.jpg` with an embedded script in a text chunk** → stored output is a plain WebP with no text chunks; a `.svg` or a PDF renamed `.jpg` → `error_photo_type`. Test in Task 4.
- **A 20,000×20,000 PNG of 2 MB (decompression bomb)** → `error_photo_unreadable` without exhausting memory. Test in Task 4.
- **A guest guessing `/api/people/<child id>/photo`** → 401, and the public speaker route for that child → 404. Test in Task 5.
- **An announcement from Pusat ticked for KBJ, viewed on KBJ's bulletin in another time zone** → shown on the right local days. Test in Task 2.
- **A crash between writing the file and committing the row** → no row points at a missing file; leftover `.tmp` files only. Test in Task 4.

---

## File Structure

```
apps/api/drizzle/0008_announcements.sql, 0009_attachments.sql
apps/api/src/db/schema/announcement.ts, attachment.ts
packages/shared/src/announcement.ts, bulletin.ts (public payload types), photo.ts (error codes)
apps/api/src/config.ts                          UPLOAD_DIR
apps/api/src/modules/announcement/{repository,service,routes}.ts, announcement.int.test.ts
apps/api/src/modules/bulletin/{repository,service,routes}.ts, bulletin.int.test.ts
apps/api/src/modules/attachment/
  process.ts, process.test.ts                   processPhoto(bytes) → { full, thumb, width, height }
  store.ts                                       writeFiles / readFile on UPLOAD_DIR
  {repository,service,routes}.ts, photo.int.test.ts
apps/api/src/modules/attachment/fixtures/       small test images (jpeg, png with text chunk, svg, pdf, bomb.png)
deploy/grii-backup.service, deploy/README.md, deploy/Caddyfile
```

---

### Task 1: Announcements

**Files:** Create `db/schema/announcement.ts`, `packages/shared/src/announcement.ts` (+ test), `modules/announcement/*`; generate `drizzle/0008_announcements.sql`.

**Interfaces:**

- Produces tables `announcements`, `announcement_branches` per spec Data; index `(branch_id, show_until)`; checks `announcements_show_order`, `announcements_link_https` (`link_url is null or link_url like 'https://%'`).
- Produces shared `announcementInput { title, body, eventDate?, linkUrl?, showFrom, showUntil, alsoBranchIds?: uuid[] }`.
- Produces API (write scope of the owning branch): `GET /branches/:id/announcements?cursor` (keyset by `(show_until desc, id)`, own only, includes `alsoBranches: { id, name }[]`), `POST /branches/:id/announcements`, `PATCH /announcements/:id` (with `updatedAt`), `DELETE /announcements/:id`.
- [ ] **Step 1: Failing tests:** `showUntil` before `showFrom` → `error_invalid`; 181 days → `error_invalid`; `linkUrl 'http://x'` → `error_invalid`; Pusat admin creates one with `alsoBranchIds [KBJ]` → KBJ admin's list does **not** include it (KBJ cannot edit) and KBJ `PATCH` → 404; audit `announcement.created` with `alsoBranchIds` in the diff.
- [ ] **Step 2–4:** FAIL → implement → `bun run test` PASS. **Step 5: Commit** `feat(api): announcements`.

### Task 2: Public bulletin, home, worship, service, and branch list

**Files:** Create `modules/bulletin/*`, `packages/shared/src/bulletin.ts`; modify `app.ts`.

**Interfaces:**

- Consumes plan B services (`services`, `service_branches`), Task 1 announcements.
- Produces API (public, prefix `/public`):
  - `GET /public/branches` → `[{ code, name }]` ordered by name (all live branches; small list).
  - `GET /public/branches/:code/bulletin` → `{ branch, week: { from, to }, services: PublicService[], announcements: PublicAnnouncement[], summaries: SummaryTeaser[] }`.
  - `GET /public/branches/:code/home` → `{ branch, nextService: PublicService | null, announcements: PublicAnnouncement[] (≤3), latestSummary: SummaryTeaser | null }`.
  - `GET /public/branches/:code/services?when=upcoming|past&cursor&limit` → keyset `{ items, nextCursor }`; `past` returns only services with a summary.
  - `GET /public/services/:id` → `PublicService & { sermonTitle, biblePassage, summary, summaryUpdatedAt }` or 404 if not published and live.
- `PublicService = { id, name, startsAt, endsAt, timezone, language, location, worshipLeader, hostBranchName, joint, speaker: { name, photoUrl: string | null, visiting: boolean } | null }`. `photoUrl` = `/api/public/speakers/<personId>/photo?size=thumb` when the staff speaker has a live photo, else null; never a person id for a Visiting Speaker.
- Every list is one query plus at most one `inArray` per related table (no N+1); unknown or removed branch code → 404.
- [ ] **Step 1: Failing tests:** a draft never appears on any public endpoint; a joint service hosted by Pusat with KBJ taking part appears on KBJ's bulletin with `joint: true` and not on BDG's; an announcement ticked for KBJ appears on KBJ's bulletin; on a Sunday in `Asia/Jakarta` the week runs Sunday … Saturday; a summary from 15 days ago is not on the bulletin but is in `services?when=past`; `/public/services/<draft id>` → 404; the payload of a Visiting Speaker service has `speaker.photoUrl === null` and no person id anywhere (`JSON.stringify` does not contain the speaker's absent id field).
- [ ] **Step 2–4:** FAIL → implement → PASS. **Step 5: Commit** `feat(api): public bulletin, home, and worship endpoints`.

### Task 3: Photo pipeline and store

**Files:** Create `modules/attachment/process.ts`, `process.test.ts`, `store.ts`, `fixtures/*`; modify `config.ts` (`UPLOAD_DIR: z.string().min(1).default('./uploads')`), `.env.example`, `.env.test` (`UPLOAD_DIR=./.uploads-test`), `.gitignore`; `bun add sharp` in `apps/api`.

**Interfaces:**

- Produces `processPhoto(bytes: Uint8Array): Promise<{ full: Buffer; thumb: Buffer; width: number; height: number }>` throwing `ValidationError({ photo: … })` per Global Constraints; size check first (before sharp), then `sharp(bytes, { limitInputPixels: 40_000_000, failOn: 'error' }).metadata()` for `format`, then decode/rotate/resize.
- Produces `writePhotoFiles(full, thumb): Promise<{ fileKey: string; thumbKey: string }>` (random `crypto.randomUUID()`, `.tmp` then `rename`) and `photoPath(key): string`.
- [ ] **Step 1: Failing tests** (unit, fixtures committed, each under 50 KB except where noted): a JPEG with EXIF GPS and orientation 6 → output WebP 512×512, `sharp(out).metadata()` has no `exif`, `icc`, `xmp`, and the image is upright (fixture has a red top edge after rotation: sample pixel `(256, 2)` is red); a PNG with a `tEXt` chunk containing `<script>` → output bytes do not contain `script`; an SVG renamed `.jpg` → `error_photo_type`; a PDF → `error_photo_type`; a HEIC sample → `error_photo_type`; 5,242,881 bytes → `error_photo_too_large`; `bomb.png` (20,000×20,000, generated by the test with sharp at run time, not committed) → `error_photo_unreadable`; truncated JPEG → `error_photo_unreadable`.
- [ ] **Step 2–4:** FAIL → implement → PASS. **Step 5: Commit** `feat(api): sanitize and compress photos`.

### Task 4: Photo upload, remove, and serve

**Files:** Create `db/schema/attachment.ts`, `modules/attachment/{repository,service,routes}.ts`, `photo.int.test.ts`; migration `0009_attachments.sql`; modify `app.ts`.

**Interfaces:**

- Produces table `attachments` per spec Data (`owner_type` enum `attachment_owner` = `['person_photo']`), unique live `(owner_type, owner_id)`.
- Produces API: `PUT /people/:id/photo` (multipart field `photo`), `DELETE /people/:id/photo`, `GET /people/:id/photo?size=thumb|full` (signed in), `GET /public/speakers/:personId/photo?size=thumb|full`. `PUT` returns `{ photoUrl }`.
- `setPhoto(actor, personId, bytes)`: authorize (Global Constraints) → `processPhoto` → `writePhotoFiles` → one transaction: soft-delete the old row, insert the new one, audit `person.photo_set`. If the transaction fails, unlink the two new files (best effort). Old files stay on disk.
- Person payloads that already exist (staff person detail, member household) gain `photoUrl: string | null` (`/api/people/<id>/photo?size=thumb`), loaded with one `inArray` per list.
- [ ] **Step 1: Failing tests:** member uploads own photo → 200, two files exist in `UPLOAD_DIR`, audit `person.photo_set` with `{ photo: { changed: true } }`; Adult uploads for their 10-year-old → 200; for their 20-year-old → 404; branch admin of the person's branch → 200; another branch's admin → 404; replace → the old row soft-deleted, one live row; `DELETE` → no live row, `GET` → 404; a failing insert (simulate by uploading for a removed person) leaves no new file behind.
- [ ] **Step 2–4:** FAIL → implement → PASS. **Step 5: Commit** `feat(api): upload, replace, and remove profile photos`.

### Task 5: Photo visibility

**Files:** Extend `modules/attachment/service.ts`, `photo.int.test.ts`.

**Interfaces:** `canSeePhoto(actor, person): boolean` per Global Constraints; public route checks one query: a live published service with `speaker_person_id = :personId`.

- [ ] **Step 1: Failing tests:** the person → 200; household member (adult or child) → 200; a member of another household in the same branch → 404; pastor of that branch → 200; pastor of another branch → 404; no session → 401; public speaker route for a pastor on a published service → 200 with `Cache-Control: public…`; for a member who never spoke, or a speaker of only drafts → 404; response headers `Content-Type: image/webp` and `X-Content-Type-Options: nosniff`.
- [ ] **Step 2–4:** FAIL → implement → PASS. **Step 5: Commit** `feat(api): who may see a photo`.

### Task 6: Deploy — uploads folder, body limit, backup

**Files:** Modify `deploy/grii-backup.service`, `deploy/README.md`, `deploy/Caddyfile` (or the Caddy block in the README if there is no file).

- [ ] **Step 1:** Backup: after the `pg_dump`, `tar -czf /var/backups/grii/uploads-$(date +%%F).tar.gz -C /var/lib/grii uploads` and prune `uploads-*.tar.gz` older than 14 days like the dumps.
- [ ] **Step 2:** README: create `/var/lib/grii/uploads` owned by the API user, mode 750, `UPLOAD_DIR=/var/lib/grii/uploads`; Caddy `request_body { max_size 6MB }` on `/api/people/*/photo`; sharp needs no system packages on Ubuntu x64 (prebuilt).
- [ ] **Step 3:** `systemd-analyze verify deploy/grii-backup.service` where available, else review by eye. **Step 4: Commit** `chore(deploy): back up uploads, limit photo body size`.
