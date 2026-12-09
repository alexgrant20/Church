# Phase 2 E: Web Staff Screens (Schedule, Announcements, Pastor) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Branch admins manage Service Templates, plan and publish a quarter on the planning grid, create one-off and Joint Services, and write Announcements; pastors land on My services and write Sermon Summaries; staff see and change people's photos; a superadmin grants the pastor role.

**Architecture:** New feature folders `lib/features/schedule/` and `lib/features/announcements/`, routes under `(admin)/services`, `(admin)/services/templates`, `(admin)/announcements`, `(admin)/my-services`. Built only from the shared components of plan D and the phase 0/1 components. Sections in the staff sidebar depend on roles.

**Tech Stack:** as phase 1 web.

**Spec:** `docs/specs/2026-12-09-phase-2-design.md` (Flows 1–6, 9, Screens "Admin" and "Pastor"). Design: `(admin)/DESIGN.md` §7–9 (written in plan D Task 1) and the approved screenshots in `docs/design/phase-2/`. Depends on plans A, B, C (Tasks 1, 4) and D.

## Global Constraints

- All phase 1 web constraints hold (staff density, Paraglide strings, no raw controls in routes, loading/empty/error states, AlertDialog for destructive actions).
- Copy uses the glossary words: Service, Service Template, Speaker, Visiting Speaker, Joint Service, Sermon summary, Announcement, Bulletin.
- Sidebar: branch admin / superadmin → People, Registrations, Services, Announcements (+ Branches, Staff for superadmin); pastor → My services, People. Someone with both gets the union, My services first.
- Landing after login: any `superadmin` or `branch_admin` role → `/people`; only `pastor` → `/my-services`; no role → `/` (member Home, plan F).
- Dates and times on every staff screen are shown in the **service's branch** time zone with the zone's short name when it differs from the viewer's branch ("08:00 WIT").
- The planning grid loads one range (≤ 98 days) per request; moving the range loads the next request. No full-table loads.
- Clash answers (`409 error_speaker_busy`) show "Already speaking at {branch} · {service} · {time}" under the speaker field and keep the form open.

## Review Focus

- **Admin publishes while another admin just put the same pastor on a clashing service** → the publish of that one cell fails with the clash message, the rest publish, the footer count updates. Test in Task 3.
- **A pastor-only login opens `/people/<id>/edit` by URL** → the page shows the API's "Not found" state, not a broken form. Test in Task 5.
- **Editing a Joint Service hosted elsewhere** → the side sheet opens read-only with "Hosted by {branch}" and no Save. Test in Task 3.
- **Leaving the sermon editor with unsaved text** → a "Discard changes?" AlertDialog. Test in Task 5.
- **Grid at 1280px with 9 services across** → horizontal scroll inside the grid frame, the date column and the publish footer stay visible. Test in Task 2.

---

## File Structure

```
apps/web/src/lib/features/schedule/
  schedule.ts              API calls, gridRows(items, from, to, timezone) grouping helper
  schedule.test.ts
  PlanningGrid.svelte, ServiceSheet.svelte, SpeakerField.svelte, TemplateForm.svelte, TemplateList.svelte,
  JointBranchesField.svelte, PublishBar.svelte, MyServiceRow.svelte, SermonForm.svelte
apps/web/src/lib/features/announcements/
  announcements.ts, AnnouncementForm.svelte, AnnouncementRow.svelte
apps/web/src/lib/features/people/PersonPhoto.svelte      Avatar + PhotoCropper + remove, staff density
apps/web/src/lib/components/staff-sections.ts            role-based sections
apps/web/src/lib/api/sign-out.ts                         landingPath with pastor
apps/web/src/routes/(admin)/services/+page.svelte, services/templates/+page.svelte,
  announcements/+page.svelte, my-services/+page.svelte, my-services/[id]/+page.svelte
apps/web/src/lib/features/staff/GrantRoleForm.svelte     role choice gains Pastor
apps/web/messages/en.json
apps/web/e2e/specs/schedule.spec.ts, announcements.spec.ts, pastor.spec.ts
```

---

### Task 1: Navigation, landing, and the pastor grant

**Files:** Modify `staff-sections.ts`, `sign-out.ts`, `GrantRoleForm.svelte`, `staff.ts`, `en.json`; unit `staff-sections.test.ts`; e2e `pastor.spec.ts`.

**Interfaces:**

- Produces `staffSections(roles: { role: string }[])` (replaces the boolean parameter; update every caller) per Global Constraints; `landingPath(roles)` per Global Constraints.
- `GrantRoleForm`: role options Superadmin / Branch admin / Pastor; Pastor and Branch admin need a branch.
- [ ] **Step 1: Failing tests:** unit — pastor only → hrefs `['/my-services','/people']`; pastor + branch admin → `['/my-services','/people','/registrations','/services','/announcements']`; `landingPath([{ role: 'pastor' }]) === '/my-services'`. e2e — superadmin grants Pastor at a branch → the staff list shows "Pastor · {branch}"; that person logs in and lands on My services.
- [ ] **Step 2–4:** FAIL → implement → PASS. **Step 5: Commit** `feat(web): pastor role, sections, and landing`.

### Task 2: Service Templates and the planning grid (read)

**Files:** Create `schedule.ts`, `schedule.test.ts`, `TemplateForm.svelte`, `TemplateList.svelte`, `PlanningGrid.svelte`, `routes/(admin)/services/+page.svelte`, `services/templates/+page.svelte`; e2e `schedule.spec.ts`.

