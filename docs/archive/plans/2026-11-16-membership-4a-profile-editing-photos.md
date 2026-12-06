# Membership 4a: Profile Editing, Acting for the Household, and Photos — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Home-branch staff edit a member's record, a member edits their own record and the records of household members they may act for, and both can set or remove a profile photo that is stored on the server's disk and served only to people allowed to see that person.

**Architecture:** Shared zod schemas for three edit sections (personal, address, church) live in `src/lib/people/edit.ts`, used by superforms on the client and by the service on the server. A new `people/edit-*` set of files decides who may edit whom (`staffEditTarget`, `familyEditTarget`, pure `canActFor`), and writes one section per transaction with an optimistic version check on `people.updated_at` and one `person.updated` audit row holding only the changed fields. A new `attachment` module re-encodes uploads with `sharp`, writes bytes under `UPLOAD_DIR`, keeps the row in the existing `attachments` table, and serves files through one access-checked endpoint, `GET /files/[id]`. Staff edit from dialogs on the existing record page; members edit on phone-first screens under `/profile`.

**Tech Stack:** SvelteKit 2, Svelte 5 runes, Drizzle, zod 4, `sveltekit-superforms` (zod4 adapter), `sharp` (new), Paraglide JS, Vitest (server, integration, client projects), Playwright.

**Spec:** `docs/superpowers/specs/2026-10-27-membership-design.md` (decision 8 "photo optional"; anti-goal "an existing member moved … without consent" is untouched here), and `docs/superpowers/specs/2026-10-26-foundation-database-design.md` (Goals "Any adult in a household can act for anyone else in it"; decisions 3, 6, 7, 10, 11, 13; calls "Edit conflicts", "Adult = age 17 or over", "Polymorphic attachments"; `attachments` table and its registry rules 1–2; `system_settings` key `household.adults_act_for_activated_adults`; `audit_logs.on_behalf_of_person_id`; Access rules "Acting for"). `CLAUDE.md`, `DESIGN.md`, `src/routes/(admin)/DESIGN.md`, `src/routes/(member)/DESIGN.md`, and `src/lib/components/DESIGN.md` are binding.

**User decisions for this plan (2026-11-16):**

- Plan 4 is split. **4a** (this plan): acting for the household, profile editing by staff and by members, photos. **4b**: `household_addition` (a family adds a newborn or new spouse into the approval queue) and the life changes (Got married, Passed away, Moved out, and their undo).
- Photos are stored on the **server's local disk**, in the folder `UPLOAD_DIR` from env.
- Every photo is **re-encoded with `sharp`**: longest side at most 800px, WebP, all metadata (EXIF, GPS) removed.
- Members, and adults acting for them, edit **all fields except Member ID and home branch**, with no staff approval: full name, nickname, Chinese name, sex, birth date, birth city, NIK, address, occupation, education, previous church, baptism, sidi, photo.

**Calls made in this plan (check these):**

- **Acting for is per URL, not a session mode.** Member screens address the person in the path (`/profile/<personId>/…`) and every request re-checks `canActFor`. The audit row's `on_behalf_of_person_id` is the person acted for. The existing `sessions.acting_as_person_id` column stays unused in 4a. `shortcut: the session column is dead until a feature needs a sticky "acting as" mode; drop it then or use it`.
- **Login email and phone are not editable in 4a.** Changing a login identifier needs an OTP to the new address, and a "taken" error would reveal that another account exists. They show read-only. A later plan adds "change my login" with OTP proof.
- **Staff who edit:** `branch_admin` and `superadmin`, for people whose home branch is in their scope (`editScope()`). A pastor reads but does not edit. A cross-branch view never edits (foundation decision 6).
- **Acting-for rule** (foundation Access rules): actor and target share a household, the actor is 17 or over on today's date in the actor's home-branch time zone, the target is not deceased, and either the target has no activated account or `household.adults_act_for_activated_adults` is `true`. A person always edits themself. A household member who fails the rule gets 403; anyone outside the household gets 404.
- **Non-members** (`is_member = false`) have the personal and address sections and a photo, no church section (they have no `member_profiles` row).
- **NIK:** the form never shows the stored NIK. A blank NIK field keeps the current value. Removing a NIK is not offered. A NIK already used by another person fails with `error_nik_unavailable` for staff and members alike. Accepted risk: a logged-in member can learn that a typed NIK is registered. Each such refusal for `via: 'family'` writes `person.nik_rejected` (no value, no hash) in its own transaction, so staff can see probing.
- **Non-members** need only name, sex, and birth date (membership spec "Non-member records"), so for them `nickname`, `birthCityId`, and `postalCode` are optional; for members they stay required as at registration.
- **Edit conflicts** (foundation call): each form carries `version`, the person's `updated_at` as an ISO string. A save whose version no longer matches fails with `error_stale` and saves nothing. A save that changes something bumps `people.updated_at`, including a church-only save; a save that changes nothing bumps nothing, so it does not stale other open forms.
- **A family edit cannot make a minor an adult.** With `via: 'family'`, a new `birthDate` that turns a person under 17 into a person of 17 or over fails with `error_birth_date_staff` ("Ask your church to change this birth date"), because adulthood grants acting-for rights. Staff may change it.
- **Photo files are never deleted from disk.** Replacing or removing a photo soft-deletes its `attachments` row (soft delete only); the old file stays. Only a file whose database transaction failed is removed.
- **Photo reads are not audited.** Opening a cross-branch record already writes `person.viewed_cross_branch`; auditing each image load would add a row per page view.
- **Who sees a photo:** staff who can view the person (`memberScope()` plus `canViewPerson()`), the person themself, and anyone in the person's household. Everyone else gets 404.
- **Upload limits:** at most 10 MB and 120 megapixels in; JPEG, PNG, or WebP judged by the file's magic bytes and then by decoding, never by the browser's content type (so SVG never reaches sharp). Production must set `BODY_SIZE_LIMIT=12M` for adapter-node (default is 512 KB); `.env.example` carries it uncommented. `vite dev` and `vite preview` do not apply this limit, so e2e does not test it.

