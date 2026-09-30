const { PrismaClient } = require("@prisma/client");
const AdmZip = require("adm-zip");
const fs = require("fs");
const path = require("path");

const prisma = new PrismaClient();

const FILE_TO_MODEL = {
  products: 'product', categories: 'category', suppliers: 'supplier',
  stockmovements: 'stockMovement', stocks: 'stock',
  productledgers: 'ledgerEntry', sales: 'sale',
  ledgers: 'ledgerEntry', returns: 'salesReturn', counters: 'counter',
};

const FIELD_MAPPINGS = {
  Counter: { _id: 'key' },
  StockMovement: { product: 'productId' },
  Product: { category: 'categoryId', wholesalePack: 'wholesalePackSize' },
  Stock: { product: 'productId' },
  LedgerEntry: {
    product: 'productId', supplier: 'supplierId',
    quantityAdded: 'quantityIn', balanceAfterStock: 'balanceAfter',
    quantitySold: 'quantityOut',
  },
  SalesReturn: { processedBy: 'processedById' },
  Sale: { cashier: 'cashierName' },  // ← ADD THIS LINE
};

const DROP_FIELDS = {
  Stock: ['referenceNumber', 'date', 'wholesalePrice'],
  Sale: ['date'],
  SalesReturn: ['date', 'updatedAt'],
  LedgerEntry: ['date', 'updatedAt', 'paymentMode'],  // NEW: drop paymentMode
};

const DEFAULT_VALUES = {
  Sale: {
    invoiceNumber: (rec) => rec.id,
    subtotal: (rec) => rec.total || 0,
    discount: () => 0,
    status: () => 'COMPLETED',
    customerName: () => '',
    cashierName: () => 'System',
    cashierId: () => 'system',
    customerId: () => null,
    note: () => '',
  },
  LedgerEntry: {
    sku: () => '',
    quantityOut: () => 0,
    quantityIn: () => 0,
    balanceAfter: () => 0,
    referenceType: (rec) => rec.type || 'stock-in',
    recordedBy: () => 'System',
    recordedByName: () => 'System',
  },
  Stock: {
    wholesalePrice: (rec) => rec.sellingPrice || 0,
  },
  SalesReturn: {
    processedByName: (rec) => rec.processedById || '',
  },
};

const SQLITE_TABLE = {
  product: 'Product', category: 'Category', supplier: 'Supplier',
  stockMovement: 'stockmovements', stock: 'Stock', ledgerEntry: 'LedgerEntry',
  sale: 'Sale', salesReturn: 'SalesReturn', counter: 'Counter',
};

function convertValue(v) {
  if (v === null || v === undefined) return undefined;
  if (typeof v !== 'object') return v;
  if (v.$oid) return v.$oid;
  if (v.$date !== undefined) {
    const dv = v.$date;
    if (dv === null || dv === undefined) return undefined;
    try {
      let d;
      if (typeof dv === 'number') d = new Date(dv);
      else if (typeof dv === 'string') {
        if (/^\d+$/.test(dv)) d = new Date(parseInt(dv, 10));
        else d = new Date(dv);
      } else if (typeof dv === 'object' && dv.$numberLong) d = new Date(parseInt(dv.$numberLong, 10));
      else if (typeof dv === 'object' && dv.$numberInt) d = new Date(parseInt(dv.$numberInt, 10));
      else return undefined;
      if (isNaN(d.getTime())) return undefined;
      return d;
    } catch { return undefined; }
  }
  if (v.$numberDecimal !== undefined) { const n = parseFloat(v.$numberDecimal); return isNaN(n) ? undefined : n; }
  if (v.$numberLong !== undefined) { const n = parseInt(v.$numberLong, 10); return isNaN(n) ? undefined : n; }
  if (v.$numberInt !== undefined) { const n = parseInt(v.$numberInt, 10); return isNaN(n) ? undefined : n; }
  if (v.$numberDouble !== undefined) { const n = parseFloat(v.$numberDouble); return isNaN(n) ? undefined : n; }
  if (Array.isArray(v)) return JSON.stringify(v.map(convertValue));
  return JSON.stringify(convertRecord(v, ''));
}

