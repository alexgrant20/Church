# Phase 0 B: Web Design System and Staff Screens Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The SvelteKit SPA for phase 0: a design base where no browser default is left unstyled, a reviewed styleguide, and every staff screen in the spec on top of the plan A API.

**Architecture:** `apps/web` is a static SPA (`adapter-static`, `ssr = false`). Tokens and a base layer in `app.css` style every native element. Screens use only components from `apps/web/src/lib/components/`; an ESLint rule forbids raw controls in routes. One Eden Treaty client talks to `/api`. A Playwright style audit checks every screen in two themes and two widths.

**Tech Stack:** SvelteKit 2, Svelte 5 runes, Tailwind 4, shadcn-svelte on Bits UI 2, lucide (`@lucide/svelte`), svelte-sonner, Paraglide JS 2 (`en` only), `@fontsource/ibm-plex-sans` and `-mono`, `@elysiajs/eden`, Playwright.

**Spec:** `docs/specs/2026-12-06-phase-0-design.md` (Screens, "No unstyled browser defaults"). Design rules: `DESIGN.md`, `apps/web/src/routes/(admin)/DESIGN.md`, `apps/web/src/lib/components/DESIGN.md`. Depends on plan A (`docs/plans/2026-12-06-phase-0-a-api.md`) Tasks 1–9.

## Global Constraints

- Staff density everywhere: body 14px (`0.875rem`), secondary 12px, page title 22px/600, controls 32px, inputs 40px, rows 48px. All sizes in `rem`; never a pixel `font-size` on `html`.
- Tokens exactly as `DESIGN.md` §2 (light and dark). Brand red `#8c0001` only on the logo field, the one filled primary button per screen, the active tab underline and focus ring (light).
- IBM Plex Sans 400/500/600; Plex Mono only for codes (branch code). `tabular-nums` on counts and dates. Sentence case, no uppercase labels.
- No shadows on resting surfaces, no gradients, no glass. Motion 150–200ms, transform/opacity only, none under `prefers-reduced-motion`.
- Every string from Paraglide (`apps/web/messages/en.json`); zod and API error codes are message keys rendered with `m[code]()`.
- No `alert()`/`confirm()`/`prompt()`. Destructive actions use AlertDialog naming the object.
- Routes never contain `<button>`, `<input>`, `<select>`, `<textarea>`, `<table>`, `<dialog>`. Never `type="date"`, `type="file"`, `type="number"`, or a native `<select>` anywhere.
- Every block has loading (skeleton at real size), empty (sentence + next action), and error (sentence + Retry) states.
- Focus: 2px `--focus` ring, 2px offset, on every interactive element.
- Lists: keyset infinite scroll from the API; never load a whole table.

## Review Focus

- **Long Indonesian-length names and labels** (a 60-character full name, a 40-character branch name) → wrap or truncate with a title, never overflow the row or push the kebab off screen at 375px. Test in Task 6 (style audit with long seed names).
- **200% OS text size** → nothing clipped or overlapping on the login, list, and detail screens. Test in Task 11 (Playwright with `html { font-size: 200% }`).
- **Browser autofill on login** (Chrome yellow/blue fill) → fields keep `--surface` and `--text`. Test in Task 1 (base layer rule) and Task 11 (audit checks `:-webkit-autofill` style rule exists).
- **Session ends mid-use** (another tab logs out, password reset) → the next API call's 401 sends the user to `/login` with a toast, no broken screen. Test in Task 4.
- **Saving over someone else's edit** → a 409 shows "This person was changed by someone else. Reload to see the latest." with a Reload action, and the form keeps the typed values. Test in Task 8.

---

## File Structure

```
apps/web/
  src/app.html                     loads /theme.js, lang
  static/theme.js                  sets data-theme before first paint
  src/app.css                      tokens, shadcn mapping, base layer
  src/lib/theme.svelte.ts          theme state
  src/lib/api.ts                   Eden client, error helper, 401 handling
  src/lib/session.svelte.ts        current actor (/auth/me)
  src/lib/format.ts                dates, counts
  src/lib/components/ui/*          shadcn-svelte, restyled
  src/lib/components/              Field, DateField, PageTitle, EmptyState, BlockError,
                                   Skeleton rows, StatusPill, ThemeSwitch, InfiniteList,
                                   DataTable, AppShell, Sidebar, TopBar, BranchSwitcher, BrandTile
  src/routes/+layout.ts            ssr = false, prerender = false
  src/routes/+layout.svelte        Toaster, theme
  src/routes/login/…               login, verify
  src/routes/password/…            request, verify
  src/routes/(admin)/+layout.svelte  guard + AppShell
  src/routes/(admin)/people/…      list, new, [id], [id]/edit
  src/routes/(admin)/households/[id]/add/
  src/routes/(admin)/branches/…    list, new, [id]
  src/routes/(admin)/staff/
  src/routes/styleguide/           dev only
  e2e/style-audit.ts               the audit helper
  e2e/*.spec.ts
  eslint.config.js                 restricted elements rule
  messages/en.json
```

