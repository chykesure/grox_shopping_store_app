/**
 * import_all.js — FINAL schema-matched MongoDB -> SQLite importer
 *
 * Tailored to your actual Prisma schema:
 *  - Product.sku is required (auto-generates fallback)
 *  - Product.minQty (not reorderLevel), no 'unit' field
 *  - Sale.paymentMode (not paymentMethod), no tax/amount, items as JSON string
 *  - LedgerEntry requires sku + referenceType, uses 'note' (singular)
 *  - Stock requires productName + sku
 *  - Purchase requires supplierId, uses 'reference' (not referenceNumber)
 *  - Customer.phone is required + unique
 *
 * Run from project root:
 *   node scripts/import_all.js
 */

const path = require('path');
const fs = require('fs');
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

const PROJECT_ROOT = path.join(__dirname, '..');
const DATA_DIR = path.join(PROJECT_ROOT, 'data');
const ZIP_FILE = path.join(PROJECT_ROOT, 'new_db_data.zip');
const EXTRACT_DIR = path.join(DATA_DIR, '_extracted');
const USE_ZIP = fs.existsSync(ZIP_FILE);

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

function genSku(name, index) {
  const base = (name || `Product-${index}`).toUpperCase().replace(/[^A-Z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 25);
  return `${base || 'SKU'}-${String(index).padStart(4, '0')}`;
}

function findFileMatching(dir, pattern) {
  const regexStr = pattern
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*/g, '.*')
    .replace(/\?/g, '.');
  const regex = new RegExp('^' + regexStr + '$', 'i');
  const walk = (d) => {
    let entries;
    try { entries = fs.readdirSync(d, { withFileTypes: true }); } catch { return null; }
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

async function main() {
  console.log('\n==========================================');
  console.log('  GROX — All-in-One Data Importer (FINAL)');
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

  console.log('loading source JSON...');
  const categoriesData       = readJson('*.categories.json');
  const suppliersData        = readJson('*.suppliers.json');
  const customersData        = readJson('*.customers.json');
  const productsData         = readJson('*.products.json');
  const salesData            = readJson('*.sales.json');
  const ledgersData          = readJson('*.ledgers.json');
  const productLedgersData   = readJson('*.productledgers.json');
  const stockMovementsData   = readJson('*.stockmovements.json');
  const returnsData          = readJson('*.returns.json');
  const stocksData           = readJson('*.stocks.json');
  const purchasesData        = readJson('*.purchases.json');
  console.log('');

  const allLedgerSources = [
    ...ledgersData,
    ...productLedgersData,
    ...stockMovementsData,
    ...returnsData,
  ];
  console.log(`combined ledger sources: ${allLedgerSources.length} entries\n`);

  console.log('clearing all tables...');
  await safeDelete('ledgerEntry');
  await safeDelete('stock');
  await safeDelete('sale');
  await safeDelete('purchase');
  await safeDelete('product');
  await safeDelete('category');
  await safeDelete('supplier');
  await safeDelete('customer');
  await safeDelete('salesReturn');
  await safeDelete('stockMovement');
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
  const supplierByMongo = {};
  let supCount = 0;
  for (const s of suppliersData) {
    const r = normalizeMongo(s);
    try {
      const created = await prisma.supplier.create({
        data: {
          name: r.name || r.companyName || 'Unknown Supplier',
          email: r.email || null,
          phone: r.phone || r.contact || null,
          address: r.address || null,
          openingBalance: num(r.openingBalance, 0),
          currentBalance: num(r.currentBalance, 0),
        },
      });
      if (r._id) supplierByMongo[r._id] = created;
      supCount++;
    } catch (e) { console.warn(`  ! supplier skipped (${r.name}): ${e.message.split('\n')[0]}`); }
  }
  let defaultSupplierId = null;
  if (Object.keys(supplierByMongo).length > 0) {
    defaultSupplierId = Object.values(supplierByMongo)[0].id;
  } else {
    const fallback = await prisma.supplier.create({ data: { name: 'Unknown Supplier', phone: '000-000' } });
    defaultSupplierId = fallback.id;
  }
  console.log(`  ${supCount} suppliers imported`);

  console.log('\nimporting customers...');
  let custCount = 0;
  for (let i = 0; i < customersData.length; i++) {
    const r = normalizeMongo(customersData[i]);
    try {
      const phone = r.phone || `no-phone-${String(i + 1).padStart(5, '0')}`;
      await prisma.customer.create({
        data: {
          name: r.name || 'Walk-in Customer',
          phone,
          email: r.email || null,
          address: r.address || null,
          openingBalance: num(r.openingBalance, 0),
          currentBalance: num(r.currentBalance, 0),
          tier: r.tier || 'Bronze',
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
  for (let i = 0; i < productsData.length; i++) {
    const r = normalizeMongo(productsData[i]);
    let categoryId = null;
    if (r.categoryId && categoryByMongo[r.categoryId]) categoryId = categoryByMongo[r.categoryId].id;
    else if (r.category && typeof r.category === 'object' && r.category.name) {
      const cat = categoryByName[r.category.name.toLowerCase()];
      if (cat) categoryId = cat.id;
    } else if (r.category && typeof r.category === 'string') {
      const cat = categoryByName[r.category.toLowerCase()];
      if (cat) categoryId = cat.id;
    } else if (r.categoryName) {
      const cat = categoryByName[r.categoryName.toLowerCase()];
      if (cat) categoryId = cat.id;
    }

    let sku = r.sku || r.barcode || r.code;
    if (!sku) sku = genSku(r.name, i + 1);

    try {
      const created = await prisma.product.create({
        data: {
          name: r.name || 'Unnamed Product',
          sku,
          barcode: r.barcode || r.sku || r.code || null,
          categoryId,
          costPrice: num(r.costPrice ?? r.cost ?? r.cost_price ?? 0),
          markup: num(r.markup ?? r.mark_up ?? 0),
          sellingPrice: num(r.sellingPrice ?? r.price ?? r.salePrice ?? 0),
          wholesalePrice: num(r.wholesalePrice ?? r.wholesale ?? 0),
          minQty: num(r.minQty ?? r.reorderLevel ?? r.minStock ?? r.min_stock ?? 0),
          maxQty: num(r.maxQty ?? 0),
          description: r.description || null,
          isActive: r.isActive !== false && r.active !== false,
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
      const discount = num(r.discount ?? r.discountAmount, 0);
      const total = num(r.total ?? r.amount ?? (subtotal - discount));

      let status = (r.status || 'COMPLETED').toString().toUpperCase();
      if (status === 'PAID') status = 'COMPLETED';

      await prisma.sale.create({
        data: {
          invoiceNumber: r.invoiceNumber || r.invoice || `INV-${String(salesCount + 1).padStart(5, '0')}`,
          items: JSON.stringify(mappedItems),
          subtotal,
          discount,
          total,
          paymentMode: (r.paymentMode || r.paymentMethod || r.payment || 'CASH').toString().toUpperCase(),
          customerName: r.customerName || r.customer || 'Walk-in',
          status,
          note: r.note || null,
          createdAt: r.createdAt || r.date ? new Date(r.createdAt || r.date) : new Date(),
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

      // Schema types: STOCK_IN | STOCK_OUT | SALE | RETURN | ADJUSTMENT | STOCK_UPDATE | STOCK_DELETED
      let type = (r.type || r.movementType || r.movement_type || 'STOCK_IN').toString().toUpperCase();
      if (['SALE', 'OUT', 'SOLD', 'SELL', 'SALES'].includes(type)) type = 'SALE';
      else if (['RETURN', 'REFUND', 'RETURNS'].includes(type)) type = 'RETURN';
      else if (['STOCK_IN', 'PURCHASE', 'RECEIVE', 'RECEIPT', 'REORDER', 'IN'].includes(type)) type = 'STOCK_IN';
      else if (['STOCK_OUT'].includes(type)) type = 'STOCK_OUT';
      else if (['ADJUSTMENT', 'ADJUST'].includes(type)) type = 'ADJUSTMENT';
      else if (['DAMAGED', 'DAMAGE', 'SPOILAGE', 'WASTAGE', 'LOSS'].includes(type)) type = 'STOCK_OUT';
      else if (['OPENING', 'OPENING_BALANCE', 'INITIAL', 'INITIAL_STOCK', 'BEGINNING'].includes(type)) type = 'STOCK_IN';
      else if (['STOCK_UPDATE', 'UPDATE'].includes(type)) type = 'STOCK_UPDATE';

      const qty = Math.abs(num(r.quantity ?? r.qty, 0));
      const isInbound  = ['STOCK_IN', 'RETURN'].includes(type);
      const isOutbound = ['SALE', 'STOCK_OUT'].includes(type);
      let qtyIn = 0, qtyOut = 0;
      if (isInbound) qtyIn = qty;
      else if (isOutbound) qtyOut = qty;
      else if (type === 'ADJUSTMENT') {
        const signedQty = num(r.quantity, 0);
        if (signedQty >= 0) qtyIn = Math.abs(signedQty);
        else qtyOut = Math.abs(signedQty);
      }

      await prisma.ledgerEntry.create({
        data: {
          productId: prod.id,
          productName: prod.name,
          sku: prod.sku,
          type,
          quantityIn:  qtyIn,
          quantityOut: qtyOut,
          balanceAfter: 0,
          costPrice: num(r.unitCost ?? r.cost ?? r.costPrice ?? prod.costPrice, 0),
          sellingPrice: num(r.sellingPrice ?? r.price ?? prod.sellingPrice, 0),
          referenceType: r.referenceType || type,
          referenceNumber: r.reference || r.referenceNumber || r.ref || null,
          note: r.notes || r.note || r.reason || null,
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

      let supplierId = defaultSupplierId;
      if (r.supplierId && supplierByMongo[r.supplierId]) supplierId = supplierByMongo[r.supplierId].id;
      else if (r.supplier && typeof r.supplier === 'object' && r.supplier._id && supplierByMongo[r.supplier._id]) {
        supplierId = supplierByMongo[r.supplier._id].id;
      }

      await prisma.purchase.create({
        data: {
          reference: r.referenceNumber || r.reference || `PO-${String(purCount + 1).padStart(5, '0')}`,
          supplierId,
          supplierName: r.supplierName || (r.supplier && r.supplier.name) || 'Unknown',
          items: JSON.stringify(mappedItems),
          total,
          status: (r.status || 'COMPLETED').toString().toUpperCase(),
          note: r.note || null,
          createdAt: r.createdAt || r.date ? new Date(r.createdAt || r.date) : new Date(),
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
        sku: prod.sku,
        type: 'STOCK_IN',
        quantityIn: openingQty,
        quantityOut: 0,
        balanceAfter: openingQty,
        costPrice: prod.costPrice,
        sellingPrice: prod.sellingPrice,
        referenceType: 'OPENING',
        referenceNumber: 'OPENING',
        note: 'Auto-created opening balance',
        createdAt: new Date(0),
      },
    });
    openCount++;
  }
  console.log(`  ${openCount} opening balances created`);

  if (stocksData.length > 0) {
    console.log('\napplying stocks.json snapshot...');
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

      const qty = num(r.quantity ?? r.balance ?? r.stockLevel ?? r.currentStock ?? r.stockBalance, 0);
      if (qty === 0) continue;

      await prisma.ledgerEntry.create({
        data: {
          productId: prod.id,
          productName: prod.name,
          sku: prod.sku,
          type: 'STOCK_IN',
          quantityIn: qty,
          quantityOut: 0,
          balanceAfter: qty,
          costPrice: prod.costPrice,
          sellingPrice: prod.sellingPrice,
          referenceType: 'OPENING',
          referenceNumber: 'OPENING-SNAPSHOT',
          note: 'Auto-created from stocks.json snapshot',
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
        productName: prod.name,
        sku: prod.sku,
        quantity: balance,
        stockBalance: balance,
        costPrice: prod.costPrice,
        sellingPrice: prod.sellingPrice,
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
  console.log(`  ${balCount} ledger entries backfilled`);

  console.log('\n==========================================');
  console.log('  IMPORT COMPLETE');
  console.log('==========================================');
  const counts = {
    categories: await prisma.category.count(),
    suppliers:  await prisma.supplier.count(),
    customers:  await prisma.customer.count(),
    products:   await prisma.product.count(),
    sales:       await prisma.sale.count(),
    ledger:     await prisma.ledgerEntry.count(),
    purchases:  await prisma.purchase.count(),
    stock:      await prisma.stock.count(),
  };
  console.log(counts);
}

main()
  .catch(e => {
    console.error('\nFATAL:', e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());