function convertRecord(record, tableName) {
  const out = {};
  const fieldMap = FIELD_MAPPINGS[tableName] || {};
  const dropFields = DROP_FIELDS[tableName] || [];
  const defaults = DEFAULT_VALUES[tableName] || {};

  for (const [k, v] of Object.entries(record)) {
    if (k === '__v') continue;
    if (dropFields.includes(k) && !fieldMap[k]) continue;
    let newKey;
    if (fieldMap[k]) newKey = fieldMap[k];
    else if (k === '_id') newKey = 'id';
    else newKey = k;
    const converted = convertValue(v);
    if (converted !== undefined) out[newKey] = converted;
  }

  for (const [field, defaultFn] of Object.entries(defaults)) {
    if (out[field] === undefined) {
      out[field] = defaultFn(out);
    }
  }

  return out;
}

function extractTableName(filename) {
  const base = filename.split('/').pop() || filename;
  const noExt = base.replace(/\.json$/i, '');
  const lastDot = noExt.lastIndexOf('.');
  return (lastDot > 0 ? noExt.substring(lastDot + 1) : noExt).toLowerCase();
}

async function main() {
  try {
    const zipPath = path.join(process.cwd(), 'new_db_data.zip');
    if (!fs.existsSync(zipPath)) { console.log('ERROR: new_db_data.zip not found'); return; }

    console.log('=== Data Import v5 (final) ===\n');

    const zip = new AdmZip(zipPath);
    const entries = zip.getEntries().filter(e => !e.isDirectory && e.entryName.toLowerCase().endsWith('.json'));

    let totalImported = 0;
    let totalSkipped = 0;

    for (const entry of entries) {
      const tableName = extractTableName(entry.entryName);
      const modelName = FILE_TO_MODEL[tableName];

      if (tableName === 'users') { console.log('[SKIP] users.json'); continue; }
      if (!modelName) { console.log('[SKIP] ' + entry.entryName); continue; }

      const prismaName = modelName.charAt(0).toUpperCase() + modelName.slice(1);
      const sqliteTable = SQLITE_TABLE[modelName] || prismaName;
      const model = prisma[modelName];

      console.log('=== ' + prismaName + ' ===');

      let records;
      try { records = JSON.parse(entry.getData().toString('utf8')); if (!Array.isArray(records)) continue; }
      catch { continue; }

      console.log('  Records: ' + records.length);

      try { await prisma.$executeRawUnsafe('DELETE FROM "' + sqliteTable + '"'); } catch { }

      let imported = 0;
      let skipped = 0;
      let firstError = '';

      for (let i = 0; i < records.length; i++) {
        try {
          const conv = convertRecord(records[i], prismaName);
          Object.keys(conv).forEach(k => { if (conv[k] === undefined) delete conv[k]; });
          if (Object.keys(conv).length === 0) { skipped++; continue; }
          await model.create({ data: conv });
          imported++;
        } catch (e) {
          if (!firstError) firstError = e.message;
          skipped++;
        }
        if (i % 5000 === 0 && i > 0) {
          console.log('  Progress: ' + i + '/' + records.length + ' (' + imported + ' imported)');
        }
      }

      console.log('  Result: ' + imported + ' imported, ' + skipped + ' skipped');
      if (firstError && imported === 0) console.log('  ERROR: ' + firstError);
      totalImported += imported;
      totalSkipped += skipped;
    }

    console.log('\n=== Import Complete ===');
    console.log('Total imported: ' + totalImported);
    console.log('Total skipped: ' + totalSkipped);

    console.log('\n=== Verification ===');
    const verifyModels = [
      { name: 'Product', m: 'product' }, { name: 'Category', m: 'category' },
      { name: 'Stock', m: 'stock' }, { name: 'Sale', m: 'sale' },
      { name: 'Supplier', m: 'supplier' }, { name: 'SalesReturn', m: 'salesReturn' },
      { name: 'StockMovement', m: 'stockMovement' }, { name: 'LedgerEntry', m: 'ledgerEntry' },
    ];
    for (const { name, m } of verifyModels) {
      try { const c = await prisma[m].count(); console.log('  [OK] ' + name + ': ' + c); }
      catch (e) { console.log('  [FAIL] ' + name + ': ' + e.message.slice(0, 80)); }
    }

    console.log('\n=== DONE ===');
    console.log('Restart: Ctrl+C then npm run dev');
  } catch (err) {
    console.error('FATAL:', err.message);
  } finally {
    await prisma.$disconnect();
  }
}

main();