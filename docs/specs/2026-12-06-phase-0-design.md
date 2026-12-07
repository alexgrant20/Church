# Phase 0 Design: Staff Record Their Branch's Families

Status: draft for the user's review, 2026-12-06. Scope and architecture were
decided with the user on 2026-12-06 and are recorded in `PRODUCT.md`
(Phases) and `CLAUDE.md`. Terms follow `GLOSSARY.md`.

## Why

The earlier build grew into self-registration, approval, consent, Member IDs,
and a family tree before any branch had used it. The code was reset (tag
`v1-archive`). Phase 0 is the smallest version that is useful on its own: one
branch's staff can start keeping their families on the books, with branch
isolation and an audit trail from day one.

## Goals

1. Staff log in with email, password, and an email code.
2. A superadmin manages branches and gives people staff roles.
3. Staff enter households and their people, and correct or remove them.
4. Staff find a person quickly and see their household and change history.
5. Staff never see another branch's people.

## Non-goals

Everything in `PRODUCT.md` under "Not in phase 0". In particular: no member
login, no Member ID, no family tree, no export, no WhatsApp, no NIK, no
photos, no location tables, English UI only.

## Anti-goals

- A login screen that reveals whether an email has an account.
- A `branch_admin` reading or changing a person of another branch, even with
  the URL.
- A change with no audit row, or an audit row holding a password hash, code,
  or token.
- A row of church data removed by `DELETE`.

## Decisions made by the user

1. Separate frontend and backend in one Bun monorepo: `apps/web` (SvelteKit
   SPA), `apps/api` (Elysia), `packages/shared` (zod schemas).
2. Same origin: the browser calls `/api`, proxied by Vite in development and
   by Caddy in production. Session in an HTTP-only cookie.
3. Eden Treaty is the API client.
4. The `actor` is built per request with Elysia `derive` and passed to
   services.
5. Tests: `bun test` for unit and integration, Playwright for e2e.
6. Hosting: one Rumahweb VPS KVM (Ubuntu) with Caddy, the Bun API, and
   Postgres 18.
7. Only `superadmin` and `branch_admin` exist and log in.
8. Staff are people in the register. A superadmin gives a person a login
   email and a role; the person sets a password with an email code. The first
   superadmin comes from the seed.
9. Person fields: full name, nickname, sex, birth date, optional phone and
   email, address and city as free text, and a household relation (head,
   spouse, child, other).
10. A `branch_admin` can soft-delete a person or a household, audited. No
    restore screen.
11. The person screen shows a history of changes read from the audit log.

## Calls I made (check these)

- **A person's branch is `people.home_branch_id`.** Households have no branch
  column. A household is in scope when any of its live people is. In phase 0
  all people of a household are in the same branch: new people take the
  branch of the household they join.
- **At most one head per household,** as a partial unique index. A household
  can have no head (for example after the head is removed).
- **Removing a household removes all its people** in the same transaction.
  Removing the last live person of a household removes the household too.
- **A person cannot move to another household** in phase 0. Staff remove and
  re-enter instead. Moving comes with the family tree phase.
- **Contact email and login email are different fields.** `people.email` is
  where the church reaches the person. `accounts.email` is the login, set only
  for staff.
- **A login needs a live staff role.** Removing a person's last role suspends
  their account and ends their sessions. Removing a person who has a staff
  role is refused until the roles are removed.
- **Branches cannot be removed** in phase 0 (no screen, no endpoint).
  `branches.code` never changes once set.
- **Edit conflicts:** an update sends the `updatedAt` it loaded; the API
  refuses the save with 409 if the row changed since.
- **Email in development** is written to the API log instead of being sent.
  Production uses SMTP, set by env.
- **One code flow for password setup and reset.** A new staff member uses
  "Set or reset password" on the login screen with their login email.
- **Session lifetime:** 12 hours, sliding, renewed at most once an hour.

## Data

