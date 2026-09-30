const { PrismaClient } = require("@prisma/client");
const bcryptjs = require("bcryptjs");

async function main() {
  const prisma = new PrismaClient();
  try {
    console.log("=== All users in DB ===");
    const all = await prisma.$queryRawUnsafe(`SELECT email, username, role, status, "passwordHash" FROM "User" ORDER BY role`);
    console.log("Total:", all.length);
    all.forEach(u => {
      console.log(` - ${u.email} | role=${u.role} | status=${u.status}`);
      console.log(`   hash: ${u.passwordHash ? u.passwordHash.slice(0, 30) + "..." : "NULL"}`);
      console.log(`   hash length: ${u.passwordHash ? u.passwordHash.length : 0}`);
    });

    console.log("\n=== Test verify password123 against each user ===");
    for (const u of all) {
      if (!u.passwordHash) { console.log(`  [SKIP] ${u.email} - no hash`); continue; }
      try {
        const valid = bcryptjs.compareSync("password123", u.passwordHash);
        console.log(`  ${valid ? "[PASS]" : "[FAIL]"} ${u.email} (bcryptjs)`);
      } catch (e) { console.log(`  [ERR] ${u.email}: ${e.message}`); }
    }

    console.log("\n=== Test native bcrypt ===");
    try {
      const bcrypt = require("bcrypt");
      for (const u of all) {
        if (!u.passwordHash) continue;
        try {
          const valid = bcrypt.compareSync("password123", u.passwordHash);
          console.log(`  ${valid ? "[PASS]" : "[FAIL]"} ${u.email} (native bcrypt)`);
        } catch (e) { console.log(`  [ERR] ${u.email}: ${e.message}`); }
      }
    } catch (e) {
      console.log("Native bcrypt not installed:", e.message);
    }

    console.log("\n=== Read src/lib/auth.ts ===");
    const fs = require("fs");
    const path = require("path");
    const authPath = path.join(process.cwd(), "src", "lib", "auth.ts");
    if (fs.existsSync(authPath)) {
      console.log(authPath);
      console.log("---");
      console.log(fs.readFileSync(authPath, "utf8"));
    } else {
      console.log("auth.ts not found at", authPath);
    }
  } catch (err) {
    console.error("Error:", err);
  } finally {
    await prisma.$disconnect();
  }
}
main();