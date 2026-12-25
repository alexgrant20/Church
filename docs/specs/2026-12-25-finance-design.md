# Finance Design: a Cashbook per Branch

Status: waiting for the user's approval, 2026-12-25. Terms follow `GLOSSARY.md`.

## Why

Each branch's money is written down by hand, outside the app, and only event
payments are recorded here. The church needs one place to record what comes in
and goes out, and to see what each branch has left.

The user does not know yet who handles finance at the branches or which reports
they owe (user, 2026-12-25). So this version makes few promises about either:
only superadmins use it, and access is decided in one place.

## Goals

1. Record a day's offerings for one branch in under a minute.
2. Record other income, expenses with a photo of the receipt, and money moved
   between cash and the bank.
3. Show each branch's balance and a monthly report that prints on A4.
4. Event money appears by itself and is never typed again.
5. A closed month never changes silently.

## Non-goals

- Payroll. Its own design: it holds more private data and involves tax.
- Budgets, approval of expenses, a report over all branches, export to a file.
- Who gave what, and a member's giving history. The church uses one static QRIS
  code, so givers are not known (`PRODUCT.md`).
- Formal accounting statements, such as a balance sheet with assets and debts.
- A treasurer role or a permission system. Only the place for it (see Access).

## Anti-goals

- A branch admin, pastor, usher or member seeing any amount from this module.
- Event money counted twice, or a balance that ignores money already received.
- Finance data or receipts kept on a device or in a shared cache.

## Decisions

**By the user**

1. Only superadmins for now; later a permission decides (2026-12-25).
2. No individual givers. Staff enter each day's total per offering category, and
   the categories can be changed (2026-10-26).

**Proposed by Claude, approved with this document**

3. A simple cashbook, not double-entry accounting (see Approaches).
4. Categories are one list for the whole church, so branches can be compared
   later.
5. Money sits in one of three **places**: Cash, Bank, or Midtrans.
6. A month is closed by hand. A superadmin can reopen it.

## Approaches

1. **Cashbook (chosen).** One list of entries: money in, money out, money moved.
   Anyone can use it without accounting knowledge, and it answers "what came in,
   what went out, what is left". It cannot show assets or debts.
2. **Double-entry accounting.** Journals and a chart of accounts give formal
   statements, but every entry needs someone trained, and nobody has asked for
   those statements. Cashbook entries hold enough to convert later.
3. **Accounting software beside the app.** Little to build, but event money must
   be copied over by hand and branch access is managed twice.

## Access

- One server function, `getFinanceBranchIds(actor)`, answers which branches'
  finance someone may use: `'all'` for a superadmin, none for everyone else. Every
  finance route, receipt photos included, goes through it. A later permission
  changes only this function and its small counterpart for the web menu.
- Anyone else gets the same refusal as on the other superadmin pages, and the
  menu does not show Finance.

## What people see

A new menu item, **Finance (Keuangan)**. It follows the branch chosen in the
menu, and asks for one when "All branches" is chosen.

**Starting.** A branch without a cashbook shows one form: the first month, and
how much was in cash and in the bank at the start of it. The currency comes from
the branch's setting and stays fixed for that cashbook. The start can be changed
until the first month is closed, but not past an entry already recorded.

```
Keuangan · GRII Pusat                    [ Catat persembahan ] [ Tambah transaksi ]
‹ Desember 2026 ›                                        Terbuka · Tutup bulan
[ Ringkasan ] [ Transaksi ]

                 Tunai        Bank      Midtrans       Total
Saldo awal        Rp …        Rp …          Rp …        Rp …
Masuk             Rp …        Rp …          Rp …        Rp …
Keluar            Rp …        Rp …          Rp …        Rp …
Dipindahkan       Rp …        Rp …          Rp …           –
Saldo akhir       Rp …        Rp …          Rp …        Rp …

Masuk                               Keluar
Persembahan Utama        Rp …       Listrik dan air          Rp …
Persembahan Gedung       Rp …       Pemeliharaan             Rp …
Acara: Retret 2027       Rp …
```

- **Summary (Ringkasan)** is also the printed report: branch, month, balances,
  then totals per category and per event. A month still open prints "Belum
  ditutup". The Midtrans column is hidden while it has only zeros.
- **Transactions (Transaksi)** lists the month's typed entries, newest first, in
  pages, with a filter for offerings, other income, expenses and moves. A row
  opens in the side sheet to edit or remove it, and shows who recorded it. Event
  money is not in this list; its total per event is in the summary.
