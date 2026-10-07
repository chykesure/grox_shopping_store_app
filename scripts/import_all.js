/**
 * import_all.js — Final, comprehensive MongoDB -> SQLite importer
 *
 * Handles your actual ZIP structure:
 *   data/_extracted/new_db_data/grox_inventory_db.<collection>.json
 *
 * Run from project root:
 *   node scripts/import_all.js
 */

const path = require('path');
const fs = require('fs');
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

// ---- Config ----
const PROJECT_ROOT = path.join(__dirname, '..');
const DATA_DIR = path.join(PROJECT_ROOT, 'data');
const ZIP_FILE = path.join(PROJECT_ROOT, 'new_db_data.zip');
const EXTRACT_DIR = path.join(DATA_DIR, '_extracted');
const USE_ZIP = fs.existsSync(ZIP_FILE);
// ----------------

// ===== Helpers =====

function isMongoId(s) {
  return typeof s === 'string' && /^[0-9a-fA-F]{24}$/.test(s);
}

function normalizeMongo(obj) {
  if (obj === null || obj === undefined) return obj;
  if (typeof obj === 'string') return obj;
  if (typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) return obj.map(normalizeMongo);
  if (obj.$oid) return obj.$oid;
  if (obj.$date) {
    const v = obj.$date.$numberLong || obj.$date;
    return new Date(typeof v === 'string' ? parseInt(v, 10) : v);
  }
  if (obj.$numberLong) return parseInt(obj.$numberLong, 10);
  if (obj.$numberDouble) return parseFloat(obj.$numberDouble);
  const out = {};
  for (const [k, v] of Object.entries(obj)) out[k] = normalizeMongo(v);
  return out;
}

function parseItems(items) {
  if (!items) return [];
  if (typeof items === 'string') {
    try { return parseItems(JSON.parse(items)); } catch { return []; }
  }
  if (!Array.isArray(items)) return [];
  return items
    .map(it => {
      if (it === null || it === undefined) return null;
      if (typeof it === 'string') {
        try { return JSON.parse(it); } catch { return null; }
      }
      return it;
    })
    .filter(Boolean);
}

function findProduct(localId, mongoId, productName, byCuid, byMongo, byName) {
  if (localId && byCuid[localId]) return byCuid[localId];
  if (mongoId && byMongo[mongoId]) return byMongo[mongoId];
  if (productName && byName[String(productName).toLowerCase()]) return byName[String(productName).toLowerCase()];
  return null;
}

function num(v, def = 0) {
  const n = Number(v);
  return Number.isFinite(n) ? n : def;
}

// Recursively walk a directory looking for files matching a glob pattern
function findFileMatching(dir, pattern) {
  const regexStr = pattern
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*/g, '.*')
    .replace(/\?/g, '.');
  const regex = new RegExp('^' + regexStr + '$', 'i');
  const walk = (d) => {
    let entries;
    try { entries = fs.readdirSync(d, { withFileTypes: true }); }
    catch { return null; }
    for (const entry of entries) {
      const full = path.join(d, entry.name);
      if (entry.isDirectory()) {
        const sub = walk(full);
        if (sub) return sub;
      } else if (regex.test(entry.name)) {
        return full;
      }
    }
    return null;
  };
  return walk(dir);
}

function readJson(pattern) {
  const searchDirs = [EXTRACT_DIR, DATA_DIR].filter(fs.existsSync);
  for (const dir of searchDirs) {
    const file = findFileMatching(dir, pattern);
    if (file) {
      try {
        const raw = fs.readFileSync(file, 'utf8');
        const parsed = JSON.parse(raw);
        const arr = Array.isArray(parsed) ? parsed : (parsed.items || parsed.data || parsed.records || []);
        console.log(`  ${pattern} -> ${arr.length} entries (${path.relative(EXTRACT_DIR, file) || file})`);
        return arr;
      } catch (e) {
        console.warn(`  ! parse error in ${file}: ${e.message}`);
      }
    }
  }
  console.log(`  ${pattern} -> not found, skipping`);
  return [];
}

