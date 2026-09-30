// scripts/fix_users.js
// Lists current users, ensures username is set, resets all passwords
// to a known bcrypt hash for "password123", and forces password change
// on next login.
//
// Run:  node scripts/fix_users.js

const { PrismaClient } = require('@prisma/client');

async function main() {
  const prisma = new PrismaClient();

  try {
    console.log('=== Current users ===');
    const users = await prisma.$queryRawUnsafe(
      `SELECT id, email, username, "fullName", role, status, "forcePasswordChange"
       FROM "User" ORDER BY id`
    );
    console.log(`Total: ${users.length} user(s)`);
    users.forEach(u =>
      console.log(` - email=${u.email} | username=${u.username} | name=${u.fullName} | role=${u.role} | status=${u.status} | forceChange=${u.forcePasswordChange}`)
    );

    if (users.length === 0) {
      console.log('\nNo users found. Nothing to fix.');
      return;
    }

    // Generate a fresh bcrypt hash for the temporary password
    let bcrypt;
    try {
      bcrypt = require('bcryptjs');
    } catch (e) {
      console.error('\nERROR: bcryptjs is not installed. Fix it with:');
      console.error('  npm install bcryptjs');
      process.exit(1);
    }
    const defaultHash = bcrypt.hashSync('password123', 10);
    console.log('\nGenerated fresh bcrypt hash for "password123".');

    // Backfill username = email where empty
    const updUser = await prisma.$executeRawUnsafe(
      `UPDATE "User" SET "username" = "email"
       WHERE "username" IS NULL OR "username" = ''`
    );
    console.log(`Backfilled username for ${updUser} row(s).`);

    // Reset all passwords + force change on next login
    const updPass = await prisma.$executeRawUnsafe(
      `UPDATE "User"
       SET "passwordHash" = ?,
           "forcePasswordChange" = 1`,
      defaultHash
    );
    console.log(`Reset password + force-change flag for ${updPass} row(s).`);

    // Final state
    console.log('\n=== Final users ===');
    const finalUsers = await prisma.$queryRawUnsafe(
      `SELECT email, username, role, "forcePasswordChange"
       FROM "User" ORDER BY id`
    );
    finalUsers.forEach(u =>
      console.log(` - email=${u.email} | username=${u.username} | role=${u.role} | forceChange=${u.forcePasswordChange}`)
    );

    console.log('\n=== Done ===');
    console.log('You can now log in with ANY of the emails above + password: password123');
    console.log('You will be prompted to change your password on first login.');
    console.log('\nNext step:  npx prisma db push');
  } catch (err) {
    console.error('\nFailed:', err);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

main();