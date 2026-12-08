# Phase 1 D: Web Staff Screens Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Staff enter identity numbers and structured addresses, see Member IDs, and work the approval queue (Registrations and Login Requests) with the branch's QR code on the same screen.

**Architecture:** Extend the phase 0 `(admin)` screens and `lib/features/people`; add `lib/features/registrations` and the `(admin)/registrations` route. Shared form pieces (`IdentityFields`, `AddressFields`, `SearchSelect`) live in `lib/components` because plan E reuses them at member density.

**Tech Stack:** as phase 0 B, plus shadcn-svelte `command` and `popover` (for `SearchSelect`) and `uqr` for the QR SVG.

**Spec:** `docs/specs/2026-12-08-phase-1-design.md` (Screens, Flows 2–3). Design: `DESIGN.md`, `apps/web/src/routes/(admin)/DESIGN.md`, `apps/web/src/lib/components/DESIGN.md`. Depends on plans A, B, and C Task 4 (Login Request endpoints).

## Global Constraints

- All phase 0 B constraints hold (staff density, tokens, Paraglide strings, no raw controls in routes, every block has loading/empty/error states, keyset infinite scroll).
- Identity numbers are masked on every screen except the person edit form and the registration detail's submitted column: NIK `3174••••••••0001`, passport `A1••••67` (`maskIdentity` from `@grii/shared`).
- Member ID shown in Plex Mono with `tabular-nums`.
- Country default Indonesia. Indonesia: province then city `SearchSelect` (city disabled until a province is picked, cleared when it changes). Other countries: province (optional) and city text fields.
- Rotate and Decline are destructive: AlertDialog naming the branch / registrant. Decline needs a reason (textarea, 1–1000 chars).
- After login, `roles.length > 0` → `/people`; else `/me` (plan E builds `/me`).

## Review Focus

- **Typing a city name with different case or without "Kota"/"Kabupaten"** (`jakarta pusat`) → `SearchSelect` matches by case-insensitive substring. Test in Task 1.
- **Switching country from Indonesia to Singapore after picking a city** → codes cleared, text fields shown, the save sends a valid foreign address. Test in Task 2.
- **Registration with 20 people on a 1280px screen** → the detail list scrolls the page, the Approve bar stays reachable (sticky footer). Test in Task 4.
- **Approve answers 409 `error_registration_changed`** → toast "This registration changed. Reload to see the latest." and the detail reloads. Test in Task 4.
- **Printing the QR** → print stylesheet shows only the branch name, QR (at least 6 cm), and the link text. Test in Task 3.

---

## File Structure

```
apps/web/src/lib/components/SearchSelect.svelte       searchable single select over a small list
apps/web/src/lib/components/IdentityFields.svelte     type radio + number, masked display helper
apps/web/src/lib/components/AddressFields.svelte      street, country, province, city
apps/web/src/lib/features/people/PersonFields.svelte  uses the two above; no free-text city
apps/web/src/lib/features/registrations/
  QueueRow.svelte, RegistrationDetail.svelte, PersonCompare.svelte, FlagList.svelte,
  LoginRequestRow.svelte, LinkPanel.svelte, registrations.ts (API calls, flag labels)
apps/web/src/routes/(admin)/registrations/+page.svelte          tabs + link panel
apps/web/src/routes/(admin)/registrations/[id]/+page.svelte     detail + decide
apps/web/src/lib/components/staff-sections.ts         adds Registrations for all staff
apps/web/messages/en.json
apps/web/e2e/specs/registrations.spec.ts
```

---

### Task 1: SearchSelect, IdentityFields, AddressFields

**Files:** Create the three components; add `command`, `popover` via `bunx shadcn-svelte@latest add command popover` (restyle per components DESIGN.md); add them to the styleguide. Test: `apps/web/e2e/specs/styleguide.spec.ts`, unit `apps/web/src/lib/components/search-select.test.ts` for the filter helper.

**Interfaces:**

- `SearchSelect`: props `{ label; items: { value: string; label: string }[]; value: string | null; disabled?: boolean; error?: string; density?: 'staff' | 'member' }`, `bind:value`; filter helper `matchItems(items, query): items` (case-insensitive substring, also ignoring a leading `Kota `/`Kabupaten `).
- `IdentityFields`: props `{ type: 'nik' | 'passport' | null; number: string; errors; density }`; shows "NIK" / "Passport" radio, number input with `inputmode="numeric"` for NIK.
- `AddressFields`: props `{ value: { addressLine; countryCode; provinceCode; cityCode; provinceName; cityName }; errors; density }`; loads provinces once (module cache) and cities per province from plan A endpoints; country list from `countryCodes` with names from `Intl.DisplayNames(['en'], { type: 'region' })`, Indonesia first.
- [ ] **Step 1: Failing tests:** `matchItems` — `'jakarta pusat'` finds `Kota Jakarta Pusat`; empty query returns all. Styleguide e2e: each component renders at both densities without overflow.
- [ ] **Step 2–4:** FAIL → implement → PASS. **Step 5: Commit** `feat(web): searchable select, identity and address fields`.

