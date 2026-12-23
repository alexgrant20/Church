# Phase 4 A: Language Choice and Indonesian Screens Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every screen is available in Indonesian and English, and each person can choose which.

**Architecture:** Paraglide keeps compiling one file per language. Its `getLocale` is replaced by one that reads Svelte state, so a change of language updates the text in place and typed form data survives. The choice lives on the device when signed out and in `accounts.locale` when signed in.

**Tech Stack:** as phase 3, Paraglide JS 2, no new dependency.

**Spec:** `docs/specs/2026-12-23-phase-4-design.md` (build order steps 1 and 2). Emails are plan B; Chinese and the layout check in every language are plan C.

## Global Constraints

- Offered languages come from one place: `locales` in `project.inlang/settings.json`, in menu order `id`, `en`. English stays `baseLocale`.
- First visit: first match in the phone's list, otherwise `id`. The account's language wins over the device's. Signing out returns to the device's.
- Staff routes (`(admin)`, `(door)`) show only `id` or `en`; any other choice shows `id` there.
- Times print `09:30` in every language. Rupiah formatting does not change.
- Indonesian is formal ("Anda") and uses the spec's "Church words".
- `PUT /me/locale` changes only the signed-in person and writes an audit row in the same transaction.
- Existing browser tests stay in English and unchanged, except where a header gains a button.

## Review Focus

- **Half-filled registration form, language changed** → every typed value stays. Browser test, Task 3.
- **Shared device: person A chose English, person B's account is Indonesian** → B sees Indonesian; after B signs out the device's own choice returns. Browser test, Task 3.
- **Session ended elsewhere, then a language is picked on a public page** → the pick works and is kept on the device; no jump to sign-in. Browser test, Task 3.
- **Storage holds a language that is no longer offered** → Indonesian, no error. Unit test, Task 2.
- **A script-level value computed once** (formatters, menus, labels) → follows the change. Task 3 converts all of them.

---

### Task 1: The account's language

**Files:** create `packages/shared/src/locale.ts`, `locale.test.ts`; modify `packages/shared/src/index.ts`, `apps/api/src/db/schema/auth.ts`, `modules/auth/{routes,session/*}.ts`, `modules/account/{repository,service}.ts`, `modules/member/routes.ts`; generate a migration; create `modules/account/locale.int.test.ts`.

**Interfaces — produces:**

- `locales = ['id', 'en', 'zh-Hans', 'zh-Hant'] as const`, `type Locale`, `localeInput = z.object({ locale: z.enum(locales, 'error_invalid') })`.
- `pickLocale<T extends Locale>(preferred: readonly string[], offered: readonly T[]): T | 'id'`.
- `GET /auth/me` returns `locale: Locale | null`; `PUT /me/locale` takes `localeInput` and returns `{ locale }`.

- [ ] **Step 1: Failing tests.** `pickLocale`: `['id-ID']` → `id`; `['in']` → `id`; `['fr', 'en-US']` → `en`; `['zh-TW']`, `['zh-HK']`, `['zh-Hant-MO']` → `zh-Hant`; `['zh']`, `['zh-CN']`, `['zh-Hans-HK']` → `zh-Hans`; `['fr']`, `[]` → `id`; `['zh-TW', 'en']` with only `id`, `en` offered → `en`. API: a new account answers `locale: null`; after `PUT` it answers the new one; the audit row holds only `locale` before and after; saving the same value again adds no row; an unknown value → 400; signed out → 401; another person's language is unchanged.
- [ ] **Step 2:** run → FAIL. **Step 3:** implement. **Step 4:** run → PASS. **Step 5:** commit.

### Task 2: The language on screen

**Files:** create `apps/web/src/lib/utils/locale.svelte.ts`, `locale.test.ts`, `apps/web/src/lib/components/LanguageSwitch.svelte`; modify `project.inlang/settings.json`, `routes/+layout.svelte`, `lib/api/session.svelte.ts`, `MemberShell`, `TopBar`, `(door)/+layout`, `(auth)/+layout`, `messages/en.json`, `lib/components/DESIGN.md`.

**Interfaces — produces:**

- `screenLocale(chosen: string, routeId: string | null): Locale` (Paraglide's `Locale`).
- `locale.chosen`, `locale.account` (get/set, mirrored in `localStorage` so a reload does not flash), `locale.choose(next)`.
- Storage keys `grii-locale` (device) and `grii-account-locale` (mirror, removed at sign-out).

- [ ] **Step 1: Failing unit tests** for `screenLocale`: member route keeps the choice; `/(admin)/people` and `/(door)/door` with a non-staff language → `id`; an unknown stored value → `id`.
- [ ] **Step 2:** FAIL → implement → PASS → commit.

### Task 3: Text that follows a change

**Files:** modify `lib/utils/format.ts`, `lib/components/service-format.ts`, `locations.ts`, and every component with a script-level formatter or called message; create `e2e/specs/language.spec.ts`.

- [ ] **Step 1: Failing tests.** Unit: `09:30` in Indonesian; `Jum, 25 Des`. Browser: the first three Review Focus lines, plus: first visit with a phone in Indonesian and in French opens in Indonesian; `html[lang]` follows.
- [ ] **Step 2:** FAIL → convert to `$derived` or functions → PASS → commit.

### Task 4: Indonesian texts and the completeness check

**Files:** create `apps/web/messages/id.json`, `apps/web/src/lib/messages.test.ts`; modify `GLOSSARY.md`, `PRODUCT.md`, `CLAUDE.md`, `DESIGN.md` where they say the UI is English only.

- [ ] **Step 1: Failing test.** Every text used outside the style guide, and every `error_` text, exists in `id.json`; no key exists there that English lacks; the `{placeholders}` match.
- [ ] **Step 2:** FAIL → write the translations → PASS.
- [ ] **Step 3:** look at the main member and staff screens in Indonesian at 360px and desktop width; fix what is cut off. **Step 4:** commit.
