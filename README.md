# Grox — ALL FIXES IN ONE PACKAGE (Reports cards + cashier filter + everything else)

One zip that puts **every fix ever delivered** into your tree at the same time,
each file the newest merged version. If Reports cards still show no data or the
cashier filter does nothing, this package is the cure — and it cannot un-fix
anything else, because every file inside already contains **all** fixes together.

**No database change. Nothing to configure. Restart the app after applying.**

---

## 0. Read this first — why the Reports cards / cashier filter broke

The permission/privacy update (the zip that gated dashboard money and Sales
History totals) also overwrote `src/app/api/sales/route.ts`. That file was built
from an **older base**, so it silently carried away three fixes that lived in the
same file:

| What you noticed | What was lost inside that one file |
| --- | --- |
| Report cards showed no data ("no data was fetched in those card") | The `summaryOnly=1` fast-aggregate mode the Today / This Week / This Month / Selected Range cards fetch |
| Filter by cashier was not effective | The `cashierBreakdown=1` per-cashier mode that feeds the cashier dropdown, plus the `cashierName` filter |
| (would have bitten later) big sales carts could start failing again | The big-cart checkout batching (120 s transaction + bulk ledger writes) |

While rebuilding the package we also found and fixed a second silent regression
from an earlier update: the parked-carts update had overwritten
`src/views/pos/pos-view.tsx` from an older base, dropping the **multi-word POS
search** upgrade (`peak milk` finding *Peak Milk 350ml* in any letter case).
This package restores that too — persistent parked carts **and** token search in
the same file.

## 1. What is inside (18 files, all fixes merged)

| File | Fixes it carries |
| --- | --- |
| `src/app/api/sales/route.ts` | Reports card modes (`summaryOnly`), cashier breakdown + `cashierName` filter, `rowsOnly` paginated light rows, server-side case-insensitive search, big-cart checkout batching (120 s), chunked cost scan, Sales-History totals permission gate |
| `src/views/reports/reports-view.tsx` | Summary cards + per-cashier cards, cashier filter that filters the table too, rows-per-page pagination (10/50/100/200/500/1000), debounced server-side search, CSV export of all matches |
| `src/views/pos/pos-view.tsx` | Parked carts persist across reloads/restarts (localStorage) **+** token-based multi-word partial search in the scan box **+** scanner behaviour untouched |
| `src/views/pos/sales-view.tsx` | Sales History: totals gated to permitted roles, Total Cost from real cost prices, pagination |
| `src/app/api/stock/route.ts` | Stock-in transaction 120 s + bulk ledger `createMany` + one stock write/price sync per product → **1000-item receipt in ~1 s**, no quantity cap |
| `src/app/api/purchases/route.ts` | Same cure for purchase receiving → **1000-line purchase in ~1 s**, supplier payable/ledger intact |
| `src/views/inventory/inventory-view.tsx` | Stock In dialog shows the real server error instead of failing silently |
| `src/views/purchases/purchases-view.tsx` | New Purchase screen shows the real server error too |
| `src/app/(dashboard)/stock-movements/page.tsx` | Free-text movement reason (quick-pick chips) + Damaged/Write-offs filter + reason badges |
| `src/app/api/stock-movements/route.ts` | Reasons stored verbatim; write-off classification |
| `src/app/api/returns/route.ts` | Big returns batching |
| `src/app/api/products/route.ts` | Token search on name/SKU/barcode/category, identical on SQLite and PostgreSQL |
| `src/lib/api.ts` | Fetcher/aggregate helpers used by the reports modes |
| `src/lib/constants.ts`, `src/lib/auth.ts` | New permissions (Dashboard Access, Revenue Module Access, Sales History Totals) + role checks |
| `src/app/api/dashboard/route.ts`, `src/views/dashboard/dashboard-view.tsx` | Dashboard money totals respect the new permissions |
| `src/views/rbac/rbac-view.tsx` | Roles & Permissions UI with the new permission groups |

## 2. How to apply (Windows PowerShell, 4 commands)

From your repo root — the folder that contains `src/` and `package.json`:

```powershell
# 1) Snapshot your current tree so you can roll back
git add -A ; git commit -m "snapshot before grox-all-fixes-final"

# 2) Copy grox-all-fixes-final.zip next to src/ then unzip OVER the tree
Expand-Archive -Path grox-all-fixes-final.zip -DestinationPath . -Force

# 3) Confirm 18 changed source files
git status --short
```

The zip's root already contains `src/`, so extracting at the repo root puts every
file exactly where it belongs. Then:

4. **Restart the app** (`npm run dev`, or rebuild/reopen the desktop app) and
   hard-refresh the window (`Ctrl+Shift+R`) so the old JavaScript bundle is not
   served from cache. A cached bundle will happily show you the old broken
   Reports page even after the files are correct on disk.

## 3. Test checklist (3 minutes)

1. **Reports → Sales Report** — the four cards (Today / This Week / This Month /
   Selected Range) show amounts, not empty. With your data: Selected Range
   should be around **₦107.5M over 20,160 sales**.
2. **Cashier filter** — the dropdown lists your cashiers (sdada, joy, dorcas, …);
   picking one narrows the table *and* the cards (e.g. sdada ≈ ₦27.85M / 4,819
   sales). "All cashiers" puts everything back.
3. **Rows per page** — footer offers 10/50/100/200/500/1000; flipping pages no
   longer refetches the cards.
4. **Stock in** — receive 1000+ units in one go; it completes in about a second
   and any real error now shows as a toast instead of a silent refusal.
5. **Stock Movements → Record New Movement** — the Reason field is a text box;
   whatever you type is what the table and CSV show.
6. **POS** — park a cart, reload the page, the cart is still there; type
   `peak milk` in the scan box and the right product resolves.

## 4. Verification proof (automated, run on a copy of your real database)

| Suite | Result |
| --- | --- |
| `test_rbac_totals_movements.js` | **49/49** — totals computed from your real 20,160 sales: Sales ₦107,498,445.50 / Cost ₦88,433,638.41 / Profit ₦19,064,807.09; permission matrix and write-off classification intact |
| `test_big_stockin_reason.js` | **48/48** — 1000-item stock-in 979 ms; 1000-line purchase 861 ms; old per-line code still aborts cleanly; user reason stored verbatim |
| `test_checkout_big_cart.js` | **28/28** — 1000-line sale 440 ms; batching intact |
| `test_reports_modes_live.js` | **13/13** — the exact card/cashier-filter/table queries against your real data all return live rows (15 cashiers, filters narrow correctly) |
| `test_pos_search.js` | **13/13** — multi-word, case-insensitive, category and barcode cases |
| `npx tsc --noEmit` | **0 errors** on the full merged tree |

## 5. One manual step left (unchanged from the privacy update)

Log in as **super_admin → Roles & Permissions** and set the new permissions the
way you want:

- **Dashboard Access / money totals** — decide which roles see money on the Dashboard.
- **Sales History Totals** — decide which roles see Total Sales / Total Cost / Profit under Sales History (and the Reports totals).
- **Revenue Module Access** — remove it from roles that must not open Revenue.