All tables: `id uuid primary key default uuidv7()` unless stated, timestamps
`timestamptz`, snake_case through Drizzle `casing: 'snake_case'`. Church data
tables have `deleted_at`; their unique indexes are partial
`where deleted_at is null`.

| Table              | Columns                                                                                                                                                                                                                                                                                                                                                                                | Indexes and checks                                                                                                                                             |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `branches`         | `code` varchar(8), `name` varchar(255), `address_line` varchar(500), `city` varchar(150), `timezone` varchar(50), `deleted_at`, `created_at`, `updated_at`                                                                                                                                                                                                                             | unique `code`; `code` matches `^[A-Z]{2,8}$`                                                                                                                   |
| `households`       | `deleted_at`, `created_at`, `updated_at`                                                                                                                                                                                                                                                                                                                                               |                                                                                                                                                                |
| `people`           | `full_name` varchar(255), `nickname` varchar(100) null, `sex` enum (`male`, `female`), `birth_date` date, `phone` varchar(20) null (E.164), `email` varchar(255) null (lowercased), `address_line` varchar(500), `city` varchar(150), `home_branch_id` FK, `household_id` FK, `household_relation` enum (`head`, `spouse`, `child`, `other`), `deleted_at`, `created_at`, `updated_at` | `(home_branch_id, full_name, id)` for the list; `household_id`; trigram on `full_name` and `nickname`; unique `household_id where household_relation = 'head'` |
| `accounts`         | `person_id` PK FK, `email` varchar(255) (lowercased), `password_hash` null, `password_set_at` null, `last_login_at` null, `status` enum (`active`, `suspended`), `created_at`, `updated_at`                                                                                                                                                                                            | unique `email`                                                                                                                                                 |
| `role_assignments` | `person_id` FK, `role` enum (`superadmin`, `branch_admin`), `branch_id` FK null, `deleted_at`, `created_at`                                                                                                                                                                                                                                                                            | check: superadmin has no branch, branch_admin has one; unique `(person_id, role, branch_id)` nulls not distinct; index `person_id`                             |
| `sessions`         | `id` char(64) PK (hash of the cookie token), `person_id` FK cascade, `expires_at`, `created_at`                                                                                                                                                                                                                                                                                        | index `person_id`                                                                                                                                              |
| `otp_codes`        | `person_id` FK cascade, `purpose` enum (`login`, `password`), `code_hash` char(64), `challenge_hash` char(64), `attempts` smallint, `expires_at`, `consumed_at` null, `created_at`                                                                                                                                                                                                     | unique `challenge_hash`; index `(person_id, purpose, created_at)`                                                                                              |
| `login_throttles`  | `identifier_hash` char(64) PK, `failed_count` smallint, `locked_until` null, `updated_at`                                                                                                                                                                                                                                                                                              |                                                                                                                                                                |
| `audit_logs`       | `actor_person_id` FK null, `action` varchar(100), `entity_type` varchar(50), `entity_id` uuid, `branch_id` FK null, `diff` jsonb, `created_at`                                                                                                                                                                                                                                         | `(entity_type, entity_id, created_at)`; `(actor_person_id, created_at)`                                                                                        |

### ERD

