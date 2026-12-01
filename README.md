# Grox — Insights Modules in Roles & Permissions + Super-Admin-only date range

Two changes, exactly as circled on your screenshot:

1. **The two Insights modules (Reports and Revenue) are now switches on the
   Roles & Permissions page** — you (super admin) decide who is eligible for
   each. A role without the switch does not see the sidebar entry, cannot open
   the page even by typing the URL, and the server refuses its API calls.
2. **On the Reports page, only the Super Admin can select a custom date
   range.** Every other role is locked to **Today**: the Start/End date pickers
   are replaced with a "Today only" lock note, only the **Today** card is shown,
   and the server clamps every Reports request to today — even a hand-edited
   request cannot pull older days. (Payment mode, cashier filter and search
   keep working. Sales History is untouched.)

**No database change. Apply, restart the app, hard-refresh (`Ctrl+Shift+R`).**

---

## 1. What changed (5 files)

| File | Change |
| --- | --- |
| `src/lib/constants.ts` | Two new permissions: **`reports:module`** ("Reports Module Access") and **`reports:date_range`** ("Reports: Select Custom Date Range"). Fixed a real bug found on the way: the sidebar **Reports** entry was gated by the *Revenue* permission, so the two modules shared one key. Defaults: Cashier/Manager/Admin keep Reports; **only SUPER_ADMIN gets the date range**; Revenue stays Admin+ as before. |
| `src/views/rbac/rbac-view.tsx` | Roles & Permissions page: the old "Reports" group is now **"Insights — Modules"** with six switches — *Reports Module Access*, *Revenue Module Access*, *Reports: Select Custom Date Range (default: Super Admin only)*, *Sales Report tab*, *Inventory Valuation tab*, *Top Products tab*. |
| `src/views/settings/settings-view.tsx` | Settings → permission overview chips now include the two new keys. |
| `src/views/reports/reports-view.tsx` | The Reports page itself: module-access gate ("Access restricted" panel when denied), and the date-range privilege — pickers visible only for Super Admin, week/month/range cards hidden for everyone else, all fetches (cards, breakdown, table, CSV export) use the effective range. |
| `src/app/api/sales/route.ts` | Server-side enforcement: the three Reports modes (`summaryOnly=1`, `cashierBreakdown=1`, `rowsOnly=1`) now require `reports:module` (403 otherwise) and are **clamped to today** for anyone without `reports:date_range`. The Sales History path is NOT affected — it keeps working exactly as before for all roles. |

## 2. How to apply

From your repo root (folder with `src/` and `package.json`):

```powershell
# 1) Snapshot
git add -A ; git commit -m "snapshot before grox-insights-access-fix"

# 2) Copy grox-insights-access-fix.zip next to src/ and unzip OVER the tree
Expand-Archive -Path grox-insights-access-fix.zip -DestinationPath . -Force

# 3) Confirm 5 changed source files
git status --short
```

Then **restart the app** (`npm run dev` or rebuild the desktop app) and
hard-refresh the window (`Ctrl+Shift+R`).

## 3. What you will see after applying

**Super Admin (you)** — everything as before: all four cards (Today / This
Week / This Month / Selected Range), Start/End date pickers, full history.

**Every other role** — Reports shows: a "Today only — custom date ranges are
limited to the Super Admin" note instead of the date pickers, the **Today**
card only, today's sales in the table and in the cashier breakdown, and CSV
export limited to today. The Revenue module disappears for roles that don't
have "Revenue Module Access".

## 4. The one manual step (your part)

Log in as **super_admin → Roles & Permissions → "Insights — Modules"** and tick
per role:

- **Reports Module Access** — role can open Insights → Reports at all.
- **Revenue Module Access** — role can open Insights → Revenue.
- **Reports: Select Custom Date Range** — leave unticked unless you want that
  role to pick Start/End ranges like you can.

Roles you have **never edited** in Roles & Permissions keep the built-in
defaults above (cashiers and managers keep Reports; nobody but Super Admin
gets the date range). Once you save a role the first time, its ticked list
becomes the truth for that role — so tick "Reports Module Access" for any
role that should keep seeing Reports.

## 5. Verification proof

| Suite | Result |
| --- | --- |
| `test_insights_access.js` (new) | **29/29** — permission matrix per role (compiled from the real `constants.ts`), sidebar keys fixed, and the exact `/api/sales` gate logic against a copy of your real 20,160-sale database: manager sees only today's probe sale, super admin sees the full range, DB-role rows respected, Sales History not clamped |
| `test_rbac_totals_movements.js` | **49/49** (unchanged behaviour) |
| `test_big_stockin_reason.js` | **48/48** |
| `test_checkout_big_cart.js` | **28/28** |
| `test_reports_modes_live.js` | **13/13** |
| `npx tsc --noEmit` | **0 errors** |

(`test_insights_access.js` replicates the server gate against a SQLite copy of
your database; run it from the repo root with
`node test_insights_access.js prisma/db/custom.db` if you want to see it live —
it needs a SQLite Prisma client and cleans up its two probe rows by itself.)
