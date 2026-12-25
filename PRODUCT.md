# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Built for one church organization, GRII (Gereja Reformed Injili Indonesia), with GRII Pusat in Jakarta and multiple branch congregations. Two primary audiences carry equal weight:

- **Members (jemaat)**: congregants of all ages, including older and less tech-savvy people, using the installable PWA mostly on their phones. They register, check their profile and family data, sign up for events, and see schedules.
- **Staff**: branch admins, group admins, pastors, and superadmins doing desk work. They manage branches and members, run bulk worship check-in, schedule serving teams, and handle finance.

Roles: `superadmin`, `pastor`, `branch_admin`, `usher`, `group_admin`, `member`. One person can hold several roles across branches.

## Product Purpose

One church management system for every GRII branch. It replaces scattered manual records for membership, worship attendance, services, events, ministry scheduling, finance, and the library. Success means members can do their church admin from a phone without help, and staff see only their own branch's data, with every sensitive action audited.

## Positioning

Built for one Reformed Evangelical church and its own branch structure, roles, and trilingual congregation. It is not a generic church SaaS product.

## Operating Context

- Worship services run in Indonesian, English, and Mandarin congregations. Programs include Kebaktian, PA & PD (Bible study and prayer meetings), catechism (katekisasi), premarital counseling, retreats, concerts, and offering/tithe giving.
- Staff check in members in bulk at worship services, often under time pressure.
- Shared and public devices are expected. The PWA never caches pages or data offline, so member and finance data do not stay on the device.

## Capabilities and Constraints

- **Status: in development, not deployed.** There are no production users, installed PWAs, live data, or migrations to keep compatible. Do not plan around backward compatibility, cache busting, or existing installs until this line changes.

- Stack: a Bun monorepo with a separate frontend and backend. `apps/web` is a SvelteKit SPA (Svelte 5, Tailwind 4) for both admin `(admin)` and member `(member)` views. `apps/api` is an Elysia API with Drizzle and Postgres 18. They share zod schemas from `packages/shared`. There is no native app; the PWA is the mobile experience.
- Hosting: one Rumahweb VPS KVM (Ubuntu) running Caddy, the Bun API, and Postgres.
- Built in small phases (see Phases below). The code was reset on 2026-12-06; the earlier build is kept at git tag `v1-archive`.
- Data is scoped by branch through `role_assignments`. Staff must never see data from another branch, with one exception decided on 2026-12-10: for check-in and attendance, staff and ushers at any branch see a member's name, Member ID, Home Branch, household and age, so visiting members can be checked in. Phone, email, address, NIK, history, photos and edits stay with the person's own branch.
- Expected scale is 20,000+ registered users, not concurrent.
- Code identifiers are English only. Indonesian domain terms map to English names through the table in the foundation spec.
- **UI languages:** Indonesian, English, and Chinese (Simplified and Traditional). Users can switch. Layouts must handle the different text lengths and CJK glyphs. Every screen is in Indonesian and English; Chinese follows for member and guest screens.

## Phases

Confirmed by the user on 2026-12-06. Each phase gets its own spec in `docs/specs/` before it is built. Nothing is deployed until the whole application is finished (user, 2026-12-08), so phases follow each other without waiting for use.

**Phase 0: staff record their branch's families.**

- Only staff log in: `superadmin` and `branch_admin`. Login is email, password, and a one-time code sent by email, with a 2-minute lockout after 5 failures and password reset by email code.
- A superadmin creates and edits branches (code, name, address, time zone), and gives a person an email and a role. One person may be `branch_admin` of several branches. The first superadmin comes from the seed.
- Staff enter households and their people directly. Per person: full name, nickname, sex, birth date, optional phone and email, address and city as free text. Each person has a label in the household: head, spouse, child, or other.
- Staff list and search their branch's people, and open a person with their household and a history of changes from the audit log.
- A `branch_admin` can remove a person or household (soft delete, audited).
- Branch scoping, the audit log, and soft delete apply from the start.

**Phase 1: families register themselves and log in.** Spec: `docs/specs/2026-12-08-phase-1-design.md`.

- Each branch has one permanent Registration Link (QR code). A family registers itself; the registrant's email is verified with a code.
- The branch admin approves or declines (with a reason, sent by email). Existing people are found by identity number (NIK or passport, required except for babies) and flagged, never merged automatically.
- Approved people get a Member ID. Anyone with a login email activates a member login and signs in like staff.
- Members see their household and edit their own record; adults also edit household members under 17. Adding a person goes through approval.
- Addresses get country, province, and city (Indonesian dropdowns; free text abroad).

**Phase 2: pastors, the church schedule, the bulletin, Home, and photos.** Spec: `docs/specs/2026-12-09-phase-2-design.md`.

