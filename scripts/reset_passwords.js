const { PrismaClient } = require("@prisma/client");
const bcrypt = require("bcryptjs");

async function main() {
  const prisma = new PrismaClient();
  try {
    console.log("=== Current users in DB ===");
    const users = await prisma.$queryRawUnsafe(
      `SELECT id, email, username, "fullName", role, status
       FROM "User" ORDER BY id`
    );
    console.log("Total:", users.length, "user(s)");
    users.forEach(u =>
      console.log(` - ${u.email} | username=${u.username} | name=${u.fullName || "—"} | role=${u.role} | status=${u.status}`)
    );

    if (users.length === 0) {
      console.log("\nNo users found. Need to seed fresh admin.");
      // Create a fresh admin user
      const hash = bcrypt.hashSync("password123", 10);
      const now = new Date().toISOString();
      await prisma.$executeRawUnsafe(
        `INSERT INTO "User" (
          id, email, username, "passwordHash", "fullName",
          role, status, "forcePasswordChange",
          "basicSalary", allowances, deductions,
          "createdAt", "updatedAt"
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        "admin-001", "admin@grox.com", "admin", hash, "System Administrator",
        "ADMIN", "ACTIVE", 0,
        0, 0, 0,
        now, now
      );
      console.log("\nCreated fresh admin: admin@grox.com / password123");
      return;
    }

    // Reset ALL passwords to password123
    const hash = bcrypt.hashSync("password123", 10);
    const updated = await prisma.$executeRawUnsafe(
      `UPDATE "User" SET "passwordHash" = ?, "forcePasswordChange" = 0`,
      hash
    );
    console.log(`\nReset password for ${updated} user(s) to "password123".`);

    // Show final users
    console.log("\n=== Login credentials (all passwords: password123) ===");
    const finalUsers = await prisma.$queryRawUnsafe(
      `SELECT email, username, role FROM "User" ORDER BY role`
    );
    finalUsers.forEach(u =>
      console.log(`  ${u.role.padEnd(10)} | ${u.email} (username: ${u.username})`)
    );

    console.log("\nLogin with any email above + password: password123");
  } catch (err) {
    console.error("Failed:", err);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

main();