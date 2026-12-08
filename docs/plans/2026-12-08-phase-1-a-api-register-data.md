# Phase 1 A: Register Data (Identity, Member ID, Location, One Email) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every person in the register has a Member ID, an identity number (except babies), a structured address, and one email that is also their login; accounts work without a staff role.

**Architecture:** One migration changes `people` and `accounts` and adds `provinces`/`cities`. `packages/shared` gets the identity and location schemas that the registration plans reuse. Phase 0 person, staff, and auth code is adjusted in place; no new module except `location`.

**Tech Stack:** as phase 0 (Bun, Elysia, Drizzle, Postgres 18, zod 4, `bun test`).

**Spec:** `docs/specs/2026-12-08-phase-1-design.md` (Calls, Data). Phase 0 spec and `CLAUDE.md` still apply.

## Global Constraints

- All phase 0 constraints (`docs/plans/2026-12-06-phase-0-a-api.md`, Global Constraints) still hold.
- Member ID: `GRII-` + church-wide sequence, zero-padded to at least 6 digits (`GRII-000123`), never reused (unique index is not partial).
- Identity: `identity_type` `nik` | `passport`; NIK `^\d{16}$`; passport `^[A-Z0-9]{6,20}$` after trim + upper-case. Required on create unless the person is under 1 year old (Jakarta date). Never required on update.
- Identity numbers are plain text (spec decision 6). Audit diff for `identityType`/`identityNumber` is always `{ identityNumber: { changed: true } }`, never a value.
- A taken identity number answers `fields.identityNumber = 'error_identity_unavailable'`; a taken email `fields.email = 'error_email_taken'`.
- Location: `countryCode` ISO 3166-1 alpha-2. `ID` ⇒ `provinceCode` + `cityCode` (city must belong to province), names null. Other ⇒ `cityName` required, `provinceName` optional, codes null.
- One email per person: `people.email` is the login; `accounts.email` is dropped.

## Review Focus

- **Member ID past 999999** → `GRII-1000000`, not truncated. Test in Task 1.
- **Same NIK typed with spaces** (`3174 0101 0101 0001`) → stored without spaces and still collides with the stored one. Test in Task 2.
- **Indonesian city from another province** (`31` + `32.73`) → 400 `fields.cityCode = 'error_invalid'`, no FK error 500. Test in Task 3.
- **Staff edits only the phone of a 2-year-old without NIK** → saves; the identity rule is create-only. Test in Task 4.
- **A former staff member logs in after their last role is removed** → still logs in, lands as a member (`roles: []`). Test in Task 6.

---

## File Structure

```
apps/api/drizzle/0002_phase_1_register_data.sql     generated + hand-written function and seed
apps/api/src/db/schema/person.ts                    identity, member_id, location columns
apps/api/src/db/schema/location.ts                  provinces, cities
apps/api/src/db/schema/auth.ts                      accounts without email
apps/api/src/db/location-seed/wilayah.json          [{ code, name, cities: [{ code, name }] }]
apps/api/src/modules/location/{repository,service,routes}.ts, location.int.test.ts
apps/api/src/modules/audit/diff.ts                  identity redaction
packages/shared/src/identity.ts                     identityFields, babyCutoff, maskIdentity
packages/shared/src/location.ts                     countryCodes, locationFields, refineLocation
packages/shared/src/person.ts                       personInput / personUpdateInput use the above
```

---

### Task 1: Migration — Member ID, identity, location, one email

**Files:**

- Create: `apps/api/src/db/schema/location.ts`, `apps/api/src/db/location-seed/wilayah.json`
- Modify: `apps/api/src/db/schema/person.ts`, `apps/api/src/db/schema/auth.ts`, `apps/api/src/db/schema/index.ts`
- Generate: `apps/api/drizzle/0002_phase_1_register_data.sql` (then append hand-written SQL)
- Test: `apps/api/src/db/schema.int.test.ts`

**Interfaces:**

- Produces: tables `provinces(code varchar(2) PK, name)`, `cities(code varchar(5) PK, province_code FK, name)`; `people.member_id`, `identity_type`, `identity_number`, `country_code`, `province_code`, `city_code`, `province_name`, `city_name` (and no `city`); `accounts` without `email`; SQL function `next_member_id()`.

