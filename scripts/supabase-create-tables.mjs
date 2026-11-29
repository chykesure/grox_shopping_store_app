#!/usr/bin/env node
/*
 * supabase-create-tables.mjs - create the cloud tables once from
 * supabase/schema.sql (fallback used only when the loader reports missing
 * tables). Statements that already exist are skipped without failing.
 *
 * Run from the project root:  node scripts/supabase-create-tables.mjs
 */
import fs from "fs";
import path from "path";
import pg from "pg";

// ---- read .env (same rules as supabase-load.mjs) ---------------------------
function readEnv(file) {
  const out = {};
  if (!fs.existsSync(file)) return out;
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!m) continue;
    let v = m[2].trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'")))
      v = v.slice(1, -1);
    out[m[1]] = v;
  }
  return out;
}
const env = { ...process.env, ...readEnv(path.resolve(".env")) };

let url = env.SUPABASE_DATABASE_URL || "";
if (!url && env.DATABASE_URL && env.DATABASE_URL.startsWith("postgres")) url = env.DATABASE_URL;
if (!url) {
  console.error("No SUPABASE_DATABASE_URL found in .env");
  process.exit(1);
}

function hostOf(u) {
  try { return new URL(u).hostname; }
  catch { const m = u.match(/@([^/:?]+)/); return m ? m[1] : ""; }
}
const host = hostOf(url);
const local = !host || host === "localhost" || host === "127.0.0.1" || host === "::1";
const client = new pg.Client({
  connectionString: url,
  ssl: local ? false : { rejectUnauthorized: false },
});

const IGNORE = ["42P07", "42701", "42710", "42P06", "42723"]; // already exists codes

async function main() {
  const sql = fs.readFileSync(path.join("supabase", "schema.sql"), "utf8");
  const stmts = sql
    .split(/;\s*\r?\n/) // prisma-generated DDL has no semicolons inside literals
    .map((s) => s.trim())
    .filter((s) => s.length > 0);

  await client.connect();
  console.log(`Connected to ${host} — creating tables from supabase/schema.sql`);

  let created = 0, skipped = 0, failed = 0;
  for (const s of stmts) {
    try {
      await client.query(s);
      created++;
    } catch (e) {
      if (IGNORE.includes(e.code) || /already exists/i.test(e.message)) {
        skipped++;
      } else {
        failed++;
        console.log(`  FAIL: ${e.message.split("\n")[0]}\n       ${s.split("\n")[0].slice(0, 90)}`);
      }
    }
  }

  console.log(`\n==== SUMMARY ====`);
  console.log(`created: ${created}  already existed: ${skipped}  failed: ${failed}`);
  await client.end();
  process.exit(failed ? 1 : 0);
}

main().catch((e) => {
  console.error("Fatal:", e.message);
  process.exit(1);
});
