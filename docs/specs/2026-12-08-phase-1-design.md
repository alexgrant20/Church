# Phase 1 Design: Families Register Themselves and Log In

Status: approved by the user, 2026-12-08. Builds on
`2026-12-06-phase-0-design.md`; everything there still holds unless this
document changes it. Terms follow `GLOSSARY.md`.

## Why

Phase 0 lets staff type families in by hand. Phase 1 lets a family put itself
on the books from a phone through its branch's QR code, with the branch admin
still deciding who gets in, and lets members log in to see and correct their
own household's data. Nothing is deployed until the whole application is
finished (user, 2026-12-08), so there is no live data to migrate.

## Goals

1. A family registers itself through its branch's Registration Link, on a
   phone, in one sitting.
2. The branch admin approves or declines each Registration, and sees which
   registered people already exist in the register.
3. Every approved person gets a permanent Member ID.
4. Every person with an email can activate a member login and sign in
   with email, password, and an email code.
5. Members see their household and correct their own data; adults also
   correct their children's.

## Non-goals

- "Needs fix" / send back for correction. Only approve or decline.
- Moving a person between households, marriage, and branch transfer. A
  Registration that would need a move is declined (see Flows 3).
- Automatic merging of duplicates.
- WhatsApp. Email only.
- Matching by name and birth date (possible later, if identity numbers stop
  being required).
- NIK encryption (see Calls: plain text for now).
- Everything else in `PRODUCT.md` "Not in phase 0" that this document does
  not name: family tree, export, life changes, directory, photos,
  `pastor` and `group_admin`, global audit screen, other UI languages.
- Province and city lists for countries other than Indonesia, and any
  outside location API.

## Anti-goals

- A pending or declined Registration showing up anywhere as a Person, getting
  a Member ID, or able to log in.
- A registration, activation, or login screen that reveals whether a person,
  email, or identity number exists.
- A registrant learning anything about the existing person their identity
  number matched.
- A member reading or changing anyone outside their own household, or an
  under-17 member changing anyone but themself.
- An approval that is half-written (household made, people missing, no audit
  row).
- A failed email that undoes or blocks an approval.

## Decisions made by the user

1. One permanent Registration Link per branch, printed as a QR code.
2. The registrant must give an email. Every person may give a phone number.
   No WhatsApp yet.
3. The branch admin either **approves** or **declines**. A decline needs a
   reason, and the registrant gets an email: "Your registration was not
   approved because …". No "needs fix".
4. Duplicates are **flagged** for the admin, never merged automatically.
5. Matching uses an **identity number**: NIK or passport number. It is
   required for every person except babies; a baby's can be added later.
6. NIK is stored as **plain text** in phase 1. Audit rows record only
   `{ nik: { changed: true } }` (same for passport numbers).
7. A married child already in their parents' household cannot be moved into
   a new household in phase 1. The spouse registers alone first; a marriage
   request in a later phase links them.
8. The **Member ID** is given at approval.
9. **Member login is built in this phase**, for people of any age who have
   their own email.
10. **Editing:** every member edits their own record. An Adult (17+) also edits
    the records of household members under 17. Nobody edits another adult.
11. Failed emails are **retried by a scheduled job**.
12. Pending Registrations are stored apart from the register
    (Approaches: A).
13. On "Same family", matched people's records stay **untouched**.
14. **Addresses get country, province, and city.** Indonesia uses dropdowns
    of its provinces and cities. Other countries use free text for province
    and city; no outside API.

## Approaches

- **A. A separate `registrations` table (chosen).** The submitted household
  is one JSON document, validated by the shared zod schema. Approval turns it
  into `households` and `people` rows in one transaction. Phase 0 lists,
  search, scoping, and audit stay untouched, and an unapproved person cannot
  leak into them.
- **B. Pending people inside `people` with a `status` column.** Less code for
  the review screen, but every existing and future query must filter out
  `pending`; one forgotten filter breaks the first anti-goal. Rejected.

## Calls I made (check these)

- **"Baby" means under 1 year old** on the day of submission. The rule is
  checked only when a person is created; a person who turns 1 without a
  number shows a "No identity number" flag to staff and on the family page,
  and nothing is blocked (user, 2026-12-08). Indonesian
  children usually get an NIK on the family card (KK) soon after birth.
- **Identity number** is a type (`nik` or `passport`) plus a number. NIK is
  exactly 16 digits. A passport number is 6 to 20 letters or digits, stored
  upper-case, without a country. A live identity number is unique across the
  whole register (partial unique index on `(identity_type, identity_number)`),
  so one number is one person.
