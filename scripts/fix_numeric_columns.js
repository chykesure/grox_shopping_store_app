/**
 * fix_numeric_columns.js — Repairs string values in Float/Int/Boolean columns
 * Run: node scripts/fix_numeric_columns.js
 */

const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

const floatFields = {
  Product:     ['costPrice', 'markup', 'sellingPrice', 'wholesalePrice'],
  Stock:       ['costPrice', 'sellingPrice', 'wholesalePrice'],
  Sale:        ['subtotal', 'discount', 'total'],
  LedgerEntry: ['costPrice', 'sellingPrice'],
  Supplier:    ['openingBalance', 'currentBalance'],
  Customer:    ['openingBalance', 'currentBalance', 'creditLimit'],
  Purchase:    ['total'],
  Account:     ['openingBalance', 'currentBalance'],
  JournalEntry:['totalDebit', 'totalCredit'],
  Employee:    ['basicSalary', 'allowances', 'deductions'],
  PayrollRecord:['basicSalary', 'allowances', 'deductions', 'netPay'],
  Asset:       ['purchaseCost', 'currentValue', 'salvageValue'],
  AuditSignoff:['totalValue'],
};

const intFields = {
  Product:     ['wholesalePackSize', 'minQty', 'maxQty'],
  Stock:       ['quantity', 'stockBalance'],
  LedgerEntry: ['quantityIn', 'quantityOut', 'balanceAfter'],
  Customer:    ['loyaltyPoints'],
};

const boolFields = {
  Product:  ['isActive'],
  Customer: ['isActive'],
  Supplier: ['isActive'],
  Account:  ['isActive', 'isSystem'],
};

async function fixFloatColumn(table, column) {
  try {
    const bad = await prisma.$queryRawUnsafe(
      `SELECT COUNT(*) as c FROM ${table} WHERE ${column} IS NOT NULL AND typeof(${column}) NOT IN ('real', 'integer')`
    );
    const nullCount = await prisma.$queryRawUnsafe(
      `SELECT COUNT(*) as c FROM ${table} WHERE ${column} IS NULL`
    );
    const badCount = bad[0]?.c ?? 0;
    const nullCnt = nullCount[0]?.c ?? 0;
    if (badCount > 0) {
      await prisma.$executeRawUnsafe(
        `UPDATE ${table} SET ${column} = CAST(${column} AS REAL) WHERE typeof(${column}) NOT IN ('real', 'integer') AND ${column} IS NOT NULL`
      );
    }
    if (nullCnt > 0) {
      await prisma.$executeRawUnsafe(`UPDATE ${table} SET ${column} = 0 WHERE ${column} IS NULL`);
    }
    if (badCount > 0 || nullCnt > 0) {
      console.log(`  ${table}.${column}: fixed ${badCount} bad + ${nullCnt} null`);
    }
  } catch (e) {
    if (!e.message.includes('no such table') && !e.message.includes('does not exist')) {
      console.log(`  ${table}.${column}: skipped (${e.message.split('\n')[0]})`);
    }
  }
}

async function fixIntColumn(table, column) {
  try {
    const bad = await prisma.$queryRawUnsafe(
      `SELECT COUNT(*) as c FROM ${table} WHERE ${column} IS NOT NULL AND typeof(${column}) != 'integer'`
    );
    const nullCount = await prisma.$queryRawUnsafe(
      `SELECT COUNT(*) as c FROM ${table} WHERE ${column} IS NULL`
    );
    const badCount = bad[0]?.c ?? 0;
    const nullCnt = nullCount[0]?.c ?? 0;
    if (badCount > 0) {
      await prisma.$executeRawUnsafe(
        `UPDATE ${table} SET ${column} = CAST(CAST(${column} AS REAL) AS INTEGER) WHERE typeof(${column}) != 'integer' AND ${column} IS NOT NULL`
      );
    }
    if (nullCnt > 0) {
      await prisma.$executeRawUnsafe(`UPDATE ${table} SET ${column} = 0 WHERE ${column} IS NULL`);
    }
    if (badCount > 0 || nullCnt > 0) {
      console.log(`  ${table}.${column}: fixed ${badCount} bad + ${nullCnt} null`);
    }
  } catch (e) {
    if (!e.message.includes('no such table') && !e.message.includes('does not exist')) {
      console.log(`  ${table}.${column}: skipped (${e.message.split('\n')[0]})`);
    }
  }
}

async function fixBoolColumn(table, column) {
  try {
    const bad = await prisma.$queryRawUnsafe(
      `SELECT COUNT(*) as c FROM ${table} WHERE ${column} IS NOT NULL AND typeof(${column}) NOT IN ('integer')`
    );
    const nullCount = await prisma.$queryRawUnsafe(
      `SELECT COUNT(*) as c FROM ${table} WHERE ${column} IS NULL`
    );
    const badCount = bad[0]?.c ?? 0;
    const nullCnt = nullCount[0]?.c ?? 0;
    if (badCount > 0) {
      await prisma.$executeRawUnsafe(
        `UPDATE ${table} SET ${column} = CASE 
           WHEN lower(${column}) = 'true' THEN 1
           WHEN lower(${column}) = 'false' THEN 0
           WHEN ${column} = 1 OR ${column} = 0 THEN ${column}
           ELSE 1
         END 
         WHERE typeof(${column}) != 'integer' OR ${column} IS NULL`
      );
    }
    if (nullCnt > 0) {
      await prisma.$executeRawUnsafe(`UPDATE ${table} SET ${column} = 1 WHERE ${column} IS NULL`);
    }
    if (badCount > 0 || nullCnt > 0) {
      console.log(`  ${table}.${column}: fixed ${badCount} bad + ${nullCnt} null`);
    }
  } catch (e) {
    if (!e.message.includes('no such table') && !e.message.includes('does not exist')) {
      console.log(`  ${table}.${column}: skipped (${e.message.split('\n')[0]})`);
    }
  }
}

async function main() {
  console.log('\n==========================================');
  console.log('  GROX — Numeric Column Repair');
  console.log('==========================================\n');

  console.log('Fixing Float columns...');
  for (const [table, fields] of Object.entries(floatFields)) {
    for (const field of fields) await fixFloatColumn(table, field);
  }

  console.log('\nFixing Int columns...');
  for (const [table, fields] of Object.entries(intFields)) {
    for (const field of fields) await fixIntColumn(table, field);
  }

  console.log('\nFixing Boolean columns...');
  for (const [table, fields] of Object.entries(boolFields)) {
    for (const field of fields) await fixBoolColumn(table, field);
  }

  console.log('\n==========================================');
  console.log('  REPAIR COMPLETE');
  console.log('==========================================\n');

  try {
    const sample = await prisma.product.findMany({
      take: 3,
      orderBy: { name: 'asc' },
      select: { name: true, costPrice: true, sellingPrice: true, isActive: true, minQty: true },
    });
    console.log('Verification — sample products:');
    sample.forEach(p => console.log(`  ${p.name}: cost=${p.costPrice} sell=${p.sellingPrice} minQty=${p.minQty} isActive=${p.isActive}`));
    console.log('\nProduct table reads cleanly');
  } catch (e) {
    console.log('\nStill failing:', e.message.split('\n')[0]);
    console.log('Try restarting the dev server: Ctrl+C, then `npm run dev`');
  }
}

main()
  .catch(e => { console.error('\nFATAL:', e); process.exit(1); })
  .finally(() => prisma.$disconnect());