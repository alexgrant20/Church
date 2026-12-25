# Staff screens

Rules for the `(admin)` screens. Shared tokens, type, and formatting are in the root `DESIGN.md`; components are in `src/lib/components/DESIGN.md`. Staff screens use the staff density.

## 1. Shell

### Desktop (1100px and wider)

- One frame on `--ground` holds a 228px sidebar and a 48px top bar, with no line between them.
- The page is a sheet on `--surface`, inset 8px from the window's right and bottom edges, with a 16px radius, a 1px `--border` edge, and no shadow.
- Inside the sheet: 24px padding, then the title row.
- **Sidebar, top to bottom:**
  - A `#8c0001` logo tile, 56px tall, with the logo 32px tall and left-aligned at 16px. 8px radius, 8px inset from the frame.
  - The branch switcher showing the current branch's name. Staff with several branches choose here. A page that also needs a branch shows its own switcher only below 1100px, or while it is on another branch.
  - The modules. Each item is a 16px outline icon plus a 14px label on a 34px row. The active item is an `--active` pill with the label unchanged. Group labels are 12px grey sentence case.
  - Settings and the user row at the bottom.
- **Top bar:** a search box (about 548×32, centred), the notification bell, the language and theme switches, and the account button. Nothing else. The bell shows the number of unread notifications in `--text` and opens the list in the side Sheet, over the page someone is working on.
- A nav item shows a count only when it is a queue that needs action, such as "Service requests 3".

### Tablet (641-1099px)

The sidebar folds into the phone top bar. Tables keep 4-5 columns, with secondary fields as sublines. A wider table, such as an event's bookings, turns each row into a small block with its labels.

### Phone (640px and narrower)

- The frame disappears and the sheet becomes the screen, with 16px side margins.
- **Top bar,** 48px on `--ground`: a `#8c0001` logo tile 40px tall (logo 24px), the screen title, the notification bell, the language and theme switches, and at most one action.
- A menu button opens a full-screen sheet with the modules, the branch switcher, and the account.

## 2. The title row

Every screen has one `h1` naming what it is, as a noun ("Members", "Sunday Service 09:00"), never a greeting. An optional grey second line states the finding or the scope ("3 requests waiting for approval"). Real actions go on the right of the title, and at most one of them is the filled primary.

## 3. List (members, events, books, requests)

- Title row: the title on the left, and at most one outlined secondary button and one primary on the right.
- Underline tabs for the list's states, on a full-width 1px rule.
- Toolbar: search (about 280×36) on the left, the total ("1,284 members") and sort on the right.
- The table sits on the sheet with no card around it. The header is 12px grey sentence case, with no fill band and no zebra striping. Rows are 48px, or 72px with a photo. Rules are 1px `--rule`.
- The name column gets the most width. One status pill per row, and one kebab at the far right.
- Infinite scroll over keyset pages, rendering only visible rows (`CLAUDE.md`). Keep the header in view while scrolling.
- **Phone:** each row becomes two lines. The name and the key figure go on line 1; the other fields in grey on line 2; the kebab on the right. Fields move to line 2, never disappear.

## 4. Detail (a member, an event, a service)

- A header card holds the object: its photo or cover, the name at 18/600, a grey meta line (date, time, place, branch), and outlined actions on the right.
- Under it, underline tabs (for a member: Profile, Family, Groups, Giving).
- The body is a 6-column grid with one 16px gutter. Card spans change by row, but every edge lands on the same lines. The widest card answers the screen's question.
- **Phone:** the header card keeps the photo, name, and meta, with actions in a kebab. Every card is full width, in the same order.

## 5. Settings

- A centred column of about 1152px. Each section is a row: a 450px label column (16/500 title and a 14px grey description) beside a 700px `--raised` panel (16px radius, 16px padding, no border).
- Sections are separated by a 1px rule with 32px above and below.
- Labels go above fields. Inputs are 40px, on `--surface`, with a 1px border and a 10px radius.
- One save model per view: either every control saves itself and shows "Saved", or there is one Save button per panel.
- Destructive actions go last, in their own section, as an outlined button in `--negative`, with an AlertDialog that names the object.
- **Phone:** the label column stacks above its panel.

