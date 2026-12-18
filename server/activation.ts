import { queryAll, queryOne, runSql } from "./db";
import type { AuthUser } from "./auth";

export const CLINIC_LEVEL_ROLES = ["clinic_leadership", "clinic_admin", "pharmacist", "doctor"];

export function isClinicLevel(user: AuthUser): boolean {
  return CLINIC_LEVEL_ROLES.includes(user.role) && !!user.clinic_id;
}

/** SQL expression: effective activation of drug alias d for a clinic (per-clinic override, else global flag). */
export function effectiveActiveSql(drugAlias: string, clinicExpr: string): string {
  return `COALESCE((SELECT oac.is_active FROM org_active_catalog oac WHERE oac.clinic_id = ${clinicExpr} AND oac.drug_id = ${drugAlias}.id), ${drugAlias}.is_active)`;
}

/**
 * Scope used to decide whether a catalog item counts as "selected" for the current user:
 *  - clinic-level roles: their own clinic (override or global)
 *  - city/oblast/republic: global flag OR activated in any clinic of their jurisdiction
 */
export function scopeActiveSql(user: AuthUser, drugAlias = "d"): string {
  if (isClinicLevel(user)) return effectiveActiveSql(drugAlias, String(Number(user.clinic_id)));
  let clinicFilter = "";
  if (user.role === "oblast_admin" && user.oblast_id) clinicFilter = ` AND c.oblast_id = ${Number(user.oblast_id)}`;
  if (user.role === "city_admin" && user.city_id) clinicFilter = ` AND c.city_id = ${Number(user.city_id)}`;
  return `(CASE WHEN ${drugAlias}.is_active = 1 OR EXISTS (SELECT 1 FROM org_active_catalog oac JOIN clinics c ON c.id = oac.clinic_id WHERE oac.drug_id = ${drugAlias}.id AND oac.is_active = 1${clinicFilter}) THEN 1 ELSE 0 END)`;
}

export function activeDrugIdsForScope(user: AuthUser): Set<number> {
  return new Set(queryAll<{ id: number }>(`SELECT d.id FROM drugs d WHERE ${scopeActiveSql(user, "d")} = 1`).map((r) => r.id));
}

export function setActivation(user: AuthUser, drugIds: number[], active: boolean): number {
  const val = active ? 1 : 0;
  let changed = 0;
  for (const id of drugIds) {
    const exists = queryOne<{ id: number }>("SELECT id FROM drugs WHERE id = ?", id);
    if (!exists) continue;
    if (isClinicLevel(user)) {
      runSql(
        `INSERT INTO org_active_catalog (clinic_id, drug_id, is_active, updated_by, updated_at) VALUES (?, ?, ?, ?, datetime('now'))
         ON CONFLICT(clinic_id, drug_id) DO UPDATE SET is_active = excluded.is_active, updated_by = excluded.updated_by, updated_at = datetime('now')`,
        user.clinic_id,
        id,
        val,
        user.id
      );
    } else {
      runSql("UPDATE drugs SET is_active = ? WHERE id = ?", val, id);
      // Apply the higher-level decision uniformly: drop clinic overrides within the admin's jurisdiction
      if (user.role === "oblast_admin" && user.oblast_id) {
        runSql("DELETE FROM org_active_catalog WHERE drug_id = ? AND clinic_id IN (SELECT id FROM clinics WHERE oblast_id = ?)", id, user.oblast_id);
      } else if (user.role === "city_admin" && user.city_id) {
        runSql("DELETE FROM org_active_catalog WHERE drug_id = ? AND clinic_id IN (SELECT id FROM clinics WHERE city_id = ?)", id, user.city_id);
      } else {
        runSql("DELETE FROM org_active_catalog WHERE drug_id = ?", id);
      }
    }
    changed++;
  }
  return changed;
}

/** Marks a catalog item as active for a clinic (used by ИСЛО imports). */
export function activateForClinic(clinicId: number, drugId: number, userId: number | null): void {
  runSql(
    `INSERT INTO org_active_catalog (clinic_id, drug_id, is_active, updated_by, updated_at) VALUES (?, ?, 1, ?, datetime('now'))
     ON CONFLICT(clinic_id, drug_id) DO UPDATE SET is_active = 1, updated_by = excluded.updated_by, updated_at = datetime('now')`,
    clinicId,
    drugId,
    userId
  );
}