```mermaid
erDiagram
    branches ||--o{ people : "home branch of"
    branches ||--o{ role_assignments : "scopes"
    branches ||--o{ audit_logs : "scopes"
    households ||--|{ people : "contains"
    people ||--o| accounts : "logs in with"
    people ||--o{ role_assignments : "holds"
    people ||--o{ sessions : "has"
    people ||--o{ otp_codes : "receives"
    people ||--o{ audit_logs : "acted in"

    branches {
        uuid id PK
        varchar code UK "A-Z, 2-8, never changes"
        varchar name
        varchar address_line
        varchar city
        varchar timezone
        timestamptz deleted_at
    }
    households {
        uuid id PK
        timestamptz deleted_at
    }
    people {
        uuid id PK
        varchar full_name
        varchar nickname "null"
        enum sex "male, female"
        date birth_date
        varchar phone "null, E.164"
        varchar email "null, contact only"
        varchar address_line
        varchar city
        uuid home_branch_id FK
        uuid household_id FK
        enum household_relation "head, spouse, child, other"
        timestamptz deleted_at
    }
    accounts {
        uuid person_id PK, FK
        varchar email UK "login"
        varchar password_hash "null until set"
        timestamptz password_set_at
        timestamptz last_login_at
        enum status "active, suspended"
    }
    role_assignments {
        uuid id PK
        uuid person_id FK
        enum role "superadmin, branch_admin"
        uuid branch_id FK "null for superadmin"
        timestamptz deleted_at
    }
    sessions {
        char id PK "hash of cookie token"
        uuid person_id FK
        timestamptz expires_at
    }
    otp_codes {
        uuid id PK
        uuid person_id FK
        enum purpose "login, password"
        char code_hash
        char challenge_hash UK
        smallint attempts
        timestamptz expires_at
        timestamptz consumed_at
    }
    login_throttles {
        char identifier_hash PK
        smallint failed_count
        timestamptz locked_until
    }
    audit_logs {
        uuid id PK
        uuid actor_person_id FK "null for system"
        varchar action
        varchar entity_type
        uuid entity_id
        uuid branch_id FK "null"
        jsonb diff "changed fields only"
        timestamptz created_at
    }
```

`audit_logs.entity_id` has no foreign key: it points at a row of the table
named in `entity_type`.

`sessions`, `otp_codes`, and `login_throttles` are hard-deleted: a daily job
removes expired sessions, codes older than a day, and throttles idle for a
day.

Codes: 6 digits, stored as an HMAC with a server key, valid 5 minutes, dead
after 5 wrong tries, at most 3 per person per purpose per 15 minutes, and at
most one password code per 2 minutes and 10 per 24 hours. Sending a new code kills the previous
live one. The challenge hash ties the second step to the browser that passed
the first.

## API

All under `/api`, JSON. Errors: `{ code, fields? }`, where `code` and field
messages are message keys. Out-of-scope people and households answer 404.

| Method and path                         | Who                        | Does                                                                                  |
| --------------------------------------- | -------------------------- | ------------------------------------------------------------------------------------- |
| `POST /auth/login`                      | anyone                     | email + password; on success sends a login code, sets a challenge cookie              |
| `POST /auth/login/verify`               | challenge cookie           | code; starts a session                                                                |
| `POST /auth/logout`                     | session                    | ends this session                                                                     |
| `GET /auth/me`                          | session                    | the actor: person id, name, roles, branches                                           |
| `POST /auth/password`                   | anyone                     | email; sends a password code if an active staff account has it, same reply either way |
| `POST /auth/password/verify`            | challenge cookie           | code + new password; ends all sessions of that person                                 |
| `GET /branches`                         | staff                      | branches in scope                                                                     |
| `GET /branches/:id`                     | staff                      | one branch in scope; 404 outside scope or removed                                     |
| `POST /branches`, `PATCH /branches/:id` | superadmin                 | create, edit (code is fixed after create)                                             |
| `GET /people?q=&branchId=&cursor=`      | staff                      | keyset list in scope, ordered by `(full_name, id)`, search on name and nickname       |
| `GET /people/:id`                       | staff                      | person and the live people of their household                                         |
| `GET /people/:id/history?cursor=`       | staff                      | audit rows for that person, newest first                                              |
| `POST /households`                      | staff                      | a new household with one or more people, in one branch in scope                       |
| `POST /households/:id/people`           | staff                      | add a person to a household                                                           |
| `PATCH /people/:id`                     | staff                      | edit fields, with `updatedAt`                                                         |
| `DELETE /people/:id`                    | `branch_admin`, superadmin | soft delete                                                                           |
| `DELETE /households/:id`                | `branch_admin`, superadmin | soft delete household and its people                                                  |
| `GET /staff?cursor=`                    | superadmin                 | people with roles                                                                     |
| `POST /staff`                           | superadmin                 | person id + login email + role (+ branch); creates the account if needed              |
| `DELETE /staff/roles/:id`               | superadmin                 | removes a role; the last one suspends the account and ends sessions                   |

