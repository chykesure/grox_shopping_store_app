// scripts/check_users.js
// Plain JS, no top-level await, no Prisma dependency.
// Uses better-sqlite3 directly to inspect the User table.

const path = require('path');
const Database = require('better-sqlite3');

const DB_PATH = path.join(process.cwd(), 'db', 'custom.db');
console.log('Opening:', DB_PATH);

const db = new Database(DB_PATH, { readonly: true, fileMustExist: true });

// 1. Show all tables in the DB
const tables = db.prepare(
  "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name"
).all();
console.log('\n=== Tables in DB ===');
tables.forEach(t => console.log(' -', t.name));

// 2. Find the User table (Prisma names it "User" by default)
const possibleNames = ['User', 'user', 'users', 'UserModel'];
let userTable = possibleNames.find(n => tables.some(t => t.name === n));

if (!userTable) {
  // fall back: any table whose name contains 'user'
  userTable = tables.map(t => t.name).find(n => n.toLowerCase().includes('user'));
}

if (!userTable) {
  console.log('\nNo User table found. Aborting.');
  process.exit(1);
}

console.log(`\n=== Schema of "${userTable}" ===`);
const cols = db.prepare(`PRAGMA table_info("${userTable}")`).all();
cols.forEach(c => {
  console.log(` - ${c.name}  | ${c.type} | notnull=${c.notnull} | dflt=${c.dflt_value}`);
});

// 3. Show first 20 rows
console.log(`\n=== First 20 rows of "${userTable}" ===`);
const rows = db.prepare(`SELECT * FROM "${userTable}" LIMIT 20`).all();
console.log('Row count (sample):', rows.length);
rows.forEach((r, i) => {
  // mask password-like fields
  const safe = { ...r };
  for (const k of Object.keys(safe)) {
    if (/pass|hash|secret/i.test(k) && typeof safe[k] === 'string') {
      safe[k] = safe[k].slice(0, 4) + '***';
    }
  }
  console.log(`\n[#${i + 1}]`, JSON.stringify(safe, null, 2));
});

// 4. Total count
const total = db.prepare(`SELECT COUNT(*) as n FROM "${userTable}"`).get();
console.log(`\n=== Total users: ${total.n} ===`);

db.close();
console.log('\nDone.');