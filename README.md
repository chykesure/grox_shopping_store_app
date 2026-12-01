# Grox — Big stock-in & purchases + your own movement reasons + reports restore

Three fixes in one package — plus an important restore explained below.
**No database change, nothing to configure. Restart the app after applying.**

## 0. Read this first — why the Reports cards / cashier filter broke

The previous update (the zip that fixed the dashboard/revenue permissions and
Sales History totals) also overwrote `src/app/api/sales/route.ts` — and that
one file silently carried **three earlier fixes** with it:

| What you noticed | What was actually lost inside that file |
| --- | --- |
| Report cards showed no data ("no data was fetched in those card") | The `summaryOnly=1` fast-aggregate mode the cards fetch |
| Filter by cashier was not effective | The `cashierBreakdown=1` per-cashier mode + `cashierName` filter |
| (not noticed yet, but serious) big sales carts could have started failing again | The big-cart checkout batching (120s transaction + bulk ledger writes) |

This package rebuilds that file with **every fix together** — the Reports
modes, the big-cart batching, the chunked cost scan, the totals permission
gate — verified by automated tests (see Proof). After applying, Reports
fetches again, the cashier filter works, and checkout stays fast.

## 1. Big stock-ins and big purchases are accepted again

**What you saw:** when stocking in, once the items reached a certain number it
refused to proceed.

**Root cause — there never was a quantity limit in the code.** What actually
happened: the stock-in ran inside a database transaction that Prisma aborts
after **5 seconds** (hard default), and the old code issued ~4 queries **per
line** (stock read + stock write + ledger row + price sync). A few dozen
lines were enough to cross the 5-second wall — and the dialog then *swallowed
the error silently*, so it looked like the app simply "restricted" you.

**Fixed in 2 API routes + 2 dialogs:**

| File | Change |
| --- | --- |
| `src/app/api/stock/route.ts` | Stock-in transaction now allows **120 s** (`timeout: 120_000, maxWait: 15_000`). All ledger audit rows are written with **ONE bulk `createMany`** (per-line rows and running balances are kept — the audit history looks exactly like before), stock is written **once per distinct product** (duplicate lines are summed), and catalogue prices sync **once per product**, skipped when unchanged. |
| `src/app/api/purchases/route.ts` | Same cure for purchase receiving (`commitStock`): 120 s, bulk ledger rows, one stock write per product, one price sync per product. Supplier payable + supplier ledger unchanged. |
| `src/views/inventory/inventory-view.tsx` | The Stock In dialog now **shows the real error** as a toast instead of failing silently. |
| `src/views/purchases/purchases-view.tsx` | Same for the New Purchase screen. |

**Result:** a **1000-item receipt completes in ~1 second** on the test
machine (972 ms stock-in, 865 ms purchase for 1000 lines). There is no
quantity cap — any positive quantity and any number of lines is accepted.

## 2. Stock movement reason — your words, not the system's

The "Record New Movement" form used to be a **dropdown of fixed reasons** —
you could only pick a generic label, never type your own.

Now the Reason field is a **free-text input** (up to 200 characters) with the
old reasons as **one-tap quick-pick chips** underneath. Whatever you type is
stored and displayed **exactly as entered** — e.g.
*"3 crates of Coke leaked in the store overnight"* — in the table, CSV export
and the product ledger. The coloured write-off badge (DAMAGED / SPOILT /
LEAKAGE / …) still classifies your text automatically, including old records.
No database change.

## Proof (automated tests on a real SQLite database)

`test_big_stockin_reason.js` — **48/48 checks passed**:

| Scenario | Result |
| --- | --- |
| 1000-item stock-in | completed in **972 ms**, balances exact, 1000 per-line ledger rows with running balances |
| Duplicate product lines | quantities summed, last line's prices win, per-line audit rows kept |
| 1000-line purchase (`commitStock`) | completed in **865 ms**, total/supplier balance/stock/prices all exact |
| Old per-line code under a tight limit | aborts and rolls back cleanly (the failure mode that used to be invisible) |
| Movement reason | user text stored **verbatim** in both `stockMovement.reason` and the ledger note; badge still classified |
| Merged routes | reports modes + big-cart batching + cost scan + totals gate all present in the same files |

Regression suites: `test_checkout_big_cart.js` **28/28** (big sales carts
still fine) and `test_rbac_totals_movements.js` **49/49** (Total Cost/Profit
verified against a copy of your real 20 160-sale database, permission matrix
and write-off classification intact).

## How to apply

### Option A (recommended): overwrite the 6 files

```powershell
# 1. snapshot your current tree
git add -A
git commit -m "snapshot before grox-stockin-reason-fix"

# 2. drop the fixed files in
Expand-Archive grox-stockin-reason-fix-files.zip -DestinationPath . -Force

# 3. confirm the 6 modified files
git status --short
```

Then **restart the app** (rebuild if running the production build).

### Option B: the patch

Unlike last time, this patch was generated **against the exact state of your
tree after the previous zip**, so it should apply cleanly:

```powershell
git apply grox-stockin-reason-fix.patch
```

Both options produce identical files.

## Quick test checklist

1. **Reports** — the cards (Today / This Week / This Month / Custom range)
   fetch data again; the cashier filter narrows the table.
2. **Inventory → Stock In** — receive 200+ lines, or one product with
   quantity 1000 → completes in seconds; if anything ever fails you now see
   the actual error message.
3. **Purchases** — create a purchase with many lines → commits, supplier
   balance increases by the exact total.
4. **Stock Movements → Record New Movement** — type your own reason (e.g.
   *"3 crates of Coke leaked in the store overnight"*) → it appears exactly
   like that with its category badge; the quick reasons are still one tap.
5. **Sales History** (super_admin) — Total Cost and Profit still correct;
   managers still see the totals hidden.
