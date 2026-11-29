GROX - FINAL DATA SYNC PACK (latest MongoDB export, 20,166 sales)
==================================================================

WHY THIS PACK
  The load you ran on 2026-11-29 used the OLD data files that were still
  sitting in supabase/data (Sale 20,160 / total 107,498,445.50 / counter
  20,208). This pack contains the FINAL conversion of your latest export:
  Sale 20,166 / total 107,552,465.50 / counter 20,214 / Supplier 60.

BEFORE YOU START
  - Close the GROX app and stop any dev server (npm run dev) first.
  - If you created NEW sales/products/stock in the app after the last
    database replace, STOP and export/keep them first - replacing
    custom.db discards changes made after the Mongo export.

STEPS (PowerShell, from your project root)
  cd C:\Users\Pascal\Documents\mypro\GROX-APP

  1) Extract this pack OVER the repo root (-Force, no subfolder):
       Expand-Archive -Path grox-final-sync-pack.zip -DestinationPath . -Force

     This overwrites:
       prisma\db\custom.db          -> fresh converted database
       supabase\data\*.json.gz      -> fresh load files (31 tables)
       scripts\supabase-verify.mjs   -> checker that auto-detects totals

  2) Push the same data to Supabase:
       node scripts/supabase-load.mjs --force

  3) Verify:
       node scripts/supabase-verify.mjs

     EXPECTED RESULT:
       Sale            20,166 rows
       LedgerEntry     54,573 rows
       Supplier        60 rows   (MOLLY FOODS MART duplicate renamed "(2)")
       Stock           1,728 rows
       Product         1,735 rows
       SalesReturn     69 rows
       User            7 rows
       Sales total     107,552,465.50
       Counter         invoiceNumber = 20214
       + 5 KEEP tables (Role 1, Customer 2, OnlineOrder 5, OrderTracking 22,
         CustomerLedgerEntry 9) = your live web-shop data, kept on purpose.

  4) If you run the desktop app locally on the SQLite file, make sure
     prisma/schema.prisma has provider = "sqlite", then:
       npx prisma generate
     and start the app.

  5) RE-SET YOUR DISCOUNT in Settings. The MongoDB export contains no
     company settings, so discountEnabled was reset to 0 / rate 0.
     Settings -> Discount -> enable + set rate -> Save.

  6) Optional but recommended - back up the new data set to GitHub:
       git add supabase/data scripts/supabase-verify.mjs
       git commit -m "Refresh supabase dataset from latest Mongo export"
       git push
