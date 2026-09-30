const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();

async function main() {
  try {
    console.log("=== Current users ===");
    const before = await prisma.$queryRawUnsafe('SELECT email, role, status FROM "User"');
    before.forEach(u => console.log("  " + u.email + " | role=" + u.role + " | status=" + u.status));

    console.log("\n=== Normalizing roles and statuses ===");
    
    // Map MongoDB role names to your app's role names
    // Super-Admin / SuperAdmin → ADMIN (or SUPER_ADMIN if you have it)
    // Manager → MANAGER
    // Cashier → CASHIER
    // Active → ACTIVE
    
    const updates = [
      { from: "Super-Admin", to: "ADMIN" },
      { from: "SuperAdmin", to: "ADMIN" },
      { from: "super-admin", to: "ADMIN" },
      { from: "Manager", to: "MANAGER" },
      { from: "manager", to: "MANAGER" },
      { from: "Cashier", to: "CASHIER" },
      { from: "cashier", to: "CASHIER" },
    ];
    
    let totalUpdated = 0;
    for (const { from, to } of updates) {
      const result = await prisma.$executeRawUnsafe(
        'UPDATE "User" SET role = ? WHERE role = ?',
        to, from
      );
      if (result > 0) {
        console.log("  " + from + " -> " + to + " (" + result + " users)");
        totalUpdated += result;
      }
    }
    
    // Normalize status
    const statusUpdates = [
      { from: "Active", to: "ACTIVE" },
      { from: "active", to: "ACTIVE" },
      { from: "Inactive", to: "INACTIVE" },
      { from: "inactive", to: "INACTIVE" },
    ];
    
    for (const { from, to } of statusUpdates) {
      const result = await prisma.$executeRawUnsafe(
        'UPDATE "User" SET status = ? WHERE status = ?',
        to, from
      );
      if (result > 0) {
        console.log("  status " + from + " -> " + to + " (" + result + " users)");
      }
    }

    console.log("\n=== After normalization ===");
    const after = await prisma.$queryRawUnsafe('SELECT email, role, status FROM "User" ORDER BY role');
    after.forEach(u => console.log("  " + u.email + " | role=" + u.role + " | status=" + u.status));

    console.log("\n=== Done ===");
    console.log("Login with chuks / password123");
    console.log("Sidebar items should now be visible (role=ADMIN matches ROLE_PERMISSIONS)");
  } catch (err) {
    console.error("Failed:", err.message);
  } finally {
    await prisma.$disconnect();
  }
}
main();