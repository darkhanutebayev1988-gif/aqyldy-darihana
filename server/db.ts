import { DatabaseSync } from "node:sqlite";
import path from "node:path";
import fs from "node:fs";
import { PgSync } from "./pg-sync";

export const usingPostgres = Boolean(process.env.DATABASE_URL);

const dbPath = process.env.DB_PATH
  ? path.resolve(process.env.DB_PATH)
  : path.resolve(process.cwd(), "data", "aqyldy.db");

let sqlite: DatabaseSync | null = null;
let pg: PgSync | null = null;

if (usingPostgres) {
  pg = new PgSync(process.env.DATABASE_URL!);
  console.log("Database: PostgreSQL (DATABASE_URL)");
} else {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  sqlite = new DatabaseSync(dbPath);
  sqlite.exec("PRAGMA journal_mode = WAL;");
  sqlite.exec("PRAGMA foreign_keys = ON;");
  console.log("Database: SQLite (" + dbPath + ")");
}

/** Tables whose primary key is not a serial "id" column. */
const NO_SERIAL_ID = new Set(["sessions", "login_attempts", "app_meta", "org_active_catalog"]);

/** Converts SQLite SQL dialect to PostgreSQL. */
export function toPostgresSql(sql: string): string {
  let out = "";
  let n = 0;
  let inStr = false;
  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (ch === "'") inStr = !inStr;
    if (ch === "?" && !inStr) {
      n++;
      out += "$" + n;
    } else {
      out += ch;
    }
  }
  return out
    .replace(/INTEGER PRIMARY KEY AUTOINCREMENT/g, "SERIAL PRIMARY KEY")
    .replace(/datetime\('now'\)/g, "to_char((NOW() AT TIME ZONE 'UTC'), 'YYYY-MM-DD HH24:MI:SS')")
    .replace(/BEGIN IMMEDIATE/g, "BEGIN");
}

function preparePgStatement(sql: string): string {
  let text = toPostgresSql(sql);
  const m = /^\s*INSERT\s+INTO\s+"?(\w+)"?/i.exec(text);
  if (m && !NO_SERIAL_ID.has(m[1].toLowerCase()) && !/RETURNING/i.test(text)) {
    text = text.replace(/;?\s*$/, "") + " RETURNING id";
  }
  return text;
}

export const db = {
  exec(sql: string): void {
    if (pg) {
      pg.query(toPostgresSql(sql));
      return;
    }
    sqlite!.exec(sql);
  }
};

export function initSchema(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS oblasts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT UNIQUE NOT NULL,
      name_kk TEXT NOT NULL,
      name_ru TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS cities (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      oblast_id INTEGER NOT NULL REFERENCES oblasts(id),
      name_kk TEXT NOT NULL,
      name_ru TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS clinics (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      city_id INTEGER NOT NULL REFERENCES cities(id),
      oblast_id INTEGER NOT NULL REFERENCES oblasts(id),
      code TEXT UNIQUE NOT NULL,
      name_kk TEXT NOT NULL,
      name_ru TEXT NOT NULL,
      is_pilot INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      full_name TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN (
        'republic_admin',
        'oblast_admin',
        'city_admin',
        'clinic_leadership',
        'clinic_admin',
        'pharmacist',
        'doctor'
      )),
      oblast_id INTEGER REFERENCES oblasts(id),
      city_id INTEGER REFERENCES cities(id),
      clinic_id INTEGER REFERENCES clinics(id),
      specialty TEXT,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_by INTEGER REFERENCES users(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS drugs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      mnn TEXT NOT NULL,
      description TEXT NOT NULL,
      packing TEXT NOT NULL,
      unit TEXT NOT NULL DEFAULT 'Упаковка',
      unit_type TEXT NOT NULL DEFAULT 'Упаковка',
      category TEXT NOT NULL DEFAULT 'drug' CHECK(category IN ('drug', 'vaccine', 'medical_device', 'consumable')),
      storage_temp TEXT NOT NULL DEFAULT '+15..+25°C',
      attributes_json TEXT NOT NULL DEFAULT '{}',
      unit_price_kzt INTEGER NOT NULL DEFAULT 5000,
      icd10_default TEXT NOT NULL DEFAULT '',
      UNIQUE(mnn, description)
    );

    CREATE TABLE IF NOT EXISTS quotas (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      clinic_id INTEGER NOT NULL REFERENCES clinics(id),
      patient_code TEXT NOT NULL,
      doctor_name TEXT NOT NULL,
      drug_id INTEGER NOT NULL REFERENCES drugs(id),
      request_type TEXT NOT NULL CHECK(request_type IN ('annual_main', 'midyear_supp')),
      year INTEGER NOT NULL DEFAULT 2026,
      planned_packs INTEGER NOT NULL,
      reserved_packs INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'reduced', 'cancelled')),
      notes TEXT DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS stock_batches (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      clinic_id INTEGER NOT NULL REFERENCES clinics(id),
      drug_id INTEGER NOT NULL REFERENCES drugs(id),
      batch_number TEXT NOT NULL,
      packs INTEGER NOT NULL,
      unit_price_kzt INTEGER NOT NULL,
      expiry_date TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS prescriptions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      clinic_id INTEGER NOT NULL REFERENCES clinics(id),
      recipe_number TEXT NOT NULL,
      patient_code TEXT NOT NULL,
      diagnosis TEXT NOT NULL,
      drug_id INTEGER NOT NULL REFERENCES drugs(id),
      packs INTEGER NOT NULL DEFAULT 1,
      unit TEXT NOT NULL DEFAULT 'Упаковка',
      issue_date TEXT NOT NULL,
      doctor_name TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('Выписан', 'Обеспечен', 'Отменен')),
      classification TEXT NOT NULL CHECK(classification IN ('planned', 'unplanned')),
      source TEXT NOT NULL DEFAULT 'excel_import',
      imported_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(clinic_id, recipe_number)
    );

    CREATE TABLE IF NOT EXISTS redistributions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      from_clinic_id INTEGER NOT NULL REFERENCES clinics(id),
      to_clinic_id INTEGER NOT NULL REFERENCES clinics(id),
      drug_id INTEGER NOT NULL REFERENCES drugs(id),
      batch_id INTEGER REFERENCES stock_batches(id),
      packs INTEGER NOT NULL,
      unit_price_kzt INTEGER NOT NULL,
      estimated_savings_kzt INTEGER NOT NULL,
      reason TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'approved', 'completed', 'rejected')),
      requested_by INTEGER REFERENCES users(id),
      approved_by INTEGER REFERENCES users(id),
      confirmed_by INTEGER REFERENCES users(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS regimen_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      clinic_id INTEGER NOT NULL REFERENCES clinics(id),
      patient_code TEXT NOT NULL,
      drug_id INTEGER NOT NULL REFERENCES drugs(id),
      doctor_name TEXT NOT NULL,
      event_type TEXT NOT NULL CHECK(event_type IN ('cancel', 'dose_reduce', 'dose_increase', 'islo_cancelled')),
      cancel_reason TEXT NOT NULL DEFAULT '',
      freed_packs INTEGER NOT NULL DEFAULT 0,
      note TEXT NOT NULL DEFAULT '',
      reallocation_status TEXT NOT NULL DEFAULT 'open' CHECK(reallocation_status IN ('open', 'reallocated_local', 'reallocated_interclinic', 'dismissed')),
      suggested_target TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      expires_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS login_attempts (
      key TEXT PRIMARY KEY,
      failures INTEGER NOT NULL DEFAULT 0,
      first_failed_at INTEGER NOT NULL,
      locked_until INTEGER
    );

    CREATE TABLE IF NOT EXISTS app_meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS import_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      clinic_id INTEGER NOT NULL REFERENCES clinics(id),
      user_id INTEGER REFERENCES users(id),
      import_type TEXT NOT NULL CHECK(import_type IN ('prescriptions', 'stock')),
      adapter_name TEXT NOT NULL,
      rows_total INTEGER NOT NULL DEFAULT 0,
      rows_planned INTEGER NOT NULL DEFAULT 0,
      rows_unplanned INTEGER NOT NULL DEFAULT 0,
      rows_cancelled_released INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);
  if (pg) {
    // login_attempts stores epoch milliseconds, which overflow 32-bit INTEGER
    pg.query("ALTER TABLE login_attempts ALTER COLUMN first_failed_at TYPE BIGINT");
    pg.query("ALTER TABLE login_attempts ALTER COLUMN locked_until TYPE BIGINT");
  }
}