- [ ] **Step 1: Write failing tests** in `schema.int.test.ts`:
  - `member ids come from one sequence`: insert two people → `GRII-000001`-shaped, second = first + 1.
  - `member id grows past six digits`: `select setval('member_id_seq', 999999)`, insert → `member_id === 'GRII-1000000'`.
  - `live identity numbers are unique`: two live people with `('nik','3174010101010001')` → unique violation `people_identity_live`; soft-delete the first → insert succeeds.
  - `identity columns go together`: `identity_type` set, number null → check violation `people_identity_pair`.
  - `indonesian address needs codes`: `country_code 'ID'` with `city_name` and no codes → check violation `people_location_shape`; `country_code 'SG'` with `city_name 'Singapore'` → ok.
  - `live emails are unique`: two live people with `a@x.id` → violation `people_email_live`.
  - `location seed loaded`: `count(*) from provinces = 38`, cities > 500, `cities.code = '31.71'` belongs to `'31'`.
- [ ] **Step 2:** `bun run test -- schema` → FAIL.
- [ ] **Step 3: Schema.** In `person.ts`: enum `identityType('identity_type', ['nik','passport'])`; columns per Interfaces (`member_id varchar(20) not null default next_member_id()` via `sql\`next_member_id()\``, `country_code char(2) not null default 'ID'`, names `varchar(150)`); drop `city`; indexes `people_member_id`unique,`people_identity_live`unique`(identity_type, identity_number) where deleted_at is null`, `people_email_live`unique`(email) where email is not null and deleted_at is null`, `people_city_code`index; checks`people_identity_pair`and`people_location_shape` (`(country_code = 'ID') = (province_code is not null and city_code is not null and province_name is null and city_name is null)`and`country_code = 'ID' or city_name is not null`). In `auth.ts`drop`email`from`accounts`. Add a `shortcut:`comment on`identity_number`: plain text in phase 1, encrypt before go-live; passports carry no country.
- [ ] **Step 4: Seed data.** `wilayah.json` holds the 38 provinces and their regencies/cities with Kemendagri codes (source: Kepmendagri 2022+ region codes, e.g. the `cahyadsn/wilayah` dataset; check its license before copying). Shape: `[{ "code": "31", "name": "DKI Jakarta", "cities": [{ "code": "31.71", "name": "Kota Jakarta Pusat" }] }]`.
- [ ] **Step 5: Migration.** `bun run db:generate`, then append by hand: `create sequence member_id_seq;` and `create function next_member_id() returns varchar language sql as $$ select 'GRII-' || lpad(n::text, greatest(6, length(n::text)), '0') from (select nextval('member_id_seq') n) s $$;` placed before the `people` alter; and `insert` statements for provinces and cities generated from `wilayah.json` by a one-off script (commit the SQL, not the script).
- [ ] **Step 6:** `bun run db:migrate && bun run test -- schema` → PASS. Fix every phase 0 fixture that used `city` or `accounts.email` (`person/test-fixtures.ts` `fields`, `auth/test-fixtures.ts`, `scripts/` seed) to the new columns; `bun run test` → PASS.
- [ ] **Step 7: Commit** `feat(api): member id, identity number, location, one email per person`.

### Task 2: Shared identity schema and audit redaction

**Files:**

- Create: `packages/shared/src/identity.ts`, `packages/shared/src/identity.test.ts`
- Modify: `packages/shared/src/index.ts`, `apps/api/src/modules/audit/diff.ts`, `apps/api/src/modules/audit/diff.test.ts`

**Interfaces:**

- Produces: `identityFields = { identityType: z.enum(['nik','passport']).nullish(), identityNumber: z.string().nullish() }` (normalized); `refineIdentity(value, ctx, { required: boolean })`; `isBaby(birthDate: string, today?: string): boolean` (under 1 year, Jakarta date); `maskIdentity(type, number): string` (NIK `3174••••••••0001`: first 4 + 8 dots + last 4; passport: first 2 + dots + last 2); `redactIdentity(diff)` in `diff.ts`, applied inside `diffChanges` and `createdDiff`.

