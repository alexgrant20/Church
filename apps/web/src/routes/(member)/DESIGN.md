# Member screens

Rules for the `(member)` screens. Shared tokens, type, and formatting are in the root `DESIGN.md`; components are in `src/lib/components/DESIGN.md`. Member screens use the member density.

Members use phones, and many are older or less used to apps. Design every screen at 390px first, then let it widen. Member screens never shrink their sizes to fit more content.

## 1. Sizes

- Body text 18px, secondary text 15px, page title 24px / 600. Nothing under 15px.
- Every tap target is at least 48px tall; the screen's main action is 56px and full width.
- At least 8px between neighbouring tap targets, so a shaky thumb does not hit the wrong one.
- Labels wrap to two lines rather than truncate.
- Icons are 24px and always have a text label beside or under them. No icon-only controls except the close button of a sheet.

## 2. Shell

- 16px side margins. No sidebar at any width.
- **Top bar,** 48px on `--ground`: a `#8c0001` logo tile 40px tall (logo 24px), the screen title, the notification bell once signed in, the language and theme switches, and at most one action. The bell shows the number of unread notifications in `--text`, never in brand red, and opens `/notifications`.
- **Bottom bar** with Home, Worship, Events, and Me (Sign in for guests). Each destination has a 24px icon over a 15px label. It is at least 64px tall plus the safe-area inset. The active destination uses `--text`; the others use `--muted`.
- **Wider than 640px:** the same layout in a centred column of at most 640px. The bottom bar stays.

## 3. Home

1. **Next service:** show the branch's next published service as a ServiceCard.
2. **This week's bulletin:** show up to three announcements, then See the bulletin.
3. **Latest sermon summary:** show the title, speaker, two lines of the excerpt, and Read.

Guests see the same blocks with the chosen church and Change church in the top bar. Each block keeps its heading and frame for loading, empty, and failed states. Retry a failed block independently. Copy keys include `nav_home`, `next_service`, `weekly_bulletin`, `see_bulletin`, `latest_sermon_summary`, `read_summary`, and `change_church`.

## 4. Flows

- One task per screen. A long form is split into short steps with a "Step 2 of 3" line in words.
- The back button always returns to where the member came from, at the same scroll position.
- After an action, the screen says what happened in a toast, in plain words ("You are checked in for Sunday Service 09:00").
- Check-in for a family: one screen lists the member, their spouse, and their children, all selected by default, with one Check in button. On Home, the next-service card shows Check in while check-in is open, and "At another church?" opens the same family list after picking the church and its open service. A toast confirms.
- Never ask a member to type something the app already knows.

## 5. Worship

Show upcoming services as ServiceCards, then past sermon summary links. Each list uses infinite scroll over keyset pages and has its own loading, empty, and retry state. Copy keys include `nav_worship`, `services_upcoming`, and `services_past_summaries`.

## 6. Me

Show the profile first with a 96px Avatar, name, and full-width Change photo. Open the PhotoCropper in a Sheet. Follow with My household, using the same list states as Worship. Copy keys include `nav_me`, `change_photo`, and `my_household`.

## 7. Bulletin page

Show the church and date range, then Print and Share, services grouped by branch-local day, current announcements, and recent summaries. Keep each block in place for loading, empty, or inline retry. Copy keys include `bulletin_title`, `print_page`, `share_page`, `bulletin_services`, `bulletin_announcements`, and `bulletin_recent_summaries`.

## 8. Summary page

Show sermon title, Bible passage, speaker with Avatar 48, service date, Print, then the MarkdownView. Keep the reading column at the member width and allow long links to wrap. Reserve the layout while loading. A missing summary uses an empty state and a load error offers Retry. Copy keys include `sermon_summary` and `print_page`.

## 9. Church picker

Open a Sheet with Choose your church, a labelled search field, and branch rows with targets of at least 48px. One tap chooses the branch. Show an inline empty result, loading rows, or retry within the Sheet. Copy keys include `choose_church`, `search_churches`, and `church_no_matches`.

## 10. Print

Print A4 portrait with 15mm margins in both themes. Use black text on white, body at 10.5pt and headings at 13pt. The first page has one PrintHeader with the white logo on its brand tile, the branch name, and the date range or service date. The bulletin prints services and announcements in two columns, with breaks between items. Recent summary links, shell navigation, and actions are hidden. The summary prints its own title, passage, speaker, date and body, in two columns beneath the header.