/** Adds a column if it does not exist yet (idempotent migration for existing DBs). */
export function ensureColumn(table: string, column: string, definition: string): void {
  let cols: Array<{ name: string }>;
  if (pg) {
    cols = pg.query("SELECT column_name AS name FROM information_schema.columns WHERE table_name = $1", [table]).rows as Array<{ name: string }>;
  } else {
    cols = sqlite!.prepare(`PRAGMA table_info(TBL)`).all() as Array<{ name: string }>;
  }
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

export function migrateCatalogSchema(): void {
  ensureColumn("drugs", "is_active", "INTEGER NOT NULL DEFAULT 0");
  ensureColumn("drugs", "therapeutic_group", "TEXT NOT NULL DEFAULT ''");
  ensureColumn("drugs", "nosology", "TEXT NOT NULL DEFAULT ''");
  ensureColumn("drugs", "is_custom", "INTEGER NOT NULL DEFAULT 0");
  ensureColumn("drugs", "trade_names", "TEXT DEFAULT ''");
  ensureColumn("stock_batches", "trade_name", "TEXT DEFAULT ''");
  ensureColumn("stock_batches", "manufacturer", "TEXT DEFAULT ''");
  db.exec(`
    CREATE TABLE IF NOT EXISTS org_active_catalog (
      clinic_id INTEGER NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
      drug_id INTEGER NOT NULL REFERENCES drugs(id) ON DELETE CASCADE,
      is_active INTEGER NOT NULL DEFAULT 0,
      updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (clinic_id, drug_id)
    );
  `);
}

function normalizeParams(params: unknown[]): unknown[] {
  return params.map((p) => (p === undefined ? null : typeof p === "boolean" ? (p ? 1 : 0) : p));
}

export function queryAll<T = Record<string, unknown>>(sql: string, ...params: unknown[]): T[] {
  if (pg) return pg.query(toPostgresSql(sql), normalizeParams(params)).rows as T[];
  return sqlite!.prepare(sql).all(...(params as never[])) as unknown as T[];
}

export function queryOne<T = Record<string, unknown>>(sql: string, ...params: unknown[]): T | undefined {
  if (pg) return pg.query(toPostgresSql(sql), normalizeParams(params)).rows[0] as T | undefined;
  return sqlite!.prepare(sql).get(...(params as never[])) as unknown as T | undefined;
}

export function runSql(sql: string, ...params: unknown[]): { changes: number | bigint; lastInsertRowid: number | bigint } {
  if (pg) {
    const res = pg.query(preparePgStatement(sql), normalizeParams(params));
    const id = res.rows[0] && "id" in res.rows[0] ? Number(res.rows[0].id) : 0;
    return { changes: res.rowCount, lastInsertRowid: id };
  }
  return sqlite!.prepare(sql).run(...(params as never[]));
}