- **Staff entry follows the same rule:** the staff person forms ask for an
  identity number, required except for babies. Otherwise staff-entered
  families could never be matched.
- **Because numbers are unique, a match means "same person".** The admin's
  choices for a Registration with matches are therefore only:
  - **Same family:** every match is in one household of this branch. The
    Registration is that household registering again. Matched people's
    records stay **untouched** (user, 2026-12-08): the detail screen shows
    submitted values beside stored ones and staff correct by hand. Unmatched
    people are added to that household. Matched people's accounts and
    emails stay as they are too. A new person submitted as head when
    the household already has one blocks approval with a flag. A match
    whose name or birth date differs from the register also blocks it (user,
    2026-12-23), because knowing a number must not open a household: staff
    correct the register first, or decline.
  - **Decline** with a reason, for every other case (matches in two
    households, or in another branch).
- **A match in another branch** shows the admin the name of that branch
  ("already registered in GRII Surabaya"), and nothing else about the
  person (user, 2026-12-08: no need to hide the branch).
- **The registrant verifies their email with a code before submitting.** This
  proves the address the decision is sent to and stops most spam. If the
  address already belongs to someone in the register, the screen says the
  code was sent but nothing is sent (user, 2026-12-08), so the public form
  never reveals who is registered and no send is wasted. The code screen
  always shows: "No code? If you are already registered, log in or contact
  the church office." Login Requests follow the same rule.
- **Submissions are limited per IP address:** at most 30 per hour, and code
  requests at most 60 per hour (env `IP_SUBMITS_PER_HOUR`,
  `IP_CODES_PER_HOUR`), set high because church Wi-Fi and mobile carriers put
  many people behind one address. An IPv6 visitor is counted by its /64. Code sends also follow the phase 0 rule, 3
  per 15 minutes per email.
- **The Registration Link token is stored as plain text** (32 random bytes,
  base64url). It is printed on posters, so it is not a secret, and the admin
  must be able to show the QR code again. **Rotate** replaces it; the old
  link stops at once.
- **The Registration Link belongs to the branch:** a `branch_admin` sees and rotates
  their branches' links; a superadmin sees all.
- **Member ID format:** `GRII-` plus a zero-padded number from one
  church-wide Postgres sequence, at least 6 digits (`GRII-000123`). No branch
  code, because the ID never changes, even after a future branch transfer.
  Staff-created people get one too, when they are created.
- **One email per person** (user, 2026-12-08). `people.email` is both the
  contact and the login address; phase 0's separate `accounts.email` goes
  away and accounts read the person's email. A live email is unique across
  the register. The form refuses the same email twice in one Registration.
  If another listed person's email (not the registrant's) is already some person's, the Registration is still accepted,
  the admin sees "email already in use", and approving leaves that person's
  email empty (they use "Request a login" later).
- **Activation reuses the phase 0 password flow.** Approval creates an
  account without a password for each new person with an email, and
  emails each of them. The person uses "Set or reset password" on the login screen. The reply never reveals
  whether an account exists (phase 0 rule).
- **One login screen for staff and members.** After login, a person with a
  staff role lands on `/people`; everyone else lands on `/me`. Staff are also
  members of their own household and can open `/me` too.
- **Setting or changing an email from the member screens needs a code**
  (user, 2026-12-08): a code goes to the new address and must be entered
  before the change saves. If the address already belongs to someone, no
  code is sent and the screen says "This email cannot be used. Contact the
  church office." (user, 2026-12-08: no wasted sends). This tells a
  signed-in member that the address exists; accepted. This covers a member's own email and a parent
  adding a child's. Staff edits need no code; activation's code proves the
  address later.
- **Request a login** (user, 2026-12-08) is for a person who has a Member ID
  but no email, such as a child who grew up. On the login screen they enter
  Member ID, birth date, and an email; a code proves the email. This creates
  a Login Request (its own table, user 2026-12-08) for the branch admin.
  Approve and decline work like a Registration's; a decline emails the reason
  to the requested address. Any age may ask. A requested email that already
  belongs to someone creates nothing, with the same reply. The reply is always
  "Your request was sent", whether or not the Member ID and birth date
  match. A request that matches nobody, or a person who already has an
  email, creates nothing (user, 2026-12-08): the screen also says "If you
  already have an email with us but forgot it, contact the church office",
  and staff change it on the staff person form. Approving sets the email
  and creates the account. Accepted risk: anyone who knows someone's Member
  ID and birth date can ask; the admin is the check.
