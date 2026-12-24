# AGENTS.md

Church management system for GRII (Gereja Reformed Injili Indonesia). It is **not deployed**: there are no users or live data, so skip backward-compatibility, cache-busting, and data-migration concerns.

The code was reset on 2026-12-06 to build again in small phases. The previous code is at git tag `v1-archive`; its specs and plans are in `docs/archive/` for reference only.

- Product truth (users, features, phases, brand): `PRODUCT.md`
- Domain terms (and Indonesian to English mapping): `GLOSSARY.md`
- Design rules: `DESIGN.md` (shared) plus the `DESIGN.md` in `apps/web/src/routes/(admin)/`, `apps/web/src/routes/(member)/` and `apps/web/src/lib/components/`. Read the shared file and the one for the folder before any UI work.
- Phase designs: `docs/specs/`. Plans: `docs/plans/`.

Rules marked **(later)** are not built in phase 0. Do not build them early.

## Stack

Bun workspaces monorepo. The frontend and backend are separate apps.

| Part              | Choice                                                                                         |
| ----------------- | ---------------------------------------------------------------------------------------------- |
| `apps/web`        | SvelteKit 2 + Svelte 5 (runes) as an SPA (`adapter-static`, no SSR), Tailwind 4, shadcn-svelte |
| `apps/api`        | Elysia on Bun, Drizzle ORM + Postgres 18                                                       |
| `packages/shared` | zod 4 schemas and types used by both apps                                                      |
| API client        | Eden Treaty, wrapped once in `apps/web/src/lib/api/api.ts`                                     |
| State             | Svelte 5 runes. No store library.                                                              |
| Forms             | zod schema from `packages/shared` validates in the browser; API errors map back to fields      |
| i18n (UI)         | Paraglide JS: `id` and `en`, English is the base. **(later)** `zh-Hans`, `zh-Hant`             |
| UI components     | shadcn-svelte on Bits UI, copied into `apps/web/src/lib/components/ui/`. Toasts: svelte-sonner |
| Tests             | `bun test` (unit and integration), Playwright (e2e)                                            |

The browser talks to the API on the same origin under `/api`: the Vite proxy in development, Caddy in production. There is no CORS and no token in `localStorage`.

## Commands

Run these from the repository root with Bun.

- `bun install` installs all workspace dependencies.
- `bun run dev` starts the API and web together. Use `bun run dev:api` or `bun run dev:web` to start either server on its own.
- `bun run build` produces the static SPA in `apps/web/build`.
- `bun run check` type-checks all three workspaces. `bun run lint` checks formatting and ESLint rules.
- `bun run test` runs the API and shared Bun tests. `bun run test:e2e` runs Playwright in the web workspace.
- `bun run db:generate`, `bun run db:migrate`, and `bun run db:seed` delegate to the API workspace.

Local Postgres 18 runs natively (no Docker) on `127.0.0.1:5432`, with role `churchapp` and databases `churchapp_dev` and `churchapp_test`. Tests refuse any database whose name does not end in `_test`.

## Deployment

One VPS (Rumahweb VPS KVM, Ubuntu). Caddy serves `apps/web/build` and forwards `/api` to the Bun process running Elysia. Postgres 18 on the same machine. No cPanel.

## Layout

```
apps/api/src/
  config.ts              zod-validated env, read once at startup
  errors.ts              NotFoundError, ForbiddenError, ValidationError + mapping to HTTP
  db/client.ts           drizzle instance, casing: 'snake_case'
  db/schema/<domain>.ts  one file per domain
  modules/<domain>/
    routes.ts            Elysia plugin for the domain
    repository.ts        ALL Drizzle queries for the domain
    service.ts           business logic
    service.test.ts
    <part>/              a big domain splits by job (auth/login, auth/otp, person/household)
apps/web/src/
  lib/api/               Eden Treaty client (api.ts) and signed-in session
  lib/components/        shared building blocks; shadcn primitives in components/ui/
  lib/features/<feature>/  components and helpers for one feature (auth, people, branches, staff)
  lib/utils/             form, format, theme and cn helpers
  routes/(admin)/        staff screens
  routes/(auth)/         sign-in and password screens
  routes/(member)/       member screens (later)
apps/web/e2e/
  specs/                 Playwright tests
  support/               test API, sign-in helpers, sample data, style audit
packages/shared/src/<domain>.ts   zod schemas
docs/research/           background research, not product truth
```

## Layers (strict)

1. **Route** (`routes.ts`, an Elysia plugin) parses the request, calls one service function with the `actor`, and maps domain errors to HTTP. It holds no logic and makes no `db` calls.
2. **Service** validates with zod, enforces business rules, and opens a transaction for writes. It does not import Elysia. It does not call `db` directly.
3. **Repository** is the only place that touches `db` / `tx`. Every query on branch-owned data filters through `getAccessibleBranchIds(actor)`.

The `actor` (person id, roles, accessible branch ids) is built once per request with Elysia `derive` and passed to services as an argument. There is no global request context.

Services may call other modules' services, never other modules' repositories.

## Branch scoping

Staff see and change only their own branch's data. `getAccessibleBranchIds(actor)` returns `'all'` for `superadmin` or the branch ids of the actor's `branch_admin` roles. A person or household outside those branches is answered with 404, never 403.

## Database rules

