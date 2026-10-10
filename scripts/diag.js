const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function main() {
  console.log('=== USER STATE ===');
  const users = await prisma.user.findMany({
    select: { username: true, role: true, status: true }
  });
  users.forEach(u => console.log(`  ${u.username.padEnd(15)} | role=${u.role.padEnd(15)} | status=${u.status}`));
  
  console.log('\n=== ROLE TABLE ===');
  const roles = await prisma.role.findMany();
  console.log(`Count: ${roles.length}`);
  roles.forEach(r => {
    console.log(`  ${r.name}: ${(r.permissions || '').slice(0, 300)}`);
  });
  
  console.log('\n=== CRITICAL CHECK ===');
  const cashierUser = users.find(u => u.role === 'CASHIER');
  if (cashierUser) {
    console.log(`Found cashier: ${cashierUser.username}`);
  } else {
    console.log('NO CASHIER USER FOUND! Role values seen:');
    users.forEach(u => console.log(`  "${u.role}"`));
    console.log('Need to uppercase these via reset_passwords.js');
  }
  
  if (roles.length > 0) {
    console.log('\n>>> DB Role table has rows — these OVERRIDE constants.ts!');
    console.log('>>> Run this to clear them:');
    console.log('    node -e "const{PrismaClient}=require(\'@prisma/client\');const p=new PrismaClient();p.role.deleteMany().then(r=>console.log(\'Cleared\',r.count,\'roles\')).finally(()=>p.\\$disconnect())"');
    console.log('    (Or just delete the Role rows via Prisma Studio)');
  } else {
    console.log('\n>>> Role table is empty — constants.ts will be used. Good.');
  }
}

main().catch(e => console.error(e)).finally(() => prisma.$disconnect());