- **Members cannot remove people** from their household in phase 1.
- **Adding a person** (a newborn) from the member screens is a small
  Registration of kind `addition` aimed at that household. It goes to the
  same queue and gets a Member ID only when approved. Any adult in the
  household can send one.
- **Email outbox:** notices are rows in `email_outbox`, written in the same
  transaction as the approval or decline. A job runs every minute and sends
  due rows; a failure retries after 1, 5, 15, 60 minutes, then every 6 hours,
  and gives up after 3 days (logged). Login and password codes stay
  synchronous, as in phase 0.
- **Approval emails:** the registrant gets "approved"; every new person with
  an email gets "open the login screen and choose Set or reset password".
- **Staff setting a person's email** on the staff person form creates or
  changes the account. A taken email answers with a field error. Audit
  `account.created` / `person.updated`.
- **Accounts outlive staff roles.** Removing a person's last role no longer
  suspends the account: it stays as a member login (changes the phase 0
  rule). Soft-deleting a person suspends their account and ends their
  sessions in the same transaction. `sessionActor` accepts an actor with no
  roles.
- **A taken identity number on edit** (staff or member) answers with one
  field error, "This identity number cannot be used. Contact the church
  office.", never naming the person or branch that has it. Uniqueness means
  the reply still tells that the number exists; that is accepted.
- **The Registration Link lives on `/registrations`**, not on the branch
  page, because `branch_admin` cannot open branch pages. A superadmin picks
  the branch there.
- **Passport numbers have no country.** Two passports from different
  countries with the same number would block each other; this is rare
  enough to accept (`shortcut:` note in the schema).
- **Location data.** Countries are the ISO 3166-1 alpha-2 code list in
  `packages/shared`; names come from `Intl.DisplayNames`, so no name list is
  kept. Indonesian provinces (38) and cities/regencies (about 514) use the
  Kemendagri region codes, checked into the repo as one JSON file and loaded
  into the database by a migration. The country defaults to Indonesia.
- **Location applies to people only**, in registration, staff entry, and
  member edit. It replaces phase 0's free-text `city`; the street line stays.
  Branch addresses stay free text.
- **City lists are not paginated.** One province has at most about 40
  cities, so the dropdown loads them whole and filters as you type.
- **Approved Registrations keep their payload** for history; declined ones
  too. They are soft-deleted like other church data. The payload holds
  identity numbers in plain text, so it is never returned to anyone but the
  branch admin of that branch.

## Data

Phase 0 conventions apply (uuid v7, `created_at`/`updated_at`, soft delete,
snake_case).

