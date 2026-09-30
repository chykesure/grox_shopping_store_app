const { PrismaClient } = require("@prisma/client");
const fs = require("fs");
const path = require("path");

async function main() {
  const prisma = new PrismaClient();
  try {
    // 1. Print src/lib/auth.ts so we can see what verifyPassword does
    const authPath = path.join(process.cwd(), "src", "lib", "auth.ts");
    console.log("=== src/lib/auth.ts ===");
    let authCode = "";
    if (fs.existsSync(authPath)) {
      authCode = fs.readFileSync(authPath, "utf8");
      console.log(authCode);
    } else {
      console.log("FILE NOT FOUND at: " + authPath);
    }

    // 2. Detect hashing library from imports
    console.log("\n=== Detecting hashing library ===");
    let hash;
    if (/from\s+["\x27]argon2["\x27]|require\(["\x27]argon2["\x27]\)/.test(authCode)) {
      console.log("Detected: argon2");
      const argon2 = require("argon2");
      hash = await argon2.hash("password123");
    } else if (/from\s+["\x27]bcryptjs["\x27]|require\(["\x27]bcryptjs["\x27]\)/.test(authCode)) {
      console.log("Detected: bcryptjs");
      const bcrypt = require("bcryptjs");
      hash = bcrypt.hashSync("password123", 10);
    } else if (/from\s+["\x27]bcrypt["\x27]|require\(["\x27]bcrypt["\x27]\)/.test(authCode)) {
      console.log("Detected: native bcrypt");
      const bcrypt = require("bcrypt");
      hash = bcrypt.hashSync("password123", 10);
    } else if (/scrypt|pbkdf2/.test(authCode) && /crypto/.test(authCode)) {
      console.log("Detected: crypto scrypt/pbkdf2");
      const crypto = require("crypto");
      const salt = crypto.randomBytes(16).toString("hex");
      const derived = crypto.scryptSync("password123", salt, 64).toString("hex");
      hash = "scrypt:" + salt + ":" + derived;
    } else {
      console.log("No library detected. Defaulting to bcryptjs.");
      const bcrypt = require("bcryptjs");
      hash = bcrypt.hashSync("password123", 10);
    }
    console.log("Generated hash (first 40 chars):", hash.slice(0, 40) + "...");

    // 3. Update ALL users with new hash + set username = email
    const result = await prisma.$executeRawUnsafe(
      `UPDATE "User" SET "passwordHash" = ?, "username" = "email"`,
      hash
    );
    console.log("Updated " + result + " user(s).");

    // 4. Show final users
    const users = await prisma.$queryRawUnsafe(`SELECT email, username, role FROM "User" ORDER BY id`);
    console.log("\n=== Final users ===");
    users.forEach(u => console.log(" - " + u.email + " | " + u.role));

    // 5. Test the hash verifies
    console.log("\n=== Hash verification test ===");
    try {
      const bcryptjs = require("bcryptjs");
      const valid = bcryptjs.compareSync("password123", hash);
      console.log("bcryptjs verify: " + (valid ? "PASS" : "FAIL"));
    } catch (e) { console.log("bcryptjs verify: SKIP (" + e.message + ")"); }
    try {
      const bcryptNative = require("bcrypt");
      const valid = bcryptNative.compareSync("password123", hash);
      console.log("bcrypt native verify: " + (valid ? "PASS" : "FAIL"));
    } catch (e) { console.log("bcrypt native verify: SKIP (" + e.message + ")"); }

    console.log("\n=== Done ===");
    console.log("Next: restart dev server (Ctrl+C then npm run dev)");
    console.log("Login: admin@grox.com / password123");
  } catch (err) {
    console.error("Failed:", err);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

main();