Audit actions: `branch.created`, `branch.updated`, `household.created`,
`household.removed`, `person.created`, `person.updated`, `person.removed`,
`staff.role_granted`, `staff.role_removed`, `account.password_set`,
`auth.login`. Login failures are not audited; they are counted in
`login_throttles`.

## Screens (`apps/web`)

Staff density, per `DESIGN.md` and `apps/web/src/routes/(admin)/DESIGN.md`.

- `/login`, `/login/verify`, `/password`, `/password/verify`
- `/people`: search box, branch filter for superadmin, infinite list
- `/people/new`: new household form (first person, then "add another")
- `/people/:id`: details, household list with links, history, edit and remove
- `/households/:id/add`: add a person to a household
- `/branches`, `/branches/new`, `/branches/:id` (superadmin)
- `/staff` (superadmin): list, grant a role, remove a role

After login a user lands on `/people`.

### No unstyled browser defaults (user's rule, 2026-12-06)

No element on any screen may show the browser's default look: no grey
`buttonface` buttons, inset inputs, blue underlined links, default focus
outlines, native date pickers, native `<select>` menus, default checkboxes,
default table borders, or Times-like fonts.

- **Base layer:** `apps/web/src/app.css` styles every native element a
  screen can contain (text, headings, links, lists, rules, tables, form
  controls, `::placeholder`, `::selection`, autofill, focus, scrollbars) from
  the `DESIGN.md` tokens, in both themes.
- **Controls only through components:** routes may not write `<button>`,
  `<input>`, `<select>`, `<textarea>`, `<table>`, or `<dialog>` directly; an
  ESLint rule (`svelte/no-restricted-html-elements`) allows them only inside
  `apps/web/src/lib/components/`.
- **Never native:** no `<select>` (use the Select component), no
  `type="date"` (use the DateField component), no `type="file"`, no
  `type="number"` spinners.
- **Checked automatically:** a Playwright style audit opens every screen in
  light and dark, at phone and desktop width, and fails on any element whose
  computed font is not IBM Plex, any control with `appearance: auto`, any
  link with the default link colour, and any focused control without the
  2px `--focus` ring.
- **Styleguide:** a development-only `/styleguide` route shows every
  component in every state (`apps/web/src/lib/components/DESIGN.md` §2). It
  is reviewed by the user before screens are built.
- **Theme without a server:** the SPA has no server render, so a small
  script, `static/theme.js`, loaded from `app.html`, reads the saved theme from `localStorage`
  (falling back to `prefers-color-scheme`) and sets `data-theme` before the
  first paint.

## Seed (development)

Two branches (`JKT`, `SBY`), one superadmin, one `branch_admin` per branch,
and a few households in each branch. `bun run db:seed` prints the dev logins.

## Testing

- Unit: every service function with logic (`bun test`).
- Integration, against the `churchapp_test` database on the local Postgres 18 (port 5432): branch scoping on
  every people and household endpoint, audit rows for every mutation, login
  throttle and code rules.
- E2E (Playwright): login with code, create a household with two people,
  edit a person and see the history, a `branch_admin` getting 404 on another
  branch's person.

## Left to the builder

- File split inside `apps/api/src/modules/` and the Drizzle schema files.
- Root scripts (`dev`, `check`, `lint`, `test`, `db:*`) and the Commands
  section of `CLAUDE.md`.
- Moving the existing tooling config (`vite.config.ts`, `components.json`,
  `project.inlang`, `static/`) into `apps/web`.
- The Caddyfile and a short deploy note.
