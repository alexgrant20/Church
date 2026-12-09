# Phase 2 F: Web Home, Worship, Me, Bulletin, and Print Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Members and guests land on a Home dashboard, browse Worship (services and sermon summaries), read and print a branch's Bulletin and any summary, and members manage their profile photo under Me.

**Architecture:** Public and member screens share one shell (`MemberShell` with plan D's `BottomBar`). Home, Worship, Bulletin, and the service page read only the public endpoints of plan C, so guests and members see the same data; a member's branch comes from their Home Branch, a guest's from `localStorage`. Print uses the plan D print layer on the bulletin and service pages.

**Tech Stack:** as phase 1 web.

**Spec:** `docs/specs/2026-12-09-phase-2-design.md` (Decisions 13–18, Calls "Bulletin page", "Home", "Guest branch choice", Flows 7–9, Screens "Member and guest", "Public"). Design: `(member)/DESIGN.md` §2–3, §5–10 (plan D Task 1) and `docs/design/phase-2/`. Depends on plans C and D, and plan E Task 1 (`landingPath`).

## Global Constraints

- All phase 1 member-screen constraints hold (member density, 390px first, 48px targets, 56px full-width main action, labels wrap, toasts in plain words, 200% text size works).
- Routes: Home `/`, Worship `/worship`, service page `/worship/[id]`, Bulletin `/bulletin/[code]`, church picker `/choose-church`, Me `/me` (profile, photo, My household — the phase 1 household screen moves inside it; its sub-routes `/me/people/...`, `/me/add` stay).
- Guest branch: `localStorage['grii.branch']` = branch code only. Opening `/bulletin/[code]` sets it. A guest without one who opens `/` or `/worship` goes to `/choose-church`. A signed-in member always uses their Home Branch code (from the session) and never sees the picker.
- Bottom bar: Home, Worship, Me (guest: Sign in). No Events tab, no events block on Home.
- Every time is shown in the service's branch time zone; the bulletin shows its week as "Sun 7 – Sat 13 Feb 2027".
- Markdown is rendered only through plan D `MarkdownView`.
- Print: the bulletin prints services and announcements only; the service page prints one summary. Both use `PrintHeader` and the plan D print rules.

## Review Focus

- **Guest opens a shared bulletin link of a branch they never chose** → that branch becomes their church; Home now shows it. Test in Task 1.
- **Branch with no published services and no announcements** → Home and Bulletin show their empty states ("No services published yet for this week"), not an error. Test in Task 2.
- **Member with OS text at 200% on a 390px phone reading a long summary** → no horizontal scroll, the bottom bar does not cover the last paragraph. Test in Task 3.
- **Print the bulletin from a phone in dark theme** → black on white, no bottom bar, no buttons. Test in Task 4.
- **Member's photo upload fails (network drop)** → the cropper shows "Upload failed" with Retry and keeps the crop. Test in Task 5.

---

## File Structure

```
apps/web/src/lib/features/worship/
  worship.ts               public API calls, chosenBranch() / chooseBranch(code)
  worship.test.ts
  NextServiceBlock.svelte, BulletinCard.svelte, LatestSummaryCard.svelte, ServiceList.svelte,
  SummaryList.svelte, BranchPicker.svelte
apps/web/src/lib/features/member/MePhoto.svelte
apps/web/src/lib/components/MemberShell.svelte       guest and member variants
apps/web/src/routes/+page.svelte                      Home (replaces the placeholder)
apps/web/src/routes/(public)/worship/+page.svelte, worship/[id]/+page.svelte,
  bulletin/[code]/+page.svelte, choose-church/+page.svelte
apps/web/src/routes/(member)/me/+page.svelte          profile + photo + household
apps/web/messages/en.json
apps/web/e2e/specs/home.spec.ts, worship.spec.ts, bulletin.spec.ts, me-photo.spec.ts
```

---

### Task 1: Branch choice and the shell

**Files:** Create `worship.ts`, `worship.test.ts`, `BranchPicker.svelte`, `routes/(public)/choose-church/+page.svelte`; modify `MemberShell.svelte`, `routes/+page.svelte` (shell only, blocks in Task 2), `en.json`; e2e `home.spec.ts`.

**Interfaces:**

- Produces `chosenBranch(): string | null`, `chooseBranch(code: string): void`, `homeBranchCode(session): string | null`, `currentBranchCode(session): string | null` (member's Home Branch, else the guest choice).
- `BranchPicker`: `GET /api/public/branches`, a search field and one 56px row per branch; tap → `chooseBranch` → `goto('/')`. Top bar on guest screens shows the branch name and "Change church".
- [ ] **Step 1: Failing tests:** unit — `chooseBranch('PST')` then `chosenBranch() === 'PST'`; `currentBranchCode` prefers the member's Home Branch over a stored guest choice. e2e — a fresh guest opening `/` lands on `/choose-church`, picks Pusat, lands on `/` with "GRII Pusat" in the top bar; opening `/bulletin/KBJ` then `/` shows Kebon Jeruk.
- [ ] **Step 2–4:** FAIL → implement → PASS. **Step 5: Commit** `feat(web): choose a church and the member shell`.

### Task 2: Home

**Files:** Create `NextServiceBlock.svelte`, `BulletinCard.svelte`, `LatestSummaryCard.svelte`; finish `routes/+page.svelte`; e2e `home.spec.ts`.

**Interfaces:** Consumes `GET /api/public/branches/:code/home`; plan D `ServiceCard`, `AnnouncementCard`. Blocks in this order with "See all" links: next service (→ `/worship`), this week's bulletin (up to 3 announcement titles → `/bulletin/[code]`), latest sermon summary (title, speaker, first two lines → `/worship/[id]`). Each block has loading, empty, and error states.

- [ ] **Step 1: Failing e2e:** with a published service, two announcements, and a summary seeded through the test API → all three blocks show them; a branch with nothing published → three empty states, no error; a signed-in member lands on `/` after login and sees their Home Branch.
- [ ] **Step 2–4:** FAIL → implement → PASS. **Step 5: Commit** `feat(web): home dashboard`.

### Task 3: Worship and the service page

**Files:** Create `ServiceList.svelte`, `SummaryList.svelte`, `routes/(public)/worship/+page.svelte`, `worship/[id]/+page.svelte`; e2e `worship.spec.ts`.

**Interfaces:** Consumes `GET /api/public/branches/:code/services?when=…` (keyset, `InfiniteList`) and `GET /api/public/services/:id`. Worship: "Upcoming" (`ServiceCard`s) then "Sermon summaries" (title, speaker, date). Service page: name, date and time, place, language, speaker with Avatar, sermon title and passage, `MarkdownView` of the summary ("The summary will appear here after the service" when empty), Print and Share (`navigator.share` with fallback "Link copied").

- [ ] **Step 1: Failing e2e:** upcoming lists published services only, in time order; past lists only services with a summary; a long summary at 390px with `html { font-size: 200% }` has no horizontal scroll and its last line is above the bottom bar; `/worship/<draft id>` shows the Not found state.
- [ ] **Step 2–4:** FAIL → implement → PASS. **Step 5: Commit** `feat(web): worship and sermon summary pages`.

### Task 4: Bulletin page and print

**Files:** Create `routes/(public)/bulletin/[code]/+page.svelte`; e2e `bulletin.spec.ts`.

**Interfaces:** Consumes `GET /api/public/branches/:code/bulletin`. Sections: week line, services grouped by day (`ServiceCard`), announcements (`AnnouncementCard`), recent summaries (links, `data-no-print`). Print button (`data-no-print`) calls `window.print()`; `PrintHeader` with the branch name and week. Sets the guest branch on open (Task 1).

- [ ] **Step 1: Failing e2e:** the page lists the week's services and current announcements; print emulation in dark theme → body text color is `rgb(0, 0, 0)` on white, no bottom bar, no buttons, no summaries section; unknown code → Not found state.
- [ ] **Step 2–4:** FAIL → implement → PASS. **Step 5: Commit** `feat(web): printable bulletin`.

### Task 5: Me with profile photo

**Files:** Create `features/member/MePhoto.svelte`; modify `routes/(member)/me/+page.svelte` (profile header with Avatar 96 and "Change photo" above the existing household content), the household card (thumbnails via `photoUrl`); e2e `me-photo.spec.ts`.

**Interfaces:** Consumes plan C `PUT/DELETE /api/people/:id/photo` and the `photoUrl` fields; plan D `PhotoCropper`, `Avatar`. An Adult sees "Change photo" on their under-17 household members' cards too; not on other adults'.

- [ ] **Step 1: Failing e2e:** member uploads a photo → Avatar shows it and the toast "Your photo is updated"; an Adult changes their child's photo; no "Change photo" on the spouse's card; a 6 MB file → "Choose a photo under 5 MB" before any upload; an aborted upload (`page.route` abort) → "Upload failed" with Retry, crop kept.
- [ ] **Step 2–4:** FAIL → implement → PASS. Run the style audit over Home, Worship, service page, Bulletin, picker, and Me (both themes, 390 and 1280, plus 200% text). **Step 5: Commit** `feat(web): profile photos for members`.
