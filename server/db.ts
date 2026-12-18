import { DatabaseSync } from "node:sqlite";
import path from "node:path";
import fs from "node:fs";

const dbPath = process.env.DB_PATH
  ? path.resolve(process.env.DB_PATH)
  : path.resolve(process.cwd(), "data", "aqyldy.db");

fs.mkdirSync(path.dirname(dbPath), { recursive: true });

export const db = new DatabaseSync(dbPath);

db.exec("PRAGMA journal_mode = WAL;");
db.exec("PRAGMA foreign_keys = ON;");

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
}

export function queryAll<T = Record<string, unknown>>(sql: string, ...params: unknown[]): T[] {
  return db.prepare(sql).all(...(params as never[])) as unknown as T[];
}

export function queryOne<T = Record<string, unknown>>(sql: string, ...params: unknown[]): T | undefined {
  return db.prepare(sql).get(...(params as never[])) as unknown as T | undefined;
}

export function runSql(sql: string, ...params: unknown[]): { changes: number | bigint; lastInsertRowid: number | bigint } {
  return db.prepare(sql).run(...(params as never[]));
}
