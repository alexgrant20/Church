# Membership 3b: Family Tree Diagram and Settings — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Staff open a full family tree of a member, drawn as generation rows across households with the member highlighted, and a superadmin can switch the tree off church-wide from a small Settings screen.

**Architecture:** A new `settings` module reads `system_settings` through one zod map of known keys and lets a superadmin change a key, audited. The `member` module gains a tree service: one recursive query collects the person ids of the connected family (capped), two Drizzle queries load those people and their relationship rows, a pure function assigns each person a generation row and a column, and `viewAccess()` (from plan 3) decides which nodes show a name. A thin route at `/members/[id]/tree` renders the result with a Svelte component: positioned HTML links for people over an `aria-hidden` SVG of lines.

**Tech Stack:** SvelteKit 2, Svelte 5 runes, Drizzle (`db.execute(sql…)` for the recursive query), zod 4, Paraglide JS, Vitest (unit and integration projects), Playwright. No new dependency.

**Spec:** `docs/superpowers/specs/2026-10-27-membership-design.md` (decision 15; calls "Family tree access", "Non-member records", "Death is a person status"; data change "`system_settings`: add `membership.family_tree_enabled`"; flow 5), and `docs/superpowers/specs/2026-10-26-foundation-database-design.md` (`person_relationships`; `system_settings`; "Cross-branch views are audited"; "Access rules"). `CLAUDE.md`, `DESIGN.md`, `src/routes/(admin)/DESIGN.md`, and `src/lib/components/DESIGN.md` are binding.

**User decisions for this plan (2026-11-13):**

- The tree reaches the **whole connected family**: every person linked through any chain of parent or spouse rows, with no limit on how many are stored. One screen shows the `MAX_TREE_PEOPLE = 200` relatives closest to the person it is opened for. To see further, staff click a relative, which opens that relative's own tree.
- The tree query must stay fast when `people` and `person_relationships` hold millions of rows: it reads only the ~200 people it shows, never the whole family.
- A **small Settings screen** for superadmins holds the one audited toggle. It follows `src/routes/(admin)/DESIGN.md` section 5.
- The diagram is **generation rows drawn by our own component**. No layout library.

**Calls made in this plan (check these):**