**Not in this plan:** life changes, adding people to a household, changing login email or phone, removing a NIK, home branch transfer, the member directory, church photos for branches, image cropping in the browser.

## Global Constraints

- Layers: route → service → repository; only repositories touch `db` / `tx`. Services in `people/` call `attachment/` services and `settings/service.ts`, never their repositories.
- Every write in `db.transaction` with `recordAudit` in the same transaction. Audit actions: `person.updated` (entity `person`, branch = target's home branch, `diff` = changed fields only, `metadata.section` = the section), `person.photo_changed` and `person.photo_removed` (`diff: { photo: { before: <attachment id | null>, after: <attachment id | null> } }`). A NIK change is recorded as `{ nik: { changed: true } }`, never the value or hash.
- `on_behalf_of_person_id` = the target when a member acts for someone else; `null` when editing self or when staff edit.
- Adult = `ADULT_AGE` (17) via `ageOn()` and `todayIn()` from `src/lib/server/time.ts`.
- Member ID (`member_code`), `home_branch_id`, `is_member`, `household_id`, `deceased_on` are never changed by 4a.
- zod error messages are message keys (`error_*`), translated at render time.
- Member screens: 18px body, 48px targets, main action 56px full width, one task per screen, toast after each save. Members edit on full screens, never in a Dialog. Staff: Dialog for each section form (staff screens are desktop-first); AlertDialog for "Remove photo", titled with the person's name.
- Files only through `GET /files/[id]`; never a public folder; the service worker keeps caching static build files only.
- All copy from Paraglide in `en`, `id`, `zh-Hans`, `zh-Hant`. Functions under ~40 lines, files under ~200 lines. Comments say why, never what.

## Review Focus

1. A `version` round-tripped through the form must match even though Postgres stores microseconds and JavaScript dates hold milliseconds; an untouched form must save, and a form loaded before another save must fail with `error_stale`. Compare at millisecond precision (`date_trunc('milliseconds', updated_at)`). Test in Task 2.
2. A member who is 16 on the server's UTC date but already 17 in Jakarta (or the reverse) must get the answer for the actor's home-branch time zone. Test in Task 1 (`canActFor`).
3. A file that is a renamed `.txt`, a GIF, an image bigger than 40 megapixels, or a JPEG carrying GPS EXIF must be rejected (first three) or stored without any metadata (last). Test in Task 3.
4. `GET /files/<id>` for a soft-deleted (replaced) photo, for a person in another branch with no shared household, or with a non-UUID id must answer 404 with no bytes. Test in Task 3.
5. A member posting to another household's `/profile/<id>/personal` action, or an adult posting for an activated adult while the setting is off, must change nothing and write no audit row (404 and 403). `/profile/abc` (not a UUID) must answer 404, not 500. Test in Task 1 and Task 2.

---

## File Map

| File                                                                                          | Responsibility                                                             |
| --------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| `src/lib/server/modules/audit/diff.ts`                                                        | `diffOf()` changed-fields helper                                           |
| `src/lib/server/db/errors.ts`                                                                 | `isUniqueViolation()`                                                      |
| `src/lib/server/modules/audit/service.ts`                                                     | `onBehalfOfPersonId` override on `recordAudit`                             |
| `src/lib/server/modules/people/act-for.ts`                                                    | pure `canActFor()`                                                         |
| `src/lib/server/modules/people/edit-access.ts`                                                | `editScope()`, `staffEditTarget()`, `familyEditTarget()`, `canStaffEdit()` |
| `src/lib/server/modules/people/edit-repository.ts`                                            | edit reads, version claim, people / profile updates, household list        |
| `src/lib/server/modules/people/edit-service.ts`                                               | `editPerson()`, `editForm()`, `myHousehold()`                              |
| `src/lib/people/edit.ts`                                                                      | shared section schemas, `Section`, `toSectionInput()`                      |
| `src/lib/server/modules/attachment/image.ts`                                                  | `toProfileImage()` with sharp                                              |
| `src/lib/server/modules/attachment/storage.ts`                                                | bytes on disk under `UPLOAD_DIR`                                           |
| `src/lib/server/modules/attachment/repository.ts`                                             | attachment rows                                                            |
| `src/lib/server/modules/attachment/registry.ts`                                               | owner-type read checks                                                     |
| `src/lib/server/modules/attachment/service.ts`                                                | `setProfilePhoto()`, `removeProfilePhoto()`, `readAttachment()`            |
| `src/routes/files/[id]/+server.ts`                                                            | the one file endpoint                                                      |
| `src/lib/server/config.ts`, `.env.example`, `.env.test`, `.gitignore`, `playwright.config.ts` | `UPLOAD_DIR`, `BODY_SIZE_LIMIT`                                            |
| `src/lib/components/EditSection.svelte`, `PhotoForm.svelte`, `PersonPhoto.svelte`             | shared section form, photo form, photo or initials                         |
| `src/lib/server/modules/member/record-*.ts`, `src/routes/(admin)/members/[id]/*`              | `photoId`, `canEdit`, edit dialogs and actions                             |
| `src/routes/(member)/profile/**`                                                              | Me screen, person screen, section screens                                  |
| `e2e-db.ts`                                                                                   | `ensureFamily()`                                                           |
| `messages/{en,id,zh-Hans,zh-Hant}.json`                                                       | new copy                                                                   |

Integration tests use `asStaff()` from `registration/test-support.ts`, the factories, and `resetDb()`. Member-context tests add `asPerson(personId, fn)` to `test-support.ts`: `runWithContext({ personId, actingAsPersonId: null, ip: '127.0.0.1', roleAssignments: [] }, fn)`.

---

### Task 1: Who may edit whom, and the audit helpers

**Files:**

- Create: `src/lib/server/modules/audit/diff.ts`, `src/lib/server/db/errors.ts`, `src/lib/server/modules/people/act-for.ts`, `src/lib/server/modules/people/edit-access.ts`, `src/lib/server/modules/people/edit-repository.ts`
- Modify: `src/lib/server/modules/audit/service.ts`, `src/lib/server/modules/registration/test-support.ts`
- Test: `src/lib/server/modules/audit/diff.test.ts`, `src/lib/server/db/errors.int.test.ts`, `src/lib/server/modules/people/act-for.test.ts`, `src/lib/server/modules/people/edit-access.int.test.ts`

**Interfaces:**

- Produces:
  - `isUniqueViolation(err: unknown, constraint: string): boolean` in `src/lib/server/db/errors.ts`: walks `err` and `err.cause` (Drizzle wraps the driver error) for `code === '23505'` and `constraint_name === constraint`. Test: insert two people with the same `nikHash` and assert `isUniqueViolation(e, 'people_nik_hash_uniq')` is true and `isUniqueViolation(e, 'other')` false.
  - `diffOf(before: Record<string, unknown>, after: Record<string, unknown>): Record<string, { before: unknown; after: unknown }>`: only keys of `after` whose value differs from `before` (deep compare via `JSON.stringify`, so `null` vs `undefined` counts as a change only when one side is absent from JSON).
  - `RecordAuditInput` gains `onBehalfOfPersonId?: string | null`; when the key is present it wins over the context's `actingAsPersonId`.
  - `canActFor(actor: { id: string; householdId: string; birthDate: string; timezone: string }, target: { id: string; householdId: string; deceasedOn: string | null; activated: boolean }, adultsActForActivated: boolean, now?: Date): boolean`. `actor.id === target.id` → true (even before the other checks, except a deceased target → false).
  - Repository: `findEditPerson(id: string): Promise<EditPerson | undefined>` where `EditPerson = { id, householdId, homeBranchId, isMember, deceasedOn, birthDate, updatedAt: string, activated: boolean, timezone: string, nikHash: string | null }`. `updatedAt` is selected as `to_char(date_trunc('milliseconds', updated_at) at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')` so it equals `new Date(x).toISOString()` form. `activated` = an account row with `activated_at is not null`; `timezone` from the home branch. One query with joins.
  - `editScope(): AccessibleBranches` = `scopeFor(['superadmin', 'branch_admin'])`. `canStaffEdit(homeBranchId: string): boolean` (false on `ForbiddenError`).
  - `staffEditTarget(id: string): Promise<EditPerson>`: invalid UUID or missing → `NotFoundError`; `editScope()` (throws `ForbiddenError`); home branch out of scope → `NotFoundError`.
  - `familyEditTarget(id: string): Promise<{ target: EditPerson; onBehalfOf: string | null }>`: actor = `getContext().personId` (null → `ForbiddenError`), loaded with `findEditPerson` alongside the target (`Promise.all`), so the actor's birth date and branch time zone feed `canActFor`. An invalid UUID → `NotFoundError` before any query. Missing target, or target not in the actor's household → `NotFoundError`. In the household but `canActFor` false → `ForbiddenError`. `onBehalfOf` = target id when it is not the actor, else `null`. Reads the setting with `getSetting('household.adults_act_for_activated_adults')`.

- [ ] **Step 1: Write the failing unit tests.**
  - `diff.test.ts`: `diffOf({ a: 1, b: 'x' }, { a: 1, b: 'y' })` → `{ b: { before: 'x', after: 'y' } }`; `diffOf({ a: null }, { a: 'z' })` → `{ a: { before: null, after: 'z' } }`; equal objects → `{}`; nested objects compared by value (`{ addr: { line: 'A' } }` vs same → `{}`).
  - `act-for.test.ts` (`describe('canActFor')`), actor born `2009-06-02`, time zone `Asia/Jakarta`, same household:
    - `lets a person edit themself`;
    - `lets an adult act for a child with no account`;
    - `refuses a 16-year-old actor`: `now = new Date('2026-06-01T12:00:00Z')` → false;
    - `uses the actor's branch time zone for the 17th birthday`: `now = new Date('2026-06-01T18:00:00Z')` (already 2 June in Jakarta) → true; same instant with `timezone: 'America/Los_Angeles'` → false;
    - `refuses another household`; `refuses a deceased target`;
    - `allows an activated adult only while the setting is on`: `activated: true` with `true` → true, with `false` → false.
- [ ] **Step 2: Run them to verify they fail.** Run: `bun run test:unit -- --run src/lib/server/modules/audit/diff.test.ts src/lib/server/modules/people/act-for.test.ts`. Expected: FAIL (modules not found).
- [ ] **Step 3: Implement `diffOf`, `canActFor`, the audit override.**
- [ ] **Step 4: Run them.** Same command. Expected: PASS.
- [ ] **Step 5: Write the failing integration tests** `edit-access.int.test.ts` (household: Budi 40, Sari 38 with activated account, Andi 10 no account, all branch A; Rudi in another household):
  - `staffEditTarget` lets `branch_admin` of A and `superadmin` load Budi; refuses `pastor` of A with `ForbiddenError`; gives `NotFoundError` to `branch_admin` of branch B, and for `'not-a-uuid'`.
  - `familyEditTarget('abc')` → `NotFoundError`.
  - `familyEditTarget` as Budi: Andi → `{ onBehalfOf: andi.id }`; Budi → `{ onBehalfOf: null }`; Sari with the setting row `false` → `ForbiddenError`; Sari with no setting row → allowed; Rudi → `NotFoundError`.
  - as Andi (10): Budi → `ForbiddenError`.
  - `findEditPerson(budi.id).updatedAt` equals `new Date(<row updated_at>).toISOString()` (read the raw column with a second query).
  - `recordAudit` with `onBehalfOfPersonId: x` inside `asPerson(budi.id, …)` stores `actorPersonId: budi.id, onBehalfOfPersonId: x`.
- [ ] **Step 6: Run them to verify they fail.** Run: `bun run test:int -- src/lib/server/modules/people`. Expected: FAIL.
- [ ] **Step 7: Implement** `edit-repository.ts` (`findEditPerson` only, for now), `edit-access.ts`, `asPerson` in `test-support.ts`.
- [ ] **Step 8: Run them.** Run: `bun run test:int -- src/lib/server/modules/people src/lib/server/modules/audit`. Expected: PASS.
- [ ] **Step 9: Commit**

```bash
git add src/lib/server/modules/audit src/lib/server/db/errors.ts src/lib/server/db/errors.int.test.ts src/lib/server/modules/people src/lib/server/modules/registration/test-support.ts
git commit -m "feat(people): who may edit a person, acting-for rule, and audit diff helper"
```

---

### Task 2: Section schemas and the audited, versioned edit

**Files:**

- Create: `src/lib/people/edit.ts`, `src/lib/server/modules/people/edit-service.ts`
- Modify: `src/lib/server/modules/people/edit-repository.ts`
- Test: `src/lib/people/edit.test.ts`, `src/lib/server/modules/people/edit.int.test.ts`

**Interfaces:**

- Consumes: Task 1 `staffEditTarget`, `familyEditTarget`, `diffOf`, `recordAudit` with `onBehalfOfPersonId`.
- Produces:
  - `src/lib/people/edit.ts`: `SECTIONS = ['personal', 'address', 'church'] as const`, `Section`. `sectionSchema(section: Section, isMember: boolean): z.ZodObject` built from `personSchema` in `src/lib/registration/person.ts` (reuse, do not copy rules; it is a plain `z.object`, so `.pick` / `.extend` work), each extended with `version: z.iso.datetime()` (a tampered value fails validation instead of reaching `::timestamptz`):
    - `personal`: `personSchema.pick({ fullName, nickname, chineseName, sex, birthDate, birthCityId, nik })`;
    - `address`: `personSchema.shape.address` fields (`line`, `postalCode`, `cityId`) at top level;
    - `church`: `personSchema.pick({ occupation, education, previousChurch, baptism, sidi })`.
    - With `isMember: false`, `nickname`, `birthCityId`, and `postalCode` become optional (blank → `null`).
  - `EditVia = 'staff' | 'family'`.
  - `editPerson(via: EditVia, personId: string, section: Section, input: unknown): Promise<void>`.
  - `editForm(via: EditVia, personId: string, section: Section): Promise<{ fullName: string; isMember: boolean; values: … }>`: the current values for the member screens; `null` columns become `''`, `nik` always `''`, `version` = `EditPerson.updatedAt`. `church` for a non-member → `NotFoundError`.
  - `sectionValuesOf(detail: { person: typeof people.$inferSelect; profile: typeof memberProfiles.$inferSelect | null }): Partial<Record<Section, …>>`: pure, the same values built from a row the caller already loaded (used by `getMember` in Task 4 so the staff record needs no extra queries). `version` = `person.updatedAt.toISOString()`, which is millisecond precision like `EditPerson.updatedAt`.
  - Repository additions: `lockVersion(tx, id: string, version: string): Promise<boolean>` (`select id from people where id = $1 and deleted_at is null and date_trunc('milliseconds', updated_at) = $2::timestamptz for update`); `sectionValues(tx | db, id, section)`; `updatePerson(tx, id, values: Partial<typeof people.$inferInsert>)` (always sets `updatedAt: new Date()`, so a church-only save calls it with `{}` to bump the version); `updateProfile(tx, id, values: Partial<typeof memberProfiles.$inferInsert>)`.

Behaviour of `editPerson`, in order: load the target (`staffEditTarget` or `familyEditTarget`); `church` on a non-member → `NotFoundError`; a deceased target with `via: 'family'` is already refused by `canActFor`; parse `input` with `sectionSchema(section, target.isMember)` (failure → `ValidationError('error_invalid', issues)`); with `via: 'family'`, a `birthDate` that makes an under-17 person 17 or over → `ValidationError('error_birth_date_staff')`; then one `db.transaction`: `lockVersion` false → `ValidationError('error_stale')`; read `before` with `sectionValues`; map the input to columns (address → `addressLine`, `postalCode`, `cityId`; baptism/sidi → the six profile columns; a non-blank NIK → `nikEncrypted` + `nikHash` via `encryptNik` / `keyedHash`, blank → untouched); build the diff from the column values with `diffOf`, dropping `nikEncrypted` / `nikHash` and adding `nik: { changed: true }` when the hash changed; an empty diff writes nothing (no version bump, no audit); else write, then `recordAudit({ action: 'person.updated', entityType: 'person', entityId, branchId: homeBranchId, diff, metadata: { section }, onBehalfOfPersonId })`. `isUniqueViolation(err, 'people_nik_hash_uniq')` → `ValidationError('error_nik_unavailable')`, and for `via: 'family'` a separate transaction records `person.nik_rejected` (entity the target, no diff).

- [ ] **Step 1: Write the failing unit test** `edit.test.ts`: `sectionSchema('personal', true)` accepts a full valid personal object plus `version: new Date().toISOString()`, rejects `version: 'x'`, rejects a `birthDate` in the future with `error_date_in_future`, turns `nik: ''` into `undefined`, requires `nickname`; `sectionSchema('personal', false)` accepts a blank `nickname` and `birthCityId` as `null`; `sectionSchema('church', true)` with `baptism: { baptized: true }` and no date fails at `baptism.date` with `error_required`; `sectionSchema('address', true)` has no `relation` key and requires `cityId`. `sectionValuesOf` for a member row with `nickname: null` gives `nickname: ''`, `nik: ''`, and `version` equal to `updatedAt.toISOString()`.
- [ ] **Step 2: Run it to verify it fails.** Run: `bun run test:unit -- --run src/lib/people`. Expected: FAIL.
- [ ] **Step 3: Implement `src/lib/people/edit.ts`.** Run the same command. Expected: PASS.
- [ ] **Step 4: Write the failing integration tests** `edit.int.test.ts`, same household fixture as Task 1:
  - `staff change a nickname, audited with only the change`: `asStaff('branch_admin', A, () => editPerson('staff', budi.id, 'personal', { ...current, nickname: 'Bud', version }))`; row updated; one audit `person.updated`, `diff: { nickname: { before: 'Budi', after: 'Bud' } }`, `metadata.section: 'personal'`, `onBehalfOfPersonId: null`.
  - `an untouched form round-trips its version`: `editForm` then `editPerson` with the same values → no error, no audit row, `updated_at` unchanged.
  - `a non-member with no nickname saves`: a non-member made with `makePerson({ isMember: false, memberCode: null, nickname: null, birthCityId: null })` saves an untouched personal form.
  - `a parent cannot make a 16-year-old an adult` (`error_birth_date_staff`, nothing written); staff can.
  - `a family NIK clash is audited as person.nik_rejected` without the value.
  - Fixtures: member people in these tests set `nickname`, `birthCityId`, `postalCode`, as approved members always have them.
  - `a stale version saves nothing`: load `editForm`, save once, save again with the first version → `ValidationError('error_stale')`; one audit row only.
  - `a parent edits a child, recorded on behalf of the child`: `asPerson(budi.id, () => editPerson('family', andi.id, 'address', …))` → audit `actorPersonId: budi.id`, `onBehalfOfPersonId: andi.id`.
  - `a member cannot edit another household` (`NotFoundError`) `nor an activated adult while the setting is off` (`ForbiddenError`); both leave the row and `audit_logs` unchanged.
  - `a NIK change is audited without the value`: set NIK `3174012345670001` → diff `{ nik: { changed: true } }`; the audit row's JSON does not contain the digits.
  - `a blank NIK keeps the stored one`.
  - `a NIK used by someone else fails with error_nik_unavailable` and writes nothing.
  - `church details change baptism to yes with date and church` → three profile columns in the diff; `church` for a non-member → `NotFoundError`.
- [ ] **Step 5: Run them to verify they fail.** Run: `bun run test:int -- src/lib/server/modules/people`. Expected: FAIL.
- [ ] **Step 6: Implement** the repository additions and `edit-service.ts` (`editPerson`, `editForm`, `sectionValuesOf`). Keep the column mapping in one small function per section.
- [ ] **Step 7: Run them.** Run: `bun run test:int -- src/lib/server/modules/people`. Expected: PASS.
- [ ] **Step 8: Commit**

```bash
git add src/lib/people src/lib/server/modules/people
git commit -m "feat(people): edit a person by section with a version check and an audit diff"
```

---

### Task 3: Photo storage, processing, and the file endpoint

**Files:**

- Create: `src/lib/server/modules/attachment/image.ts`, `storage.ts`, `repository.ts`, `registry.ts`, `service.ts`, `src/routes/files/[id]/+server.ts`
- Modify: `package.json` (`sharp`), `src/lib/server/config.ts`, `.env.example`, `.env.test`, `.gitignore`, `playwright.config.ts`
- Test: `src/lib/server/modules/attachment/image.test.ts`, `src/lib/server/modules/attachment/photo.int.test.ts`

**Interfaces:**

- Consumes: Task 1 `staffEditTarget`, `familyEditTarget`, `isUniqueViolation`; Task 2 `EditVia`; `memberScope()` and `canViewPerson()` inside `member/access.ts`.
- Produces:
  - Config: `UPLOAD_DIR: z.string().default('uploads')`. `.env.example` adds `UPLOAD_DIR=uploads` and `BODY_SIZE_LIMIT=12M` (uncommented, with a comment line: adapter-node; photos are up to 10 MB). `.env.test` sets `UPLOAD_DIR=.superpowers/tmp/test-uploads`. `playwright.config.ts` webServer env adds `UPLOAD_DIR: 'test-results/uploads'` only. `.gitignore` adds `/uploads`.
  - `MAX_PHOTO_BYTES = 10 * 1024 * 1024`, `MAX_PHOTO_PIXELS = 120_000_000`. `toProfileImage(bytes: Buffer): Promise<{ bytes: Buffer; contentType: 'image/webp'; sha256: string }>`: over `MAX_PHOTO_BYTES` → `ValidationError('error_photo_too_large')`; magic bytes not JPEG (`FF D8 FF`), PNG (`89 50 4E 47`), or WebP (`RIFF` … `WEBP` at offset 8) → `ValidationError('error_photo_type')` before sharp sees the bytes; `sharp(bytes, { limitInputPixels: MAX_PHOTO_PIXELS })`, a pixel-limit error → `error_photo_too_large`, any other decode failure → `error_photo_type`; then `.rotate().resize(800, 800, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 80 }).toBuffer()` (sharp drops metadata unless asked to keep it).
  - Storage: `saveFile(key: string, bytes: Buffer): Promise<void>` (creates folders), `readFile(key: string): Promise<Buffer>`, `removeFile(key: string): Promise<void>`. Keys look like `profile/<crypto.randomUUID()>.webp`. Every function resolves the path under `config.UPLOAD_DIR` and throws if the result is outside it.
  - Repository: `findProfilePhoto(tx | db, personId): Promise<{ id: string } | undefined>`, `insertAttachment(tx, row)`, `softDeleteAttachment(tx, id)`, `findAttachment(id): Promise<{ id, ownerType, ownerId, storageKey, contentType, sha256 } | undefined>` (live rows only), `photoIdsOf(personIds: string[]): Promise<Map<string, string>>` (one `inArray` query, for lists).
  - `canSeePerson(personId: string): Promise<boolean>` in `src/lib/server/modules/member/access.ts` (a member-module service over its own `record-repository`): true when the caller is the person or shares their household, or when `memberScope()` succeeds and `canViewPerson()` is not null; a `ForbiddenError` from `memberScope()` (members, guests) is caught and means "no staff access". Missing person → false.
  - Registry: `canReadOwner(ownerType: 'person' | 'branch', ownerId: string): Promise<boolean>`; `person` → `canSeePerson(ownerId)`; `branch` → true; any other type → false.
  - Service: `setProfilePhoto(via: EditVia, personId: string, file: File): Promise<void>`; `removeProfilePhoto(via: EditVia, personId: string): Promise<void>` (no photo → no write, no audit); `profilePhotoIds(personIds: string[]): Promise<Map<string, string>>` (service wrapper over `photoIdsOf`, for other modules); `findReadableAttachment(id: string): Promise<{ storageKey: string; contentType: string; sha256: string }>` (invalid UUID, missing, soft-deleted, or `canReadOwner` false → `NotFoundError`); `readAttachmentBytes(storageKey: string): Promise<Buffer>`.
  - `setProfilePhoto` order: target check → `toProfileImage` → `saveFile` → one transaction: soft-delete the current photo, insert the new row (`ownerType: 'person'`, `purpose: 'profile_photo'`, `position: 0`, `uploadedByPersonId` = actor), `recordAudit('person.photo_changed', …)` with `onBehalfOfPersonId` as in Task 2. If the transaction throws, `removeFile(key)` then rethrow; `isUniqueViolation(err, 'attachments_profile_photo_uniq')` becomes `ValidationError('error_stale')`.
  - Endpoint `GET /files/[id]`: `findReadableAttachment`; `If-None-Match` equal to `"<sha256>"` → 304 without reading the file; else `readAttachmentBytes` and 200 with the bytes, `Content-Type`, `ETag: "<sha256>"`, `Cache-Control: private, no-cache`, `X-Content-Type-Options: nosniff`. Errors through `mapErrorToHttp`.

- [ ] **Step 1: Install.** Run: `bun add sharp`. Expected: `sharp` in `dependencies`.
- [ ] **Step 2: Write the failing unit tests** `image.test.ts` (images built in the test with `sharp({ create: … })`):
  - `shrinks a large photo to 800px WebP`: a 2000×1000 PNG → output format `webp`, width 800, height 400.
  - `keeps a small photo at its size`: 300×200 JPEG → 300×200.
  - `removes EXIF and GPS`: a JPEG made with `.withMetadata({ exif: { IFD3: { GPSLatitudeRef: 'S', GPSLatitude: '6/1 10/1 0/1' } } })` → `(await sharp(out).metadata()).exif` is `undefined`.
  - `rejects text renamed as an image` (`Buffer.from('hello')`), `a GIF`, and `an SVG` (`Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>')`) with `error_photo_type`; `rejects more than 10 MB` (`Buffer.alloc(MAX_PHOTO_BYTES + 1)`) with `error_photo_too_large`; `accepts a 50-megapixel phone photo` (a JPEG made with `create` 8160×6120, quality 10 so it stays small); `rejects an image over 120 megapixels` (a PNG `create` 12000×11000, single channel, compressed) with `error_photo_too_large`.
- [ ] **Step 3: Run them to verify they fail.** Run: `bun run test:unit -- --run src/lib/server/modules/attachment`. Expected: FAIL.
- [ ] **Step 4: Implement `image.ts`.** Run the same command. Expected: PASS.
- [ ] **Step 5: Write the failing integration tests** `photo.int.test.ts` (household fixture from Task 1; a `File` built from a generated 100×100 PNG):
  - `a member sets their photo, stored and audited`: one live `attachments` row (`contentType: 'image/webp'`), the file exists under `UPLOAD_DIR`, one audit `person.photo_changed` with `diff.photo.before: null`.
  - `replacing a photo soft-deletes the old row and keeps its file`; the audit's `before` is the old id.
  - `remove photo soft-deletes and audits person.photo_removed`; removing again writes nothing.
  - `findReadableAttachment`: Budi reads Andi's photo; Rudi (other household) gets `NotFoundError`; `branch_admin` of A reads it; `branch_admin` of an unrelated branch gets `NotFoundError`; the replaced (soft-deleted) id gives `NotFoundError`; `'nope'` gives `NotFoundError`.
  - `staff set a photo, uploaded by the staff person`: `asStaff` has `personId: null` and `uploaded_by_person_id` is NOT NULL, so this test runs in `runWithContext` with a real staff person (as `tree.int.test.ts` does) and asserts `uploadedByPersonId`.
  - `a failed transaction leaves no file`: spy `recordAudit` to throw once (`vi.spyOn`), call `setProfilePhoto`, expect a reject and no new file in the folder.
  - `a member cannot set a photo for another household` (`NotFoundError`, no file written).
- [ ] **Step 6: Run them to verify they fail.** Run: `bun run test:int -- src/lib/server/modules/attachment`. Expected: FAIL.
- [ ] **Step 7: Implement** config, storage, repository, registry, service, and the endpoint.
- [ ] **Step 8: Run them.** Run: `bun run test:int -- src/lib/server/modules/attachment`. Expected: PASS.
- [ ] **Step 9: Commit**

```bash
git add package.json bun.lock src/lib/server/config.ts .env.example .env.test .gitignore playwright.config.ts src/lib/server/modules/attachment src/lib/server/modules/member/access.ts src/routes/files
git commit -m "feat(attachment): profile photos re-encoded with sharp, stored on disk, served with an access check"
```

---

### Task 4: Staff edit dialogs and photo on the member record

**Files:**

- Create: `src/lib/components/EditSection.svelte`, `src/lib/components/PhotoForm.svelte`, `src/lib/components/PersonPhoto.svelte`, `src/routes/(admin)/members/[id]/EditDialog.svelte`
- Modify: `src/lib/server/modules/member/record-repository.ts`, `record-service.ts`, `src/routes/(admin)/members/[id]/+page.server.ts`, `+page.svelte`, `messages/*.json`
- Test: `src/lib/server/modules/member/record.int.test.ts`, `src/lib/components/components.svelte.test.ts`, `src/routes/(admin)/members/member-edit.e2e.ts`

**Interfaces:**

- Consumes: Task 2 `sectionSchema`, `sectionValuesOf`, `editPerson`; Task 3 `setProfilePhoto`, `removeProfilePhoto`, `/files/[id]`; Task 1 `canStaffEdit`.
- Produces:
  - `getMember()` returns three more fields: `photoId: string | null` (left join on the live profile photo in `findPersonDetail`, same query), `canEdit: boolean` (`access === 'own' && canStaffEdit(homeBranchId)`), and `edit: ReturnType<typeof sectionValuesOf> | null` (only when `canEdit`, built from the row already loaded: no extra query, and the route still calls one service).
  - `PersonPhoto.svelte` props `{ photoId: string | null; name: string; size: 48 | 96 }`: `<img src="/files/<id>" alt={name}>` in a rounded square, or the initials of `name` on `--raised` when there is no photo.
  - `EditSection.svelte` props `{ section: Section; isMember: boolean; form: SuperValidated<…>; action: string; size: 'staff' | 'member'; onsaved: () => void }`: one superforms form (`dataType: 'json'`, because `baptism` / `sidi` are nested unions, as `RegistrationForm.svelte` does; `validators: zod4Client(sectionSchema(section, isMember))`), hidden `version`, fields built from the existing `Field`, `Input`, `CitySelect`, `AddressFields`, `SacramentFields`, and the occupation/education selects (copy the markup pattern from `PersonFields.svelte`, without `relation`, `email`, `phone`). The NIK field shows the hint "Leave blank to keep the current NIK". A form-level message `error_stale` or `error_nik_unavailable` shows above the save button, translated.
  - `PhotoForm.svelte` props `{ action: string; removeAction: string; hasPhoto: boolean; name: string; error: string | null; size: 'staff' | 'member' }`: `<input type="file" accept="image/jpeg,image/png,image/webp">` with a local preview (`URL.createObjectURL`); a file over 10 MB is refused in the browser with `error_photo_too_large` before upload; `error` (a message key from the action) shows translated under the input, tied with `aria-describedby`; Save; and, when `hasPhoto`, "Remove photo" behind `ConfirmDialog` titled with the person ("Remove the photo of Budi Santoso?" / "Remove photo").
  - Page actions on `members/[id]`: `personal`, `address`, `church` (each: `superValidate(request, zod4(sectionSchema(x, isMember)))`, invalid → `fail(400, { form })`, then `editPerson('staff', params.id, x, form.data)` and return `{ form }`; a `ValidationError` → `message(form, err.message, { status: 400 })`; others → `mapErrorToHttp`), `photo` (reads `formData.get('photo')` as `File`, `setProfilePhoto('staff', …)`; a `ValidationError` → `fail(400, { photoError: err.message })`), `removePhoto`. The load builds the section forms with `superValidate(record.edit[x], zod4(…), { errors: false })` only when `record.canEdit` (no `church` for non-members); `isMember` for the actions comes from a hidden field checked again by the service.
  - `EditDialog.svelte`: a `Dialog` with an "Edit" outline button in each card header (Personal, Address, Church), holding `EditSection`; closes and toasts `m.common_saved()` on success.
  - Header card shows `PersonPhoto` (96) and, when `canEdit`, a "Change photo" button opening a Dialog with `PhotoForm`.

- [ ] **Step 1: Write the failing tests.**
  - `record.int.test.ts`: `returns the photo id and canEdit`: with a live photo row → `photoId` is its id; `branch_admin` → `canEdit: true` and `edit.personal.version` set; `pastor` → `canEdit: false`, `edit: null`; a cross-branch view → `false`. `getMember` makes the same repository calls with and without `canEdit` (spy on `record-repository`).
  - `components.svelte.test.ts`: `PersonPhoto shows initials without a photo` (`name: 'Budi Santoso'` → text `BS`, no `img`); `PersonPhoto shows the image` (`photoId: 'x'` → `img[src="/files/x"]`, `alt` the name).
- [ ] **Step 2: Run them to verify they fail.** Run: `bun run test:int -- src/lib/server/modules/member/record.int.test.ts` and `bun run test:unit -- --run src/lib/components/components.svelte.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the record additions and `PersonPhoto`. Run the same commands. Expected: PASS.
- [ ] **Step 4: Build** `EditSection`, `PhotoForm`, `EditDialog`, the actions, and the page changes. New message keys in all four locales: `edit_personal_title`, `edit_address_title`, `edit_church_title`, `edit_nik_hint`, `edit_save`, `photo_change`, `photo_choose`, `photo_remove`, `photo_remove_confirm`, `photo_removed`, `error_stale` ("Someone else changed this record. Reload to see the latest, then try again."), `error_nik_unavailable` ("This NIK cannot be saved. Please contact your church."), `error_photo_type` ("Use a JPEG, PNG, or WebP photo."), `error_photo_too_large` ("The photo is larger than 10 MB or too many pixels."), `error_birth_date_staff` ("Ask your church to change this birth date."), and `common_saved` ("Saved"; it does not exist yet, and `settings_saved` stays as it is).
- [ ] **Step 5: Write the e2e test** `member-edit.e2e.ts` (`ensureStaff('edit-admin@grii.test', 'branch_admin')`, and a member of JKT from `memberOf`):
  - `a branch admin edits a nickname`: open the record, Personal card → Edit, change Nickname, Save, see "Saved", see the new nickname in the card.
  - `a stale form is refused`: open the dialog, change the row through `sql` with `set nickname = 'X', updated_at = now()` (there is no trigger; only Drizzle bumps `updated_at`), Save, see the stale message.
  - `a branch admin sets and removes a photo`: Change photo, choose `test-results`-generated PNG (write one with `sharp` in the test), Save, the header `img` loads with status 200; Remove photo, confirm, initials show.
  - `a text file renamed .png is refused with a message`: the form shows "Use a JPEG, PNG, or WebP photo." and no photo is set.
  - `a pastor sees no Edit buttons` (`ensureStaff('edit-pastor@grii.test', 'pastor')`).
- [ ] **Step 6: Run checks and e2e.** Run: `bun run check`, `bun run lint`, `bun run test:e2e -- src/routes/(admin)/members/member-edit.e2e.ts`. Expected: no errors, PASS.
- [ ] **Step 7: Commit**

```bash
git add src/lib/components src/lib/server/modules/member "src/routes/(admin)/members" messages
git commit -m "feat(member): staff edit a member by section and change their photo"
```

---

### Task 5: Member screens: Me, my household, and editing

**Files:**

- Create: `src/routes/(member)/profile/+page.server.ts`, `src/routes/(member)/profile/[personId]/+page.server.ts`, `+page.svelte`, `src/routes/(member)/profile/[personId]/[section=section]/+page.server.ts`, `+page.svelte`, `src/routes/(member)/profile/[personId]/photo/+page.server.ts`, `+page.svelte`, `src/params/section.ts`
- Modify: `src/routes/(member)/profile/+page.svelte`, `src/lib/server/modules/people/edit-service.ts`, `edit-repository.ts`, `e2e-db.ts`, `messages/*.json`
- Test: `src/lib/server/modules/people/household.int.test.ts`, `src/routes/(member)/profile/profile-edit.e2e.ts`

**Interfaces:**

- Consumes: Tasks 2–4 (`editForm`, `editPerson`, `EditSection`, `PhotoForm`, `PersonPhoto`, `setProfilePhoto`, `removeProfilePhoto`).
- Produces:
  - `myHousehold(): Promise<{ me: HouseholdRow; others: HouseholdRow[] }>` with `HouseholdRow = { id; fullName; memberCode: string | null; photoId: string | null; canEdit: boolean }`. One query for the household's live people (`deceased_on` included, so a deceased member shows without an Edit link), one `profilePhotoIds` (the attachment service wrapper, not its repository), the setting read, then `canActFor` per row in memory. No query per row.
  - `personSummary(personId: string)` in `edit-service.ts`: `familyEditTarget` plus the values shown on the person screen (name, Member ID, photo id, `isMember`, and one line per section: personal = nickname · birth date, address = street · city, church = occupation · baptized yes/no).
  - Routes:
    - `/profile`: `PersonPhoto` (96), name, Member ID, a 56px full-width "Edit my details" link to `/profile/<me.id>`, then "My household": one 56px row per other person (photo 48, name, Member ID or "Not a member"), a link to `/profile/<id>` when `canEdit`, plain text otherwise. Sign out stays at the bottom.
    - `/profile/[personId]`: title = the person's name; four 56px rows (Photo, Personal details, Address, Church details), each showing its summary line and linking to `/profile/<id>/<section>` (`photo` for the photo row); no church row for a non-member.
    - `/profile/[personId]/[section=section]`: the param matcher `src/params/section.ts` accepts only `personal | address | church`, so anything else is 404 by routing. `EditSection size="member"` with one named action `save` calling `editPerson('family', …)`; on success `redirect(303, '/profile/<id>?saved=1')` and the person screen toasts "Saved" once, then drops the param with `replaceState` (as `src/routes/login/+page.svelte` does).
    - `/profile/[personId]/photo`: its own static route (SvelteKit forbids a `default` action next to named ones), `PhotoForm size="member"` with named actions `save` and `remove`; a `ValidationError` → `fail(400, { photoError })`.
  - `e2e-db.ts`: `ensureFamily(prefix: string): Promise<{ adult: { id; email }; spouse: { id; email }; child: { id } }>`: one household in JKT; the adult (born 1985) and the spouse (born 1987) have activated accounts with the seeded password (copied as `ensureStaff` does) and member profiles; the child (born 2016) has no account. Idempotent on `adult.email`.

- [ ] **Step 1: Write the failing integration test** `household.int.test.ts`: as Budi, `myHousehold()` returns `me.id === budi.id`, `others` holds Sari and Andi, Andi `canEdit: true`, Sari `canEdit: true` with the setting on and `false` with the row `false`; as Andi (10) every other row has `canEdit: false`; `photoId` set for a person with a live photo. Assert the repository calls stay the same for a household of 2 and of 8 (`vi.spyOn` on the repository functions, as `tree.int.test.ts` does).
- [ ] **Step 2: Run it to verify it fails.** Run: `bun run test:int -- src/lib/server/modules/people/household.int.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `myHousehold`, `personSummary`, and the repository query. Run the same command. Expected: PASS.
- [ ] **Step 4: Build the three member screens** per the Interfaces block and `src/routes/(member)/DESIGN.md` (labels wrap, nothing under 15px, 8px between targets, back returns to the previous screen). New message keys in all four locales: `profile_edit_mine`, `profile_household`, `profile_photo`, `profile_personal`, `profile_address`, `profile_church`. Reuse `common_saved` (Task 4) and `member_not_member` (exists).
- [ ] **Step 5: Write the e2e test** `profile-edit.e2e.ts` at 390×844, signed in as `ensureFamily('pe').adult` with `signIn()`:
  - `a parent edits their child's address`: `/profile` → the child row → Address → change Street → Save → back on the child's screen with "Saved" and the new street.
  - `a parent sets their own photo`: Me → Edit my details → Photo → choose a generated PNG → Save → the photo shows on `/profile`.
  - `a stale save is refused` (between load and Save, `sql` updates the row with `updated_at = now()`).
  - `/profile/abc/personal` and `/profile/<id>/nope` answer 404.
  - `another household's person answers 404`: `page.goto('/profile/<budi id from memberOf>/personal')` shows the 404 page.
  - `tap targets are at least 48px and the Save button is 56px tall and full width`.
- [ ] **Step 6: Run checks and e2e.** Run: `bun run check`, `bun run lint`, `bun run test:e2e -- src/routes/(member)`. Expected: no errors, PASS (including the existing `member-shell.e2e.ts`, whose `main p` font-size check must still find a paragraph).
- [ ] **Step 7: Commit**

```bash
git add "src/routes/(member)/profile" src/params/section.ts src/lib/server/modules/people e2e-db.ts messages
git commit -m "feat(member): members edit themselves and their household, with photos"
```
