# Grox — Privacy & RBAC update + Stock Movements write-offs + Sales totals fix

Three amendments in one update. **One thing to do after applying: open
Roles & Permissions and configure your roles (explained below).**

## 1. Dashboard access & Revenue module are now assignable permissions

Two new switches in **Roles & Permissions**:

| New switch in RBAC | What it controls |
| --- | --- |
| **Dashboard Access** (`dashboard:view`) | The Dashboard module — KPI cards, sales trend, stock value, outstanding credit. Who sees the Dashboard at all. |
| **Revenue Module Access** (`reports:revenue`) | The Revenue module (same switch as before, now clearly labelled). |
| **Sales History Totals** (`reports:sales_totals`) | The money summary strip in Sales History: Total Sales / Total Cost / Total Profit / Avg Order. |

New defaults (existing DB-stored roles keep their own lists — you control them
in the RBAC screen):

- **SUPER_ADMIN** — everything (always).
- **ADMIN** — Dashboard + Revenue (owner-level).
- **MANAGER** — **no Dashboard, no Revenue, no Sales History totals**. They
  keep the Sales History *table*, inventory, customers, purchases, etc.
- **CASHIER** — no Dashboard, no Revenue, no totals (unchanged otherwise).

Enforced **twice**: the sidebar hides the items, the views show
"Access restricted", and the APIs themselves reject calls from roles without
the permission (`/api/dashboard` returns 403; `/api/sales` returns
`stats: null` for the totals). Someone without the Sales History Totals
permission sees a small notice: *"Sales totals are hidden for your role."*

### What you must do after applying

1. Log in as super_admin → **Roles & Permissions**.
2. Open the **MANAGER** role and untick **Revenue Module Access** (your stored
   manager role still has it from before) — and don't tick Dashboard Access
   unless you want the manager to see the dashboard.
3. Tick permissions for any other role as you wish — the new switches sit in a
   group called **"Dashboard & Money Totals"**.

## 2. Stock Movements page — damaged goods focus

The Stock Movement page now shows what you expected: **defective, leakage and
spoilt items with the reason of their movement**.

- New **"Damaged / Write-offs"** filter in the Type dropdown — shows only
  damaged / spoilt / leaked / defective / expired / lost items.
- Every row's Reason now carries a **coloured category badge**: `DAMAGED`,
  `SPOILT`, `LEAKAGE`, `DEFECTIVE`, `EXPIRED`, `LOST`, `ISSUED`, `SUPPLIER`,
  `OTHER` — derived automatically from the reason text, so your **existing
  records are classified too** (no database change).
- Two summary badges above the table: **how many write-off entries** and
  **how many units were lost to damage/spoilage** in the current selection.
- New reasons added to the record form: Defective, Spoilt, Leakage,
  Lost / Missing.

## 3. Sales History — totals fixed + restricted

**Bug fixed (Total Cost 0 / Total Profit = Total Sales):** the old code
*skipped the cost calculation entirely* once the filtered range held more than
5,000 sales — and your history has 20,160. The scan now runs in batches of
1,000 and always computes real figures. Verified on a copy of your real
database:

```
Sales  ₦107,498,445.50   (20,160 sales scanned in ~0.2s)
Cost   ₦ 88,433,638.41   ← was ₦0 before
Profit ₦ 19,064,807.09   ← was equal to Sales before
```

**Privacy:** those money cards are the `reports:sales_totals` permission from
section 1 — by default only SUPER_ADMIN sees them.

## Proof

`test_rbac_totals_movements.js` — **49/49 checks passed**, including the
permission matrix compiled from the real `constants.ts`, the write-off
classifier extracted from the real route code, and the cost scan run against a
copy of your real 20k-sale database.

## How to apply

### Option A (recommended — always works): overwrite the 9 files

`git apply` is all-or-nothing and matches your files line-by-line. If your
working tree has drifted from the commit this patch was generated against
(your own edits, teammates' commits, or Windows CRLF line-ending conversion),
it refuses — that is what `error: patch failed ... does not apply` means.
Copying the files is immune to all of that.

From your repo root:

```powershell
# 1. snapshot your current tree (safe rollback point)
git add -A
git commit -m "snapshot before grox-rbac-privacy-fix"

# 2. drop the fixed files in (overwrites the 9 files at their correct paths)
Expand-Archive grox-rbac-privacy-fix-files.zip -DestinationPath . -Force

# 3. confirm the 9 modified files
git status --short
```

Then **restart the app** (rebuild if running the production build).

The zip contains exactly the content the patch produces — verified
byte-identical against a clean checkout of the commit the patch was built on,
and type-checked (`tsc --noEmit` clean).

### Option B: the patch (only on a tree that still matches)

```powershell
git apply grox-rbac-privacy-fix.patch
```

No database change, no migration either way. Works on local SQLite and
PostgreSQL/Supabase.

### Why the patch may not apply (optional diagnosis)

```powershell
# who last touched the file, and what differs from the expected base (f2d09fc)?
git log --oneline -3 -- src/app/api/sales/route.ts
git diff f2d09fc -- src/app/api/sales/route.ts | Select-Object -First 60
```

- Diff shows real code changes → your own/teammates' edits are the drift; use Option A.
- Diff shows *every* line changed → CRLF line endings; Option A works too.

## Quick test checklist

1. Log in as a **manager**: Dashboard gone from the sidebar, Revenue gone;
   opening Sales History shows the hidden-totals notice instead of money cards.
2. Log in as **super_admin**: everything visible; Sales History now shows a
   real Total Cost and a Profit that is *less* than Total Sales.
3. Roles & Permissions: new "Dashboard & Money Totals" group — grant
   "Dashboard Access" or "Sales History Totals" to any role and that role sees
   them after a refresh/re-login.
4. Stock Movements: pick "Damaged / Write-offs" — only defective/leakage/spoilt
   records show, each with its reason and a category badge; the two summary
   badges show entries + units lost.
