const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function main() {
  console.log('\n=== USER DIAGNOSTIC ===\n');
  
  // List all users with their hash prefix
  const users = await prisma.user.findMany({
    select: { id: true, username: true, email: true, role: true, status: true, passwordHash: true }
  });
  console.log(`Total users: ${users.length}\n`);
  
  for (const u of users) {
    console.log(`  ${u.username.padEnd(15)} | role: ${u.role.padEnd(15)} | status: ${u.status.padEnd(10)} | hash: ${u.passwordHash.slice(0, 25)}...`);
  }
  
  // Test password verification for admin
  const admin = await prisma.user.findUnique({ where: { username: 'admin' } });
  if (!admin) {
    console.log('\n❌ admin user not found!');
    return;
  }
  
  console.log('\n=== PASSWORD VERIFICATION TEST ===\n');
  console.log('admin user hash:', admin.passwordHash);
  console.log('Hash length:', admin.passwordHash.length, '(should be 60)');
  console.log('Hash prefix:', admin.passwordHash.slice(0, 7), '(should be $2b$10$)');
  
  // Try with bcryptjs first
  try {
    const bcryptjs = require('bcryptjs');
    console.log('\nTesting with bcryptjs...');
    const ok1 = bcryptjs.compareSync('admin123', admin.passwordHash);
    console.log(`  bcryptjs result: ${ok1 ? '✅ MATCH' : '❌ NO MATCH'}`);
  } catch (e) {
    console.log('  bcryptjs not installed:', e.message);
  }
  
  // Try with bcrypt (C++ version)
  try {
    const bcrypt = require('bcrypt');
    console.log('\nTesting with bcrypt (C++)...');
    const ok2 = await bcrypt.compare('admin123', admin.passwordHash);
    console.log(`  bcrypt result: ${ok2 ? '✅ MATCH' : '❌ NO MATCH'}`);
  } catch (e) {
    console.log('  bcrypt not installed:', e.message);
  }
}

main().catch(e => console.error('FATAL:', e)).finally(() => prisma.$disconnect());