async function safeDelete(modelName) {
  try {
    if (prisma[modelName] && typeof prisma[modelName].deleteMany === 'function') {
      await prisma[modelName].deleteMany();
      console.log(`  cleared ${modelName}`);
    } else {
      console.log(`  skipped ${modelName} (not in schema)`);
    }
  } catch (e) {
    console.log(`  skipped ${modelName} (${e.message.split('\n')[0]})`);
  }
}

// ===== Main =====

async function main() {
  console.log('\n==========================================');
  console.log('  GROX — All-in-One Data Importer');
  console.log('==========================================\n');

  if (USE_ZIP) {
    console.log(`found ZIP at ${ZIP_FILE}`);
    fs.mkdirSync(EXTRACT_DIR, { recursive: true });
    const AdmZip = require('adm-zip');
    const zip = new AdmZip(ZIP_FILE);
    zip.extractAllTo(EXTRACT_DIR, true);
    console.log(`extracted ZIP -> ${EXTRACT_DIR}\n`);
  } else {
    fs.mkdirSync(EXTRACT_DIR, { recursive: true });
    console.log(`no ZIP found, reading JSON directly from ${DATA_DIR}\n`);
  }

  // List all JSON files available
  console.log('JSON files found:');
  function listFiles(dir) {
    if (!fs.existsSync(dir)) return;
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) listFiles(full);
      else if (e.name.toLowerCase().endsWith('.json')) console.log(`  ${path.relative(EXTRACT_DIR, full) || full}`);
    }
  }
  listFiles(EXTRACT_DIR);
  console.log('');

  // Load source data — glob patterns match ANY prefix, ANY nesting
  console.log('loading source JSON...');
  const categoriesData       = readJson('*.categories.json');
  const suppliersData       = readJson('*.suppliers.json');
  const customersData       = readJson('*.customers.json');
  const productsData        = readJson('*.products.json');
  const salesData           = readJson('*.sales.json');
  const ledgersData         = readJson('*.ledgers.json');
  const productLedgersData  = readJson('*.productledgers.json');
  const stockMovementsData  = readJson('*.stockmovements.json');
  const returnsData         = readJson('*.returns.json');
  const stocksData          = readJson('*.stocks.json');
  const purchasesData       = readJson('*.purchases.json');
  console.log('');

  // Combine all ledger-related collections
  const allLedgerSources = [
    ...ledgersData,
    ...productLedgersData,
    ...stockMovementsData,
    ...returnsData,
  ];
  console.log(`combined ledger sources: ${allLedgerSources.length} entries (ledgers + productledgers + stockmovements + returns)`);

  console.log('\nclearing all tables...');
  await safeDelete('ledgerEntry');
  await safeDelete('stock');
  await safeDelete('saleItem');
  await safeDelete('sale');
  await safeDelete('purchaseItem');
  await safeDelete('purchase');
  await safeDelete('product');
  await safeDelete('category');
  await safeDelete('supplier');
  await safeDelete('customer');
  console.log('  all tables cleared');

  console.log('\nimporting categories...');
  const categoryByMongo = {};
  const categoryByName = {};
  for (const c of categoriesData) {
    const r = normalizeMongo(c);
    try {
      const created = await prisma.category.create({
        data: {
          name: r.name || 'Uncategorized',
          description: r.description || '',
          createdAt: r.createdAt ? new Date(r.createdAt) : new Date(),
          updatedAt: r.updatedAt ? new Date(r.updatedAt) : new Date(),
        },
      });
      if (r._id) categoryByMongo[r._id] = created;
      categoryByName[created.name.toLowerCase()] = created;
    } catch (e) {
      console.warn(`  ! category skipped (${r.name}): ${e.message.split('\n')[0]}`);
    }
  }
  console.log(`  ${Object.keys(categoryByName).length} categories imported`);

  console.log('\nimporting suppliers...');
  let supCount = 0;
  for (const s of suppliersData) {
    const r = normalizeMongo(s);
    try {
      await prisma.supplier.create({
        data: {
          name: r.name || r.companyName || 'Unknown Supplier',
          email: r.email || null,
          phone: r.phone || r.contact || '',
          address: r.address || '',
          createdAt: r.createdAt ? new Date(r.createdAt) : new Date(),
        },
      });
      supCount++;
    } catch (e) { console.warn(`  ! supplier skipped: ${e.message.split('\n')[0]}`); }
  }
  console.log(`  ${supCount} suppliers imported`);

  console.log('\nimporting customers...');
  let custCount = 0;
  for (const c of customersData) {
    const r = normalizeMongo(c);
    try {
      await prisma.customer.create({
        data: {
          name: r.name || 'Walk-in Customer',
          phone: r.phone || '',
          email: r.email || null,
          address: r.address || '',
          createdAt: r.createdAt ? new Date(r.createdAt) : new Date(),
        },
      });
      custCount++;
    } catch (e) { console.warn(`  ! customer skipped: ${e.message.split('\n')[0]}`); }
  }
  console.log(`  ${custCount} customers imported`);

  console.log('\nimporting products...');
  const productByMongo = {};
  const productByCuid = {};
  const productByName = {};
  let prodCount = 0;
  for (const p of productsData) {
    const r = normalizeMongo(p);

    let categoryId = null;
    if (r.categoryId && categoryByMongo[r.categoryId]) {
      categoryId = categoryByMongo[r.categoryId].id;
    } else if (r.category && typeof r.category === 'object' && r.category.name) {
      const cat = categoryByName[r.category.name.toLowerCase()];
      if (cat) categoryId = cat.id;
    } else if (r.category && typeof r.category === 'string') {
      const cat = categoryByName[r.category.toLowerCase()];
      if (cat) categoryId = cat.id;
    } else if (r.categoryName) {
      const cat = categoryByName[r.categoryName.toLowerCase()];
      if (cat) categoryId = cat.id;
    }

    try {
      const created = await prisma.product.create({
        data: {
          name: r.name || 'Unnamed Product',
          sku: r.sku || r.barcode || r.code || null,
          barcode: r.barcode || r.sku || r.code || null,
          categoryId,
          costPrice: num(r.costPrice ?? r.cost ?? r.cost_price ?? 0),
          sellingPrice: num(r.sellingPrice ?? r.price ?? r.salePrice ?? 0),
          unit: r.unit || 'piece',
          description: r.description || '',
          reorderLevel: num(r.reorderLevel ?? r.minStock ?? r.min_stock ?? 10),
          createdAt: r.createdAt ? new Date(r.createdAt) : new Date(),
          updatedAt: r.updatedAt ? new Date(r.updatedAt) : new Date(),
        },
      });
      if (r._id) productByMongo[r._id] = created;
      productByCuid[created.id] = created;
      productByName[created.name.toLowerCase()] = created;
      prodCount++;
    } catch (e) {
      console.warn(`  ! product skipped (${r.name}): ${e.message.split('\n')[0]}`);
    }
  }
  console.log(`  ${prodCount} products imported`);

  console.log('\nimporting sales...');
  let salesCount = 0, salesSkipped = 0;
  for (const s of salesData) {
    try {
      const r = normalizeMongo(s);
      const items = parseItems(r.items || r.cart || r.lineItems || []);

      const mappedItems = items.map(it => {
        const mongoId = typeof it.productId === 'string' && isMongoId(it.productId) ? it.productId : null;
        const prod = findProduct(
          it.productId, mongoId,
          it.productName || it.name,
          productByCuid, productByMongo, productByName
        );
        const qty = num(it.quantity, 1);
        const price = num(it.price ?? it.sellingPrice ?? (prod ? prod.sellingPrice : 0));
        return {
          productId: prod ? prod.id : null,
          productName: prod ? prod.name : (it.productName || it.name || 'Unknown'),
          quantity: qty,
          price,
          costPrice: prod ? prod.costPrice : num(it.costPrice, 0),
          subtotal: num(it.subtotal, qty * price),
        };
      });

      const subtotal = num(r.subtotal, mappedItems.reduce((s, i) => s + i.subtotal, 0));
      const tax = num(r.tax ?? r.taxAmount, 0);
      const discount = num(r.discount ?? r.discountAmount, 0);
      const total = num(r.total ?? r.amount ?? (subtotal + tax - discount));

      let status = (r.status || 'COMPLETED').toString().toUpperCase();
      if (status === 'PAID') status = 'COMPLETED';

      await prisma.sale.create({
        data: {
          invoiceNumber: r.invoiceNumber || r.invoice || `INV-${String(salesCount + 1).padStart(5, '0')}`,
          items: mappedItems,
          subtotal,
          tax,
          discount,
          total,
          amount: total,
          paymentMethod: (r.paymentMethod || r.payment || 'CASH').toString().toUpperCase(),
          status,
          customerName: r.customerName || r.customer || 'Walk-in',
          createdAt: r.createdAt || r.date ? new Date(r.createdAt || r.date) : new Date(),
          updatedAt: r.updatedAt ? new Date(r.updatedAt) : new Date(),
        },
      });
      salesCount++;
      if (salesCount % 5000 === 0) console.log(`  ...${salesCount} sales imported so far`);
    } catch (e) {
      salesSkipped++;
      if (salesSkipped <= 5) console.warn(`  ! sale skipped: ${e.message.split('\n')[0]}`);
    }
  }
  console.log(`  ${salesCount} sales imported (${salesSkipped} skipped)`);

  console.log('\nimporting ledger entries...');
  let ledCount = 0, ledSkipped = 0;
  for (const e of allLedgerSources) {
    try {
      const r = normalizeMongo(e);

      let prod = null;
      if (r.productId && productByCuid[r.productId]) prod = productByCuid[r.productId];
      else if (r.productId && isMongoId(r.productId) && productByMongo[r.productId]) prod = productByMongo[r.productId];
      if (!prod && (r.productName || r.name)) {
        prod = productByName[(r.productName || r.name).toLowerCase()];
      }
      if (!prod && r.product) {
        const p = normalizeMongo(r.product);
        if (p.id && productByCuid[p.id]) prod = productByCuid[p.id];
        else if (p._id && productByMongo[p._id]) prod = productByMongo[p._id];
        else if (p.name) prod = productByName[p.name.toLowerCase()];
      }
      if (!prod) { ledSkipped++; continue; }

      let type = (r.type || r.movementType || r.movement_type || 'STOCK_IN').toString().toUpperCase();
      if (['SALE', 'OUT', 'SOLD', 'SELL', 'SALES'].includes(type)) type = 'SALE';
      else if (['RETURN', 'REFUND', 'IN', 'RETURNS'].includes(type)) type = 'RETURN';
      else if (['STOCK_IN', 'PURCHASE', 'RECEIVE', 'RECEIPT', 'REORDER'].includes(type)) type = 'STOCK_IN';
      else if (['ADJUSTMENT', 'ADJUST'].includes(type)) type = 'ADJUSTMENT';
      else if (['DAMAGED', 'DAMAGE', 'SPOILAGE', 'WASTAGE', 'LOSS'].includes(type)) type = 'DAMAGED';
      else if (['OPENING', 'OPENING_BALANCE', 'INITIAL', 'INITIAL_STOCK', 'BEGINNING'].includes(type)) type = 'OPENING_BALANCE';

      const qty = Math.abs(num(r.quantity ?? r.qty, 0));
      const isInbound  = ['STOCK_IN', 'RETURN', 'OPENING_BALANCE'].includes(type);
      const isOutbound = ['SALE', 'DAMAGED'].includes(type);
      const qtyIn  = isInbound  ? qty : 0;
      const qtyOut = isOutbound ? qty : 0;

      await prisma.ledgerEntry.create({
        data: {
          productId: prod.id,
          productName: prod.name,
          type,
          quantityIn:  qtyIn,
          quantityOut: qtyOut,
          balanceAfter: 0,
          costPrice: num(r.unitCost ?? r.cost ?? r.costPrice ?? prod.costPrice, 0),
          sellingPrice: num(r.sellingPrice ?? r.price ?? prod.sellingPrice, 0),
          reference: r.reference || r.referenceNumber || r.ref || null,
          notes: r.notes || r.note || r.reason || '',
          createdAt: r.createdAt || r.date ? new Date(r.createdAt || r.date) : new Date(),
        },
      });
      ledCount++;
      if (ledCount % 5000 === 0) console.log(`  ...${ledCount} ledger entries imported so far`);
    } catch (e) {
      ledSkipped++;
      if (ledSkipped <= 5) console.warn(`  ! ledger skipped: ${e.message.split('\n')[0]}`);
    }
  }
  console.log(`  ${ledCount} ledger entries imported (${ledSkipped} skipped)`);

  console.log('\nimporting purchases...');
  let purCount = 0;
  for (const p of purchasesData) {
    try {
      const r = normalizeMongo(p);
      const items = parseItems(r.items || []);
      const mappedItems = items.map(it => {
        const mongoId = typeof it.productId === 'string' && isMongoId(it.productId) ? it.productId : null;
        const prod = findProduct(
          it.productId, mongoId,
          it.productName || it.name,
          productByCuid, productByMongo, productByName
        );
        return {
          ...it,
          productId: prod ? prod.id : null,
          productName: prod ? prod.name : (it.productName || it.name || 'Unknown'),
          quantity: num(it.quantity, 0),
          unitCost: num(it.unitCost ?? it.cost ?? (prod ? prod.costPrice : 0)),
          subtotal: num(it.subtotal, num(it.quantity, 0) * num(it.unitCost ?? it.cost ?? (prod ? prod.costPrice : 0))),
        };
      });
      const total = num(r.total ?? r.amount ?? mappedItems.reduce((s, i) => s + i.subtotal, 0));
      await prisma.purchase.create({
        data: {
          referenceNumber: r.referenceNumber || r.reference || `PO-${String(purCount + 1).padStart(5, '0')}`,
          items: mappedItems,
          total,
          status: (r.status || 'COMPLETED').toString().toUpperCase(),
          supplierName: r.supplierName || r.supplier || 'Unknown',
          createdAt: r.createdAt || r.date ? new Date(r.createdAt || r.date) : new Date(),
          updatedAt: r.updatedAt ? new Date(r.updatedAt) : new Date(),
        },
      });
      purCount++;
    } catch (e) {
      console.warn(`  ! purchase skipped: ${e.message.split('\n')[0]}`);
    }
  }
  console.log(`  ${purCount} purchases imported`);

  console.log('\ncreating opening balances...');
  const stockIns = await prisma.ledgerEntry.findMany({
    where: { type: 'STOCK_IN' },
    select: { productId: true },
    distinct: ['productId'],
  });
  const productsWithStockIn = new Set(stockIns.map(e => e.productId));

  const openBal = await prisma.ledgerEntry.findMany({
    where: { type: 'OPENING_BALANCE' },
    select: { productId: true },
    distinct: ['productId'],
  });
  openBal.forEach(e => productsWithStockIn.add(e.productId));

  const allSales = await prisma.sale.findMany({ select: { items: true } });
  const soldProductIds = new Set();
  for (const s of allSales) {
    const items = parseItems(s.items);
    for (const it of items) if (it.productId) soldProductIds.add(it.productId);
  }

  const saleLedgerEntries = await prisma.ledgerEntry.findMany({
    where: { type: 'SALE' },
    select: { productId: true },
    distinct: ['productId'],
  });
  saleLedgerEntries.forEach(e => soldProductIds.add(e.productId));

  let openCount = 0;
  for (const pid of soldProductIds) {
    if (productsWithStockIn.has(pid)) continue;
    const prod = productByCuid[pid];
    if (!prod) continue;
    const soldQty = await prisma.ledgerEntry.aggregate({
      where: { productId: pid, type: 'SALE' },
      _sum: { quantityOut: true },
    });
    const openingQty = Math.max(soldQty._sum.quantityOut || 0, 10);
    await prisma.ledgerEntry.create({
      data: {
        productId: pid,
        productName: prod.name,
        type: 'OPENING_BALANCE',
        quantityIn: openingQty,
        quantityOut: 0,
        balanceAfter: openingQty,
        costPrice: prod.costPrice,
        sellingPrice: prod.sellingPrice,
        reference: 'OPENING',
        notes: 'Auto-created opening balance (import_all.js)',
        createdAt: new Date(0),
      },
    });
    openCount++;
  }
  console.log(`  ${openCount} opening balances created`);

  if (stocksData.length > 0) {
    console.log('\napplying stocks.json snapshot as opening balances...');
    let snapCount = 0;
    for (const s of stocksData) {
      const r = normalizeMongo(s);
      let prod = null;
      if (r.productId && productByCuid[r.productId]) prod = productByCuid[r.productId];
      else if (r.productId && isMongoId(r.productId) && productByMongo[r.productId]) prod = productByMongo[r.productId];
      if (!prod && r.productName) prod = productByName[r.productName.toLowerCase()];
      if (!prod && r.product) {
        const p = normalizeMongo(r.product);
        if (p.id && productByCuid[p.id]) prod = productByCuid[p.id];
        else if (p._id && productByMongo[p._id]) prod = productByMongo[p._id];
        else if (p.name) prod = productByName[p.name.toLowerCase()];
      }
      if (!prod) continue;

      const existing = await prisma.ledgerEntry.findFirst({
        where: { productId: prod.id },
        select: { id: true },
      });
      if (existing) continue;

      const qty = num(r.quantity ?? r.balance ?? r.stockLevel ?? r.currentStock, 0);
      if (qty === 0) continue;

      await prisma.ledgerEntry.create({
        data: {
          productId: prod.id,
          productName: prod.name,
          type: 'OPENING_BALANCE',
          quantityIn: qty,
          quantityOut: 0,
          balanceAfter: qty,
          costPrice: prod.costPrice,
          sellingPrice: prod.sellingPrice,
          reference: 'OPENING-SNAPSHOT',
          notes: 'Auto-created from stocks.json snapshot',
          createdAt: new Date(0),
        },
      });
      snapCount++;
    }
    console.log(`  ${snapCount} snapshot opening balances created`);
  }

  console.log('\nrebuilding Stock table...');
  await safeDelete('stock');

  const grouped = await prisma.ledgerEntry.groupBy({
    by: ['productId'],
    _sum: { quantityIn: true, quantityOut: true },
  });

  let stkCount = 0;
  for (const g of grouped) {
    const prod = productByCuid[g.productId];
    if (!prod) continue;
    const balance = num(g._sum.quantityIn, 0) - num(g._sum.quantityOut, 0);
    if (balance === 0) continue;
    await prisma.stock.create({
      data: {
        productId: g.productId,
        quantity: balance,
        updatedAt: new Date(),
      },
    });
    stkCount++;
  }
  console.log(`  ${stkCount} stock records rebuilt`);

  console.log('\nbackfilling balanceAfter on ledger entries...');
  const distinctProducts = await prisma.ledgerEntry.findMany({
    distinct: ['productId'],
    select: { productId: true },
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
      running += num(e.quantityIn, 0) - num(e.quantityOut, 0);
      await prisma.ledgerEntry.update({
        where: { id: e.id },
        data: { balanceAfter: running },
      });
      balCount++;
    }
    if (balCount % 5000 === 0 && balCount > 0) console.log(`  ...${balCount} entries updated`);
  }
  console.log(`  ${balCount} ledger entries backfilled with balanceAfter`);

  console.log('\n==========================================');
  console.log('  IMPORT COMPLETE');
  console.log('==========================================');
  const counts = {
    categories: await prisma.category.count(),
    suppliers: await prisma.supplier.count(),
    customers: await prisma.customer.count(),
    products:  await prisma.product.count(),
    sales:     await prisma.sale.count(),
    ledger:    await prisma.ledgerEntry.count(),
    purchases: await prisma.purchase.count(),
    stock:     await prisma.stock.count(),
  };
  console.log(counts);
}

main()
  .catch(e => {
    console.error('\nFATAL:', e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());