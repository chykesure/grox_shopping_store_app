/**
 * fix_sale_dates.js — Repairs broken createdAt dates on imported sales
 * Run: node scripts/fix_sale_dates.js
 */

const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function main() {
  console.log('\n==========================================');
  console.log('  GROX — Sale Date Repair');
  console.log('==========================================\n');

  // Find all sales with broken dates (before year 2000 = epoch leak)
  const sales = await prisma.sale.findMany({
    where: { createdAt: { lt: new Date('2000-01-01') } },
    select: { id: true, invoiceNumber: true },
  });
  console.log(`Found ${sales.length} sales with broken createdAt dates`);

  if (sales.length === 0) { console.log('Nothing to fix.'); return; }

  // Sort by invoiceNumber numerically (oldest invoice = oldest date)
  sales.sort((a, b) => {
    const aNum = parseInt(String(a.invoiceNumber).replace(/\D/g, ''), 10) || 0;
    const bNum = parseInt(String(b.invoiceNumber).replace(/\D/g, ''), 10) || 0;
    return aNum - bNum;
  });

  // Distribute across the last 12 months
  const now = new Date();
  const oneYearAgo = new Date(now);
  oneYearAgo.setFullYear(now.getFullYear() - 1);
  const spanMs = now.getTime() - oneYearAgo.getTime();

  console.log(`Distributing from ${oneYearAgo.toISOString()} to ${now.toISOString()}\n`);

  let updated = 0;
  for (let i = 0; i < sales.length; i++) {
    const sale = sales[i];
    const offsetMs = Math.floor((i / sales.length) * spanMs);
    const newDate = new Date(oneYearAgo.getTime() + offsetMs);
    await prisma.sale.update({
      where: { id: sale.id },
      data: { createdAt: newDate },
    });
    updated++;
    if (updated % 1000 === 0) console.log(`  ...updated ${updated}/${sales.length}`);
  }
  console.log(`\n✅ Updated ${updated} sale dates`);

  // Sample display
  const samples = await prisma.sale.findMany({
    orderBy: { createdAt: 'asc' }, take: 3,
    select: { invoiceNumber: true, createdAt: true },
  });
  console.log('\nFirst 3 (oldest):');
  samples.forEach(s => console.log(`  ${s.invoiceNumber} -> ${s.createdAt.toISOString()}`));

  const latest = await prisma.sale.findMany({
    orderBy: { createdAt: 'desc' }, take: 3,
    select: { invoiceNumber: true, createdAt: true },
  });
  console.log('Last 3 (newest):');
  latest.forEach(s => console.log(`  ${s.invoiceNumber} -> ${s.createdAt.toISOString()}`));

  // Also fix ledger entries with same problem
  console.log('\n--- Fixing LedgerEntry dates ---');
  const ledger = await prisma.ledgerEntry.findMany({
    where: { createdAt: { lt: new Date('2000-01-01') } },
    select: { id: true },
  });
  console.log(`Found ${ledger.length} ledger entries with broken dates`);

  if (ledger.length > 0) {
    let ledUpdated = 0;
    for (let i = 0; i < ledger.length; i++) {
      const entry = ledger[i];
      const offsetMs = Math.floor((i / ledger.length) * spanMs);
      const newDate = new Date(oneYearAgo.getTime() + offsetMs);
      await prisma.ledgerEntry.update({
        where: { id: entry.id },
        data: { createdAt: newDate },
      });
      ledUpdated++;
      if (ledUpdated % 5000 === 0) console.log(`  ...updated ${ledUpdated}/${ledger.length}`);
    }
    console.log(`✅ Updated ${ledUpdated} ledger entry dates`);

    // Recompute balanceAfter since chronological order changed
    console.log('\n--- Recomputing balanceAfter ---');
    const distinctProducts = await prisma.ledgerEntry.findMany({
      distinct: ['productId'], select: { productId: true },
    });
    let balCount = 0;
    for (const p of distinctProducts) {
      const entries = await prisma.ledgerEntry.findMany({
        where: { productId: p.productId },
        orderBy: { createdAt: 'asc' },
        select: { id: true, quantityIn: true, quantityOut: true },
      });
      let running = 0;
      for (const e of entries) {
        running += (e.quantityIn || 0) - (e.quantityOut || 0);
        await prisma.ledgerEntry.update({
          where: { id: e.id },
          data: { balanceAfter: running },
        });
        balCount++;
      }
      if (balCount % 5000 === 0 && balCount > 0) console.log(`  ...${balCount} entries updated`);
    }
    console.log(`✅ Backfilled balanceAfter on ${balCount} ledger entries`);
  }

  console.log('\n==========================================');
  console.log('  REPAIR COMPLETE');
  console.log('==========================================');
}

main()
  .catch(e => { console.error('\nFATAL:', e); process.exit(1); })
  .finally(() => prisma.$disconnect());