// scripts/migrate_users_add_columns.js
// Adds `username` and `passwordHash` columns to the existing User table
// and backfills the 7 migrated users so `npx prisma db push` can succeed
// without losing the existing sales / products / suppliers data.
//
// Run:  node scripts/migrate_users_add_columns.js

const { PrismaClient } = require('@prisma/client');

async function main() {
  const prisma = new PrismaClient();

  try {
    console.log('=== 1) Current User table schema ===');
    const cols = await prisma.$queryRawUnsafe(`PRAGMA table_info("User")`);
    cols.forEach(c =>
      console.log(` - ${c.name}  | ${c.type} | notnull=${c.notnull} | dflt=${c.dflt_value}`)
    );

    console.log('\n=== 2) Existing users (id / email / name / role) ===');
    const rows = await prisma.$queryRawUnsafe(
      `SELECT id, email, name, role FROM "User" ORDER BY id LIMIT 50`
    );
    rows.forEach(r => console.log(` - id=${r.id} | email=${r.email} | name=${r.name} | role=${r.role}`));

    const hasPasswordHash = cols.some(c => c.name === 'passwordHash');
    const hasUsername = cols.some(c => c.name === 'username');

    if (!hasPasswordHash) {
      console.log('\n[3a] Adding column: passwordHash TEXT');
      await prisma.$executeRawUnsafe(`ALTER TABLE "User" ADD COLUMN "passwordHash" TEXT`);
    } else {
      console.log('\n[3a] passwordHash column already exists, skipping.');
    }

    if (!hasUsername) {
      console.log('[3b] Adding column: username TEXT');
      await prisma.$executeRawUnsafe(`ALTER TABLE "User" ADD COLUMN "username" TEXT`);
    } else {
      console.log('[3b] username column already exists, skipping.');
    }

    // Backfill username = email
    console.log('\n[4a] Backfilling username = email where NULL/empty...');
    const updUser = await prisma.$executeRawUnsafe(
      `UPDATE "User" SET "username" = "email" WHERE "username" IS NULL OR "username" = ''`
    );
    console.log(`      ${updUser} row(s) updated.`);

    // Backfill passwordHash with a real bcrypt hash for "password123"
    console.log('[4b] Backfilling passwordHash with bcrypt("password123") where NULL/empty...');
    let defaultHash;
    try {
      const bcrypt = require('bcryptjs');
      defaultHash = bcrypt.hashSync('password123', 10);
      console.log('      Using freshly generated bcrypt hash (bcryptjs).');
    } catch (e) {
      // Pure-JS fallback if bcryptjs isn't installed: use SHA-256 + marker.
      // The app's auth code uses bcrypt, so users with this marker won't be
      // able to log in until you reset their password — but the column will
      // be non-null and Prisma db push will succeed.
      const crypto = require('crypto');
      defaultHash = 'sha256:' + crypto.createHash('sha256').update('password123').digest('hex');
      console.log('      WARNING: bcryptjs not installed; using SHA-256 fallback.');
      console.log('      Users will need their passwords reset via the UI before login.');
    }
    const updPass = await prisma.$executeRawUnsafe(
      `UPDATE "User" SET "passwordHash" = ? WHERE "passwordHash" IS NULL OR "passwordHash" = ''`,
      defaultHash
    );
    console.log(`      ${updPass} row(s) updated.`);

    console.log('\n=== 5) Verification ===');
    const finalCols = await prisma.$queryRawUnsafe(`PRAGMA table_info("User")`);
    finalCols.forEach(c =>
      console.log(` - ${c.name}  | ${c.type} | notnull=${c.notnull}`)
    );

    const finalRows = await prisma.$queryRawUnsafe(
      `SELECT id, email, username, role FROM "User" ORDER BY id`
    );
    console.log('\nFinal users:');
    finalRows.forEach(r =>
      console.log(` - id=${r.id} | email=${r.email} | username=${r.username} | role=${r.role}`)
    );

    console.log('\n=== Migration complete ===');
    console.log('Default password for all migrated users: password123');
    console.log('Next step:  npx prisma db push');
  } catch (err) {
    console.error('\nMigration failed:', err);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

main();