## 6. Signature elements

These two are built from GRII's own work, not from a dashboard template.

- **Live check-in count** (Worship). During a service, the title row shows "214 checked in" at 28px, with the comparison in words ("last Sunday at this time: 198"). The check-in list sits below with the search focused. Typing filters the list, Enter checks in the selected person, and a family can be checked in with one action. Each check-in shows a quiet toast, never a dialog.
- **Serving cover** (Ministry). A matrix with ministries down the left (choir, ushers, offering collectors), each with its minimum ("needs 6"), and services across. Each cell shows signed slack against the minimum (+2, 0, −1). Cells with room stay plain; cells at or under the minimum tint toward `--negative`. The headcount appears on hover or tap. Services that will be short are the finding in the title row, next to an Assign button.

## 7. Planning grid

- Start with the 13-week range picker, defaulting to this week and the following 12. Dates are rows, formatted as “Sun 8 Feb” in the branch time zone. Service templates and one-offs are columns.
- Keep the date column sticky. Service columns are 12rem wide and wrap names, rooms, and speakers. Scroll horizontally inside the grid frame. Keep the page and its footer within the viewport.
- Each cell shows the speaker first (Avatar 32 and name, or Visiting Speaker name and a Visiting pill), then the worship leader and Draft, Published or Joint pill. An existing draft without a speaker offers Add speaker. A slot with no service shows a dash. Joint services hosted elsewhere are read-only.
- An editable cell opens a service form in a side Sheet. Show a clash under the speaker field with branch, service, and time. The sticky footer shows the ready draft count and one primary publish action. Disable it at zero ready drafts.
- Keep the grid frame while loading, show an empty state when the range contains no services, and retry errors within the grid.
- Copy keys include `planning_grid`, `planning_range`, `add_speaker`, `service_draft`, `service_published`, `service_joint`, `speaker_clash`, `drafts_ready`, and `publish_services`.

## 8. Sermon editor

- Show the service context, then Sermon title, Bible passage and the full-width staff MarkdownEditor, with one Save button below. Use the field error below the affected input. A save in progress preserves the action width. On success show “Saved — visible on the bulletin”.
- Use field skeletons while loading, an empty editor for a service without a sermon, and inline Retry on load error.
- Copy keys include `sermon_editor`, `sermon_title`, `bible_passage`, `sermon_summary`, `save`, and `sermon_saved`.

## 9. My services

- Show Upcoming and Past as separate, keyset-paged lists. A 48px row shows date, time, branch, and service name, with a Summary missing warning pill for a past service without a summary. At phone width, wrap the context beneath the service name.
- Keep each list heading and frame for loading, empty, and failed states, with retry scoped to its list.
- Copy keys include `my_services`, `services_upcoming`, `services_past`, and `summary_missing`.

## 10. Templates, announcements, and person photos

- Service templates use the staff list and detail layouts. Show name, weekday and time, room, and language. Open the edit form in the same side Sheet as an individual service.
- Announcements use the staff list and detail layouts. Show title, publication window, and optional event date. The edit form uses the staff MarkdownEditor, with the branch sharing choices below the body and one Save action.
- The person detail header uses an Avatar beside the visible name. Change photo opens the PhotoCropper in a Sheet. Removing a photo uses the shared AlertDialog.
- Apply the existing list, form, and component states. Heading and action keys include `service_templates`, `bulletin_announcements`, and `change_photo`.

## 11. Finance

- The month is chosen with previous and next buttons beside its name, then a pill for Open or Closed. Close and Reopen sit on the right of that row and always ask for confirmation.
- Summary is also the printed A4 report. Balances are a table with one row per Place, and each row becomes a small block with its labels on a phone. Midtrans is hidden while it has only zeros.
- Only a balance below zero is `--negative`. Expenses carry a minus sign and keep the text colour.
- An Offering row opens its whole day; any other row opens its own form. In a Closed month both can only be read, and say why.
