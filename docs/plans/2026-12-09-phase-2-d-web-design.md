# Phase 2 D: Web Design for the New Screens Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every phase 2 screen has written design rules, the shared components it needs exist in the styleguide, and the user has approved screenshots of the key screens before plans E and F build them.

**Architecture:** Design rules go into the three folder `DESIGN.md` files (no new design file). New shared components live in `apps/web/src/lib/components/` and appear in the `/styleguide` route with sample data. A `/styleguide/screens` page composes the key phase 2 screens from those components with fixed sample data, so they can be screenshotted and approved without the API.

**Tech Stack:** as phase 1 web (SvelteKit SPA, Svelte 5 runes, Tailwind 4, shadcn-svelte, Paraglide), plus `marked` + `dompurify` (Markdown is rendered only in the browser; the API stores it as typed) and no cropper library (the crop is a small canvas component).

**Spec:** `docs/specs/2026-12-09-phase-2-design.md` (Screens, Flows 2, 6–9, Calls "Home", "Bulletin page", Photos). Design: `DESIGN.md`, `apps/web/src/routes/(admin)/DESIGN.md`, `apps/web/src/routes/(member)/DESIGN.md`, `apps/web/src/lib/components/DESIGN.md`. Needs no API plan; can run in parallel with plans A–C.

## Global Constraints

- All phase 0 B and phase 1 web constraints hold: tokens only, Paraglide strings, no raw controls in routes, loading/empty/error state per block, AlertDialog for destructive actions, no browser dialogs.
- Code and English copy say **bulletin**, **Visiting Speaker**, **sermon summary**, **service** (GLOSSARY). "Warta" appears only in a later Indonesian translation.
- Member and public screens use member density (body 18px, targets 48px, main action 56px full width, designed at 390px first). Staff screens use staff density. A pastor-only login uses the staff shell.
- The member bottom bar has exactly **Home, Worship, Me** (guests: Home, Worship, Sign in). Events is not shown in phase 2.
- Print output: A4 portrait, 15 mm margins, black text on white in both themes, no navigation, no buttons, brand header (logo on a `#8c0001` tile, branch name, date range). Body 10.5pt, headings 13pt. No page break inside a service row or an announcement.
- Markdown toolbar offers only: bold, italic, heading (one level, `##`), bulleted list, numbered list, quote. Rendered Markdown never allows raw HTML, images, or non-`https:`/`mailto:` links.
- Avatars are round; initials on `--surface-2` when there is no photo (first letters of the first two words of the full name).

## Review Focus

- **A summary of 8,000 words pasted from Word** → the editor keeps paragraphs and lists, drops other formatting, and the reading view stays readable at 390px and 200% text size. Test in Task 3.
- **A 60-character service name, room, and Visiting Speaker name in one grid cell** → wraps inside the cell, never widens the grid past the viewport; the grid scrolls horizontally inside its own frame with the date column sticky. Test in Task 4.
- **Bulletin with 12 announcements and 20 services printed** → page breaks between items, never inside one; the header repeats only on page 1. Test in Task 5.
- **A 4000×3000 portrait photo taken sideways** → the cropper shows it upright and exports a 512×512 JPEG under 300 KB. Test in Task 3.
- **Dark theme, then Print** → the printout is still black on white. Test in Task 5.

---

## File Structure

```
apps/web/src/routes/(admin)/DESIGN.md        §7 Planning grid, §8 Sermon editor, §9 My services
apps/web/src/routes/(member)/DESIGN.md       §2 bottom bar (3 items), §3 Home (phase 2 blocks), §5 Worship, §6 Me,
                                             §7 Bulletin page, §8 Summary page, §9 Church picker, §10 Print
apps/web/src/lib/components/DESIGN.md        new components and their states
apps/web/src/lib/components/
  Avatar.svelte            photo or initials, sizes 32 / 48 / 96
  PhotoCropper.svelte      pick, rotate upright, square crop, export JPEG Blob
  MarkdownEditor.svelte    textarea + toolbar, both densities
  MarkdownView.svelte      renders via renderMarkdown
  ServiceCard.svelte       date, time, name, place, language, speaker (+ Avatar)
  AnnouncementCard.svelte  title, event date, body, link
  BottomBar.svelte         Home / Worship / Me|Sign in
  PrintHeader.svelte       print-only brand header
  markdown.ts              renderMarkdown(md): string (marked + DOMPurify), toolbar actions
  photo.ts                 exportSquareJpeg(image, crop, size): Promise<Blob>
apps/web/src/app.css                         @media print base layer
apps/web/src/routes/styleguide/+page.svelte  new component sections
apps/web/src/routes/styleguide/screens/+page.svelte   composed key screens, sample data
apps/web/e2e/specs/styleguide.spec.ts, design-screens.spec.ts
```

