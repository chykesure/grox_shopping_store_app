/**
 * fix_isactive.js — Repairs string "true"/"false" values in isActive columns
 *
 * Run from project root:
 *   node scripts/fix_isactive.js
 *
 * Background: SQLite is dynamically typed, so a raw INSERT can store the
 * string "true" in a Boolean column. Prisma can't read it back as Boolean.
 * This script UPDATEs them to proper integers (1 / 0).
 */

const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function fixTable(tableName) {
  try {
    // Count rows with bad string values
    const badTrue = await prisma.$queryRawUnsafe(
      `SELECT COUNT(*) as c FROM ${tableName} WHERE isActive = 'true' OR isActive = 'True' OR isActive = 'TRUE'`
    );
    const badFalse = await prisma.$queryRawUnsafe(
      `SELECT COUNT(*) as c FROM ${tableName} WHERE isActive = 'false' OR isActive = 'False' OR isActive = 'FALSE'`
    );
    const badNull = await prisma.$queryRawUnsafe(
      `SELECT COUNT(*) as c FROM ${tableName} WHERE isActive IS NULL`
    );

    const t = badTrue[0]?.c ?? 0;
    const f = badFalse[0]?.c ?? 0;
    const n = badNull[0]?.c ?? 0;

    console.log(`  ${tableName}: ${t} "true" strings, ${f} "false" strings, ${n} NULLs`);

    if (t === 0 && f === 0 && n === 0) {
      console.log(`    ✓ no fix needed`);
      return;
    }

    // Apply fixes
    if (t > 0) await prisma.$executeRawUnsafe(`UPDATE ${tableName} SET isActive = 1 WHERE isActive = 'true' OR isActive = 'True' OR isActive = 'TRUE'`);
    if (f > 0) await prisma.$executeRawUnsafe(`UPDATE ${tableName} SET isActive = 0 WHERE isActive = 'false' OR isActive = 'False' OR isActive = 'FALSE'`);
    if (n > 0) await prisma.$executeRawUnsafe(`UPDATE ${tableName} SET isActive = 1 WHERE isActive IS NULL`);

    console.log(`    ✓ fixed`);
  } catch (e) {
    console.log(`  ${tableName}: skipped (${e.message.split('\n')[0]})`);
  }
}

async function main() {
  console.log('\n==========================================');
  console.log('  GROX — isActive Field Repair');
  console.log('==========================================\n');

  // Fix every table that has an isActive Boolean column in your schema
  await fixTable('Product');
  await fixTable('Customer');
  await fixTable('Supplier');

  console.log('\n==========================================');
  console.log('  REPAIR COMPLETE');
  console.log('==========================================\n');

  // Verify
  console.log('Verification — sample products:');
  const sample = await prisma.product.findMany({
    take: 3,
    select: { name: true, isActive: true },
  });
  sample.forEach(p => console.log(`  ${p.name}: isActive=${p.isActive} (type: ${typeof p.isActive})`));
}

main()
  .catch(e => { console.error('\nFATAL:', e); process.exit(1); })
  .finally(() => prisma.$disconnect());