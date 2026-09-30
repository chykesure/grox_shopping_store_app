
// scripts/seed_users.js
// Seeds 3 fresh users (admin / manager / cashier) with password "password123"
const { PrismaClient } = require('@prisma/client');

async function main() {
  const prisma = new PrismaClient();
  try {
    // Confirm bcryptjs is available before doing anything
    let bcrypt;
    try {
      bcrypt = require('bcryptjs');
    } catch (e) {
      console.error('ERROR: bcryptjs is not installed. Run: npm install bcryptjs');
      process.exit(1);
    }

    // Sanity check: are there existing users?
    const existing = await prisma.$queryRawUnsafe(`SELECT COUNT(*) as n FROM "User"`);
    console.log(`Current user count: ${existing[0].n}`);
    if (existing[0].n > 0) {
      console.log('Users already exist. Aborting to avoid duplicates.');
      console.log('If you want to reset, run:  node scripts/fix_users.js');
      return;
    }

    const now = new Date().toISOString();
    const hash = bcrypt.hashSync('password123', 10);

    const users = [
      { id: 'admin-001',    email: 'admin@grox.com',    username: 'admin',    fullName: 'System Administrator', role: 'ADMIN'    },
      { id: 'manager-001', email: 'manager@grox.com',  username: 'manager',  fullName: 'Store Manager',       role: 'MANAGER' },
      { id: 'cashier-001', email: 'cashier@grox.com',  username: 'cashier',  fullName: 'POS Cashier',          role: 'CASHIER' },
    ];

    for (const u of users) {
      await prisma.$executeRawUnsafe(
        `INSERT INTO "User" (
            id, email, username, "passwordHash", "fullName",
            role, status, "forcePasswordChange",
            "basicSalary", allowances, deductions,
            "createdAt", "updatedAt"
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        u.id, u.email, u.username, hash, u.fullName,
        u.role, 'ACTIVE', 0,
        0, 0, 0,
        now, now
      );
      console.log(`Created: ${u.email}  (${u.role})`);
    }

    // Verify
    const final = await prisma.$queryRawUnsafe(
      `SELECT email, username, role, status FROM "User" ORDER BY id`
    );
    console.log('\n=== Final users ===');
    final.forEach(u => console.log(` - ${u.email} | username=${u.username} | role=${u.role} | status=${u.status}`));

    console.log('\n=== Done ===');
    console.log('Login credentials (all passwords: password123):');
    console.log('  Admin     : admin@grox.com');
    console.log('  Manager   : manager@grox.com');
    console.log('  Cashier   : cashier@grox.com');
    console.log('\nNext steps:');
    console.log('  npx prisma db push');
    console.log('  npm run dev');
  } catch (err) {
    console.error('\nFailed:', err);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

main();
