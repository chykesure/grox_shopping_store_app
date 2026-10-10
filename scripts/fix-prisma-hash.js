// scripts/fix-prisma-hash.js — Creates the @prisma/client-<hash> directory that Turbopack expects
const fs = require('fs');
const path = require('path');

// The hash Turbopack generates (find by scanning .next/server/chunks/)
function findPrismaHash() {
  const chunksDir = path.join('.next', 'server', 'chunks');
  if (!fs.existsSync(chunksDir)) {
    console.log('No .next/server/chunks directory found');
    return null;
  }
  
  // Scan all chunk files for "@prisma/client-<hash>" references
  const files = fs.readdirSync(chunksDir).filter(f => f.endsWith('.js'));
  for (const file of files) {
    const content = fs.readFileSync(path.join(chunksDir, file), 'utf8');
    const match = content.match(/@prisma\/client-([a-f0-9]+)/);
    if (match) {
      return match[0]; // returns "@prisma/client-<hash>"
    }
  }
  return null;
}

const source = path.join('node_modules', '@prisma', 'client');
const hashRef = findPrismaHash();

if (!hashRef) {
  console.log('No @prisma/client-<hash> reference found in chunks — nothing to fix');
  process.exit(0);
}

const target = path.join('node_modules', '@prisma', hashRef.split('/')[1]);

if (!fs.existsSync(source)) {
  console.log('ERROR: source @prisma/client/ not found. Run "npx prisma generate" first.');
  process.exit(1);
}

if (fs.existsSync(target)) {
  console.log(`✓ ${path.basename(target)} already exists`);
} else {
  console.log(`Creating ${path.basename(target)} (copy of @prisma/client/)`);
  fs.cpSync(source, target, { recursive: true });
  console.log(`✓ Created ${target}`);
}

// Also copy .prisma/client/ if it exists (the actual generated runtime)
const prismaGen = path.join('node_modules', '.prisma', 'client');
if (fs.existsSync(prismaGen)) {
  console.log(`✓ Generated client found at ${prismaGen}`);
} else {
  console.log('⚠ No generated client at node_modules/.prisma/client/');
}