### Task 2: Person forms and screens

**Files:** Modify `features/people/PersonFields.svelte`, `person-form.ts`, `PersonRecord.svelte`, `PeopleRow.svelte`, `PersonHeader.svelte`, `HouseholdForm.svelte`, `messages/en.json`; e2e `household-form.spec.ts`, `person-detail.spec.ts`.

**Interfaces:**

- Consumes Task 1 components and plan A `personInput` / `personUpdateInput`.
- `PersonDraft` gains identity and address fields; `city` removed. Person screen shows Member ID under the name, masked identity, the address as "street, city, province, country", and a "No identity number" warning pill when `identityNumber` is null and the person is 1 or older. People list shows Member ID in its own column. `GrantRoleForm` (staff screen) prefills the person's email and makes it read-only when set, because the login is the person's email (plan A Task 5).
- [ ] **Step 1: Failing e2e:** create a household with a NIK and a Jakarta address → detail shows `GRII-` id and `3174••••••••0001`; switch an address to Singapore → saves; a taken NIK shows "This identity number cannot be used. Contact the church office." under the field.
- [ ] **Step 2–4:** FAIL → implement → PASS (update `sample-families.ts` fixtures to the new fields). **Step 5: Commit** `feat(web): identity number, Member ID, and address on staff screens`.

### Task 3: Registrations screen, tabs, and link panel

**Files:** Create `routes/(admin)/registrations/+page.svelte`, `features/registrations/{QueueRow,LoginRequestRow,LinkPanel}.svelte`, `registrations.ts`; modify `staff-sections.ts` (Registrations for every staff role, icon `inbox`), `messages/en.json`; e2e `registrations.spec.ts`.

**Interfaces:**

- Consumes plan B `GET /registrations`, `GET|POST /branches/:id/registration-link`; plan C `GET /login-requests`, approve/decline.
- Page: `PageTitle` "Registrations"; `Tabs` "Registrations" | "Login requests" (tab in `?tab=`); each an `InfiniteList`. Queue row: registrant name, kind label ("New family" / "New person"), people count, submitted date; links to `[id]`. Login Request row: name, Member ID, requested email, date, inline Approve (primary) and Decline (AlertDialog with reason).
- `LinkPanel` (above the tabs; superadmin gets a `BranchSwitcher`): QR SVG from `uqr` `renderSVG(url)`, the URL in Plex Mono with Copy, Print (`window.print()` with a print stylesheet that hides everything else), Rotate (AlertDialog: "Rotate the registration link for <branch>? Printed QR codes stop working.").
- [ ] **Step 1: Failing e2e:** branch admin sees only their queue; Rotate changes the URL and the old `/register/<token>` shows "This link is not valid"; Login Request approve removes the row with a toast; print emulation shows only the panel.
- [ ] **Step 2–4:** FAIL → implement → PASS. **Step 5: Commit** `feat(web): registration queue, login requests, QR link`.

### Task 4: Registration detail and decisions

**Files:** Create `routes/(admin)/registrations/[id]/+page.svelte`, `features/registrations/{RegistrationDetail,PersonCompare,FlagList}.svelte`; e2e `registrations.spec.ts`.

**Interfaces:**

- Consumes plan B `GET /registrations/:id`, approve, decline.
- One card per submitted person: fields, flags as `StatusPill`s ("Matches <name> GRII-000123" warning; "Already registered in <branch>" negative; "Email already in use" warning; "Household already has a head" negative). A matched person shows `PersonCompare`: submitted vs stored, differing rows highlighted, a link to the stored person. Sticky footer: Decline (secondary, opens reason dialog) and the primary action — "Approve" (no matches), "Add to this family" (same family, names the household head), or disabled with the reason line when not approvable.
- [ ] **Step 1: Failing e2e:** approve a new family → toast "Registration approved", queue empty, people searchable; same-family shows the compare table and adds only the baby; split matches disable the primary action with "These people belong to different households. Decline with a reason."; a 409 from a second tab shows the reload toast.
- [ ] **Step 2–4:** FAIL → implement → PASS. Run the phase 0 style audit over the new screens (both themes, 1280 and 375). **Step 5: Commit** `feat(web): review and decide registrations`.