---

### Task 1: Design base — tokens, base layer, theme, lint rule

**Files:**

- Create: `apps/web/src/app.css`, `apps/web/src/app.html`, `apps/web/static/theme.js`, `apps/web/src/lib/theme.svelte.ts`, `apps/web/src/lib/theme.test.ts`, `apps/web/messages/en.json`, `apps/web/eslint-fixtures/raw-button.svelte` (lint fixture, ignored by the build).
- Modify: `apps/web/eslint.config.js`. (Paraglide `en`-only and `strategy: ['baseLocale']` were already set in plan A Task 1.)

**Interfaces:**

- Produces: CSS variables from `DESIGN.md` §2 under `:root` and `:root[data-theme='dark']`; Tailwind `@theme` names `--color-ground`, `--color-surface`, `--color-raised`, `--color-active`, `--color-border`, `--color-rule`, `--color-control`, `--color-text`, `--color-muted`, `--color-brand`, `--color-brand-ink`, `--color-focus`, `--color-positive`, `--color-negative`, `--color-warning`, and the pill pairs; shadcn variable mapping per `DESIGN.md` §2 Wiring.
- `theme`: `{ current: 'light' | 'dark'; toggle(): void }`, stored in `localStorage['grii-theme']`.
- `static/theme.js`, loaded by `<script src="/theme.js"></script>` in `app.html` `<head>` before CSS: `data-theme` = saved value, else `matchMedia('(prefers-color-scheme: dark)')`. It is an external file, not an inline script: the production CSP hashes exactly one inline script (SvelteKit's startup script), and the deploy hash step fails if there is a second.
- **Base layer (`@layer base`), each rule from tokens, both themes:**
  - `html`: `color-scheme: light` / `dark` per theme (native scrollbars and date UI follow), Plex Sans, `line-height: 1.5`, `--text` on `--ground`, `-webkit-text-size-adjust: 100%`.
  - `h1`–`h3` sizes (22/18/16px, 600), `p`, `small`, `strong`, `code`/`kbd` (Plex Mono, `--raised` well, 4px radius).
  - `a`: `--text`, underline offset 2px, `text-decoration-color: --control`, hover `--brand`-free tone change; never the UA blue or purple `:visited`.
  - `ul`, `ol` spacing; `hr` 1px `--rule`, no inset border.
  - `table`, `th`, `td`: collapsed, no UA borders, header 12px `--muted` 500, cells 1px `--rule` bottom, `tabular-nums`.
  - `button`, `input`, `select`, `textarea`: `font: inherit`, `color: inherit`, `appearance: none`, no UA border or background (components add theirs).
  - `input::placeholder` `--muted`; `::selection` `--active` with `--text`; `:-webkit-autofill` box-shadow inset `--surface` and `-webkit-text-fill-color: --text`; `input[type=search]::-webkit-search-cancel-button` hidden; number spinners hidden.
  - `:focus` no outline; `:focus-visible` 2px `--focus` outline, 2px offset, on every element.
  - `fieldset` no border/padding, `legend` as a label; `details > summary` no UA marker, lucide chevron in component.
  - Scrollbars: `scrollbar-color: --control transparent`, `scrollbar-width: thin`.
  - `img`, `svg` block, `max-width: 100%`.
  - `@media (prefers-reduced-motion: reduce)`: transitions and animations off.
- ESLint: `svelte/no-restricted-html-elements` for `button`, `input`, `select`, `textarea`, `table`, `dialog` in `src/routes/**`, message "Use a component from $lib/components"; plus `svelte/no-restricted-html-elements` for `select` everywhere and a `no-restricted-syntax` style check on `type="date|file|number"` attributes (`svelte/no-restricted-html-elements` with `{ elements: ['input'], attrs … }` or a custom selector `SvelteAttribute[key.name='type'][value.0.value=/^(date|file|number)$/]`).

- [ ] **Step 1: Write failing tests** (web unit tests run under `bun test` with `@happy-dom/global-registrator` preloaded from `apps/web/bunfig.toml`): `theme.test.ts` — `toggle()` flips `current`, writes `localStorage`, sets `document.documentElement.dataset.theme`; lint test: `bunx eslint eslint-fixtures/raw-button.svelte` (fixture is a route-like file containing `<button>` and `<input type="date">`) exits non-zero with both messages.
- [ ] **Step 2: Run** `bun test apps/web/src/lib/theme.test.ts` and the eslint command → FAIL.
- [ ] **Step 3: Implement** the files above.
- [ ] **Step 4: Run** both again → PASS; `bun run --filter @grii/web check` → 0 errors.
- [ ] **Step 5: Commit** `feat(web): design tokens, styled base layer, theme, control lint rule`.

### Task 2: Components and the styleguide

**Files:**

- Add via `bunx shadcn-svelte@latest add`: `button`, `input`, `label`, `select`, `radio-group`, `alert-dialog`, `dialog`, `sheet`, `sonner`, `dropdown-menu`, `tabs`, `skeleton`, `table`. Restyle each to `apps/web/src/lib/components/DESIGN.md` §1 (heights 32px buttons / 40px inputs, 6px button radius, 10px input radius, no shadows).
- Create GRII components in `apps/web/src/lib/components/`: `Field.svelte`, `DateField.svelte`, `PageTitle.svelte`, `EmptyState.svelte`, `BlockError.svelte`, `SkeletonRows.svelte`, `StatusPill.svelte`, `ThemeSwitch.svelte`, `BrandTile.svelte`, `TextLink.svelte`.
- Create: `apps/web/src/routes/styleguide/+page.svelte` and `+page.ts` (`if (!import.meta.env.DEV) error(404)`).

**Interfaces:**

- `Button`: variants `primary | secondary | tertiary | danger-outline`, sizes `default` (32px); `loading` prop disables and keeps width.
- `Field`: props `{ label: string; id: string; error?: string /* message key */; description?: string; children }`; renders label above, error under the control, wires `aria-describedby` and `aria-invalid`.
- `DateField`: Bits UI `DateField` (segmented day/month/year, no popup), props `{ value: string /* yyyy-mm-dd */ | ''; label; error?; max?: string }`, `bind:value`.
- `PageTitle`: `{ title: string; subtitle?: string; actions? }` — one `h1`.
- `EmptyState`: `{ text: string; action?: { label: string; href: string } }`. `BlockError`: `{ text: string; onretry: () => void }`. `SkeletonRows`: `{ rows: number; columns: string[] /* widths */ }`.
- `StatusPill`: `{ tone: 'positive' | 'negative' | 'warning' | 'neutral'; label: string }`, 20px tall, no wrap.
- `ThemeSwitch`: ghost icon button 32px, moon/sun, `aria-label="Dark"`, `aria-pressed`.
- `BrandTile`: `{ height: 56 | 40 }`, `#8c0001` field, logo alt "GRII".
- `TextLink`: styled `<a>` for in-text links.
- Styleguide shows, for every component: default, hover (forced class), focus (forced), disabled with reason, error, loading, empty; both buttons and fields with a 40-character Indonesian label; a sample table with 3 rows and a long name.

- [ ] **Step 1: Write failing tests** (component tests are visual, so the test is the audit in Task 3): add `e2e/styleguide.spec.ts` that opens `/styleguide` and expects each section heading (`Buttons`, `Fields`, `Date field`, `Select`, `Radio group`, `Dialogs`, `Sheet`, `Toasts`, `Menu`, `Tabs`, `Table`, `States`, `Pills`) to be visible.
- [ ] **Step 2: Run** `bun run --filter @grii/web test:e2e -- styleguide` → FAIL.
- [ ] **Step 3: Implement** the components and the page.
- [ ] **Step 4: Run** → PASS; `bun run lint` → clean.
- [ ] **Step 5: Commit** `feat(web): components and styleguide`.

### Task 3: Style audit, and the user's design review

**Files:** Create `apps/web/e2e/style-audit.ts`, `apps/web/e2e/style-audit.spec.ts`.

**Interfaces:**

- `auditPage(page: Page): Promise<string[]>` returns a list of problems, empty when clean. In the page it checks every visible element:
  - computed `font-family` starts with `"IBM Plex Sans"` or `"IBM Plex Mono"`;
  - `button`, `input`, `select`, `textarea` have `appearance` / `-webkit-appearance` `none`, and a background that is not the UA `buttonface`/`field` colour (compare against a hidden unstyled reference element created in an iframe with no CSS);
  - no `select`, no `input[type=date|file|number]` exists;
  - `a` colour is not `rgb(0, 0, 238)` or `rgb(85, 26, 139)`;
  - `table`, `td`, `th` have no `border-style: inset|outset`;
  - for each focusable element: focus it, `outline-width` is `2px` and `outline-color` equals `--focus`;
  - `document.documentElement.scrollWidth <= innerWidth` (no sideways scroll).
- `AUDIT_MATRIX = [{ theme: 'light' | 'dark'; width: 375 | 1280 }]` (4 runs).

- [ ] **Step 1: Write the failing test:** `style-audit.spec.ts` runs `auditPage` on `/styleguide` in the 4 matrix runs and expects `[]`; plus a self-test on a page with a raw `<button>` injected via `page.setContent` that expects a non-empty list.
- [ ] **Step 2: Run** → the self-test PASSES and the styleguide run FAILS or PASSES; fix every reported problem in components or the base layer until all 4 runs return `[]`.
- [ ] **Step 3: Screenshots** of `/styleguide` at 1280px light and dark, 375px light, saved to `apps/web/e2e/screens/` (gitignored), sent to the user.
- [ ] **Step 4: STOP for the user's design review.** Apply their changes, re-run the audit, and continue only after they approve.
- [ ] **Step 5: Commit** `test(web): style audit; styleguide approved`.

### Task 4: API client, session, and auth screens

**Files:** Create `apps/web/src/lib/api.ts`, `apps/web/src/lib/session.svelte.ts`, `apps/web/src/lib/api.test.ts`, routes `login/+page.svelte`, `login/verify/+page.svelte`, `password/+page.svelte`, `password/verify/+page.svelte`, `apps/web/src/routes/(auth)/+layout.svelte` (brand panel layout; place the four routes under it), `e2e/auth.spec.ts`.

**Interfaces:**

- `api` = `treaty<App>(location.origin)` scoped to `.api`; `call<T>(p: Promise<{ data, error, status }>): Promise<T>` throws `ApiError { status: number; code: string; fields?: Record<string, string> }`; on 401 (except under `/login`, `/password`) clears the session, shows toast `m.error_signed_out()`, and `goto('/login')`.
- `session`: `{ actor: Me | null; load(): Promise<void>; clear(): void; currentBranchId: string | null }` (`Me` from the API type).
- Layout: desktop two columns — left `#8c0001` panel with the logo (the one large brand field allowed), right form column on `--surface`; phone: brand tile on top, form below.
- Login: email (`autocomplete=username`), password (`current-password`), one primary "Continue". Verify: 6-digit field (`inputmode=numeric`, `autocomplete=one-time-code`), "Sign in", resend link after 60s. Password request and set use the same layout; set shows the 10-character rule under the field.

- [ ] **Step 1: Write failing tests:** `api.test.ts` — a 401 response calls the redirect and clears the session; a 400 body maps to `ApiError.fields`. `auth.spec.ts` (needs `bun run dev` + seed) — log in as the seeded superadmin reading the code from the API log, land on `/people`; wrong password shows `error_invalid_credentials` text; logging out in a second tab then clicking in the first lands on `/login` with the toast.
- [ ] **Step 2–4:** FAIL → implement → PASS; `auditPage` on all four screens returns `[]`.
- [ ] **Step 5: Commit** `feat(web): auth screens and api client`.

### Task 5: Staff shell

**Files:** Create `AppShell.svelte`, `Sidebar.svelte`, `TopBar.svelte`, `BranchSwitcher.svelte`, `PhoneMenu.svelte` in `apps/web/src/lib/components/`; `apps/web/src/routes/(admin)/+layout.svelte` (guard: no actor → `/login`); `e2e/shell.spec.ts`.

**Interfaces:**

- Desktop ≥1100px per `(admin)/DESIGN.md` §1: 228px sidebar and 48px top bar on `--ground`; sheet on `--surface` inset 8px right/bottom, 16px radius, 1px `--border`, 24px padding.
- Sidebar: BrandTile 56px; BranchSwitcher (Select; hidden when the actor has one branch; superadmin gets "All branches" first); nav items People, Branches (superadmin), Staff (superadmin), each lucide 16px + label on 34px rows, active = `--active` pill; user row with name and Sign out at the bottom.
- Top bar: ThemeSwitch and the account DropdownMenu. (No global search in phase 0.)
- Tablet 641–1099px and phone ≤640px: phone top bar (BrandTile 40px, screen title, ThemeSwitch, menu button) and PhoneMenu as a full-screen Sheet.
- `session.currentBranchId` persists in `localStorage['grii-branch']`.

- [ ] **Step 1: Write failing tests:** a branch admin does not see Branches or Staff; at 375px the menu button opens the sheet and Escape closes it with focus back on the button; switching branch updates `currentBranchId`.
- [ ] **Step 2–4:** FAIL → implement → PASS; audit `[]` on `/people` shell at both widths and themes.
- [ ] **Step 5: Commit** `feat(web): staff shell`.

### Task 6: People list

**Files:** Create `apps/web/src/lib/components/InfiniteList.svelte`, `DataTable.svelte`; `apps/web/src/routes/(admin)/people/+page.svelte`; `e2e/people-list.spec.ts`.

**Interfaces:**

- `InfiniteList<T>`: `{ load: (cursor: string | null) => Promise<{ items: T[]; nextCursor: string | null }>; key: (t: T) => string; row: Snippet<[T]>; empty: Snippet; resetKey: unknown }` — loads the next page when a sentinel enters view (`IntersectionObserver`), shows SkeletonRows while loading, BlockError with Retry on failure, reloads from scratch when `resetKey` changes.
- `DataTable`: header row 12px `--muted`, sticky; rows 48px; 1px `--rule`; phone: two-line rows per `(admin)/DESIGN.md` §3.
- People screen: PageTitle "People" with subtitle = branch name; primary "Add household" → `/people/new`; search input (debounced 250ms, `type=search`) feeds `q`; columns Name (full name + nickname subline), Sex, Birth date, Relation, City, kebab (Open, Edit). Empty: "No people in this branch yet." + "Add household".

- [ ] **Step 1: Write failing tests:** 120 seeded people load as the user scrolls with no duplicate keys; typing "budi" waits 250ms and shows only matches; a 60-character name does not push the kebab off at 375px; an API failure shows BlockError and Retry recovers.
- [ ] **Step 2–4:** FAIL → implement → PASS; audit `[]`.
- [ ] **Step 5: Commit** `feat(web): people list`.

### Task 7: Household and person forms

**Files:** Create `apps/web/src/lib/components/PersonFields.svelte`; routes `(admin)/people/new/+page.svelte`, `(admin)/households/[id]/add/+page.svelte`; `e2e/household-form.spec.ts`.

**Interfaces:**

- `PersonFields`: `{ value: PersonInput; errors: Record<string, string>; onchange }` — Field + Input for full name, nickname, phone (`type=tel`), email (`type=email`), address, city; RadioGroup for sex; DateField for birth date (`max` = today); Select for household relation. Validates with `personInput` from `@grii/shared` on blur and on submit.
- New household: branch Select (only when the actor has several branches or is superadmin; defaults to `currentBranchId`), first person block, "Add another person" (tertiary) appends a block, each extra block has a Remove (tertiary). Primary "Save household". API `fields` errors map to the matching block (`people.1.birthDate`).
- Add person: one PersonFields block, primary "Add to household", back link to the person it came from.
- After save: toast "Saved", go to the first person's detail.

- [ ] **Step 1: Write failing tests:** saving with an empty name shows the error under the field and focuses it; a second head shows `error_head_exists` under Relation; a future birth date is refused in the browser; a household of two saves and lands on the detail with both people listed.
- [ ] **Step 2–4:** FAIL → implement → PASS; audit `[]` (including the open Select and DateField).
- [ ] **Step 5: Commit** `feat(web): household and person forms`.

### Task 8: Person detail, edit, remove, history

**Files:** Routes `(admin)/people/[id]/+page.svelte`, `(admin)/people/[id]/edit/+page.svelte`; `apps/web/src/lib/components/HistoryList.svelte`; `e2e/person-detail.spec.ts`.

**Interfaces:**

- Detail per `(admin)/DESIGN.md` §4: header card (name 18/600, meta line: relation, birth date, branch), outlined actions Edit and a kebab (Add to household, Remove person, Remove household). Tabs: Profile (fields in a 6-column grid; missing values as a grey dash), Household (members with links, relation pill), History (`HistoryList` over `/people/:id/history`: "{actor} changed {field}: {before} → {after}", date "Today/Yesterday/Sun 3 Nov 09:30").
- Edit: PersonFields with the loaded values; sends `updatedAt`; on 409 shows the conflict message with a Reload action and keeps typed values.
- Remove person / household: AlertDialog "Remove Budi Santoso?" / "Remove the household of Budi Santoso and its 4 people?", confirm buttons "Remove person" / "Remove household"; `error_remove_staff_first` shown in the dialog.

- [ ] **Step 1: Write failing tests:** editing the city adds a History line naming the field; two tabs editing the same person — the second save shows the conflict and keeps its text; removing a person returns to `/people` without them; a branch admin opening another branch's person id sees the not-found block.
- [ ] **Step 2–4:** FAIL → implement → PASS; audit `[]` with the dialog open.
- [ ] **Step 5: Commit** `feat(web): person detail, edit, remove, history`.

### Task 9: Branches screens (superadmin)

**Files:** Routes `(admin)/branches/+page.svelte`, `(admin)/branches/new/+page.svelte`, `(admin)/branches/[id]/+page.svelte`; `e2e/branches.spec.ts`.

**Interfaces:**

- List: DataTable with Code (Plex Mono), Name, City, Time zone. Primary "Add branch".
- New and edit use the settings layout (`(admin)/DESIGN.md` §5): label column + `--raised` panel, one Save per panel; code read-only after create; time zone is a Select of `Intl.supportedValuesOf('timeZone')` filtered to `Asia/*` first then the rest.

- [ ] **Step 1: Write failing tests:** a lowercase code shows `error_branch_code`; a taken code shows `error_branch_code_taken`; a branch admin visiting `/branches` sees the not-found block.
- [ ] **Step 2–4:** FAIL → implement → PASS; audit `[]`.
- [ ] **Step 5: Commit** `feat(web): branch screens`.

### Task 10: Staff screen (superadmin)

**Files:** Route `(admin)/staff/+page.svelte`; `apps/web/src/lib/components/PersonPicker.svelte`; `e2e/staff.spec.ts`.

**Interfaces:**

- List: name, login email, roles as pills ("Branch admin · JKT", "Superadmin"), kebab per role "Remove role" (AlertDialog naming person and role).
- "Grant role" opens a Dialog (Sheet on phone): PersonPicker (searchable over `GET /api/people?q=`, debounced 250ms, arrow keys + Enter, infinite results), login email, role RadioGroup, branch Select when the role is branch admin.

- [ ] **Step 1: Write failing tests:** granting a branch admin role adds the row; the PersonPicker works with only the keyboard; removing the last role shows the pill gone and the person cannot log in.
- [ ] **Step 2–4:** FAIL → implement → PASS; audit `[]` with the dialog open.
- [ ] **Step 5: Commit** `feat(web): staff roles screen`.

### Task 11: Whole-app audit and phase 0 flows

**Files:** Create `apps/web/e2e/all-screens.spec.ts`, `apps/web/e2e/phase-0.spec.ts`.

**Interfaces:**

- `all-screens.spec.ts`: logs in as superadmin, visits every route in the spec's Screens list (with a real person, household, and branch id), runs `auditPage` in the 4 matrix runs, then once more with `html { font-size: 200% }` at 1280px checking no element's `scrollWidth > clientWidth` on text containers and no horizontal page scroll.
- `phase-0.spec.ts`: the spec's four e2e flows (code login; create a household of two; edit and see history; branch admin gets not-found for another branch's person).

- [ ] **Step 1: Write the tests.**
- [ ] **Step 2: Run** `bun run test:e2e` → fix every problem until PASS.
- [ ] **Step 3:** Screenshots of `/people`, `/people/:id`, `/people/new` at 1280px light and dark and 375px light, sent to the user.
- [ ] **Step 4: Commit** `test(web): style audit on every screen, phase 0 flows`.