- **No N+1 queries.** Never query inside a loop or per row. Load related data with a `JOIN`, or with one `inArray()` query per list, then group the result in memory.
- **Avoid subqueries.** Prefer `JOIN`s. Use a subquery only when a join cannot express the query, and say why in a one-line comment.
- Select only the columns the caller uses on list endpoints. Do not `select()` everything.
- Use keyset (cursor) pagination, never `OFFSET`. Order by a unique key, such as `(created_at, id)`. Return `{ items, nextCursor }`. Default page size is 50, and the server enforces a maximum of 100.
- Add an index for every column used in `WHERE`, `JOIN`, or `ORDER BY` on large tables.
- Uniqueness rules are DB constraints (unique indexes), not check-then-insert code.
- Postgres uses snake_case and TypeScript uses camelCase. Drizzle maps them; never map by hand.
- Primary keys are UUID v7 (`uuidv7()`, Postgres 18).
- **Soft delete only.** Church data is never deleted: set `deleted_at`, filter `deleted_at is null` by default, and make unique indexes partial `where deleted_at is null`. Only `sessions`, `otp_codes`, `login_throttles`, `email_codes`, `ip_throttles`, sent `email_outbox` rows older than 30 days, and `notifications` older than 90 days are hard-deleted.

## Audit log

- Every mutation writes an audit row through `recordAudit(tx, ...)` **inside the same transaction**. The one exception is marking a Notification read.
- `diff` holds **only the changed fields**: `{ field: { before, after } }`. Build it with the shared diff helper. Never store the full record. A create stores `after` values only.
- Never put secrets in audit rows (password hashes, OTP codes, tokens).
- **(later)** When an adult acts for a household member, the row records both `actor_person_id` and `on_behalf_of_person_id`.

## Auth

- Phase 0: only staff (`superadmin`, `branch_admin`) log in. Staff are people in the register; a superadmin gives a person an email and a role. The first superadmin comes from the seed script.
- Login is an email plus password, then a one-time code (OTP) sent by email. Both steps are required on every login.
- Password setup and reset are verified by an email OTP. One reset request per account per 2 minutes. Sign-in and reset codes are each capped at 10 per account per 24 hours.
- Sign-in attempts are capped per visitor network (`IP_LOGINS_PER_MINUTE`); an IPv6 visitor counts as its /64. The password hash is checked outside any transaction.
- Only a superadmin changes the email or birth date of a person with a live role, whatever the branch.
- Failed attempts are counted per identifier typed, in `login_throttles`, whether or not an account has it. After `LOGIN_MAX_FAILED_ATTEMPTS` failures (env, default 5), reply "try again in 2 minutes" and block further attempts for 2 minutes. Record `last_login_at` on success.
- Changing or resetting a password, or suspending an account, ends all of that person's sessions.
- Sessions use an opaque token in an HTTP-only, `SameSite=Lax`, `Secure` cookie, stored hashed in `sessions`, and can be revoked instantly.
- Never reveal whether an account exists. Return the same error for an unknown user and a wrong password.
- **(later)** Member login, phone identifiers, and OTP over WhatsApp through the WhatsApp Cloud API directly from Meta (no reseller), with email as the fallback.

## Later phases (not phase 0)

- **Content translation:** published warta and announcements are machine-translated once into the other locales with Claude Haiku 5.5 (`claude-haiku-5-5`), server-side only, after the publish commits, with `pending`/`done`/`failed` status and retries. Private content is never sent to an external service.
- **Error logging:** unexpected 500 errors saved to a table, purged after 1 month.
- **Attachments:** files in one polymorphic `attachments` table with an access check per owner type.
- **NIK:** encrypted at rest, masked on screen, recorded in audit as `{ nik: { changed: true } }`.

## UI rules

- Every list and table loads pages over keyset pagination with infinite scroll. Never load a full table into the browser. **(later)** Virtualized rows and Select2-like searchable selects.
- All user-facing text comes from Paraglide messages. No hard-coded strings. The API returns message keys, never translated text; the one exception is Notification lines, which share their wording with the emails in `modules/notification/texts/`. A new text goes in `en.json` and `id.json`; `messages.test.ts` fails without it.
- The language changes without a reload. A label or formatter made once in a component's script goes in `$derived`.
- Dialogs, confirmations, and toasts use the shared components. Never call browser `alert()` / `confirm()` / `prompt()`.
- A reusable custom component goes in `apps/web/src/lib/components/` (shared) or `apps/web/src/lib/features/<feature>/` (one feature), not inside a route.
- zod error messages are message keys, translated at render time.
- Member screens are phone-first and must work for older users: large tap targets, readable text sizes, and support for OS text scaling.
- Primary brand color is `#8C0001`. The logo is `static/brand/grii-logo-source.png`, white, for dark backgrounds only.

## Code style

- **KISS.** Functions stay under ~40 lines and files under ~200 lines. Split when they grow.
- Code, identifiers, comments, and base-locale copy are English only. Indonesian appears only in translations and brand names (e.g. "Gereja Reformed Injili Indonesia").
- **Comments explain why, never what.** Don't add comments that restate the code, and don't add JSDoc to obvious functions.
- No speculative abstractions, options, or "for later" code.
- Every service function with logic gets a unit test. Branch scoping and audit writes get integration tests against the test Postgres.