- [ ] **Step 1: Failing tests** (`identity.test.ts`): `'3174 0101 0101 0001'` → `'3174010101010001'`; NIK of 15 digits → `error_invalid` on `identityNumber`; passport `' a1b2c3 '` → `'A1B2C3'`; missing number with `required` and birth date 2 years ago → `error_required`; missing with birth date 3 months ago → ok; `isBaby('2025-12-08', '2026-12-08') === false`, `isBaby('2025-12-09', '2026-12-08') === true`; `maskIdentity('nik','3174010101010001') === '3174••••••••0001'`, `maskIdentity('passport','A1234567') === 'A1••••67'`. In `diff.test.ts`: `diffChanges({identityNumber:'1'},{identityNumber:'2', phone:'+62811'})` → `{ identityNumber: { changed: true }, phone: {…} }`; `createdDiff({identityType:'nik', identityNumber:'3174…'})` → `{ identityNumber: { changed: true } }` only.
- [ ] **Step 2:** run → FAIL.
- [ ] **Step 3:** implement as named above. A change to only `identityType` also yields `{ identityNumber: { changed: true } }`.
- [ ] **Step 4:** `bun run test` → PASS.
- [ ] **Step 5: Commit** `feat(shared): identity number rules, masking, audit redaction`.

### Task 3: Shared location schema and location endpoints

**Files:**

- Create: `packages/shared/src/location.ts`, `packages/shared/src/location.test.ts`, `apps/api/src/modules/location/{repository,service,routes}.ts`, `apps/api/src/modules/location/location.int.test.ts`
- Modify: `apps/api/src/app.ts`

**Interfaces:**

- Produces: `countryCodes: readonly string[]` (ISO 3166-1 alpha-2, ~249); `locationFields` (`countryCode`, `provinceCode`, `cityCode`, `provinceName`, `cityName`); `refineLocation(value, ctx)` for the shape rule; `provinceCodeParams`.
- Produces API: `GET /api/locations/provinces` → `[{ code, name }]` ordered by name; `GET /api/locations/provinces/:code/cities` → `[{ code, name }]` ordered by name, 404 for unknown province. Public (no actor). Service `cityBelongsTo(tx, provinceCode, cityCode): Promise<boolean>` for the person services.

- [ ] **Step 1: Failing tests:** shared — `countryCode 'XX'` → `error_invalid`; `ID` without `cityCode` → `fields.cityCode = 'error_required'`; `SG` with codes → `error_invalid`. API — provinces returns 38 rows with `{ code: '31', name: 'DKI Jakarta' }`; cities of `31` all start with `31.`; cities of `99` → 404.
- [ ] **Step 2:** run → FAIL.
- [ ] **Step 3:** implement. Lists are not paginated: a province has at most ~40 cities (spec Calls); say so in a one-line comment in the repository.
- [ ] **Step 4:** `bun run test` → PASS.
- [ ] **Step 5: Commit** `feat(api): Indonesian provinces and cities`.

### Task 4: Person create/update with identity and location

**Files:**

- Modify: `packages/shared/src/person.ts`, `apps/api/src/modules/person/repository.ts`, `apps/api/src/modules/person/service.ts`, `apps/api/src/modules/person/household/household-service.ts`
- Test: `apps/api/src/modules/person/person.int.test.ts`, `apps/api/src/modules/person/household/household.int.test.ts`

**Interfaces:**

- Consumes: Task 2 `identityFields`, `refineIdentity`; Task 3 `locationFields`, `refineLocation`, `cityBelongsTo`.
- Produces: `personInput` = phase 0 fields − `city` + `identityFields` + `locationFields`, refined with `{ required: true }` identity and location shape. `personUpdateInput` = partial + `updatedAt`; identity refine with `{ required: false }`; if any location key is present, all five are validated together. `personFields` (repository) returns `memberId`, identity, location. `inTransaction` in `person/repository.ts` also maps `people_identity_live` → `ValidationError({ identityNumber: 'error_identity_unavailable' })` and `people_email_live` → `ValidationError({ email: 'error_email_taken' })`.

- [ ] **Step 1: Failing tests:** create household with a NIK already live in another branch → 400 `error_identity_unavailable` and the reply names no person or branch; create a 3-month-old without identity → 201 with `memberId` matching `/^GRII-\d{6,}$/`; create a 5-year-old without identity → 400 `error_required`; PATCH phone of an existing 2-year-old without NIK → 200; PATCH `cityCode '32.73'` with `provinceCode '31'` → 400 `fields.cityCode = 'error_invalid'`; history of an identity change shows `{ identityNumber: { changed: true } }`.
- [ ] **Step 2:** run → FAIL.
- [ ] **Step 3:** implement; city ↔ province check calls `cityBelongsTo` inside the transaction before insert/update.
- [ ] **Step 4:** `bun run test` → PASS.
- [ ] **Step 5: Commit** `feat(api): identity number and address on people`.

