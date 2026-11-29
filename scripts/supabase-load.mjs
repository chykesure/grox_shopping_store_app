#!/usr/bin/env node
/*
 * supabase-load.mjs — load the converted Grox data into PostgreSQL (Supabase).
 *
 * SAFE BY DESIGN:
 *   - reads SUPABASE_DATABASE_URL from .env (falls back to DATABASE_URL if it is postgresql://)
 *   - ONLY loads into EMPTY tables — a table with existing rows is skipped, never touched
 *   - every table loads inside its own transaction
 *   - --force truncates a non-empty target table first (use only if you are sure)
 *
 * Usage (from the project root):
 *   npm i pg
 *   node scripts/supabase-load.mjs            # normal run
 *   node scripts/supabase-load.mjs --force    # also overwrite non-empty tables
 *   node scripts/supabase-load.mjs --dry-run  # check table states without writing
 */
import fs from "fs";
import path from "path";
import zlib from "zlib";
import pg from "pg";

const args = process.argv.slice(2);
const FLAG = (n) => args.includes(n);
const OPT = (n, d) => {
  const i = args.indexOf(n);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith("--") ? args[i + 1] : d;
};

const DATA_DIR = OPT("--data", "supabase/data");
const DRY = FLAG("--dry-run");
const FORCE = FLAG("--force");

// ---- read .env --------------------------------------------------------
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
if (OPT("--url", null)) url = OPT("--url", null);
if (!url) {
  console.error("\nNo SUPABASE_DATABASE_URL found in .env");
  console.error("Add a line like:  SUPABASE_DATABASE_URL=\"postgresql://...pooler.supabase.com:5432/postgres\"");
  process.exit(1);
}

function hostOf(u) {
  try {
    return new URL(u).hostname;
  } catch {
    const m = u.match(/@([^/:?]+)/); // unix-socket style: postgresql://user:@/db?host=/path
    return m ? m[1] : "";
  }
}
const host = hostOf(url);
const local = !host || host === "localhost" || host === "127.0.0.1" || host === "::1";
const client = new pg.Client({
  connectionString: url,
  ssl: local ? false : { rejectUnauthorized: false },
});

const q = (id) => `"${id.replace(/"/g, '""')}"`;

function loadData(dataDir, entry) {
  const raw = zlib.gunzipSync(fs.readFileSync(path.join(dataDir, entry.file)));
  return JSON.parse(raw.toString("utf8"));
}

async function main() {
  const manifest = JSON.parse(
    fs.readFileSync(path.join(DATA_DIR, "manifest.json"), "utf8")
  );
  await client.connect();
  console.log(`Connected to ${host} — ${manifest.length} tables in manifest\n`);

  let loaded = 0, skipped = 0, failed = 0, totalRows = 0, skippedRows = 0;
  const problems = [];

  for (const t of manifest) {
    const label = `${t.model} (${t.count.toLocaleString()} rows)`;
    let state;
    try {
      const r = await client.query(`SELECT count(*)::int AS c FROM ${q(t.table)}`);
      state = r.rows[0].c;
    } catch (e) {
      console.log(`✖ ${label} — table missing? ${e.message.split("\n")[0]}`);
      failed++; problems.push(t.table);
      continue;
    }

    if (state > 0 && t.count === 0) {
      console.log(`↷ ${label} — cloud already has ${state.toLocaleString()} rows; leaving untouched`);
      skipped++; skippedRows += state;
      continue;
    }
    if (state > 0 && !FORCE) {
      console.log(`↷ ${label} — cloud table NOT empty (${state.toLocaleString()} rows). Use --force to overwrite.`);
      skipped++; skippedRows += state;
      continue;
    }
    if (DRY) {
      console.log(`… ${label} — would load (table currently ${state.toLocaleString()} rows)`);
      continue;
    }
    try {
      await client.query("BEGIN");
      if (state > 0 && FORCE) {
        await client.query(`TRUNCATE ${q(t.table)} CASCADE`);
      }
      const data = loadData(DATA_DIR, t);
      const rows = data.rows;
      const cols = data.columns;
      const n = cols.length;
      const perStmt = Math.max(1, Math.floor(60000 / n));
      const colList = cols.map(q).join(", ");
      for (let off = 0; off < rows.length; off += perStmt) {
        const chunk = rows.slice(off, off + perStmt);
        const params = [];
        const groups = chunk.map((row) => {
          const ph = row.map((v) => `$${params.push(v)}`);
          return `(${ph.join(",")})`;
        });
        await client.query(
          `INSERT INTO ${q(t.table)} (${colList}) VALUES ${groups.join(",")}`,
          params
        );
      }
      await client.query("COMMIT");
      console.log(`✔ ${label} loaded`);
      loaded++; totalRows += t.count;
    } catch (e) {
      await client.query("ROLLBACK").catch(() => {});
      console.log(`✖ ${label} — ${e.message.split("\n")[0]}`);
      failed++; problems.push(t.table);
    }
  }

  console.log("\n==== SUMMARY ====");
  console.log(`loaded:  ${loaded} tables / ${totalRows.toLocaleString()} rows`);
  console.log(`skipped: ${skipped} tables / ${skippedRows.toLocaleString()} existing rows kept`);
  console.log(`failed:  ${failed}${problems.length ? " -> " + problems.join(", ") : ""}`);
  if (DRY) console.log("(dry run — nothing was written)");
  await client.end();
  process.exit(failed ? 1 : 0);
}

main().catch((e) => {
  console.error("Fatal:", e.message);
  process.exit(1);
});