| Table                | Change                                                                                                                                                                                                                                                                                                                                                                                                                                     | Indexes and checks                                                                                                                                                 |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `people`             | add `member_id` varchar(20) not null, `identity_type` enum (`nik`, `passport`) null, `identity_number` varchar(20) null                                                                                                                                                                                                                                                                                                                    | unique `member_id` (never partial: never reused); unique `(identity_type, identity_number) where deleted_at is null`; check both identity columns null or both set |
| `people` (email)     | `email` becomes the login address too                                                                                                                                                                                                                                                                                                                                                                                                      | unique `email where email is not null and deleted_at is null`                                                                                                      |
| `accounts`           | drop `email`; login looks the account up through `people.email`                                                                                                                                                                                                                                                                                                                                                                            |                                                                                                                                                                    |
| `registration_links` | new: `branch_id` FK, `token` varchar(64), `created_by_person_id` FK, `revoked_at` null, `created_at`                                                                                                                                                                                                                                                                                                                                       | unique `token`; unique `branch_id where revoked_at is null`                                                                                                        |
| `registrations`      | new: `branch_id` FK, `kind` enum (`household`, `addition`), `target_household_id` FK null (set for `addition`), `status` enum (`pending`, `approved`, `declined`), `payload` jsonb, `contact_email` varchar(255), `submitted_by_person_id` FK null (members' additions), `decline_reason` text null, `decided_by_person_id` FK null, `decided_at` null, `household_id` FK null (set on approval), `deleted_at`, `created_at`, `updated_at` | `(branch_id, status, created_at, id)` for the queue; check `target_household_id` set exactly when `kind = 'addition'`                                              |
| `login_requests`     | new: `person_id` FK, `branch_id` FK, `email` varchar(255), `status` enum (`pending`, `approved`, `declined`), `decline_reason` text null, `decided_by_person_id` FK null, `decided_at` null, `deleted_at`, `created_at`, `updated_at`                                                                                                                                                                                                      | `(branch_id, status, created_at, id)` for the queue                                                                                                                |
| `email_codes`        | new: like `otp_codes` but keyed by email (registration, Login Request, email change), `person_id` FK null for email change. Hard-deleted by the daily purge                                                                                                                                                                                                                                                                                | index `(email_hash, created_at)`; unique `challenge_hash`                                                                                                          |
| `ip_throttles`       | new: PK `(ip_hash, action)` (`code`, `submit`), `count` smallint, `window_started_at`. Hard-deleted by the daily purge                                                                                                                                                                                                                                                                                                                     |                                                                                                                                                                    |
| `provinces`          | new reference table: `code` varchar(2) PK (Kemendagri), `name` varchar(100). Not church data: no soft delete, no audit                                                                                                                                                                                                                                                                                                                     |                                                                                                                                                                    |
| `cities`             | new reference table: `code` varchar(5) PK (e.g. `31.71`), `province_code` FK, `name` varchar(100)                                                                                                                                                                                                                                                                                                                                          | index `province_code`                                                                                                                                              |
| `people` (address)   | drop `city`; add `country_code` char(2) not null default `'ID'`, `province_code` FK null, `city_code` FK null, `province_name` varchar(150) null, `city_name` varchar(150) null                                                                                                                                                                                                                                                            | check: Indonesia has both codes and no names; other countries have `city_name`, no codes; index `city_code`                                                        |
| `email_outbox`       | new: `to_email`, `subject`, `body` text, `status` enum (`pending`, `sent`, `failed`), `attempts` smallint, `next_attempt_at`, `last_error` text null, `sent_at` null, `created_at`                                                                                                                                                                                                                                                         | index `(status, next_attempt_at)`                                                                                                                                  |

`member_id` defaults to `next_member_id()` over sequence `member_id_seq`. `email_codes`, `ip_throttles`,
and sent `email_outbox` rows older than 30 days join the hard-delete list in
`CLAUDE.md`.

The payload shape is one zod schema in `packages/shared/src/registration.ts`:
the household's street line and location (country, province, city), and a list of people, each with the phase 0
person fields, `householdRelation` (exactly one `head` in a `household`
Registration; the registrant need not be the head), identity type and number (optional only
under 1 year), phone and email. Exactly one person is the registrant; their email is the
verified `contact_email`.

Audit actions added: `registration.submitted`, `registration.approved`,
`registration.declined`, `registration_link.created`,
`registration_link.rotated`, `account.created`. The Member ID is part of
the `person.created` diff. Member edits use
`person.updated` with the member as `actor_person_id`.

## Flows

1. **Register.** `/register/<token>`, no login. An unknown or revoked token
   shows one "This link is not valid" page. The registrant enters their email
   and confirms it with a code, then fills in the household: themself first,
   then "Add a person" for each other member, address copied from the
   registrant and changeable. Submit validates with the shared schema, checks
   the IP limit and in-form duplicates (same identity number or email
   twice), and inserts a `pending` Registration. The page says the branch
   will review it and reply by email. Nothing on the page depends on whether
   an identity number already exists.
2. **Queue.** `/registrations` for staff: pending Registrations of branches
   in scope, oldest first, infinite scroll. Opening one shows every person
   with flags: "matches <name, Member ID> in household X", "already
   registered in <branch name>". Matches are
   found with one query per Registration (`inArray` on the identity pairs).
3. **Decide.**
   - **Approve** is offered when there are no matches, or when every match is
     in one household of this branch ("Same family"). One transaction:
     create the household (or use the matched one), insert new people with
     Member IDs, leave matched people untouched, create
     accounts for new people with emails, mark the Registration `approved`, write
     audit rows and the outbox row.
   - **Decline** needs a reason. One transaction: mark `declined`, store the
     reason, audit, outbox row.
   - Two admins deciding at once: the second gets 409 (the update checks
     `status = 'pending'`).
4. **Activate and log in.** Phase 0 password flow, then phase 0 login, both
   now open to accounts without a staff role. `findStaffAccount` becomes a
   lookup of any active account.
5. **Member screens** (`(member)`, phone-first, `apps/web/src/routes/(member)/DESIGN.md`):
   - `/me`: my household, each person with Member ID and age.
   - `/me/people/:id`: one person's details; an Edit button only where the
     editing rule allows.
   - `/me/people/:id/edit`: phase 0 person fields plus identity number. Not
     editable by members: Member ID, household relation, branch, birth date,
     and an identity number once set (an empty one can be filled in). Email
     only with a code. Staff can change all of them.
   - `/me/add`: an adult adds a person; it becomes an `addition`
     Registration and the page says it waits for approval.
6. **Emails** go through the outbox job: approved, declined (with reason).

## API

New, under `/api`. Errors and scoping as in phase 0.

| Method and path                                | Who                       | Does                                                                                                             |
| ---------------------------------------------- | ------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `GET /register/:token`                         | anyone                    | branch name for the form; 404 for unknown or revoked                                                             |
| `POST /register/:token/code`                   | anyone                    | email; sends a code, same reply always                                                                           |
| `POST /register/:token/code/verify`            | challenge cookie          | code; marks the challenge verified                                                                               |
| `POST /register/:token`                        | verified challenge cookie | payload; creates a pending Registration                                                                          |
| `GET /branches/:id/registration-link`          | staff of that branch      | the live link (created on first read if missing)                                                                 |
| `POST /branches/:id/registration-link`         | staff of that branch      | rotate                                                                                                           |
| `GET /registrations?cursor=&branchId=`         | staff                     | pending queue in scope                                                                                           |
| `GET /registrations/:id`                       | staff                     | payload plus flags                                                                                               |
| `POST /registrations/:id/approve`              | staff                     | approve (with "same family" household id when matched)                                                           |
| `POST /registrations/:id/decline`              | staff                     | reason; decline                                                                                                  |
| `POST /login-requests/code`                    | anyone                    | email; sends a code, same reply always                                                                           |
| `POST /login-requests`                         | verified challenge cookie | Member ID + birth date; creates a Login Request if they match a live person with no email, same reply either way |
| `GET /login-requests?cursor=&branchId=`        | staff                     | pending Login Requests in scope                                                                                  |
| `POST /login-requests/:id/approve`, `/decline` | staff                     | approve sets the email and creates the account; decline needs a reason                                           |
| `POST /me/people/:id/email/code`               | member session            | new email; sends a code to it                                                                                    |
| `POST /me/people/:id/email`                    | member session            | code; saves the email (and creates the account)                                                                  |
| `GET /locations/provinces`                     | anyone                    | Indonesian provinces                                                                                             |
| `GET /locations/provinces/:code/cities`        | anyone                    | cities of one province                                                                                           |
| `GET /me/household`                            | member session            | my household's live people, with `canEdit` per person                                                            |
| `GET /me/people/:id`                           | member session            | one person of my household; 404 otherwise                                                                        |
| `PATCH /me/people/:id`                         | member session            | edit with `updatedAt`; 404 outside household, 403 when rule forbids                                              |
| `POST /me/additions`                           | adult member session      | payload of one person; creates an `addition` Registration                                                        |

The member editing rule lives in one service function,
`canEditPerson(actor, target)`: same live household and (actor is target, or
actor is 17+ and target is under 17). Ages are computed in the branch's time
zone.

## Screens

- **Public:** `/register/<token>` (email, code, household form, done page).
  Phone-first, member design rules.
- **Staff:** `/registrations` with two tabs, Registrations and Login
  Requests; the Registrations queue and detail with Approve, Same family, and
  Decline; a "Registration link" panel on `/registrations` with the QR code,
  a Print button, and Rotate (confirm dialog); identity number on the staff
  person forms; Member ID on the person screen and list.
- **Member:** `/me`, `/me/people/:id`, `/me/people/:id/edit`, `/me/add`.
- **Login:** unchanged screens; landing page depends on roles.

Identity numbers are masked on every screen except the edit form:
NIK `3174••••••••0001`, passport `A1••••67`.

## Testing

- Unit: payload schema (baby rule, identity formats, one registrant,
  Indonesian address needs codes, foreign address needs city name),
  `canEditPerson` (own, adult on child, child on adult, adult on adult,
  17th birthday), Member ID formatting, outbox retry schedule.
- Integration: approve creates everything in one transaction and rolls back
  as a whole; "same family" adds new people and leaves matched ones untouched; a match in another branch
  blocks approve and shows only the branch name; second decision gets 409; a branch
  admin cannot see another branch's queue or link (404); rotate revokes the
  old token; IP limit; identity numbers never in audit rows; member edit
  scoping (404 outside household, 403 by rule); member cannot call staff
  endpoints.
- E2E: register a family through the link (code from the API log), approve
  it, activate one adult, log in, edit a child, add a newborn and see it in
  the queue; decline with a reason.

## Left to the builder

- Module split: probably `modules/registration/` (with `link/`, `submit/`,
  `review/`) and `modules/member/`, following the phase 0 layout.
- Email copy in base-locale English messages.
- QR code rendering library choice (prefer a small client-side one).
- Exact masking helper placement (`packages/shared` so both apps agree).
