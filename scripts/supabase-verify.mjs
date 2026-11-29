#!/usr/bin/env node
/*
 * supabase-verify.mjs - compare the cloud (Supabase) tables against the
 * converted data set shipped in supabase/data/manifest.json.
 *
 * Run from the project root:  node scripts/supabase-verify.mjs
 *
 * Checks:
 *   - every table with rows in the data set must have EXACTLY that many rows
 *   - SUM("Sale"."total") must match the converted total to the cent
 *   - prints the Counter rows (invoice sequence)
 * Tables that are empty in the data set are informational only: if the cloud
 * still has rows there (e.g. web-created customers), they were kept on purpose.
 */
import fs from "fs";
import path from "path";
import pg from "pg";
import zlib from "zlib";

// SUM(Sale.total) is computed from the shipped data files, so the checker can
// never go stale when a new converted data set is dropped into supabase/data.
function saleTotalFromDataSet(manifest) {
  const entry = manifest.find((t) => t.table === "Sale");
  if (!entry) return null;
  const file = path.join("supabase", "data", entry.file);
  if (!fs.existsSync(file)) return null;
  const parsed = JSON.parse(zlib.gunzipSync(fs.readFileSync(file)).toString("utf8"));
  const rows = Array.isArray(parsed) ? parsed : parsed.rows || [];
  const ti = Array.isArray(entry.columns) ? entry.columns.indexOf("total") : -1;
  let sum = 0;
  for (const r of rows) {
    const v = Array.isArray(r) ? (ti >= 0 ? r[ti] : 0) : r.total;
    sum += Number(v) || 0;
  }
  return Math.round((sum + Number.EPSILON) * 100) / 100;
}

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

const q = (id) => `"${id.replace(/"/g, '""')}"`;

async function main() {
  const manifest = JSON.parse(
    fs.readFileSync(path.join("supabase", "data", "manifest.json"), "utf8")
  );
  const EXPECTED_SALE_TOTAL = saleTotalFromDataSet(manifest);
  await client.connect();
  console.log(`Connected to ${host} — comparing ${manifest.length} tables\n`);

  let ok = 0, bad = 0, kept = 0;
  const fails = [];

  for (const t of manifest) {
    let actual;
    try {
      const r = await client.query(`SELECT count(*)::int AS c FROM ${q(t.table)}`);
      actual = r.rows[0].c;
    } catch (e) {
      console.log(`  FAIL ${t.table} — ${e.message.split("\n")[0]}`);
      bad++; fails.push(t.table);
      continue;
    }
    if (t.count > 0) {
      if (actual === t.count) {
        console.log(`  OK   ${t.model.padEnd(20)} ${actual.toLocaleString()} rows`);
        ok++;
      } else {
        console.log(`  FAIL ${t.model.padEnd(20)} expected ${t.count.toLocaleString()}, found ${actual.toLocaleString()}`);
        bad++; fails.push(t.table);
      }
    } else if (actual > 0) {
      console.log(`  KEEP ${t.model.padEnd(20)} ${actual.toLocaleString()} cloud rows kept (data set is empty for this table)`);
      kept++;
    } else {
      console.log(`  OK   ${t.model.padEnd(20)} 0 rows`);
      ok++;
    }
  }

  // ---- money check ---------------------------------------------------------
  let moneyOk = false, moneyVal = NaN;
  if (EXPECTED_SALE_TOTAL === null) {
    console.log("\n  INFO money check skipped — supabase/data/06_Sale.json.gz not found");
  } else {
    try {
      const r = await client.query(`SELECT SUM(${q("total")}) AS s FROM ${q("Sale")}`);
      moneyVal = r.rows[0].s === null ? 0 : Number(r.rows[0].s);
      moneyOk = Math.abs(moneyVal - EXPECTED_SALE_TOTAL) < 0.01;
    } catch (e) {
      console.log(`\n  FAIL money check — ${e.message.split("\n")[0]}`);
    }
  }
  console.log("");
  const money = (v) => v.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (moneyOk) {
    console.log(`  OK   Sales total: ${money(moneyVal)} (matches the converted data set)`);
  } else if (EXPECTED_SALE_TOTAL !== null) {
    console.log(`  FAIL Sales total: got ${money(moneyVal)}, expected ${money(EXPECTED_SALE_TOTAL)}`);
    bad++;
  }

  // ---- invoice counter ------------------------------------------------------
  try {
    const r = await client.query(`SELECT ${q("key")}, ${q("seq")} FROM ${q("Counter")}`);
    for (const row of r.rows) console.log(`  INFO Counter "${row.key}" = ${row.seq} (next invoice continues from here)`);
  } catch { /* informational only */ }

  console.log("\n==== RESULT ====");
  console.log(`tables matching: ${ok}/${ok + bad}${kept ? ` (+${kept} cloud-only tables kept)` : ""}`);
  if (fails.length) console.log(`mismatched: ${fails.join(", ")}`);
  console.log(moneyOk && bad === 0 ? "ALL CHECKS PASSED - Supabase matches the converted data." : "DIFFERENCES FOUND - paste this output to support.");
  await client.end();
  process.exit(bad === 0 && moneyOk ? 0 : 1);
}

main().catch((e) => {
  console.error("Fatal:", e.message);
  process.exit(1);
});
