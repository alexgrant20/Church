# Phase 4 Design: Indonesian and Chinese Screens and Emails

Status: approved by the user, 2026-12-23. Builds on
`2026-12-10-phase-3-design.md`; everything there still holds unless this
document changes it. Terms follow `GLOSSARY.md`.

## Why

The app is English only. Most members read Indonesian first, some read
Chinese, and many are older or not used to apps. `PRODUCT.md` says success
means members do their church admin from a phone without help; they cannot do
that in a language they do not read comfortably.

It comes before Groups and Ministry because each new screen adds text. The
sooner every screen has to ship with its translations, the less there is to
catch up on.

## Goals

1. Members and guests use every screen meant for them in Indonesian, English,
   Simplified Chinese or Traditional Chinese.
2. Staff use every staff screen in Indonesian or English.
3. A first visit already opens in a sensible language; changing it takes two
   taps from any screen.
4. Emails arrive in the language of the person who receives them.
5. A missing translation fails the build, so later phases cannot forget one.

## Non-goals

- Translating what the church writes: announcements, sermon summaries, event
  and ticket names, questions, service names, decline reasons. They show as
  written. Machine translation of published content stays a later phase
  (`CLAUDE.md`, Later phases).
- Staff screens in Chinese. Nobody can check the Chinese yet (user,
  2026-12-23).
- A default language per branch, or editing screen text inside the app.
- A separate web address per language.
- WhatsApp messages.

## Anti-goals

- A screen that mixes two languages, other than church-written content.
- Losing what someone typed because they changed the language.
- Guessing at church words in Chinese and presenting them as checked.
- Sending any member data to an outside translation service.

## Decisions made by the user

1. Phase 4 is Indonesian and Mandarin screens, before Groups and Ministry
   (2026-12-23).
2. There is no Chinese reviewer yet (2026-12-23). Chinese therefore starts
   with member and guest screens only.
3. From `PRODUCT.md`: the languages are Indonesian, English, and Chinese in
   both Simplified and Traditional; users can switch; the church's name stays
   "GRII (Gereja Reformed Injili Indonesia)" in every language.
4. From `DESIGN.md`: rupiah is always `Rp 1.250.000`; no Chinese web font;
   the church's own terms stay where they are names.

## Approaches

1. **Translations shipped with the app (recommended).** One file per language,
   next to the English one that already exists. Works at once, costs nothing
   to run, sends nothing outside, and can be checked before release. A wording
   change needs a new release.
2. **Machine translation while people use the app.** No files to write, but
   nobody can check the wording first, it costs money on every new text, and
   it is slow the first time. Rejected.
3. **Texts editable by staff in the app.** The church could fix wording
   itself, but it needs a new table, screens and permissions for texts that
   rarely change. Rejected for now.

## Calls I made (check these)

### Choosing a language

- **The choices**, each in its own name: `Indonesia`, `English`, `简体中文`,
  `繁體中文`. No flags. Staff screens list only the first two.
- **First visit:** the phone's language list decides, first match wins.
  `zh` with Taiwan, Hong Kong, Macau or `Hant` gives Traditional; other `zh`
  gives Simplified. No match gives **Indonesian**.
- **Where:** a globe button beside the light/dark button in every shell
  (member, staff, door), and on the pages without a shell (sign-in, password).
  It shows the current language's short name (`ID`, `EN`, `简`, `繁`), opens a
  menu, and is at least 48px on member screens.
- **Signed out:** the choice is kept on the device.
- **Signed in:** the choice is kept on the account and follows the person to
  other devices. At sign-in the account's language wins over the device's, so
  the last person on a shared device never changes the next person's account.
  An account without a language takes the one on screen at sign-in.
- **Signing out** returns to the device's own choice.
- **Changing it keeps typed form data.** The registration form is long, so
  the switch happens in place, without reloading the page.

### Staff who chose Chinese

- Staff and door screens show in **Indonesian**; their member screens stay
  Chinese. A whole screen changes, never part of one.

### Emails

- 14 emails: sign-in, password and email codes; registration approved and
  declined; set your password; login request declined; four about bookings;
  three about preaching.
- **Codes** use the language of the page that asked for them.
- **People with an account** get the account's language.
- **People without one** get the language they used when they registered, asked
  for a login, or booked. An approved registration passes its language to the
  accounts it creates.
- **Bookings made at the counter** for a guest use the usher's screen
  language.
- **Nothing known:** Indonesian.
- A decline reason is quoted as the staff member typed it, on its own line
  ("Alasan: …"), not inside a sentence.
- The language is fixed when the email is queued.

### Wording and formats

- Indonesian is formal and says "Anda". Chinese uses "您".
- **Times are `09:30` in every language,** as `DESIGN.md` says. The browser's
  own Indonesian format would print `09.30`.
- Dates and counts follow the language: `Jum, 25 Des`, `12月25日周五`,
  `1.250`.
- Country names follow the language. Indonesian provinces and cities keep
  their Indonesian names.
- The printed Bulletin uses the language on screen for its labels.
- Simplified and Traditional are two translations, not one converted
  character by character.

### Until someone checks the Chinese

- The Chinese is a careful draft. The word list below and both Chinese files
  are marked **not checked** in the repo.
- The app is not deployed until all phases are done, so a reviewer can still
  be found. **Before launch, either someone has checked the Chinese or it is
  hidden.** Hiding it is a one-line change: the list of offered languages. A
  person who had chosen it then sees Indonesian.