- **Record offerings:** pick a date, then type cash and QRIS for each offering
  category. Empty means nothing was received. Choosing a day already recorded
  shows its amounts, so saving corrects them instead of adding them twice.
- **Add transaction:** income, expense or move. Income and expense take a date,
  category, amount, place, note and, for an expense, one optional photo of the
  receipt. A move takes a date, amount, from and to.
- **Categories** (`/finance/categories`): add, rename, and archive. Archiving
  hides one from new entries and keeps it in old reports.
- Phones follow the staff list rules; every form works at 375px.

**Starting categories**, all editable. Only the first two are confirmed by the
user; the rest are a proposal.

| Kind     | Names                                                                                                                  |
| -------- | ---------------------------------------------------------------------------------------------------------------------- |
| Offering | Persembahan Utama, Persembahan Gedung                                                                                  |
| Income   | Donasi, Pemasukan lain                                                                                                 |
| Expense  | Listrik dan air, Sewa, Pemeliharaan, Perlengkapan, Transportasi, Kegiatan, Biaya bank dan pembayaran, Pengeluaran lain |

Names are typed by the church, so they are not translated.

## Rules

- **Dates** are whole days in the branch's time zone: not in the future, not
  before the first month, not in a closed month.
- **Amounts** are above zero, in the cashbook's currency. A balance may go below
  zero, because entries are often typed out of order; it is then shown in the
  negative colour.
- **One offering amount** per day, category and place, enforced by the database.
- **Removing** hides an entry (soft delete). Removing asks for confirmation.
- **Two people editing** the same entry: the second gets the usual conflict
  message, as elsewhere.
- Every change writes an audit row in the same transaction.

**Closing a month**

- Only a month that has ended, and in order: November before December.
- Afterwards nothing dated in it can be added, changed or removed.
- Reopening undoes the latest closed month only, and is audited.
- Closing and saving an entry at the same moment cannot slip past each other:
  both lock the cashbook row.

**Event money**

- Read from the paid event payments of the branch, by the day they were paid. It
  is never copied, so it cannot drift.
- Counter cash goes to Cash. Counter QRIS and transfers go to Bank. Online
  payments go to **Midtrans**, because Midtrans pays the church later and keeps
  its fee. When it pays out, staff record a move from Midtrans to Bank, and the
  fee as an expense from Midtrans.
- Refunds lower the event's total and are taken from Bank, because the app does
  not record how a refund was paid. A refund paid in cash needs a move from Cash
  to Bank.
- It counts from the first month of the cashbook, and still counts if the event
  is later removed.
- Event payments in another currency than the cashbook are left out, and the
  summary says so.
- A payment is always dated when it is recorded, so event money never lands in a
  closed month.

**Receipts**

- JPEG, PNG or WebP up to 5 MB, checked and re-encoded by the existing photo
  code, which also strips the location. The whole photo is kept, not cropped,
  at a size where printed text stays readable (longest side 1600px).
- Served only to people with finance access, and never stored in a shared cache.
- PDF receipts are not accepted in this version.

## Data

| Table                | Holds                                                                                                                             |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `cashbooks`          | new, one per branch: `currency`, `first_month`, `opening_cash`, `opening_bank`, `closed_through` (last closed month, or null)     |
| `finance_categories` | new: `kind` (offering, income, expense), `name`, `sort`, `archived_at`. A live name is unique per kind                            |
| `finance_entries`    | new: branch, `kind` (offering, income, expense, transfer), `date`, `amount`, `place`, `to_place`, category, note, who recorded it |
| `attachments`        | new owner type `finance_receipt`                                                                                                  |

Balances are added up from the entries and never stored, so they cannot
disagree with them. Database checks tie each kind to its fields: a transfer has
two different places and no category; the others have a category and one place.

## Tests that must exist

- Every finance route refuses branch admins, pastors, ushers, members and
  guests, receipts included.
- A month's closing balance equals the next month's opening balance, with
  entries, moves, event payments and refunds mixed.
- Event money: each method lands in the right place; a payment just after
  midnight in the branch's time zone falls in the right month; other currencies
  and payments before the first month are left out.
- No write reaches a closed month, also when closing and saving race.
- Saving the same day's offerings twice keeps one amount.
- One browser test: start a cashbook, record offerings and an expense with a
  receipt, read the summary, close the month.

## Left to the builder

Names of routes and files within the layer rules, indexes (event payments need
one for reading by date), sheet layouts within the staff `DESIGN.md`, and exact
wording in both languages.

## Build order

1. Tables, access, starting a cashbook, categories.
2. Offerings and transactions, with receipts.
3. Event money, summary, printing.
4. Closing and reopening a month.
