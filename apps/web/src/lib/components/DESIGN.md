# Components

shadcn-svelte components live in `apps/web/src/lib/components/ui/` and are restyled with the tokens in the root `DESIGN.md`. GRII's own reusable components live in `apps/web/src/lib/components/`. Sizes below are given as staff / member.

## 1. Components

- **Buttons:** 32px / 48px tall, with a 6px radius. One filled `--brand` primary per screen. Secondary: `--surface` with a 1px `--control` border. Tertiary: text only. Buttons are as wide as their label, never a fixed width, so long Indonesian labels fit. On a member phone screen, the main action is full width.
- **AlertDialog:** every destructive or irreversible confirmation. The title names the object ("Delete branch GRII Kelapa Gading?"). The confirm button says what it does ("Delete branch"), never "OK".
- **Dialog:** short forms on desktop. On phones, use a bottom Sheet instead.
- **Sheet:** the phone menu, filters, and pickers. Opens from the bottom, with a handle and a close button.
- **Toast (svelte-sonner):** confirms an action that already happened ("Saved", "Checked in: Budi Santoso"). Bottom centre on phones, above the member bottom bar; bottom right on desktop. Errors stay visible until dismissed.
- **Searchable select (combobox):** server search, debounced 250ms, infinite scroll, arrow keys and Enter. On phones it opens as a full-screen sheet with the search box focused.
- **Dates and times:** `DateField` (with `time` for a date and time) and `TimeField`, never the browser's own picker, which follows the browser's language and clock. The day comes first and hours run to 24.
- **Inputs:** 40px / 48px tall, with the label above the field. No placeholder standing in for a label. A field's limit (for example, password rules) stays visible under it and is tied to it with `aria-describedby`.
- **Status pill:** 20px / 24px tall, using the pill pairs in the root `DESIGN.md`. It never shrinks or wraps.
- **Icons:** one outline set (lucide, which shadcn-svelte uses), 16px / 24px, in `--muted`. Never inside a coloured circle or square. An icon-only button always has an `aria-label`.
- **Theme switch:** one ghost icon button in the top bar that toggles Light and Dark (moon in light, sun in dark; named "Dark" with `aria-pressed`). 32px on staff screens, 48px on member screens. With no choice saved, the theme follows the OS.

## 2. States

Every block has these, and each one is built and checked:

- **Loading:** the final layout, with grey bars at each value's real size. No spinner over the page, no shimmer, no layout shift when data arrives.
- **Empty:** the block keeps its frame and heading, and adds one sentence plus the next action ("No members in this group yet. Add member").
- **Error:** inside the failed block. One sentence saying what failed, and a Retry button. Never a full-page error for one failed block.
- **Disabled:** stays readable, and says why it is disabled.
- **Focus:** a 2px `--focus` ring with a 2px offset on every interactive element, visible with the keyboard.
- **Hover and press:** a one-step tone change (`--raised`, then `--active`). No colour change on hover.

## 3. Schedule and publishing components

| Component        | Props and layout                                                                                                                                                          | States                                                                                                                  |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Avatar           | `name`, optional `src`, `size` of 32, 48, or 96. Round with a decorative image beside a visible name and initials on the raised surface.                                  | Initials during loading, with no photo, and after a failed load.                                                        |
| BottomBar        | `signedIn`. Member landmarks Home, Worship, Events, and Me or Sign in. Minimum 48px targets, including keyboard focus, and 64px bar height plus safe area.                | Current by route prefix, with Home matching the root. Hidden in print.                                                  |
| LanguageSwitch   | No props. Globe and the language's short name (ID, EN), beside ThemeSwitch in every header and on the sign-in pages. Lists each language by its own name.                 | Menu open, current language bold. Staff and door screens list Indonesian and English only.                              |
| PrintHeader      | `branchName`, `subtitle`. Logo tile, branch and date range or date.                                                                                                       | Hidden on screen, rendered once at the top of print.                                                                    |
| MarkdownEditor   | Bindable `value`, `label`, `density`, optional `error`. Six actions above its textarea, with staff icons and tooltips or member labels. Preview toggles the reading view. | Empty field, preview, and an associated inline error. Paste keeps text, paragraphs, and list markers.                   |
| MarkdownView     | `value`. Inherits density. Allows paragraphs, two heading levels, emphasis, lists, quotes, and links to HTTPS or email.                                                   | Empty output for an empty value. Long text and links wrap.                                                              |
| PhotoCropper     | `onDone` receives a square JPEG and may return an upload promise. Member-size controls, drag or use arrow keys to position, and zoom to resize the crop.                  | Idle picker, cropping, uploading, and inline error with Retry.                                                          |
| ServiceCard      | `service`, `timeZone`, `density`. Date and time, name, place, language, and speaker with Avatar 32 or 48.                                                                 | Optional place and speaker use the caller's available data. The parent owns list loading, empty, and retry states.      |
| AnnouncementCard | `title`, `body`, optional `eventDate`, optional `linkUrl`, and `density`. Title, date, Markdown, then link.                                                               | Optional fields can be absent. The parent owns list loading, empty, and retry states. In print keep each card together. |