## Church words

The user can check the Indonesian column now. The Chinese columns wait for a
reviewer. Approved words go into `GLOSSARY.md`.

| English           | Indonesian        | 简体     | 繁體     |
| ----------------- | ----------------- | -------- | -------- |
| Branch            | Cabang            | 分堂     | 分堂     |
| Member            | Jemaat            | 会友     | 會友     |
| Member ID         | Nomor Jemaat      | 会友编号 | 會友編號 |
| Household         | Keluarga          | 家庭     | 家庭     |
| Head of household | Kepala keluarga   | 户主     | 戶主     |
| Registration      | Pendaftaran       | 登记     | 登記     |
| Pastor            | Pendeta           | 牧师     | 牧師     |
| Speaker           | Pengkhotbah       | 讲员     | 講員     |
| Usher             | Penerima Tamu     | 招待员   | 招待員   |
| Service           | Ibadah            | 崇拜     | 崇拜     |
| Joint Service     | Ibadah Gabungan   | 联合崇拜 | 聯合崇拜 |
| Bulletin          | Warta             | 周报     | 週報     |
| Announcement      | Pengumuman        | 报告     | 報告     |
| Sermon Summary    | Ringkasan Khotbah | 讲道摘要 | 講道摘要 |
| Check in          | Check-in          | 签到     | 簽到     |
| Pre-check-in      | Konfirmasi hadir  | 预先登记 | 預先登記 |
| Attendance        | Kehadiran         | 出席     | 出席     |
| Walk-in           | Tamu              | 访客     | 訪客     |
| Event             | Acara             | 活动     | 活動     |
| Event Session     | Sesi              | 场次     | 場次     |
| Booking           | Pendaftaran Acara | 报名     | 報名     |
| Ticket            | Tiket             | 票       | 票       |
| Waitlist          | Daftar Tunggu     | 候补名单 | 候補名單 |
| Amount due        | Sisa tagihan      | 待付金额 | 待付金額 |
| Refund            | Pengembalian dana | 退款     | 退款     |

"Ibadah" is used for Service because a Service can also be a prayer meeting.
Names a branch types, such as "Kebaktian Umum 1", are never changed.

## Size

About 800 short texts in Indonesian, and about 350 in each Chinese script
(member and guest screens, plus every error message). The 14 emails exist in
all four languages. Texts used only by the developer style guide stay English.

## Data

| Table            | Change                                           |
| ---------------- | ------------------------------------------------ |
| `accounts`       | `locale` null (null = not chosen yet)            |
| `registrations`  | `locale` not null, default `id`                  |
| `login_requests` | `locale` not null, default `id`                  |
| `bookings`       | `locale` not null, default `id`; used for guests |

`locale` is a new enum: `id`, `en`, `zh-Hans`, `zh-Hant`. It is separate from
`service_language` (`id`, `en`, `zh`), which says what language a Service is
held in.

## API

- `GET /auth/me` also returns `locale`.
- `PUT /me/locale` sets the signed-in person's own language; audited like any
  other change.
- The web app sends its current language as one request header on every call.
  Only routes that send or queue an email, or save a language, read it. An
  unknown value counts as `id`; it never fails a request.
- The API keeps returning error **keys**, never translated text.
- Email texts live in the API in one typed table per language, so a missing
  email text does not compile.

## Screens

- New: the language button and its menu (one component for all shells).
- Every existing screen in every language it offers: nothing cut off or
  overlapping at 360px wide and at 200% text size.
- Page `lang` follows the language on screen, so the right Chinese characters
  and line breaks are used, with the system fonts and 1.7 line height from
  `DESIGN.md` §3.
- No flash of the wrong language while the page loads.

## Testing

- **Completeness (fails CI):** Indonesian has every text except style-guide
  ones; both Chinese files have the same keys and cover every text reachable
  from member, guest and sign-in screens plus every error; each translation
  has the same `{placeholders}` as English.
- **Unit:** choosing the first language from phone language lists (including
  `zh-TW`, `zh-HK`, plain `zh`, the old code `in`, and none that match);
  formats per language.
- **API:** each email in each language; who gets which language for accounts,
  guests, approved registrations, counter bookings and nothing known; a bad
  header falls back to Indonesian; a person cannot set another's language.
- **Browser:**
  - switch while half-way through the registration form and keep the data;
  - sign in on a device set to another language, then sign out;
  - a staff member who chose Chinese sees Indonesian on staff screens;
  - book as a guest in Chinese and read the email;
  - layout check of the main member screens in all four languages, and the
    main staff screens in Indonesian, at 360px and 200% text.
- The existing browser tests keep running in English.

## Build order

1. Language choice, storage, header and the completeness check, with English
   and Indonesian.
2. Indonesian for member, guest and sign-in screens, then staff screens.
3. Emails in Indonesian and English, together with notifications in the app
   (`2026-12-24-notifications-design.md`).
4. Both Chinese scripts for member and guest screens and emails.
5. Layout check in every language.

Each step gets its own plan in `docs/plans/` and can be merged on its own.
Between steps, only finished languages are offered.

## Left to the builder

- How the switch updates text in place. Many components compute formatters
  once when they load (`lib/utils/format.ts` does it at import); these must
  follow a change of language.
- How the completeness check finds the texts member screens can reach.
- Names of files, components and message keys.
