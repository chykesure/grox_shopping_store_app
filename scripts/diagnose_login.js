
// Verifies seeded users exist and tests if "password123" actually verifies
// against the stored hash using both bcryptjs and native bcrypt.
const { PrismaClient } = require('@prisma/client');

async function main() {
  const prisma = new PrismaClient();
  try {
    console.log('=== All users in DB ===');
    const users = await prisma.$queryRawUnsafe(
      `SELECT id, email, username, "passwordHash", role, status, "forcePasswordChange"
       FROM "User" ORDER BY id`
    );
    console.log(`Total: ${users.length} user(s)`);
    users.forEach(u => {
      console.log(`\n - id: ${u.id}`);
      console.log(`   email: ${u.email}`);
      console.log(`   username: ${u.username}`);
      console.log(`   role: ${u.role}`);
      console.log(`   status: ${u.status}`);
      console.log(`   forcePasswordChange: ${u.forcePasswordChange}`);
      console.log(`   passwordHash: ${u.passwordHash ? u.passwordHash.slice(0, 30) + '...' : 'NULL'}`);
      console.log(`   hash length: ${u.passwordHash ? u.passwordHash.length : 0}`);
    });

    if (users.length === 0) {
      console.log('\n*** No users in DB. Seed did not run. Run:  node scripts/seed_users.js ***');
      return;
    }

    // Try bcryptjs verification
    let bcryptjs;
    try {
      bcryptjs = require('bcryptjs');
      console.log('\n=== bcryptjs verification (password123) ===');
      for (const u of users) {
        try {
          const valid = bcryptjs.compareSync('password123', u.passwordHash);
          console.log(` ${valid ? '[PASS]' : '[FAIL]'}  ${u.email}  -> ${valid ? 'VERIFIED' : 'FAILED'}`);
        } catch (e) {
          console.log(` [ERR]  ${u.email}  -> ${e.message}`);
        }
      }
    } catch (e) {
      console.log('\n*** bcryptjs not installed ***');
    }

    // Try native bcrypt verification (the auth code might use this instead)
    let bcryptNative;
    try {
      bcryptNative = require('bcrypt');
      console.log('\n=== native bcrypt verification (password123) ===');
      for (const u of users) {
        try {
          const valid = bcryptNative.compareSync('password123', u.passwordHash);
          console.log(` ${valid ? '[PASS]' : '[FAIL]'}  ${u.email}  -> ${valid ? 'VERIFIED' : 'FAILED'}`);
        } catch (e) {
          console.log(` [ERR]  ${u.email}  -> ${e.message}`);
        }
      }
    } catch (e) {
      console.log('\n*** native bcrypt not installed (this may be the issue) ***');
    }

    console.log('\n=== Done ===');
  } catch (err) {
    console.error('Failed:', err);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

main();