### Task 5: One email per person (staff side)

**Files:**

- Modify: `apps/api/src/modules/staff/service.ts`, `apps/api/src/modules/staff/repository.ts`, `apps/api/src/modules/person/service.ts`, `apps/api/src/modules/auth/repository.ts`
- Create: `apps/api/src/modules/account/service.ts`, `apps/api/src/modules/account/repository.ts`
- Test: `apps/api/src/modules/staff/staff.int.test.ts`, `apps/api/src/modules/person/person.int.test.ts`

**Interfaces:**

- Produces: `ensureAccount(tx: Tx, actorPersonId: string | null, person: { id: string; email: string | null; homeBranchId: string }): Promise<void>` in `account/service.ts` — creates an `accounts` row (no password) when the person has an email and none exists, auditing `account.created` with an empty diff; used by Task 4's update path, Plan B approval, and Plan C. `isEmailFree(email: string): Promise<boolean>` in the same file (no live person has it); plans B and C use it for fake sends and Login Requests. `findAccount(tx, { email } | { personId })` in `auth/repository.ts` replaces `findStaffAccount`: joins `people` on `accounts.person_id`, matches `people.email`, live person, `status = 'active'`, no role join. `findStaffRoles` keeps its shape but no longer requires a role to return the person: rename to `findActorRows(personId)` returning `{ fullName, roles[] }` (roles may be empty).
- Grant role: `grantRoleInput.email` now must equal the person's `people.email` when it is set; when `people.email` is null, grant sets it (audited as `person.updated`). Mismatch → `fields.email = 'error_email_mismatch'`; taken → `error_email_taken`.

- [ ] **Step 1: Failing tests:** staff PATCH a person's email from null to `budi@mail.id` → account row exists, audit has `account.created`; PATCH to an email another live person has → 400 `error_email_taken`; grant role to a person whose email differs → `error_email_mismatch`; login with `people.email` works for a seeded staff member.
- [ ] **Step 2:** run → FAIL.
- [ ] **Step 3:** implement; update every caller of `findStaffAccount` (`login-service.ts`, `password-service.ts`, `otp.ts` `withVerifiedCode`) to `findAccount`.
- [ ] **Step 4:** `bun run test` → PASS.
- [ ] **Step 5: Commit** `feat(api): one email per person is the login`.

### Task 6: Accounts outlive roles; removal suspends

**Files:**

- Modify: `apps/api/src/modules/staff/service.ts` (`removeRole`), `apps/api/src/modules/person/household/removal-service.ts`, `apps/api/src/modules/auth/session/session.ts`, `apps/api/src/modules/scope/actor.ts`
- Test: `apps/api/src/modules/staff/staff.int.test.ts`, `apps/api/src/modules/auth/session/session.int.test.ts`, `apps/api/src/modules/person/household/household.int.test.ts`

**Interfaces:**

- Produces: `sessionActor(token)` returns an actor whenever the session's person is live and the account active; `roles` may be `[]`. `GET /auth/me` returns `roles: []` for members. `requireStaff({ actor })` in `http/actor-plugin.ts`: throws `ForbiddenError` when `actor.roles` is empty; `personRoutes`, `branchRoutes`, `staffRoutes` (and Plan B's staff routes) resolve it after `requireActor`.
- `removeRole`: no longer suspends or ends sessions when the last role goes. Person/household removal: suspend each removed person's account and `endAllSessions` in the same transaction (account audit `status: active → suspended`). The phase 0 rule "removing a staff person is refused while they hold a role" stays.

- [ ] **Step 1: Failing tests:** remove the last role → account still `active`, `GET /auth/me` returns `roles: []`; a member session calling `GET /people`, `GET /branches`, `GET /staff` → 403; remove a person with an account → their session cookie now gets 401 `error_signed_out`.
- [ ] **Step 2:** run → FAIL.
- [ ] **Step 3:** implement.
- [ ] **Step 4:** `bun run test` → PASS. Run `bun run check` → 0 errors.
- [ ] **Step 5: Commit** `feat(api): member sessions without staff roles`.