- A person in the tree whom the viewer may not see (no shared household with anyone in the viewer's scope) is drawn as a nameless node, "Relative in another branch", with no link, no Member ID, and no person id in the payload. The node keeps the tree connected without showing their details.
- Ended marriages (divorce, or the death of a spouse) stay in the tree, with a dashed line. Traversal follows them.
- Only the person the tree is opened for is audited as a cross-branch view. Other names in the tree are treated the same as the names on the Family tab, which writes no audit row.
- When the switch is off, the tree URL answers 404 and the record hides the "Family tree" action.
- A key with no row in `system_settings` reads as its default from the zod map. A row whose value has the wrong type throws, so a bad value is not silently ignored.

- "Closest" means fewest parent or spouse links away from the root. Ties at the edge of the 200 are cut in whatever order Postgres reaches them.
- A visible node links to that relative's tree, not their record, so staff can walk the family past the 200. The root's name in the title links to their record.

**Not in this plan:** editing or adding relationships from the tree, panning to load more relatives into the same diagram, printing or exporting the tree, a member-facing tree, and any other setting on the Settings screen.

## Global Constraints

- Who sees the tree: `branch_admin`, `pastor`, `superadmin` (`memberScope()`), within their branch scope, plus the read-only cross-branch rule (`viewAccess()` in `member/access.ts`). `group_admin` gets `ForbiddenError`.
- The setting: key `membership.family_tree_enabled`, boolean, default `true`. Only `superadmin` changes it. Every change writes `setting.changed` (entity `system_setting`, entity id = the row id, branch `null`, diff `{ value: { before, after } }`) in the same transaction.
- A cross-branch tree open writes `person.viewed_cross_branch` (entity `person`, entity id = the root person, branch = their home branch, metadata `{ via: 'family_tree' }`).
- A person outside scope and outside any shared household gives 404, not 403, so the URL does not confirm the person exists. An invalid UUID also gives 404.
- Soft-deleted people and soft-deleted relationship rows never appear and are never traversed.
- Deceased people stay in the tree, marked "Passed away". Non-members stay in the tree, marked "Not a member".
- No N+1: the tree uses exactly 4 queries whatever its size (ids, people, relationships, household branches), plus the settings read and the audit write.
- The page `load` reads only `params.id`, never the URL, so it does not re-run and re-audit (same rule as `members/[id]/+page.server.ts`).
- Layers: route → service → repository; only repositories touch `db` / `tx`. Services call `settings/service.ts`, never `settings/repository.ts`.
- All copy from Paraglide in `en`, `id`, `zh-Hans`, `zh-Hant`. Functions under ~40 lines, files under ~200 lines. Comments say why, never what.

## Review Focus

1. A family with a spouse row in both directions of traversal and a cycle through two marriages (A married B, then B's child married A's child) must finish, list each person once, and give each one row. Test in Task 3 (`connectedFamilyIds`) and Task 2 (`arrangeTree`).
2. Inconsistent data where a person's two parents sit in different generations (for example one parent is also recorded as a grandparent) must still give every person exactly one generation and one column, with no overlap. Test in Task 2.
3. A family larger than 200 must return the 200 closest people including the root, `truncated: true`, and no line pointing at a person who was cut off. A relative one link away must never be cut while one five links away is kept. Test in Task 3.
4. A superadmin who submits the settings form with a value that is not `true`/`false`, or a staff member who is not a superadmin posting to the action, must get a validation error or 403 and leave the row unchanged with no audit row. Test in Task 1.
5. A hidden relative's id, name, birth date, and Member ID must not appear anywhere in the page payload, including in line endpoints. Test in Task 3.

---

## File Map

| File                                                                                              | Responsibility                                                                 |
| ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| `src/lib/server/modules/settings/schema.ts`                                                       | `SETTINGS` map, `SettingKey`, `SettingValue<K>`, `updateSettingSchema`         |
| `src/lib/server/modules/settings/repository.ts`                                                   | read one row, upsert one row                                                   |
| `src/lib/server/modules/settings/service.ts`                                                      | `getSetting()`, `familyTreeSettings()`, `updateSetting()`, `canEditSettings()` |
| `scripts/seed/dev-data.ts`                                                                        | seed `membership.family_tree_enabled = true`                                   |
| `src/routes/(admin)/settings/+page.server.ts`, `+page.svelte`                                     | Settings screen and `?/update` action                                          |
| `src/lib/components/SettingToggle.svelte`                                                         | one self-saving switch row                                                     |
| `src/lib/components/StaffSidebar.svelte`, `StaffMenuSheet.svelte`, `src/routes/(admin)/+layout.*` | Settings link for superadmins                                                  |
| `src/lib/server/modules/member/tree-arrange.ts`                                                   | `arrangeTree()`: pure generations and columns                                  |
| `src/lib/server/modules/member/tree-repository.ts`                                                | `connectedFamilyIds()`, `treePeople()`, `treeLinks()`                          |
| `src/lib/server/modules/member/tree-service.ts`                                                   | `getFamilyTree()`                                                              |
| `src/lib/server/modules/member/record-service.ts`                                                 | add `treeEnabled` to `getMember()`                                             |
| `src/routes/(admin)/members/[id]/tree/+page.server.ts`, `+page.svelte`                            | tree screen                                                                    |
| `src/lib/components/FamilyTree.svelte`                                                            | the diagram                                                                    |
| `src/routes/(admin)/members/[id]/+page.svelte`                                                    | "Family tree" action in the header card                                        |
| `messages/{en,id,zh-Hans,zh-Hant}.json`                                                           | new copy                                                                       |

Integration tests are `*.int.test.ts` next to the module; they use `asStaff()` from `src/lib/server/modules/registration/test-support.ts`, the factories in `src/lib/server/db/test/factories.ts`, and `resetDb()`. Relationship rows are inserted with `db.insert(personRelationships)`, as `member/record.int.test.ts` does. Remember the spouse check: `person_id < related_person_id`.

---

### Task 1: Settings reader, audited update, and the Settings screen

**Files:**

- Create: `src/lib/server/modules/settings/schema.ts`, `repository.ts`, `service.ts`, `src/routes/(admin)/settings/+page.server.ts`, `+page.svelte`, `src/lib/components/SettingToggle.svelte`
- Modify: `scripts/seed/dev-data.ts`, `src/lib/components/StaffSidebar.svelte`, `src/lib/components/StaffMenuSheet.svelte`, `src/routes/(admin)/+layout.server.ts`, `+layout.svelte`, `messages/*.json`
- Test: `src/lib/server/modules/settings/service.int.test.ts`, `src/routes/(admin)/settings/settings.e2e.ts`

**Interfaces:**

- Produces:
  - `SETTINGS` in `schema.ts`: `{ 'household.adults_act_for_activated_adults': { schema: z.boolean(), default: true }, 'membership.family_tree_enabled': { schema: z.boolean(), default: true } } as const`. `SettingKey = keyof typeof SETTINGS`. `SettingValue<K extends SettingKey> = z.infer<(typeof SETTINGS)[K]['schema']>`.
  - `updateSettingSchema`: zod object `{ key: z.enum(keys of SETTINGS), value: z.stringbool() }` (the form posts `"true"` / `"false"`; message keys as error messages per `CLAUDE.md`).
  - Repository: `findSetting(key: string): Promise<{ id: string; value: unknown } | undefined>`; `upsertSetting(tx: Transaction, key: string, value: unknown, personId: string): Promise<{ id: string }>` (`insert … onConflictDoUpdate` on `key`, sets `updatedByPersonId` and `updatedAt`).
  - `getSetting<K extends SettingKey>(key: K): Promise<SettingValue<K>>`: no role check (internal reader). Missing row → `SETTINGS[key].default`. Row present → `SETTINGS[key].schema.parse(row.value)` (throws on a wrong type).
  - `familyTreeSettings(): Promise<{ familyTreeEnabled: boolean }>`: `scopeFor(['superadmin'])` first, else `ForbiddenError`.
  - `updateSetting(input: unknown): Promise<void>`: superadmin check, then `updateSettingSchema` (fail → `ValidationError`), then in one `db.transaction`: read the current value through `getSetting`, return early when unchanged (no write, no audit), else `upsertSetting` and `recordAudit` per Global Constraints.
  - `canEditSettings(): boolean`: true when `scopeFor(['superadmin'])` does not throw (same pattern as `canSeeMembers()` in `member/scope.ts`).
  - Layout data gains `canEditSettings: boolean`; `StaffSidebar` and `StaffMenuSheet` take a `canEditSettings` prop and show a "Settings" link (lucide `settings` icon) at the bottom, above the user row, only when it is true. It is not a module, so it is not added to `navItems`.
  - `SettingToggle.svelte` props: `{ name: string; label: string; description: string; checked: boolean; action: string }`. A `<form method="POST" use:enhance>` with a hidden `key`, a `<input type="checkbox" role="switch">` with a visible label, submitted with `requestSubmit()` on change; on success `toast.success(m.settings_saved())`; on failure the switch reverts and `toast.error(m.settings_save_failed())`. The checkbox posts `value=true|false` through a hidden input kept in sync with the switch, so an unchecked switch still posts.

- [ ] **Step 1: Write the failing integration tests** in `service.int.test.ts`:
  - `reads the default when no row exists`: after `resetDb()`, `await getSetting('membership.family_tree_enabled')` is `true`.
  - `reads a stored value`: insert `{ key: 'membership.family_tree_enabled', value: false }`; `getSetting(...)` is `false`.
  - `throws on a stored value of the wrong type`: insert `value: 'no'`; `getSetting(...)` rejects.
  - `lets a superadmin switch the tree off, audited`: `asStaff('superadmin', null, () => updateSetting({ key: 'membership.family_tree_enabled', value: 'false' }))`; the row value is `false`, `updatedByPersonId` is the actor, and one `audit_logs` row has `action: 'setting.changed'`, `entityType: 'system_setting'`, `branchId: null`, `diff: { value: { before: true, after: false } }`.
  - `writes nothing when the value is unchanged`: update to `'true'` from the default; no row inserted, no audit row.
  - `refuses a branch admin`: `asStaff('branch_admin', branch.id, …)` rejects with `ForbiddenError`; no row, no audit.
  - `refuses an unknown key or a non-boolean value`: `{ key: 'nope', value: 'true' }` and `{ key: 'membership.family_tree_enabled', value: 'maybe' }` reject with `ValidationError`; no audit.
  - `canEditSettings` is `true` for superadmin and `false` for `branch_admin` and `pastor`.

- [ ] **Step 2: Run them to verify they fail.** Run: `bun run test:int -- src/lib/server/modules/settings`. Expected: FAIL (module not found).

- [ ] **Step 3: Implement** `schema.ts`, `repository.ts`, `service.ts` per the Interfaces block. Add `membership.family_tree_enabled: true` next to the existing settings insert in `scripts/seed/dev-data.ts` (one `values([...])` call with both rows).

- [ ] **Step 4: Run the tests.** Run: `bun run test:int -- src/lib/server/modules/settings`. Expected: PASS.

- [ ] **Step 5: Build the screen.** `+page.server.ts`: `load` returns `await familyTreeSettings()` through `mapErrorToHttp`; action `update` reads `request.formData()`, calls `updateSetting(Object.fromEntries(form))`, and maps errors with `mapErrorToHttp` (a `ValidationError` returns `fail(400)`). `+page.svelte`: `PageTitle` "Settings", then one section row per DESIGN.md section 5: label column "Family tree" with the description "Lets staff open a diagram of a member's whole family, across households and branches.", panel with one `SettingToggle` ("Show the family tree"). Add the layout prop and the sidebar and menu-sheet link. New message keys, in all four locales: `nav_settings`, `settings_title`, `settings_family_tree_title`, `settings_family_tree_body`, `settings_family_tree_toggle`, `settings_saved`, `settings_save_failed`.

- [ ] **Step 6: Write the e2e test** `settings.e2e.ts`, using `ensureStaff()` from `e2e-db.ts`: `a superadmin switches the family tree off and on` (open `/settings`, uncheck the switch "Show the family tree", see the "Saved" toast, reload and see it unchecked, check it again); `a branch admin sees no Settings link and gets 403 on /settings`.

- [ ] **Step 7: Run checks and e2e.** Run: `bun run check`, `bun run lint`, `bun run test:e2e -- src/routes/(admin)/settings`. Expected: no errors, PASS.

- [ ] **Step 8: Commit**

```bash
git add src/lib/server/modules/settings scripts/seed/dev-data.ts "src/routes/(admin)/settings" src/lib/components/SettingToggle.svelte src/lib/components/StaffSidebar.svelte src/lib/components/StaffMenuSheet.svelte "src/routes/(admin)/+layout.server.ts" "src/routes/(admin)/+layout.svelte" messages
git commit -m "feat(settings): settings reader and an audited family tree switch for superadmins"
```

---

### Task 2: `arrangeTree()`, generations and columns

**Files:**

- Create: `src/lib/server/modules/member/tree-arrange.ts`
- Test: `src/lib/server/modules/member/tree-arrange.test.ts`

**Interfaces:**

- Produces:
  - `type TreeLink = { kind: 'parent' | 'spouse'; from: string; to: string; ended: boolean }`. For `parent`, `from` is the parent and `to` is the child.
  - `type ArrangeInput = { id: string; birthDate: string; fullName: string }`.
  - `arrangeTree(rootId: string, people: ArrangeInput[], links: TreeLink[]): Map<string, { generation: number; column: number }>`. Generations are normalised so the top row is `0`. Every person in `people` gets exactly one entry; `column`s in one generation are distinct.

The algorithm, because the signature and tests do not fix it:

1. **Generations.** Breadth-first from `rootId` at 0. Across a `parent` link, the child is the parent + 1 and the parent is the child − 1; across a `spouse` link, the same generation. The first value a person gets wins, so cycles and inconsistent data still end with one value each. People not reached from the root (only possible if the caller passes them) get the root's generation. Then subtract the minimum.
2. **Units.** In each generation, a person and their spouses (by any `spouse` link, ended or not, in the same generation) form one unit, kept together left to right in birth-date order.
3. **Columns, top row first.** The top row's units are ordered by their earliest birth date, then by name, and placed from column 0. In each later row, a unit's preferred column is the mean column of its members' parents (rounded down); a unit with no parent in the tree prefers column 0. Order units by preferred column, then earliest birth date, then name, and place each at `max(preferred, next free column)`. Each member of a unit takes one column.

- [ ] **Step 1: Write the failing tests** in `tree-arrange.test.ts`:
  - `puts parents above and children below the root`: grandparent → parent → root → child gives generations 0, 1, 2, 3.
  - `keeps spouses side by side in one row`: root and spouse share a generation, and their columns differ by 1.
  - `places children under their parents`: parents in columns 4 and 5 (pushed right by an older sibling unit), so their child's column is ≥ 4.
  - `ends on a cycle through two marriages`: A–B spouses, A parent of C, B parent of D, C–D spouses. Every person gets one entry; C and D share a generation.
  - `gives one row to a person whose parents disagree`: X is parent of Y and of Z, Y is parent of Z. Z gets one generation, and no two people in a row share a column.
  - `never puts two people in one cell`: for a 30-person generated family, the `(generation, column)` pairs are unique.

- [ ] **Step 2: Run them to verify they fail.** Run: `bun run test:unit -- --run src/lib/server/modules/member/tree-arrange.test.ts`. Expected: FAIL (module not found).

- [ ] **Step 3: Implement `arrangeTree()`** in `tree-arrange.ts` per the algorithm. Keep each step its own function under ~40 lines.

- [ ] **Step 4: Run the tests.** Same command. Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/server/modules/member/tree-arrange.ts src/lib/server/modules/member/tree-arrange.test.ts
git commit -m "feat(member): arrange a family tree into generation rows"
```

---

### Task 3: Tree repository and `getFamilyTree()`

**Files:**

- Create: `src/lib/server/modules/member/tree-repository.ts`, `src/lib/server/modules/member/tree-service.ts`
- Modify: `src/lib/server/modules/member/record-service.ts` (add `treeEnabled`)
- Test: `src/lib/server/modules/member/tree.int.test.ts`

**Interfaces:**

- Consumes: `arrangeTree`, `TreeLink` (Task 2); `getSetting` (Task 1); `memberScope()`; `viewAccess()`, `HouseholdBranch` (`member/access.ts`); `householdBranchIds()` (`member/record-repository.ts`); `recordAudit`.
- Produces:
  - `MAX_TREE_PEOPLE = 200` in `tree-service.ts`.
  - `connectedFamilyIds(rootId: string, limit: number): Promise<string[]>`: one `db.execute(sql…)` with `with recursive family(id) as (…) select id from family limit ${limit}`. The recursive step joins `person_relationships` (`deleted_at is null`) where `person_id = f.id or related_person_id = f.id` (both columns are already indexed), takes the other end, and joins `people` on it with `deleted_at is null`. It uses `union`, not `union all`, so each id is kept once and a cycle ends. The root is first. Comment: `-- A recursive CTE: the depth of a family is unknown, so no fixed set of joins can walk it.`
    - **Do not add `ORDER BY`, `SEARCH BREADTH FIRST`, or a depth column.** Postgres builds a recursive CTE one link-distance at a time and stops as soon as the outer `LIMIT` is met, so the first rows out are the closest relatives and the query reads about `limit` people however large the table is. Any ordering forces Postgres to walk the whole connected family first. Comment: `-- shortcut: relies on Postgres emitting a recursive CTE level by level; if a Postgres upgrade breaks the closest-first test, switch to one inArray query per level.`
  - `treePeople(ids: string[])`: Drizzle select of `id, fullName, memberCode, isMember, birthDate, deceasedOn, homeBranchId, householdId` where `inArray(people.id, ids)` and `deletedAt is null`.
  - `treeLinks(ids: string[])`: Drizzle select of `kind, personId, relatedPersonId, endedOn` where both ends are `inArray(…, ids)` and `deletedAt is null`.
  - `type TreeNode = { key: string; personId: string | null; fullName: string | null; memberCode: string | null; isMember: boolean; deceased: boolean; root: boolean; generation: number; column: number }`. A hidden node has `key: 'hidden-<n>'`, `personId`, `fullName`, and `memberCode` set to `null`, and `isMember: true`, `deceased: false`. A visible node's `key` is its person id.
  - `type FamilyTree = { root: { id: string; fullName: string }; access: 'own' | 'cross'; nodes: TreeNode[]; links: TreeLink[]; truncated: boolean }`. `links` use node `key`s.
  - `getFamilyTree(id: string): Promise<FamilyTree>`, in this order: invalid UUID → `NotFoundError`; `getSetting('membership.family_tree_enabled')` false → `NotFoundError`; `memberScope()`; `connectedFamilyIds(id, MAX_TREE_PEOPLE + 1)` empty → `NotFoundError`; then `treePeople`, `treeLinks`, and `householdBranchIds` of the distinct households, all run once over the first `MAX_TREE_PEOPLE` ids; root `viewAccess` null → `NotFoundError`; `'cross'` → audit per Global Constraints; `arrangeTree`; then map to nodes, replacing each person whose `viewAccess` is null with a hidden node. `truncated` = more than `MAX_TREE_PEOPLE` ids came back. Links with an end outside the kept ids are dropped by `treeLinks` itself.
  - `getMember()` return gains `treeEnabled: boolean` (`await getSetting('membership.family_tree_enabled')`, run alongside the existing reads).

- [ ] **Step 1: Write the failing integration tests** in `tree.int.test.ts`. Build one fixture: branches A and B; Budi (A) married to Sari (A) in household H1; their son Andi (A) married to Rina (B), the two in their own household H2; Rina's mother Wati (B, alone in household H3); Budi's late father Kakek (A, `deceasedOn` set); Budi's brother Tono (A) and Tono's non-member wife Lina (A, `isMember: false`), the two in household H4. Kakek is the parent of Budi and Tono. Tests, each as `asStaff('branch_admin', A.id, …)` unless stated:
  - `walks the whole connected family`: `getFamilyTree(budi.id)` has nodes for Kakek, Budi, Sari, Tono, Lina, Andi, Rina, and a hidden node for Wati. Each person appears once.
  - `puts the root on its own row and marks it`: exactly one node has `root: true`, and its `personId` is Budi's.
  - `hides a relative the viewer may not see`: Wati's node has `personId`, `fullName`, and `memberCode` `null`, and `JSON.stringify(tree)` contains neither Wati's id, name, birth date, nor Member ID.
  - `keeps the deceased and non-members, labelled`: Kakek's node has `deceased: true`; Lina's has `isMember: false`.
  - `draws an ended marriage`: set `endedOn` on Budi–Sari; the spouse link has `ended: true` and Sari is still a node.
  - `skips soft-deleted people and relationships`: soft-delete Tono; neither Tono nor Lina (reachable only through him) is in the tree.
  - `stops at 200 people`: a chain of 205 parent links from the root; 200 nodes, the root among them, `truncated: true`, and every link's ends are node keys.
  - `keeps the closest relatives`: a root with 3 children, where one child starts a chain of 250 descendants; all 3 children and the root are in the 200 nodes, and the last 50 of the chain are not.
  - `reads only what it shows`: build a family of 5,000 (one `insert … select from generate_series` per table in the test setup, not a loop of factory calls); `connectedFamilyIds(root, 201)` returns 201 ids, and `explain (analyze, format json)` of the same query reports fewer than 2,000 rows read from `person_relationships`.
  - `uses a fixed number of queries`: spy on `tree-repository` functions; each is called once for the 205-person family.
  - `audits a cross-branch open`: as `branch_admin` of B, `getFamilyTree(rina.id)` is `access: 'own'` with no audit row; `getFamilyTree(andi.id)` is `access: 'cross'` (Andi shares H2 with Rina) with one `person.viewed_cross_branch` row, entity id Andi, branch A, `metadata.via: 'family_tree'`; `getFamilyTree(budi.id)` rejects with `NotFoundError` (H1 holds only A people).
  - `answers 404 outside scope, for a bad id, and when switched off`: a person in branch C with no shared household; `'not-a-uuid'`; and with the setting row `false`. Each rejects with `NotFoundError`.
  - `refuses a group admin`: rejects with `ForbiddenError`.
  - `getMember reports whether the tree is on`: `treeEnabled` is `true` by default and `false` after the setting row is set to `false`.

- [ ] **Step 2: Run them to verify they fail.** Run: `bun run test:int -- src/lib/server/modules/member/tree`. Expected: FAIL (module not found).

- [ ] **Step 3: Implement** `tree-repository.ts`, `tree-service.ts`, and the `treeEnabled` field per the Interfaces block. Split `getFamilyTree` into a loader and a mapper so each stays under ~40 lines.

- [ ] **Step 4: Run the tests and the existing member tests.** Run: `bun run test:int -- src/lib/server/modules/member`. Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/server/modules/member/tree-repository.ts src/lib/server/modules/member/tree-service.ts src/lib/server/modules/member/record-service.ts src/lib/server/modules/member/tree.int.test.ts
git commit -m "feat(member): whole-family tree with hidden relatives and an audited cross-branch open"
```

---

### Task 4: Family tree screen

**Files:**

- Create: `src/routes/(admin)/members/[id]/tree/+page.server.ts`, `+page.svelte`, `page.server.test.ts`, `src/lib/components/FamilyTree.svelte`, `src/routes/(admin)/members/family-tree.e2e.ts`
- Modify: `src/routes/(admin)/members/[id]/+page.svelte`, `src/lib/components/components.svelte.test.ts`, `messages/*.json`

**Interfaces:**

- Consumes: `getFamilyTree`, `FamilyTree`, `TreeNode`, `TreeLink` (Task 3); `MemberRecord.treeEnabled`.
- Produces:
  - `load` returns `{ tree: await getFamilyTree(params.id) }` through `mapErrorToHttp`, reading only `params`.
  - `FamilyTree.svelte` props: `{ nodes: TreeNode[]; links: TreeLink[] }`. Layout constants in the component: node 152×56px, column pitch 168px, row pitch 112px. Each node is an absolutely positioned element at `(column × 168, generation × 112)`. A visible node is an `<a href="/members/<personId>/tree">` (through `resolve`); a hidden node is a `<div>`. Each shows the name (or "Relative in another branch"), a grey second line with the Member ID, "Not a member", or "Passed away", and the root gets a 2px `--brand` border and `aria-current="true"`. DOM order is generation, then column, so the tab order reads row by row. Under the nodes, one `<svg aria-hidden="true">` draws the lines: a spouse link is a horizontal line between the two nodes (dashed when `ended`); a child's parent lines join at the parents' midpoint when both parents are spouses in the tree, else they come from the one parent, as an elbow down to the child. Lines use `--rule`. The diagram sits in an `overflow-auto` box, and on mount the root node is scrolled into view (`scrollIntoView({ block: 'center', inline: 'center' })`).
  - Tree page: `PageTitle` with h1 "Family tree" and the grey second line `root.fullName`, linked to `/members/<root.id>`; a "View only" `StatusPill` when `access === 'cross'`; when `truncated`, a grey line "Showing the 200 closest relatives. Open a relative to see further."; then `FamilyTree`.
  - The member record header card gets an outlined "Family tree" link to `./tree` when `record.treeEnabled`. On phone it sits in the header card's actions, as DESIGN.md section 4 places actions.
  - New message keys, in all four locales: `tree_title`, `tree_action`, `tree_hidden_relative`, `tree_truncated` (with a `count` parameter), `tree_label` (the diagram's accessible name, with the root's name).

- [ ] **Step 1: Write the failing tests.**
  - `page.server.test.ts`: `does not read the URL`, the same Proxy test as `members/[id]/page.server.test.ts`, with `getFamilyTree` mocked.
  - In `components.svelte.test.ts`, `FamilyTree`: `renders the root as current` (the root's link has `aria-current="true"`); `renders a hidden relative without a link` (the text "Relative in another branch" is not inside an `a`); `orders nodes row by row` (the link names in DOM order match the generation-then-column order of a 3-row fixture); `marks deceased and non-members` (the grey lines read "Passed away" and "Not a member").

- [ ] **Step 2: Run them to verify they fail.** Run: `bun run test:unit -- --run "src/routes/(admin)/members/[id]/tree" src/lib/components/components.svelte.test.ts`. Expected: FAIL.

- [ ] **Step 3: Implement** the route, the component, the record action, and the messages per the Interfaces block.

- [ ] **Step 4: Run the tests.** Same command. Expected: PASS.

- [ ] **Step 5: Write the e2e test** `family-tree.e2e.ts` against the seeded dev households, using `ensureStaff()` and `signIn()`: `a branch admin opens Budi's family tree` (from Budi's record, click "Family tree", see the h1 "Family tree", Budi's node marked current, and Sari's name; click Sari's node and land on her tree with Sari marked current; click the name under the title and land on her record); `the tree link and page disappear when a superadmin switches it off` (set the row to `false` with `sql`, see no "Family tree" link on the record and 404 on `/members/<id>/tree`, then set it back to `true`); `fits a phone` (at 375×812 the page has no horizontal page scroll; the diagram box scrolls instead).

- [ ] **Step 6: Run all checks.** Run: `bun run check`, `bun run lint`, `bun run test:unit -- --run`, `bun run test:int`, `bun run test:e2e`. Expected: no errors, all PASS.

- [ ] **Step 7: Commit**

```bash
git add "src/routes/(admin)/members" src/lib/components/FamilyTree.svelte src/lib/components/components.svelte.test.ts messages
git commit -m "feat(member): family tree screen across households"
```
