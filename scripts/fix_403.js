/**
 * fix_403.js — ONE-SHOT fix for the 403 error
 * Run: node scripts/fix_403.js
 */
const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function main() {
  console.log('\n==========================================');
  console.log('  ONE-SHOT 403 FIX');
  console.log('==========================================\n');

  // STEP 1: Clear ALL DB roles
  console.log('STEP 1: Clearing DB Role table...');
  const deleted = await prisma.role.deleteMany();
  console.log('  Deleted ' + deleted.count + ' role rows');
  console.log('  Auth will now use constants.ts for permission checks\n');

  // STEP 2: Reset all user roles to UPPERCASE
  console.log('STEP 2: Normalizing user roles to UPPERCASE...');
  const users = await prisma.user.findMany({ select: { id: true, username: true, role: true } });
  let fixed = 0;
  for (const u of users) {
    let newRole = u.role.toString().toUpperCase().replace(/-/g, '_');
    if (newRole === 'SUPER_ADMIN' || newRole === 'SUPERADMIN') newRole = 'ADMIN';
    if (u.role !== newRole) {
      await prisma.user.update({ where: { id: u.id }, data: { role: newRole } });
      console.log('  ' + u.username + ': "' + u.role + '" -> "' + newRole + '"');
      fixed++;
    }
  }
  console.log('  ' + fixed + ' users had their role updated\n');

  // STEP 3: Verify
  console.log('STEP 3: Verification');
  const finalUsers = await prisma.user.findMany({ select: { username: true, role: true, status: true } });
  console.log('  Final users:');
  finalUsers.forEach(u => {
    console.log('    ' + u.username.padEnd(15) + ' | role=' + u.role.padEnd(10) + ' | status=' + u.status);
  });

  const remainingRoles = await prisma.role.count();
  console.log('\n  Roles in DB: ' + remainingRoles + ' (should be 0)');

  const cashier = finalUsers.find(u => u.role === 'CASHIER');
  if (cashier) {
    console.log('\n  Cashier found: ' + cashier.username);
    console.log('  The 403 should be GONE after restart.');
  } else {
    console.log('\n  NO CASHIER USER FOUND');
  }
  console.log('');
}

main()
  .catch(e => { console.error('\nFATAL:', e); process.exit(1); })
  .finally(() => prisma.$disconnect());