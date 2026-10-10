const { PrismaClient } = require('@prisma/client');
const crypto = require('crypto');
const prisma = new PrismaClient();

async function main() {
  try {
    // 1. Reset all passwords to scrypt for "password123"
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = crypto.scryptSync('password123', salt, 64).toString('hex');
    const scryptHash = 'scrypt:' + salt + ':' + hash;
    const result = await prisma.$executeRawUnsafe(
      `UPDATE "User" SET "passwordHash" = ?, "forcePasswordChange" = 0, status = ?`,
      scryptHash, 'ACTIVE'
    );
    console.log(`Reset ${result} users to password123 (scrypt format)`);

    // 2. Normalize roles
    const roleFixes = [
      { from: 'SUPER-ADMIN', to: 'ADMIN' },
      { from: 'Super-Admin', to: 'ADMIN' },
      { from: 'SuperAdmin',  to: 'ADMIN' },
      { from: 'super-admin', to: 'ADMIN' },
      { from: 'Manager',     to: 'MANAGER' },
      { from: 'manager',     to: 'MANAGER' },
      { from: 'Cashier',     to: 'CASHIER' },
      { from: 'cashier',     to: 'CASHIER' },
    ];
    for (const { from, to } of roleFixes) {
      const r = await prisma.$executeRawUnsafe(`UPDATE "User" SET role = ? WHERE role = ?`, to, from);
      if (r > 0) console.log(`  Role: ${from} -> ${to} (${r} users)`);
    }

    // 3. Normalize status
    const statusFixes = [
      { from: 'Active', to: 'ACTIVE' },
      { from: 'active', to: 'ACTIVE' },
      { from: 'Inactive', to: 'INACTIVE' },
    ];
    for (const { from, to } of statusFixes) {
      const r = await prisma.$executeRawUnsafe(`UPDATE "User" SET status = ? WHERE status = ?`, to, from);
      if (r > 0) console.log(`  Status: ${from} -> ${to} (${r} users)`);
    }

    // 4. Show final users
    const users = await prisma.$queryRawUnsafe(
      `SELECT username, email, role, status FROM "User" ORDER BY role, username`
    );
    console.log('\n=== Final users ===');
    users.forEach(u => {
      console.log(`  ${(u.role || '').padEnd(10)} | ${u.username.padEnd(15)} | ${u.email} | ${u.status}`);
    });

    console.log('\n=== Done ===');
    console.log('Login: any username / password123');
  } catch (e) {
    console.error('Error:', e.message);
  } finally {
    await prisma.$disconnect();
  }
}
main();