---

### Task 1: Design rules for the new screens

**Files:** Modify the three folder `DESIGN.md` files.

**Interfaces:** Produces the rules plans E and F build against. Each new section names its blocks in order, sizes, states, and copy keys.

- [ ] **Step 1: Staff (`(admin)/DESIGN.md`).**
  - §7 **Planning grid**: a 13-week range picker (default this week + 12); rows are dates (sticky first column, "Sun 8 Feb"); columns are the branch's services from templates plus one-offs; a cell shows speaker (Avatar 32 + name, or Visiting Speaker name with a "Visiting" pill), worship leader, status pill (Draft / Published / Joint, read-only for joint services hosted elsewhere); an empty draft cell shows "Add speaker". Clicking a cell opens a side sheet (not a dialog) with the service form. A sticky footer shows "N drafts ready" and the one primary button "Publish N services". A clash shows inline under the speaker field: "Already speaking at <branch> · <service> · <time>".
  - §8 **Sermon editor**: title, Bible passage, `MarkdownEditor` full width, Save (primary), "Saved — visible on the bulletin" toast.
  - §9 **My services**: two lists (Upcoming, Past) of rows: date, time, branch, service name, a "Summary missing" warning pill on past rows without a summary.
- [ ] **Step 2: Member and public (`(member)/DESIGN.md`).** Replace §2's bottom bar line with the three destinations and the guest variant. Rewrite §3 Home for phase 2: (1) next service as `ServiceCard`, (2) "This week's bulletin" card listing up to 3 announcements and "See the bulletin", (3) "Latest sermon summary" card with title, speaker, first 2 lines, "Read"; guests see the same with the church name and "Change church" in the top bar. Add §5 Worship (upcoming services, then past summaries, infinite scroll), §6 Me (profile with Avatar 96 and "Change photo", then My household), §7 Bulletin page (services grouped by day, then announcements, then recent summaries; Print and Share), §8 Summary page (title, passage, speaker with Avatar, date, `MarkdownView`, Print), §9 Church picker (searchable list of branches, one tap chooses), §10 Print (the Global Constraints print rules and what each print contains).
- [ ] **Step 3: Components (`lib/components/DESIGN.md`).** Add the eight components from File Structure with props, densities and states (Avatar: loading shows initials, error shows initials; PhotoCropper: idle, cropping, uploading, error with Retry).
- [ ] **Step 4: Commit** `docs(web): design rules for phase 2 screens`.

### Task 2: Shell pieces — BottomBar, Avatar, print base

**Files:** Create `BottomBar.svelte`, `Avatar.svelte`, `PrintHeader.svelte`; modify `MemberShell.svelte` (use `BottomBar`, remove the phase 1 comment), `app.css`, styleguide; test `styleguide.spec.ts`.

**Interfaces:**

- `BottomBar`: props `{ signedIn: boolean }`; items from a `bottomBarItems(signedIn)` helper returning `{ href, label, icon }[]` (`house`, `book-open`, `user` / `log-in`); active by route prefix.
- `Avatar`: props `{ name: string; src?: string | null; size: 32 | 48 | 96 }`; `<img>` with `alt=""` beside a visible name, falls back to initials on error.
- `PrintHeader`: props `{ branchName: string; subtitle: string }`; `display: none` on screen.
- `app.css` `@media print`: forces light tokens, hides `[data-no-print]`, `TopBar`, `BottomBar`, `Sidebar`; sets the page size and margins from Global Constraints.
- [ ] **Step 1: Failing tests:** `bottomBarItems(false)` → labels `['Home','Worship','Sign in']`; styleguide e2e: `Avatar` with a broken `src` shows initials `BS` for "Budi Santoso"; print emulation (`page.emulateMedia({ media: 'print' })`) hides the bottom bar.
- [ ] **Step 2–4:** FAIL → implement → PASS. **Step 5: Commit** `feat(web): bottom bar, avatar, print base`.

### Task 3: Markdown and photo components