- The `pastor` staff role, at a Serving Branch, with read-only access to that branch's register.
- Branch admins plan Services from weekly Service Templates up to 13 weeks ahead, place a Speaker on each date and publish. A Speaker cannot be booked twice at the same time. Joint Services across chosen branches.
- Speakers (and branch admins) write the Sermon Summary, public as soon as it is saved.
- One public Bulletin page per branch (schedule plus Announcements), printable on A4.
- The Home dashboard for members and guests, with Home, Worship, and Me in the bottom bar.
- Profile photos, re-encoded, compressed, with a thumbnail, visible to the household and branch staff.

**Phase 3: check-in, events and bookings, settings, and NIK encryption.** Spec: `docs/specs/2026-12-10-phase-3-design.md`.

- Members check in their household from Home, at their own branch or any branch they visit. The `usher` staff role runs a fast door screen and counts walk-ins. Branch admins can switch on pre-check-in for a service to estimate numbers.
- Branch admins create events with sessions, ticket types, add-ons, questions, quotas and a waitlist. Members and guests book online and pay through Midtrans; ushers book and take cash or QRIS at the church counter.
- Church-wide settings with per-branch overrides, a currency per branch, and NIK and passport numbers encrypted at rest.

**Phase 4: Indonesian and Chinese screens and emails.** Spec: `docs/specs/2026-12-23-phase-4-design.md`.

- Everyone chooses their language on any screen. It is kept on the device, and on the account once signed in.
- Member, guest and sign-in screens and all emails are in Indonesian, English, and Simplified and Traditional Chinese. Staff screens are in Indonesian and English.
- The Chinese texts need a church reviewer before launch.
- Notifications in the app say the same as the emails to people who can sign in, and branch admins see how many Registrations and Login Requests wait. Spec: `docs/specs/2026-12-24-notifications-design.md`.

**Phase 5: finance.** Spec: `docs/specs/2026-12-25-finance-design.md`.

- A cashbook per branch: daily offerings per category, other income, expenses with a photo of the receipt, and money moved between cash, the bank and Midtrans. Event money is counted by itself.
- A printable report per month, and months that are closed so they never change silently.
- Only superadmins for now; a permission decides later (user, 2026-12-25). Payroll and members' giving history are not part of it.

**Not in phase 0:** self-registration and approval, Member IDs, member login and activation, the family tree and its view, export, life changes, the member directory, branch transfer, the `pastor` and `group_admin` roles, a global audit screen, WhatsApp, NIK, photos, the location tables, and UI languages other than English.

## Feature Scope

Confirmed by the user on 2026-10-26 and updated on 2026-12-06. Items marked _open_ are not decided yet. This is the full target; the Phases section says what is built when.

1. **Foundation**
   - Every login needs a password plus a one-time code (OTP). Codes go over WhatsApp through the WhatsApp Cloud API directly from Meta, with email as the fallback. Phase 0 uses email only.
   - Password reset is also verified with an OTP. A user can request a reset at most once every 2 minutes.
   - Brute-force protection: record `last_login` and count failed login attempts. After too many failures, the user sees "try again in 2 minutes" and is blocked for 2 minutes.
   - Every list, table, and select loads its data in pages with infinite scroll. Only the rows on screen are rendered.
   - Foundation code must be fully optimized and clearly written. It sets the patterns that later code generation follows.
   - Code quality bar: clean design patterns, no N+1 queries, and no comments that only restate the code.
   - Audit log stores only the fields that changed, with their before and after values. Unchanged fields are not logged.
   - Errors are logged too. A scheduled job deletes error logs older than one month.
2. **Membership**
   - People register themselves, one household at a time, through their branch's one permanent registration link (printed as a QR code). The branch admin approves each registration or declines it with a reason. Nobody can register without the link.
   - Every person has an identity number (NIK or passport), required except for babies. It is how the admin recognises someone already in the register; matches are flagged, never merged automatically.
   - Each member has their own record and a permanent Member ID for their member card, given at approval. Relatives who do not want to be members are kept only for the family tree (later).
   - Members with an email activate their own login with a one-time code. A member without an email on record asks for a login through a Login Request. Every member edits their own record; adults (17 or over) also edit the records of household members under 17.
   - Branch transfers go through a request approved by the branch admins of both branches. A person moved by staff must acknowledge it.
   - The earlier design is in `docs/archive/specs/2026-10-27-membership-design.md`, for reference only.
   - Baptism, confirmation (sidi), and marriage are not part of Membership. _Open:_ they probably belong to the Events registration module.
