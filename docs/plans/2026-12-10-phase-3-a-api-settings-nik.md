# Phase 3 A: Settings and NIK Encryption Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Church-wide settings with per-branch overrides, Midtrans account storage with encrypted keys, a currency table, and NIK/passport numbers encrypted at rest so no full number leaves the API.

**Architecture:** One `settings` key-value table resolved branch → church-wide → code default, with keys and zod schemas in `packages/shared/src/settings.ts`. One crypto helper (`lib/crypto.ts`) does AES-256-GCM encrypt/decrypt with a version byte and HMAC-SHA256 hashing; people and the household Registration payload store cipher, hash and masked form instead of the number.

**Tech Stack:** as phase 2 (Bun, Elysia, Drizzle, Postgres 18, zod 4, `bun test`), `node:crypto`.

**Spec:** `docs/specs/2026-12-10-phase-3-design.md` (Calls: Settings, NIK encryption; Data rows `settings`, `payment_accounts`, `people`; Payments "Money"). `CLAUDE.md` and earlier specs still apply.

## Global Constraints

- Layers: routes → services → repositories; only repositories touch `db`/`tx`; every mutation writes `recordAudit` in the same transaction; soft delete on every new table.
- Setting keys and defaults exactly: `checkIn.opensMinutes` 60 (int 0–240), `events.holdMinutes` 10 (int 5–60), `payments.currency` `'IDR'` (one of the currency table's codes), `payments.counterInstructions` `''` (string ≤ 2000).
- Superadmin sets/resets church-wide values (`branchId` null); a branch admin sets/resets only their branch's overrides; others 404/403 as existing helpers do.
- Env keys `IDENTITY_ENCRYPTION_KEY`, `IDENTITY_HASH_KEY`, `SECRETS_ENCRYPTION_KEY`: base64, each decodes to exactly 32 bytes; startup fails otherwise.
- No API response after this plan contains a full identity number. Responses carry `identityMasked` (from `maskIdentity`). Audit stays `{ identityNumber: { changed: true } }`.
- Gateway server keys never appear in responses, logs or audit diffs; responses show `serverKeySet: boolean` and `serverKeyLast4`.
- Masked identity numbers show the **last 4 characters only** (NIK digits 7–12 are the birth date, so showing the first 4 plus `birth_date` narrows a NIK to about 100 guesses).
- Migrations: let `bun run db:generate` number them; never name a number in code or docs. Partial unique indexes with `nulls not distinct` are hand-edited into the generated SQL (Drizzle 0.45 cannot express them on indexes; precedent: the `role.ts` partial index).

## Review Focus

- **Branch admin resets an override then the superadmin changes the church-wide value** → the branch now reads the new church-wide value. Test in Task 2.
- **A stored setting value that no longer passes its schema** (e.g. 300 for `checkIn.opensMinutes`) → resolution falls back to the next level and logs once, never throws. Test in Task 2.
- **Same NIK typed with spaces and lowercase passport letters** → same hash as the normalized form; second live person with it → `identityNumber: 'error_identity_unavailable'`. Test in Task 4.
- **Staff edit form submitted with the identity number blank** → stored cipher unchanged, no audit diff for it. Test in Task 4.
- **A ciphertext with an unknown version byte** → `decrypt` throws a clear error, not garbage. Test in Task 1.
- **Two admins save the same setting at the same moment** → both answer 200, one live row remains (no 500 from the unique index). Test in Task 2.
- **Staff changes identity type from NIK to passport without typing a number** → `identityNumber: 'error_required'`; nothing changes. Test in Task 4.

---

## File Structure

```
apps/api/src/lib/crypto.ts                       encryptValue, decryptValue, keyedHash
apps/api/src/lib/crypto.test.ts
apps/api/src/config.ts                           three new env keys
apps/api/src/db/schema/setting.ts                settings, paymentAccounts, paymentProvider enum
apps/api/src/db/schema/person.ts                 identity columns replaced
apps/api/drizzle/<generated>.sql                 one per task that changes the schema
packages/shared/src/settings.ts                  settingDefinitions, SettingKey, settingValue()
packages/shared/src/money.ts                     currencies table, formatMoney, toMinor
packages/shared/src/identity.ts                  maskIdentity keeps the last 4 only
packages/shared/src/settings.test.ts, money.test.ts
apps/api/src/modules/settings/{repository,service,routes}.ts, settings.int.test.ts
apps/api/src/modules/settings/payment-account-{repository,service}.ts, payment-account.int.test.ts
apps/api/src/modules/person/identity.ts          sealIdentity(), identity column mapping
apps/api/src/modules/person/**, member/**, registration/**   switch to sealed identity
apps/api/scripts/* and test fixtures              write sealed identity
```

---

### Task 1: Crypto helper and env keys

**Files:** Create `lib/crypto.ts`, `lib/crypto.test.ts`; modify `config.ts`, `.env.example`, `config.test.ts` (if present), test env setup.

**Interfaces:**

- Produces: `encryptValue(plain: string, key: 'identity' | 'secrets'): Buffer` (layout `[version=1][12-byte IV][ciphertext][16-byte tag]`); `decryptValue(sealed: Buffer, key: 'identity' | 'secrets'): string`; `keyedHash(value: string): Buffer` (HMAC-SHA256 with `IDENTITY_HASH_KEY`, 32 bytes).
- [ ] **Step 1: Failing tests:** round trip returns the input; two encryptions of the same value differ (random IV); flipping one ciphertext byte → throws; version byte 2 → throws `'Unsupported cipher version'`; `keyedHash('nik:3174010101010001')` equals itself and differs from `'passport:3174010101010001'`; `parseConfig` without `IDENTITY_ENCRYPTION_KEY` or with a 16-byte key → throws.
- [ ] **Step 2:** `bun run test -- crypto config` → FAIL.
- [ ] **Step 3:** implement with `node:crypto` `createCipheriv('aes-256-gcm')` and `createHmac('sha256')`; add the keys to `config.ts` with the same base64 refine as `HMAC_KEY` but exactly 32 bytes; add generated test keys to the test env and `.env.example` (placeholder text, not real keys).
- [ ] **Step 4:** run → PASS.
- [ ] **Step 5: Commit** `feat(api): AES-GCM and keyed hash helpers`.

### Task 2: Settings table and resolution

**Files:** Create `db/schema/setting.ts`, `packages/shared/src/settings.ts`, `settings.test.ts`, `modules/settings/{repository,service,routes}.ts`, `settings.int.test.ts`; generate migration; modify `app.ts`, `packages/shared/src/index.ts`.

**Interfaces:**

- Produces (shared): `settingDefinitions: Record<SettingKey, { schema: ZodType; default: unknown }>`; `type SettingKey = 'checkIn.opensMinutes' | 'events.holdMinutes' | 'payments.currency' | 'payments.counterInstructions'`; `setSettingInput = z.object({ value: z.unknown() })` validated per key in the service.
- Produces (api): `getSetting<K extends SettingKey>(key: K, branchId: string): Promise<SettingValue<K>>`; `getSettings(branchId: string | null): Promise<Record<SettingKey, { value; source: 'branch' | 'church' | 'default' }>>`; `setSetting(actor, key, branchId | null, value)`; `resetSetting(actor, key, branchId | null)`. Routes: `GET /settings?branchId=`, `PUT /settings/:key` `{ branchId, value }`, `DELETE /settings/:key?branchId=`.
- Table: `settings(id, key varchar(100), branch_id uuid null FK, value jsonb, created_at, updated_at, deleted_at)`, unique `(key, branch_id) nulls not distinct where deleted_at is null`.
- [ ] **Step 1: Failing tests:** shared: each default passes its own schema; `checkIn.opensMinutes` 241 → fail. Integration: no rows → `getSetting('events.holdMinutes', B)` = 10; church row 15 → 15; branch row 20 → 20; branch reset → 15; stored invalid branch value (insert raw 300 for `checkIn.opensMinutes`) → church/default value; branch admin of B sets B → ok, audit `setting.set` diff `{ value: { before, after } }`; branch admin of B sets church-wide or branch C → 403/404; superadmin sets church-wide → ok; unknown key → 400 `error_invalid`; two `setSetting` calls for the same key and branch in `Promise.all` → both resolve, exactly one live row.
- [ ] **Step 2:** run → FAIL.
- [ ] **Step 3:** implement; resolution loads both rows in one query (`where key = $1 and (branch_id = $2 or branch_id is null) and deleted_at is null`); `resetSetting` soft-deletes the row; set = soft-delete of the live row plus insert in one transaction (keeps history), serialized by `pg_advisory_xact_lock(hashtext(key || coalesce(branch_id::text, '')))` taken first in that transaction; hand-edit the unique index into the migration as `create unique index ... (key, branch_id) nulls not distinct where deleted_at is null`.
- [ ] **Step 4:** `bun run db:generate && bun run db:migrate && bun run test` → PASS.
- [ ] **Step 5: Commit** `feat(api): church-wide and branch settings`.

### Task 3: Currency table and Midtrans accounts

**Files:** Create `packages/shared/src/money.ts`, `money.test.ts`, `modules/settings/payment-account-{repository,service}.ts`, `payment-account.int.test.ts`; extend `db/schema/setting.ts`, `settings/routes.ts`; generate migration.

**Interfaces:**

- Produces (shared): `currencies = { IDR: 0, JPY: 0, SGD: 2, MYR: 2, AUD: 2, EUR: 2 } as const` (exactly the spec's list); `type Currency = keyof typeof currencies`; `formatMoney(amount: number, currency: Currency): string` (IDR via `id-ID`, others `Intl` in `en`; `minimumFractionDigits` and `maximumFractionDigits` both set from the table, so IDR never shows `,00`); `toMinor(input: string, currency): number | null`.
- Produces (api): `paymentAccounts(id, branch_id null, provider enum('midtrans'), is_production bool, client_key varchar(200), server_key_cipher bytea, server_key_last4 varchar(4), …, deleted_at)` unique `(branch_id, provider) nulls not distinct where deleted_at is null`; `setPaymentAccount(actor, { branchId: string | null, isProduction, clientKey, serverKey?: string })` (superadmin only; `serverKey` required when no account exists yet, absent or blank keeps the stored key); `removePaymentAccount(actor, branchId: string | null)` (soft delete; the branch then falls back to church-wide); `listPaymentAccounts(actor)` → `{ branchId, isProduction, clientKey, serverKeySet, serverKeyLast4 }[]`; `hasPaymentAccount(branchId: string): Promise<boolean>` (no decryption; used on every booking); `resolvePaymentAccount(branchId: string): Promise<{ id; isProduction; clientKey; serverKey } | null>` (branch row, else church-wide, else null; decrypts the key, internal only, called only when a payment starts or a notification arrives). Routes `GET/PUT /payment-accounts`, `DELETE /payment-accounts?branchId=`. Unique index hand-edited as in Task 2, set serialized by the same advisory-lock pattern.
- [ ] **Step 1: Failing tests:** `formatMoney(1250000, 'IDR')` = `'Rp\u00a01.250.000'` (Intl puts a no-break space after `Rp` and no `,00`); `formatMoney(1050, 'SGD')` = `'SGD\u00a010.50'`; `formatMoney(500, 'JPY')` has no decimals; `toMinor('10.5', 'SGD')` = 1050, `toMinor('1.250.000', 'IDR')` = 1250000, `toMinor('abc', 'IDR')` = null. Integration: superadmin sets church-wide → `resolvePaymentAccount(B)` returns it with the decrypted key; sets B's → B gets B's, C gets church-wide; list never contains the server key (assert the JSON string lacks it); audit row diff has no `serverKey` or cipher; branch admin → 403; updating only `isProduction` without `serverKey` keeps the key (`resolvePaymentAccount` still decrypts the old one); first set without `serverKey` → `serverKey: 'error_required'`; remove B's → B resolves to church-wide; `hasPaymentAccount` true/false matches `resolvePaymentAccount` non-null.
- [ ] **Step 2:** run → FAIL.
- [ ] **Step 3:** implement; `payments.currency` schema in Task 2 becomes `z.enum(Object.keys(currencies))`.
- [ ] **Step 4:** run → PASS.
- [ ] **Step 5: Commit** `feat(api): currency table and Midtrans accounts`.

### Task 4: People store sealed identity numbers

**Files:** Create `modules/person/identity.ts`; modify `packages/shared/src/identity.ts` (`maskIdentity`), `identity.test.ts`, `db/schema/person.ts`, `db/client.ts` (constraint map), person/member/registration repositories and services that read or write `identityNumber`, `audit/diff.ts` (redaction keys), scripts and test fixtures; generate migration.

**Interfaces:**

- Produces: columns `identity_cipher bytea`, `identity_hash bytea`, `identity_masked varchar(20)` replacing `identity_number`; unique index `people_identity_live` on `(identity_type, identity_hash) where deleted_at is null`; pair check `(identity_type is null) = (identity_hash is null)` and the three new columns all null or all set. `sealIdentity(type: 'nik' | 'passport', number: string): { identityCipher: Buffer; identityHash: Buffer; identityMasked: string }` (hash input `${type}:${number}` after the shared normalization). Read shape everywhere: `identityType`, `identityMasked`; the domain field `identityNumber` exists only on input schemas.
- `maskIdentity(type, number)`: `'•'.repeat(length − 4) + last 4` for both types.
- Write rule (staff): `identityNumber` absent keeps the stored values; a new value re-seals; changing `identityType` requires a new `identityNumber` (else `identityNumber: 'error_required'`), because the stored hash covers `type:number` and cannot be recomputed; clearing = `identityType: null` and `identityNumber: null` together, which nulls all four columns. Members keep the phase 1 rule (cannot change once set).
- [ ] **Step 1: Failing tests:** schema: two live people with the same sealed NIK → `people_identity_live`; service: creating with `'3174 0101 0101 0001'` and finding a match with `'3174010101010001'` → match; `GET /people/:id`, household views, registration review, member household → response JSON has `identityMasked` `'••••••••••••0001'` and does not contain `'3174010101010001'` anywhere (stringify and search); staff `PATCH` without `identityNumber` → `identity_cipher` bytes unchanged, audit diff lacks identity; with a new value → re-sealed, audit `{ identityNumber: { changed: true } }`; type change without a number → `error_required`; clear (both null) → all four columns null; `maskIdentity('passport', 'A1234567')` = `'••••4567'`.
- [ ] **Step 2:** run → FAIL (existing tests also fail until fixtures change).
- [ ] **Step 3:** implement; seed and fixtures call `sealIdentity`; in `apps/web` change only what `bun run check` breaks (read `identityMasked`, stop calling `maskIdentity` on the people page). The write-only staff field and its e2e specs are plan F Task 1.
- [ ] **Step 4:** `bun run db:generate && bun run db:migrate && bun run test && bun run check` → PASS.
- [ ] **Step 5: Commit** `feat(api): identity numbers encrypted at rest`.

### Task 5: Household Registration payload and match flags use the hash

**Files:** Modify `registration/submit/*`, `registration/review/{service,repository}.ts`, `packages/shared/src/registration.ts` (stored payload type), fixtures; tests `submit.int.test.ts`, `review.int.test.ts`.

**Interfaces:**

- Consumes: `sealIdentity` (Task 4).
- Produces: stored payload person identity `{ type, cipher: string (base64), hash: string (hex), masked }`; review match lookup by `(identity_type, identity_hash)`; approval copies cipher/hash/masked straight to `people` without decrypting.
- [ ] **Step 1: Failing tests:** a submitted registration's raw `payload` jsonb (read with SQL) does not contain the number; a submitted NIK equal to an existing live person's → flag `identity_match` with that person; approval creates a person whose `identity_hash` equals the submitted hash; the review response shows masked only.
- [ ] **Step 2:** run → FAIL.
- [ ] **Step 3:** implement; match flags compare `hash` in memory for in-payload duplicates and in one `inArray` query against `people` for existing matches (no N+1).
- [ ] **Step 4:** `bun run test` → PASS.
- [ ] **Step 5: Commit** `feat(api): registration identities sealed and matched by hash`.
