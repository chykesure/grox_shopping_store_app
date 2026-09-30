const { PrismaClient } = require("@prisma/client");
const crypto = require("crypto");

async function main() {
  const prisma = new PrismaClient();
  try {
    // Show current users
    console.log("=== Current users ===");
    const before = await prisma.$queryRawUnsafe(`SELECT email, role, "passwordHash" FROM "User"`);
    before.forEach(u => console.log(`  ${u.email} | ${u.role} | hash starts: ${u.passwordHash?.slice(0, 10) || "NULL"}`));

    // Generate scrypt hash for "password123"
    const salt = crypto.randomBytes(16).toString("hex");
    const hash = crypto.scryptSync("password123", salt, 64).toString("hex");
    const scryptHash = `scrypt:${salt}:${hash}`;
    console.log("\nNew scrypt hash:", scryptHash.slice(0, 50) + "...");

    // Update ALL users
    const result = await prisma.$executeRawUnsafe(
      `UPDATE "User" SET "passwordHash" = ?, "forcePasswordChange" = 0`,
      scryptHash
    );
    console.log(`\nUpdated ${result} user(s).`);

    // Verify
    console.log("\n=== After update ===");
    const after = await prisma.$queryRawUnsafe(`SELECT email, role, "passwordHash" FROM "User"`);
    after.forEach(u => {
      const startsScrypt = u.passwordHash?.startsWith("scrypt:") ? "YES" : "NO";
      console.log(`  ${u.email} | ${u.role} | starts with scrypt: ${startsScrypt}`);
    });

    console.log("\n=== Done. Login with: admin@grox.com / password123 ===");
  } catch (err) {
    console.error("Failed:", err);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}
main();