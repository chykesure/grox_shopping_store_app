const { PrismaClient } = require("@prisma/client");
const crypto = require("crypto");

// Replicate the EXACT verifyPassword logic from src/lib/auth.ts
function verifyPassword(password, stored) {
  try {
    if (!stored.startsWith("scrypt:")) {
      return false;
    }
    const parts = stored.split(":");
    const salt = parts[1];
    const hash = parts[2];
    const testHash = crypto.scryptSync(password, salt, 64).toString("hex");
    if (testHash.length !== hash.length) return false;
    let diff = 0;
    for (let i = 0; i < testHash.length; i++) {
      diff |= testHash.charCodeAt(i) ^ hash.charCodeAt(i);
    }
    return diff === 0;
  } catch {
    return false;
  }
}

async function main() {
  const prisma = new PrismaClient();
  try {
    console.log("=== STEP 1: Current users in DB ===");
    const before = await prisma.$queryRawUnsafe(`SELECT id, email, role, status, "passwordHash" FROM "User" ORDER BY role`);
    console.log("Total:", before.length);
    if (before.length === 0) {
      console.log("\n*** No users found! Need to create fresh admin ***");
      const salt = crypto.randomBytes(16).toString("hex");
      const hash = crypto.scryptSync("password123", salt, 64).toString("hex");
      const scryptHash = `scrypt:${salt}:${hash}`;
      const now = new Date().toISOString();
      await prisma.$executeRawUnsafe(
        `INSERT INTO "User" (id, email, username, "passwordHash", "fullName", role, status, "forcePasswordChange", "basicSalary", allowances, deductions, "createdAt", "updatedAt") VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        "admin-001", "admin@grox.com", "admin", scryptHash, "System Administrator", "ADMIN", "ACTIVE", 0, 0, 0, 0, now, now
      );
      console.log("Created admin user: admin@grox.com / password123");
    } else {
      before.forEach(u => {
        const hashStart = u.passwordHash ? u.passwordHash.slice(0, 15) : "NULL";
        const isScrypt = u.passwordHash && u.passwordHash.startsWith("scrypt:");
        console.log(`  ${u.email} | ${u.role} | ${u.status} | scrypt: ${isScrypt ? "YES" : "NO"} | hash: ${hashStart}...`);
      });

      console.log("\n=== STEP 2: Generate fresh scrypt hash for password123 ===");
      const salt = crypto.randomBytes(16).toString("hex");
      const hash = crypto.scryptSync("password123", salt, 64).toString("hex");
      const scryptHash = `scrypt:${salt}:${hash}`;
      console.log("Hash:", scryptHash.slice(0, 60) + "...");

      console.log("\n=== STEP 3: Update ALL users ===");
      const result = await prisma.$executeRawUnsafe(
        `UPDATE "User" SET "passwordHash" = ?, "forcePasswordChange" = 0, status = 'ACTIVE'`,
        scryptHash
      );
      console.log("Updated:", result, "user(s)");

      console.log("\n=== STEP 4: Verify the update ===");
      const after = await prisma.$queryRawUnsafe(`SELECT email, role, "passwordHash" FROM "User" ORDER BY role`);
      after.forEach(u => {
        const isScrypt = u.passwordHash && u.passwordHash.startsWith("scrypt:");
        console.log(`  ${u.email} | ${u.role} | scrypt: ${isScrypt ? "YES" : "NO"}`);
      });

      console.log("\n=== STEP 5: Test verifyPassword() directly ===");
      for (const u of after) {
        const valid = verifyPassword("password123", u.passwordHash);
        console.log(`  ${valid ? "[PASS]" : "[FAIL]"} ${u.email} - verifyPassword("password123", hash) returned ${valid}`);
      }
    }

    console.log("\n=== FINAL ===");
    console.log("If STEP 5 shows [PASS], login WILL work.");
    console.log("Login: admin@grox.com / password123");
    console.log("(or any other email shown above)");
  } catch (err) {
    console.error("ERROR:", err.message);
    console.error(err.stack);
  } finally {
    await prisma.$disconnect();
  }
}
main();