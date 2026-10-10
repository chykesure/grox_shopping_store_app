#!/usr/bin/env node
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const STANDALONE_DIR = path.join(ROOT, '.next', 'standalone');
const PRISMA_DIR = path.join(ROOT, 'prisma');
const PUBLIC_DIR = path.join(ROOT, 'public');

function run(cmd, options = {}) {
  console.log(`\x1b[36m> ${cmd}\x1b[0m`);
  try {
    execSync(cmd, { stdio: 'inherit', cwd: ROOT, shell: true, ...options });
  } catch (err) {
    console.error(`\x1b[31mFAILED: ${cmd}\x1b[0m`);
    throw err;
  }
}

function step(name) { console.log(`\n\x1b[33m━━━ ${name} ━━━\x1b[0m`); }

function copyRecursiveSync(src, dest) {
  if (!fs.existsSync(src)) return false;
  if (fs.existsSync(dest)) fs.rmSync(dest, { recursive: true, force: true });
  fs.cpSync(src, dest, { recursive: true, force: true });
  return true;
}

function ensureDir(dir) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

function prepareBuild() {
  step('1. Generating Prisma Client');
  run('npx prisma generate');

  step('2. Building Next.js (standalone mode, Webpack)');
  run('npx next build --webpack');

  step('3. Copying static assets');
  const staticSrc = path.join(ROOT, '.next', 'static');
  const staticDest = path.join(STANDALONE_DIR, '.next', 'static');
  if (fs.existsSync(staticSrc)) {
    copyRecursiveSync(staticSrc, staticDest);
    console.log('  ✓ Copied .next/static');
  }
  const publicDest = path.join(STANDALONE_DIR, 'public');
  if (fs.existsSync(PUBLIC_DIR)) {
    copyRecursiveSync(PUBLIC_DIR, publicDest);
    console.log('  ✓ Copied public/');
  }

  step('3.5. Removing .env from standalone (prevents DATABASE_URL conflict)');
  const envFiles = ['.env', '.env.local', '.env.production', '.env.production.local'];
  for (const envFile of envFiles) {
    const envPath = path.join(STANDALONE_DIR, envFile);
    if (fs.existsSync(envPath)) {
      fs.unlinkSync(envPath);
      console.log(`  ✓ Removed ${envFile}`);
    }
  }

  step('4. Copying Prisma to standalone');
  const standalonePrisma = path.join(STANDALONE_DIR, 'prisma');
  ensureDir(standalonePrisma);
  fs.copyFileSync(path.join(PRISMA_DIR, 'schema.prisma'), path.join(standalonePrisma, 'schema.prisma'));
  console.log('  ✓ Copied schema.prisma');
  ensureDir(path.join(standalonePrisma, 'db'));
  const migrationsSrc = path.join(PRISMA_DIR, 'migrations');
  if (fs.existsSync(migrationsSrc)) {
    copyRecursiveSync(migrationsSrc, path.join(standalonePrisma, 'migrations'));
    console.log('  ✓ Copied migrations');
  }

  step('5. Copying Prisma engines');
  const pairs = [
    [path.join(ROOT, 'node_modules', '.prisma', 'client'), path.join(STANDALONE_DIR, 'node_modules', '.prisma', 'client')],
    [path.join(ROOT, 'node_modules', '@prisma', 'client'), path.join(STANDALONE_DIR, 'node_modules', '@prisma', 'client')],
    [path.join(ROOT, 'node_modules', '@prisma', 'engines'), path.join(STANDALONE_DIR, 'node_modules', '@prisma', 'engines')],
    [path.join(ROOT, 'node_modules', 'prisma'), path.join(STANDALONE_DIR, 'node_modules', 'prisma')],
  ];
  for (const [src, dest] of pairs) {
    if (fs.existsSync(src)) {
      ensureDir(dest);
      copyRecursiveSync(src, dest);
      console.log(`  ✓ Copied ${path.basename(src)}`);
    }
  }

  step('6. Creating seed database');
  const seedDataDir = path.join(PRISMA_DIR, 'seed-data');
  ensureDir(seedDataDir);
  const seedDbPath = path.join(seedDataDir, 'custom.db');
  if (!fs.existsSync(seedDbPath)) {
    try {
      const existingDb = path.join(PRISMA_DIR, 'db', 'custom.db');
      if (fs.existsSync(existingDb) && fs.statSync(existingDb).size > 1024) {
        fs.copyFileSync(existingDb, seedDbPath);
        console.log('  ✓ Copied existing database');
      } else {
        run('npx prisma db push', { env: { ...process.env, DATABASE_URL: `file:${seedDbPath.replace(/\\/g, '/')}` } });
        run('npx tsx prisma/seed.ts', { env: { ...process.env, DATABASE_URL: `file:${seedDbPath.replace(/\\/g, '/')}` } });
        console.log('  ✓ Created and seeded database');
      }
    } catch (err) {
      console.warn(`  ⚠ Seed failed: ${err.message}`);
    }
  }

  step('7. RENAMING node_modules -> _nm (anti-pruning)');
  const nmDir = path.join(STANDALONE_DIR, 'node_modules');
  const nmRenamed = path.join(STANDALONE_DIR, '_nm');
  if (fs.existsSync(nmDir)) {
    if (fs.existsSync(nmRenamed)) fs.rmSync(nmRenamed, { recursive: true, force: true });
    fs.renameSync(nmDir, nmRenamed);
    console.log('  ✓ Renamed node_modules -> _nm');
    console.log(`  'next' in _nm: ${fs.existsSync(path.join(nmRenamed, 'next'))}`);
  } else {
    console.warn('  ⚠ node_modules not found!');
  }

  step('8. Verifying build');
  if (!fs.existsSync(path.join(STANDALONE_DIR, 'server.js'))) throw new Error('server.js not found!');
  if (!fs.existsSync(nmRenamed)) throw new Error('_nm not found!');
  console.log('  ✓ Build ready!');
  console.log(`  Size: ${getDirSize(STANDALONE_DIR)}`);
}

function packageApp() {
  step('Packaging with electron-builder');
  run('npx electron-builder');
  console.log('\n\x1b[32m✓ Installer in dist/\x1b[0m');
}

function packageDir() {
  step('Creating unpacked (for testing)');
  run('npx electron-builder --dir');
}

function getDirSize(dir) {
  let size = 0;
  try {
    (function walk(d) {
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        const p = path.join(d, e.name);
        if (e.isDirectory()) walk(p); else size += fs.statSync(p).size;
      }
    })(dir);
  } catch {}
  return `${(size / 1024 / 1024).toFixed(1)} MB`;
}

const args = process.argv.slice(2);
try {
  if (args.includes('--prep')) prepareBuild();
  else if (args.includes('--pack')) packageDir();
  else if (args.includes('--dist')) packageApp();
  else { prepareBuild(); packageApp(); }
} catch (err) {
  console.error(`\n\x1b[31mBuild failed: ${err.message}\x1b[0m`);
  process.exit(1);
}