3. **Worship**
   - Check-in works two ways: scan a QR code, or pick a worship service that is happening now or coming up.
   - One family member can check in their spouse and children together.
   - The warta (bulletin) and ringkasan (sermon summary) are printed together on one paper sheet today. They move into the app.
   - The `branch_admin` writes the warta's announcements; the schedule part comes from the Services. The Speaker writes the ringkasan of their Service, and the `branch_admin` may write or edit any (decided 2026-12-09).
4. **Special Services** (prayer and funeral services)
   - Members request a service.
   - A `branch_admin` or `superadmin` approves it.
5. **Events**
   - Events can be free or paid. Each event can have a quota and a waitlist.
   - Non-members can register by giving extra details, such as name and address.
6. **Ministry** (choir, ushers, offering collectors)
   - Volunteers sign up for slots. Staff assign people only when nobody volunteers.
   - Volunteers can swap shifts.
7. **Finance**
   - Offerings, tithes, donations, finance management, and payroll.
   - Members can see their own giving history.
   - The church uses a static QRIS code, so individual donors are not tracked. Staff count and enter each day's total for each offering category.
   - Offerings have categories, such as Persembahan Utama and Persembahan Gedung. The category list must be configurable.
8. **Library**
   - Physical books and online books.
   - Covers selling, lending, and accepting donated books.
   - Each branch has its own library, but users can borrow from other branches.
9. **Schedule & Integrations**
   - WhatsApp messaging through the WhatsApp Cloud API directly from Meta, with no reseller. Email over SMTP.
   - Posts go to Instagram automatically, through the church's Instagram Business account.

**Home page:** every user, including guests, lands on a home page. It shows the member's next service (with Check in when check-in is open), this week's warta, and events. Guests see it without the personal blocks. Confirmed by the user on 2026-10-26; layout in `src/routes/(member)/DESIGN.md`.

**Guests (non-members):** can see the home page, read the warta, browse the library, and view and register for events.

**Groups:** a group is a sub-unit inside a branch, such as Sekolah Minggu 1 and Sekolah Minggu 2, or several Kebaktian Remaja groups that each have their own leaders. A group leader (`group_admin`) takes attendance at that group's gatherings. A member can belong to more than one group.

**Service languages:** a branch holds services in Indonesian, English, and Mandarin. A service can be in one language, and services in different languages, especially Indonesian and Mandarin, can run at the same time. Language belongs to the service; a language is not its own branch.

## Brand Commitments

- Church: GRII (Gereja Reformed Injili Indonesia). Head church: GRII Pusat, Reformed Millennium Center Indonesia, Jl. Industri Blok B-14 Kav.1, Jakarta Pusat. Reference site: https://pusat.grii.org/.
- Theological identity: Reformed Evangelical (Reformed Injili). Use the church's own terms, such as "Pengakuan Iman Reformed Injili" and "Kidung Reformed Injili".
- Voice: formal, informational, concise. This matches the church's own copy.
- The user said not to use the layout of pusat.grii.org as a design guideline. Take only brand assets and facts from it.
- Primary brand color: `#8C0001` (confirmed by the user).
- Name: "GRII (Gereja Reformed Injili Indonesia)" in every locale, including Chinese. There is no separate Chinese name.
- User-facing app name: "GRII (Gereja Reformed Injili Indonesia)". Use "GRII" where space is tight, such as the manifest `short_name` and the home-screen label. "ChurchApp" is only the internal codename (package and repo).

## Evidence on Hand

- Logo: `static/brand/grii-logo-source.png` (886×443 PNG, white on transparent), scraped from pusat.grii.org. The user confirmed it as the logo to use. Because it is white, it only works on dark or `#8C0001` backgrounds. There is no vector version.
- The only official brand color on record is the primary `#8C0001`. Do not present any other color as official.
- No testimonials, statistics, or member counts may be fabricated. The 20,000+ figure is a planning estimate, not a public claim.

## Product Principles

1. **Branch isolation is non-negotiable.** Every view and action stays inside the user's accessible branches. The one exception is the check-in and attendance view of a member's name, Member ID, Home Branch, household and age (2026-12-10).
2. **A phone-first member experience that works for older congregants.** Use plain flows, big targets, and no assumed tech fluency.
3. **Staff speed for repetitive work.** Bulk check-in and scheduling should take as few steps as possible.
4. **Trilingual by design.** No string or layout may assume one language or one script.
5. **Trust over convenience.** Keep sensitive data off devices, audit sensitive actions, and allow instant session revocation.

## Accessibility & Inclusion

The member audience includes older and less tech-savvy users, so use readable type sizes, high contrast, and large tap targets, and support OS text scaling. Indonesian, English, and Chinese (Simplified and Traditional) all need correct rendering, with the right `lang` attribute per locale.