**Interfaces:**

- Consumes plan B `GET/POST/PATCH/DELETE` templates and `GET /branches/:id/services?from&to`; plan D `GridCell`.
- `gridRows(items: GridService[], from: string, to: string, timezone: string): { date: string; cells: Map<columnKey, GridService> }[]` — column key is `templateId` or, for one-offs and joint services, the service id; columns ordered by template weekday/time then one-offs by start.
- Templates page: list + side-sheet form (name, weekday, start time, length, language, location). Delete → AlertDialog "Remove the template {name}? Its future empty drafts are removed; published services stay."
- Services page: range picker (this week + 12, previous/next 4 weeks), `BranchSwitcher` for superadmin, `PlanningGrid`.
- [ ] **Step 1: Failing tests:** unit — `gridRows` puts two templates' Sunday drafts on one row, a one-off Christmas Eve service in its own column, skips dates with no services. e2e — create a Sunday 08:00 template → grid shows 13 "Add speaker" cells; style audit at 1280 with 9 columns (Review Focus).
- [ ] **Step 2–4:** FAIL → implement → PASS. **Step 5: Commit** `feat(web): service templates and planning grid`.

### Task 3: Edit a cell, one-off and joint services, publish

**Files:** Create `ServiceSheet.svelte`, `SpeakerField.svelte`, `JointBranchesField.svelte`, `PublishBar.svelte`; extend `services/+page.svelte`; e2e `schedule.spec.ts`.

**Interfaces:**

- Consumes plan B `PATCH /services/:id`, `POST /branches/:id/services`, `DELETE /services/:id`, `POST /branches/:id/services/publish`, `GET /speakers?q=`.
- `SpeakerField`: a `SearchSelect` over `/speakers` (debounced 250 ms, shows name and "Pastor · {branch}") with a "Visiting Speaker" toggle that swaps in name + church text fields.
- `ServiceSheet`: name, date, start, end, language, location, worship leader, speaker; "Remove this date" (AlertDialog naming date and service). Read-only for `editable: false` with "Hosted by {branch}".
- "New service" button opens the sheet empty with `JointBranchesField` (checkbox list of other branches; picking any makes it a Joint Service).
- `PublishBar`: counts drafts with a speaker in the loaded range; "Publish {n} services" posts their ids; toast "{published} services published" and, if `skipped`, "{skipped} without a speaker stay as drafts".
- [ ] **Step 1: Failing e2e:** place a pastor on 3 Sundays and a Visiting Speaker on 1 → Publish 4 → cells show Published; put the same pastor on an overlapping one-off at another branch (second admin) → the clash message names the first service; a Joint Service hosted by Pusat shows read-only on KBJ's grid; remove a draft date → it disappears and does not return after reload.
- [ ] **Step 2–4:** FAIL → implement → PASS. **Step 5: Commit** `feat(web): plan, publish, and host joint services`.

### Task 4: Announcements

**Files:** Create `features/announcements/*`, `routes/(admin)/announcements/+page.svelte`; e2e `announcements.spec.ts`.

**Interfaces:** Consumes plan C Task 1. List (`InfiniteList`) of `AnnouncementRow` (title, show dates, "Also on {n} branches", status pill Current / Upcoming / Ended); side-sheet `AnnouncementForm` with `MarkdownEditor` (staff density), event date, link, show from / until (`DateField`), "Also show on" branch checkboxes. Remove → AlertDialog.

- [ ] **Step 1: Failing e2e:** create an announcement for next week ticked for KBJ → row shows Upcoming and "Also on 1 branch"; invalid `http://` link → field error; remove → gone.
- [ ] **Step 2–4:** FAIL → implement → PASS. **Step 5: Commit** `feat(web): announcements`.

### Task 5: My services, sermon editor, and staff photos

**Files:** Create `MyServiceRow.svelte`, `SermonForm.svelte`, `routes/(admin)/my-services/+page.svelte`, `my-services/[id]/+page.svelte`, `features/people/PersonPhoto.svelte`; modify the person detail page to show `PersonPhoto`, and the grid's `ServiceSheet` to link "Write summary" for past services; e2e `pastor.spec.ts`.

**Interfaces:**

- Consumes plan B `GET /me/services`, `PATCH /services/:id/sermon`; plan C photo endpoints; plan D `MarkdownEditor`, `Avatar`, `PhotoCropper`.
- My services: `Tabs` Upcoming / Past, each an `InfiniteList`; past rows without a summary show the "Summary missing" pill.
- Sermon page: title, passage, `SermonForm` (`MarkdownEditor` full width), Save → toast "Saved — visible on the bulletin"; unsaved changes guard with `beforeNavigate` + AlertDialog.
- `PersonPhoto`: Avatar 96, "Change photo" (PhotoCropper → `PUT`), "Remove photo" (AlertDialog); hidden when the actor cannot write (pastor).
- [ ] **Step 1: Failing e2e:** pastor logs in → My services shows a published service at another branch; writes a summary with a heading and a list → reload shows it rendered; navigating away with unsaved text asks to discard; pastor opens `/people/<id>` → no Edit, no Change photo; opens the edit URL → Not found state; branch admin uploads a photo for a person → Avatar shows the photo.
- [ ] **Step 2–4:** FAIL → implement → PASS. Run the style audit over every new screen (both themes, 1280 and 375). **Step 5: Commit** `feat(web): my services, sermon editor, staff photos`.