**Files:** Create `markdown.ts`, `MarkdownEditor.svelte`, `MarkdownView.svelte`, `photo.ts`, `PhotoCropper.svelte`; unit `markdown.test.ts`, `photo.test.ts`; styleguide entries.

**Interfaces:**

- `renderMarkdown(md: string): string` — `marked` with `gfm: true, breaks: true`, then DOMPurify allowing only `p, br, strong, em, h2, h3, ul, ol, li, blockquote, a`; links get `rel="noopener noreferrer" target="_blank"`; `href` must start with `https:` or `mailto:`.
- `applyToolbar(text, selection, action): { text; selection }` for the six actions; pasting HTML is converted to plain text keeping line breaks and list markers.
- `MarkdownEditor`: props `{ value; label; density; error? }`, `bind:value`, toolbar buttons with text labels at member density, icons with tooltips at staff density; a "Preview" toggle shows `MarkdownView`.
- `exportSquareJpeg(source: ImageBitmap, crop: { x; y; size }, size = 512): Promise<Blob>` — `createImageBitmap(file, { imageOrientation: 'from-image' })` for upright, canvas `toBlob('image/jpeg', 0.85)`.
- `PhotoCropper`: props `{ onDone: (blob: Blob) => void }`; file picker via the shared button (no raw `type="file"` in routes; the hidden input lives inside this component), drag/zoom square crop, rejects files over 5 MB with "Choose a photo under 5 MB".
- [ ] **Step 1: Failing tests:** `renderMarkdown('<script>x</script>**a**')` contains `<strong>a</strong>` and no `script`; `[x](javascript:alert(1))` renders no `href`; `![i](https://x/y.png)` renders no `<img>`; `applyToolbar('abc', [0,3], 'bold').text === '**abc**'`; pasted `<ul><li>a</li></ul>` becomes `- a`; `exportSquareJpeg` on a 4000×3000 fixture returns `image/jpeg`, 512×512, under 300 KB.
- [ ] **Step 2–4:** FAIL → implement → PASS. **Step 5: Commit** `feat(web): markdown editor and view, photo cropper`.

### Task 4: ServiceCard, AnnouncementCard, grid cell

**Files:** Create `ServiceCard.svelte`, `AnnouncementCard.svelte`, `lib/features/schedule/GridCell.svelte` (feature component, used only by the planning grid); styleguide entries; e2e `styleguide.spec.ts`.

**Interfaces:**

- `ServiceCard`: props `{ service: { startsAt; endsAt; name; location; language; speaker: { name; photoUrl?; visiting: boolean } | null }; timeZone: string; density }`; time shown in the branch time zone with `Intl.DateTimeFormat`, language as "Indonesian / English / Mandarin".
- `AnnouncementCard`: props `{ title; body; eventDate?; linkUrl?; density }`.
- `GridCell`: props `{ cell: { status: 'draft' | 'published'; joint: boolean; editable: boolean; speaker; worshipLeader } | null }`, emits `open`.
- [ ] **Step 1: Failing e2e:** styleguide with 60-character values — no horizontal overflow of the page at 375 and 1280; grid sample (7 columns × 13 rows) scrolls inside its frame with a sticky date column.
- [ ] **Step 2–4:** FAIL → implement → PASS. **Step 5: Commit** `feat(web): service, announcement, and grid cell components`.

### Task 5: Composed screens for approval

**Files:** Create `routes/styleguide/screens/+page.svelte` (fixed sample data in a sibling `sample.ts`), e2e `design-screens.spec.ts`.

**Interfaces:** Renders, one per section with an anchor: member Home (signed in), guest Home with church picker open, Worship, Me with photo, Bulletin page, Summary page, staff Planning grid with a clash message, Sermon editor, My services.

- [ ] **Step 1: Failing e2e:** every section passes the phase 0 style audit in both themes at 390 and 1280; print emulation of the bulletin and summary sections shows black-on-white text and no `[data-no-print]` element; a bulletin with 12 announcements has no announcement split across pages (`break-inside: avoid` computed).
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Screenshots for the user.** Save full-page screenshots of each section (light, 390 and 1280; one print PDF of the bulletin) to `docs/design/phase-2/` and send them to the user. **Stop here until the user approves**; fold their changes into Tasks 1–4 before plans E and F start.
- [ ] **Step 6: Commit** `feat(web): composed phase 2 screens for design review`.
