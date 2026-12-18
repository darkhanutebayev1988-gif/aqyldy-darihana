import { Router } from "express";
import { db, queryAll, queryOne, runSql } from "./db";
import {
  authMiddleware,
  canManageUser,
  createSession,
  extractToken,
  getAccessibleClinicIds,
  getCreatableRoles,
  hashPassword,
  clientIp,
  clearLoginFailures,
  loadUserById,
  loginLockRemainingSec,
  recordLoginFailure,
  revokeAllSessions,
  revokeSession,
  validatePassword,
  verifyPassword,
  type AuthUser,
  type UserRole
} from "./auth";
import {
  activateForClinic,
  activeDrugIdsForScope,
  isClinicLevel,
  scopeActiveSql,
  setActivation
} from "./activation";
import {
  excelImportAdapter,
  isloApiAdapter,
  type SanitizedPrescriptionRow,
  type SanitizedStockRow
} from "./adapters";

export const apiRouter = Router();

function daysUntil(dateStr: string): number {
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  const target = new Date(dateStr);
  target.setHours(0, 0, 0, 0);
  return Math.ceil((target.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
}

function clinicPlaceholders(ids: number[]): string {
  return ids.length > 0 ? ids.map(() => "?").join(",") : "-1";
}

function computeDrugReservationSummary(clinicIds: number[]) {
  if (clinicIds.length === 0) return [];
  const ph = clinicPlaceholders(clinicIds);

  const stockRows = queryAll<{
    clinic_id: number;
    drug_id: number;
    total_stock: number;
  }>(
    `SELECT clinic_id, drug_id, COALESCE(SUM(packs), 0) AS total_stock
     FROM stock_batches
     WHERE clinic_id IN (${ph}) AND packs > 0
     GROUP BY clinic_id, drug_id`,
    ...clinicIds
  );

  const quotaRows = queryAll<{
    clinic_id: number;
    drug_id: number;
    planned_annual: number;
    planned_supp: number;
    reserved_packs: number;
    active_patients: number;
  }>(
    `SELECT clinic_id, drug_id,
            COALESCE(SUM(CASE WHEN request_type = 'annual_main' AND status != 'cancelled' THEN planned_packs ELSE 0 END), 0) AS planned_annual,
            COALESCE(SUM(CASE WHEN request_type = 'midyear_supp' AND status != 'cancelled' THEN planned_packs ELSE 0 END), 0) AS planned_supp,
            COALESCE(SUM(CASE WHEN status != 'cancelled' THEN reserved_packs ELSE 0 END), 0) AS reserved_packs,
            COUNT(DISTINCT CASE WHEN status != 'cancelled' THEN patient_code END) AS active_patients
     FROM quotas
     WHERE clinic_id IN (${ph})
     GROUP BY clinic_id, drug_id`,
    ...clinicIds
  );

  const rxRows = queryAll<{
    clinic_id: number;
    drug_id: number;
    consumed_planned: number;
    consumed_unplanned: number;
    unplanned_patients: number;
  }>(
    `SELECT clinic_id, drug_id,
            COALESCE(SUM(CASE WHEN classification = 'planned' AND status != 'Отменен' THEN packs ELSE 0 END), 0) AS consumed_planned,
            COALESCE(SUM(CASE WHEN classification = 'unplanned' AND status != 'Отменен' THEN packs ELSE 0 END), 0) AS consumed_unplanned,
            COUNT(DISTINCT CASE WHEN classification = 'unplanned' AND status != 'Отменен' THEN patient_code END) AS unplanned_patients
     FROM prescriptions
     WHERE clinic_id IN (${ph})
     GROUP BY clinic_id, drug_id`,
    ...clinicIds
  );

  const drugs = queryAll<{
    id: number;
    mnn: string;
    description: string;
    packing: string;
    unit: string;
    unit_type: string;
    category: string;
    storage_temp: string;
    unit_price_kzt: number;
  }>("SELECT id, mnn, description, packing, unit, unit_type, category, storage_temp, unit_price_kzt FROM drugs");
  const drugMap = new Map(drugs.map((d) => [d.id, d]));

  const clinics = queryAll<{ id: number; code: string; name_kk: string; name_ru: string; oblast_id: number; city_id: number }>(
    `SELECT id, code, name_kk, name_ru, oblast_id, city_id FROM clinics WHERE id IN (${ph})`,
    ...clinicIds
  );
  const clinicMap = new Map(clinics.map((c) => [c.id, c]));

  const keySet = new Set<string>();
  const stockMap = new Map<string, number>();
  for (const s of stockRows) {
    const k = `${s.clinic_id}:${s.drug_id}`;
    keySet.add(k);
    stockMap.set(k, Number(s.total_stock));
  }
  const quotaMap = new Map<string, (typeof quotaRows)[number]>();
  for (const q of quotaRows) {
    const k = `${q.clinic_id}:${q.drug_id}`;
    keySet.add(k);
    quotaMap.set(k, q);
  }
  const rxMap = new Map<string, (typeof rxRows)[number]>();
  for (const r of rxRows) {
    const k = `${r.clinic_id}:${r.drug_id}`;
    keySet.add(k);
    rxMap.set(k, r);
  }

  const results = [];
  for (const key of keySet) {
    const [cidStr, didStr] = key.split(":");
    const clinic_id = Number(cidStr);
    const drug_id = Number(didStr);
    const drug = drugMap.get(drug_id);
    const clinic = clinicMap.get(clinic_id);
    if (!drug || !clinic) continue;

    const total_stock = stockMap.get(key) ?? 0;
    const q = quotaMap.get(key);
    const r = rxMap.get(key);

    const planned_annual = Number(q?.planned_annual ?? 0);
    const planned_supp = Number(q?.planned_supp ?? 0);
    const reserved_packs = Number(q?.reserved_packs ?? 0);
    const active_patients = Number(q?.active_patients ?? 0);
    const consumed_planned = Number(r?.consumed_planned ?? 0);
    const consumed_unplanned = Number(r?.consumed_unplanned ?? 0);
    const unplanned_patients = Number(r?.unplanned_patients ?? 0);

    const free_reserve = Math.max(0, total_stock - reserved_packs);
    const reserve_deficit = Math.max(0, reserved_packs - total_stock);
    // Suggested Mid-Year Supplemental = exact deficit for reserved planned patients + buffer for ongoing unplanned demand
    const suggested_supp_packs = Math.max(0, reserve_deficit + Math.ceil(consumed_unplanned * 0.5));
    const affected_planned_patients = reserve_deficit > 0 ? Math.min(active_patients, Math.max(1, Math.ceil(reserve_deficit / 6))) : 0;

    results.push({
      clinic_id,
      clinic_code: clinic.code,
      clinic_name_kk: clinic.name_kk,
      clinic_name_ru: clinic.name_ru,
      drug_id,
      mnn: drug.mnn,
      description: drug.description,
      packing: drug.packing,
      unit_type: drug.unit_type,
      category: drug.category,
      storage_temp: drug.storage_temp,
      unit_price_kzt: drug.unit_price_kzt,
      total_stock,
      reserved_packs,
      free_reserve,
      reserve_deficit,
      planned_annual,
      planned_supp,
      planned_total: planned_annual + planned_supp,
      consumed_planned,
      consumed_unplanned,
      active_patients,
      unplanned_patients,
      affected_planned_patients,
      suggested_supp_packs,
      suggested_supp_cost_kzt: suggested_supp_packs * drug.unit_price_kzt
    });
  }

  return results.sort((a, b) => b.reserve_deficit - a.reserve_deficit || b.consumed_unplanned - a.consumed_unplanned);
}

// ---------------- AUTH: FIRST-RUN SETUP, LOGIN, SESSIONS ----------------

function superadminConfigured(): boolean {
  const row = queryOne<{ cnt: number }>(
    "SELECT COUNT(*) AS cnt FROM users WHERE role = 'republic_admin' AND password_hash LIKE 'scrypt$%'"
  );
  return (row?.cnt ?? 0) > 0;
}

// One-time migration: legacy/demo accounts (non-scrypt hashes) lose their password and all sessions.
export function migrateLegacyCredentials(): void {
  runSql("UPDATE users SET password_hash = '' WHERE password_hash != '' AND password_hash NOT LIKE 'scrypt$%'");
}

apiRouter.get("/auth/setup-status", (_req, res) => {
  res.json({ needsSetup: !superadminConfigured() });
});

apiRouter.post("/auth/setup-superadmin", (req, res) => {
  if (superadminConfigured()) {
    res.status(403).json({ error: "Алғашқы баптау аяқталған / Первоначальная настройка уже завершена" });
    return;
  }
  const { full_name, username, password, confirm_password } = req.body ?? {};
  const uname = String(username ?? "").trim();
  const fname = String(full_name ?? "").trim();
  if (!fname || !uname) {
    res.status(400).json({ error: "Аты-жөні мен логин міндетті / ФИО и логин обязательны" });
    return;
  }
  if (!/^[A-Za-z0-9._-]{3,50}$/.test(uname)) {
    res.status(400).json({ error: "Логин: 3–50 таңба, латын әріптері, сандар, . _ - / Логин: 3–50 символов (латиница, цифры, . _ -)" });
    return;
  }
  const pwErr = validatePassword(password);
  if (pwErr) {
    res.status(400).json({ error: pwErr });
    return;
  }
  if (confirm_password !== undefined && confirm_password !== password) {
    res.status(400).json({ error: "Құпиясөздер сәйкес келмейді / Пароли не совпадают" });
    return;
  }

  db.exec("BEGIN IMMEDIATE");
  try {
    if (superadminConfigured()) {
      db.exec("ROLLBACK");
      res.status(403).json({ error: "Алғашқы баптау аяқталған / Первоначальная настройка уже завершена" });
      return;
    }
    const clash = queryOne<{ id: number; role: string }>("SELECT id, role FROM users WHERE LOWER(username) = LOWER(?)", uname);
    if (clash && clash.role !== "republic_admin") {
      db.exec("ROLLBACK");
      res.status(409).json({ error: "Мұндай логин бұрыннан бар / Такой логин уже существует" });
      return;
    }
    let userId: number;
    if (clash) {
      runSql("UPDATE users SET username = ?, full_name = ?, password_hash = ?, is_active = 1 WHERE id = ?", uname, fname, hashPassword(password), clash.id);
      userId = clash.id;
    } else {
      const existingSuper = queryOne<{ id: number }>("SELECT id FROM users WHERE role = 'republic_admin' ORDER BY id LIMIT 1");
      if (existingSuper) {
        runSql("UPDATE users SET username = ?, full_name = ?, password_hash = ?, is_active = 1 WHERE id = ?", uname, fname, hashPassword(password), existingSuper.id);
        userId = existingSuper.id;
      } else {
        userId = Number(
          runSql(
            "INSERT INTO users (username, password_hash, full_name, role, is_active) VALUES (?, ?, ?, 'republic_admin', 1)",
            uname,
            hashPassword(password),
            fname
          ).lastInsertRowid
        );
      }
    }
    db.exec("COMMIT");
    const user = loadUserById(userId)!;
    res.status(201).json({ token: createSession(user.id), user });
  } catch (err) {
    db.exec("ROLLBACK");
    res.status(500).json({ error: "Баптау кезінде қате / Ошибка настройки" });
  }
});

apiRouter.post("/auth/login", (req, res) => {
  const { username, password } = req.body ?? {};
  if (!username || !password) {
    res.status(400).json({ error: "Логин мен құпиясөз қажет / Нужны логин и пароль" });
    return;
  }
  const loginName = String(username).trim();
  const ip = clientIp(req);
  const lockedSec = loginLockRemainingSec(loginName, ip);
  if (lockedSec > 0) {
    const mins = Math.max(1, Math.ceil(lockedSec / 60));
    res.setHeader("Retry-After", String(lockedSec));
    res.status(429).json({
      error: `Тым көп сәтсіз әрекет. Кіру ${mins} минутқа бұғатталды. Кейінірек қайталап көріңіз. / Слишком много неудачных попыток. Вход заблокирован на ${mins} мин. Повторите позже.`,
      retryAfterSec: lockedSec
    });
    return;
  }
  const row = queryOne<{ id: number; password_hash: string; is_active: number }>(
    "SELECT id, password_hash, is_active FROM users WHERE LOWER(username) = LOWER(?)",
    loginName
  );
  if (!row || !verifyPassword(String(password), row.password_hash)) {
    const locked = recordLoginFailure(loginName, ip);
    res.status(401).json({ error: "Логин немесе құпиясөз қате / Неверный логин или пароль" });
    return;
  }
  clearLoginFailures(loginName, ip);
  if (!row.is_active) {
    res.status(403).json({ error: "Бұл аккаунт бұғатталған / Аккаунт заблокирован" });
    return;
  }
  const user = loadUserById(row.id)!;
  res.json({ token: createSession(user.id), user });
});

apiRouter.post("/auth/logout", authMiddleware, (req, res) => {
  const token = extractToken(req);
  if (token) revokeSession(token);
  res.json({ ok: true });
});

apiRouter.post("/auth/change-password", authMiddleware, (req, res) => {
  const user = req.user!;
  const { current_password, new_password, confirm_password } = req.body ?? {};
  const row = queryOne<{ password_hash: string }>("SELECT password_hash FROM users WHERE id = ?", user.id);
  if (!row || !verifyPassword(String(current_password ?? ""), row.password_hash)) {
    res.status(400).json({ error: "Ағымдағы құпиясөз қате / Текущий пароль неверный" });
    return;
  }
  const pwErr = validatePassword(new_password);
  if (pwErr) {
    res.status(400).json({ error: pwErr });
    return;
  }
  if (confirm_password !== undefined && confirm_password !== new_password) {
    res.status(400).json({ error: "Құпиясөздер сәйкес келмейді / Пароли не совпадают" });
    return;
  }
  runSql("UPDATE users SET password_hash = ? WHERE id = ?", hashPassword(new_password), user.id);
  // Keep current session, revoke other sessions of this user
  revokeAllSessions(user.id, req.sessionTokenHash);
  res.json({ ok: true });
});

apiRouter.get("/auth/me", authMiddleware, (req, res) => {
  const user = req.user!;
  const clinicIds = getAccessibleClinicIds(user);
  const ph = clinicPlaceholders(clinicIds);
  const clinics = queryAll(
    `SELECT id, city_id, oblast_id, code, name_kk, name_ru, is_pilot FROM clinics WHERE id IN (${ph}) ORDER BY is_pilot DESC, id ASC`,
    ...clinicIds
  );
  const oblasts =
    user.role === "republic_admin"
      ? queryAll("SELECT * FROM oblasts ORDER BY id")
      : user.oblast_id
        ? queryAll("SELECT * FROM oblasts WHERE id = ?", user.oblast_id)
        : [];
  const cities =
    user.role === "republic_admin"
      ? queryAll("SELECT * FROM cities ORDER BY id")
      : user.role === "oblast_admin" && user.oblast_id
        ? queryAll("SELECT * FROM cities WHERE oblast_id = ? ORDER BY id", user.oblast_id)
        : user.city_id
          ? queryAll("SELECT * FROM cities WHERE id = ?", user.city_id)
          : [];
  res.json({
    user,
    creatableRoles: getCreatableRoles(user.role),
    clinics,
    oblasts,
    cities
  });
});


// ---------------- ORGANIZATIONS (oblasts / cities / clinics) ----------------

apiRouter.get("/orgs", authMiddleware, (req, res) => {
  const user = req.user!;
  const oblasts = queryAll("SELECT * FROM oblasts ORDER BY name_kk");
  const cities = queryAll("SELECT * FROM cities ORDER BY name_kk");
  const clinics = queryAll("SELECT * FROM clinics ORDER BY is_pilot DESC, name_kk");
  res.json({
    oblasts,
    cities,
    clinics,
    canManage: ["republic_admin", "oblast_admin", "city_admin"].includes(user.role)
  });
});

apiRouter.post("/orgs/oblasts", authMiddleware, (req, res) => {
  if (req.user!.role !== "republic_admin") {
    res.status(403).json({ error: "Облысты тек Республикалық админ қоса алады / Область может добавить только республиканский админ" });
    return;
  }
  const name_kk = String(req.body?.name_kk ?? "").trim();
  const name_ru = String(req.body?.name_ru ?? name_kk).trim();
  if (!name_kk) {
    res.status(400).json({ error: "Атауы міндетті / Название обязательно" });
    return;
  }
  const code = String(req.body?.code ?? "").trim().toUpperCase() || `OBL${Date.now().toString(36).toUpperCase()}`;
  try {
    const ins = runSql("INSERT INTO oblasts (code, name_kk, name_ru) VALUES (?, ?, ?)", code, name_kk, name_ru);
    res.status(201).json({ id: Number(ins.lastInsertRowid) });
  } catch {
    res.status(409).json({ error: "Мұндай код бұрыннан бар / Такой код уже существует" });
  }
});

apiRouter.post("/orgs/cities", authMiddleware, (req, res) => {
  const user = req.user!;
  if (!["republic_admin", "oblast_admin"].includes(user.role)) {
    res.status(403).json({ error: "Қала/ауданды қосуға құқығыңыз жоқ / Нет прав добавлять город/район" });
    return;
  }
  const oblastId = user.role === "oblast_admin" ? user.oblast_id : Number(req.body?.oblast_id);
  const name_kk = String(req.body?.name_kk ?? "").trim();
  const name_ru = String(req.body?.name_ru ?? name_kk).trim();
  if (!oblastId || !name_kk) {
    res.status(400).json({ error: "Облыс пен атауы міндетті / Нужны область и название" });
    return;
  }
  const ins = runSql("INSERT INTO cities (oblast_id, name_kk, name_ru) VALUES (?, ?, ?)", oblastId, name_kk, name_ru);
  res.status(201).json({ id: Number(ins.lastInsertRowid) });
});

apiRouter.post("/orgs/clinics", authMiddleware, (req, res) => {
  const user = req.user!;
  if (!["republic_admin", "oblast_admin", "city_admin"].includes(user.role)) {
    res.status(403).json({ error: "Емхананы қосуға құқығыңыз жоқ / Нет прав добавлять поликлинику" });
    return;
  }
  const cityId = user.role === "city_admin" ? user.city_id : Number(req.body?.city_id);
  const name_kk = String(req.body?.name_kk ?? "").trim();
  const name_ru = String(req.body?.name_ru ?? name_kk).trim();
  if (!cityId || !name_kk) {
    res.status(400).json({ error: "Қала/аудан мен атауы міндетті / Нужны город/район и название" });
    return;
  }
  const city = queryOne<{ id: number; oblast_id: number }>("SELECT id, oblast_id FROM cities WHERE id = ?", cityId);
  if (!city) {
    res.status(400).json({ error: "Қала/аудан табылмады / Город/район не найден" });
    return;
  }
  if (user.role === "oblast_admin" && city.oblast_id !== user.oblast_id) {
    res.status(403).json({ error: "Бұл қала/аудан сіздің облысыңызда емес / Этот город/район не в вашей области" });
    return;
  }
  let code = String(req.body?.code ?? "").trim().toUpperCase();
  if (!code) code = `ORG${Date.now().toString(36).toUpperCase()}`;
  try {
    const ins = runSql(
      "INSERT INTO clinics (city_id, oblast_id, code, name_kk, name_ru, is_pilot) VALUES (?, ?, ?, ?, ?, 0)",
      city.id,
      city.oblast_id,
      code,
      name_kk,
      name_ru
    );
    res.status(201).json({ id: Number(ins.lastInsertRowid), code });
  } catch {
    res.status(409).json({ error: "Мұндай код бұрыннан бар / Такой код уже существует" });
  }
});


// ---------------- CATALOG / DIRECTORY WITH CHECKBOX ACTIVATION ----------------

function canEditCatalog(user: AuthUser): boolean {
  return user.role !== "doctor";
}

apiRouter.get("/catalog", authMiddleware, (req, res) => {
  const user = req.user!;
  const scope = scopeActiveSql(user, "d");
  const items = queryAll<{
    id: number;
    mnn: string;
    description: string;
    packing: string;
    unit_type: string;
    category: string;
    storage_temp: string;
    therapeutic_group: string;
    nosology: string;
    icd10_default: string;
    is_custom: number;
    global_active: number;
    is_active: number;
  }>(
    `SELECT d.id, d.mnn, d.description, d.packing, d.unit_type, d.category, d.storage_temp,
            d.therapeutic_group, d.nosology, d.icd10_default, d.is_custom,
            d.trade_names, d.is_active AS global_active, ${scope} AS is_active
     FROM drugs d
     ORDER BY d.therapeutic_group, d.mnn, d.description`
  );
  res.json({
    items,
    total: items.length,
    selected: items.filter((i) => Number(i.is_active) === 1).length,
    scope: isClinicLevel(user) ? "clinic" : user.role,
    clinic_id: isClinicLevel(user) ? user.clinic_id : null,
    canEdit: canEditCatalog(user)
  });
});

apiRouter.patch("/catalog/:id/toggle", authMiddleware, (req, res) => {
  const user = req.user!;
  if (!canEditCatalog(user)) {
    res.status(403).json({ error: "Дәрігер анықтамалықты өзгерте алмайды / Врач не может изменять справочник" });
    return;
  }
  const id = Number(req.params.id);
  const drug = queryOne<{ id: number }>("SELECT id FROM drugs WHERE id = ?", id);
  if (!drug) {
    res.status(404).json({ error: "Позиция табылмады / Позиция не найдена" });
    return;
  }
  let active: boolean;
  if (typeof req.body?.is_active === "boolean" || typeof req.body?.is_active === "number") {
    active = Boolean(Number(req.body.is_active));
  } else {
    const cur = queryOne<{ a: number }>(`SELECT ${scopeActiveSql(user, "d")} AS a FROM drugs d WHERE d.id = ?`, id);
    active = !(cur && Number(cur.a) === 1);
  }
  setActivation(user, [id], active);
  res.json({ ok: true, id, is_active: active ? 1 : 0 });
});

apiRouter.post("/catalog/bulk-toggle", authMiddleware, (req, res) => {
  const user = req.user!;
  if (!canEditCatalog(user)) {
    res.status(403).json({ error: "Дәрігер анықтамалықты өзгерте алмайды / Врач не может изменять справочник" });
    return;
  }
  const ids: number[] = Array.isArray(req.body?.ids) ? req.body.ids.map((x: unknown) => Number(x)).filter((x: number) => x > 0) : [];
  if (ids.length === 0) {
    res.status(400).json({ error: "Позициялар таңдалмаған / Не выбраны позиции" });
    return;
  }
  const active = Boolean(req.body?.is_active);
  const changed = setActivation(user, ids, active);
  res.json({ ok: true, changed, is_active: active ? 1 : 0 });
});

apiRouter.post("/catalog", authMiddleware, (req, res) => {
  const user = req.user!;
  if (!canEditCatalog(user)) {
    res.status(403).json({ error: "Дәрігер анықтамалықты өзгерте алмайды / Врач не может изменять справочник" });
    return;
  }
  const b = req.body ?? {};
  const mnn = String(b.mnn ?? "").trim();
  const description = String(b.description ?? "").trim();
  if (!mnn || !description) {
    res.status(400).json({ error: "МНН және доза/форма міндетті / Нужны МНН и дозировка/форма" });
    return;
  }
  const category = ["drug", "vaccine", "medical_device", "consumable"].includes(b.category) ? b.category : "drug";
  const unit = ["Упаковка", "Доза", "Штука", "Флакон", "Шприц"].includes(b.unit_type) ? b.unit_type : "Упаковка";
  const storage = String(b.storage_temp ?? "").trim() || (category === "vaccine" ? "+2..+8°C" : "+15..+25°C");
  const groupKk = String(b.group_kk ?? "").trim();
  const groupRu = String(b.group_ru ?? groupKk).trim();
  const group = groupKk ? `${groupKk}||${groupRu}` : "Басқа / Қосымша||Прочее / Дополнительно";
  const dup = queryOne<{ id: number }>("SELECT id FROM drugs WHERE LOWER(mnn) = LOWER(?) AND LOWER(description) = LOWER(?)", mnn, description);
  if (dup) {
    res.status(409).json({ error: "Мұндай позиция анықтамалықта бұрыннан бар / Такая позиция уже есть в справочнике", id: dup.id });
    return;
  }
  const ins = runSql(
    `INSERT INTO drugs (mnn, description, packing, unit, unit_type, category, storage_temp, attributes_json, unit_price_kzt, icd10_default, therapeutic_group, nosology, is_active, is_custom, trade_names)
     VALUES (?, ?, ?, ?, ?, ?, ?, '{}', ?, ?, ?, ?, 0, 1, ?)`,
    mnn,
    description,
    String(b.packing ?? "").trim() || "№1",
    unit,
    unit,
    category,
    storage,
    Math.max(0, Number(b.unit_price_kzt) || 0),
    String(b.nosology ?? "").trim(),
    group,
    String(b.nosology ?? "").trim(),
    String(b.trade_names ?? "").trim()
  );
  const id = Number(ins.lastInsertRowid);
  if (b.is_active) setActivation(user, [id], true);
  res.status(201).json({ ok: true, id });
});

// ---------------- USER MANAGEMENT (HIERARCHICAL 7-ROLE RBAC) ----------------

apiRouter.get("/users", authMiddleware, (req, res) => {
  const actor = req.user!;
  let sql = `SELECT u.id, u.username, u.full_name, u.role, u.oblast_id, u.city_id, u.clinic_id,
                    u.specialty, u.is_active, u.created_at,
                    CASE WHEN u.password_hash LIKE 'scrypt$%' THEN 1 ELSE 0 END AS has_password,
                    o.name_kk AS oblast_name_kk, c.name_kk AS city_name_kk,
                    cl.name_kk AS clinic_name_kk, cl.code AS clinic_code
             FROM users u
             LEFT JOIN oblasts o ON o.id = u.oblast_id
             LEFT JOIN cities c ON c.id = u.city_id
             LEFT JOIN clinics cl ON cl.id = u.clinic_id`;
  const params: unknown[] = [];

  if (actor.role === "oblast_admin" && actor.oblast_id) {
    sql += " WHERE u.oblast_id = ?";
    params.push(actor.oblast_id);
  } else if (actor.role === "city_admin" && actor.city_id) {
    sql += " WHERE u.city_id = ?";
    params.push(actor.city_id);
  } else if (actor.clinic_id) {
    sql += " WHERE u.clinic_id = ?";
    params.push(actor.clinic_id);
  }
  sql += " ORDER BY u.id ASC";

  const users = queryAll<AuthUser>(sql, ...params).map((u) => ({
    ...u,
    canManage: canManageUser(actor, u)
  }));
  res.json({ users, creatableRoles: getCreatableRoles(actor.role) });
});

apiRouter.post("/users", authMiddleware, (req, res) => {
  const actor = req.user!;
  const { username, password, full_name, role, oblast_id, city_id, clinic_id, specialty } = req.body ?? {};
  const creatable = getCreatableRoles(actor.role);

  if (!creatable.includes(role as UserRole)) {
    res.status(403).json({ error: "Бұл рөлді ашуға құқығыңыз жоқ / Not authorized to create this role" });
    return;
  }
  const uname = String(username ?? "").trim();
  if (!uname || !String(full_name ?? "").trim()) {
    res.status(400).json({ error: "Логин мен аты-жөні міндетті / Логин и ФИО обязательны" });
    return;
  }
  const pwErr = validatePassword(password);
  if (pwErr) {
    res.status(400).json({ error: pwErr });
    return;
  }

  // Resolve organization and enforce jurisdiction scoping
  let targetClinic = clinic_id ? Number(clinic_id) : null;
  let targetCity = city_id ? Number(city_id) : null;
  let targetOblast = oblast_id ? Number(oblast_id) : null;

  if (targetClinic) {
    const cl = queryOne<{ city_id: number; oblast_id: number }>("SELECT city_id, oblast_id FROM clinics WHERE id = ?", targetClinic);
    if (!cl) {
      res.status(400).json({ error: "Емхана табылмады / Поликлиника не найдена" });
      return;
    }
    targetCity = cl.city_id;
    targetOblast = cl.oblast_id;
  } else if (targetCity) {
    const ct = queryOne<{ oblast_id: number }>("SELECT oblast_id FROM cities WHERE id = ?", targetCity);
    if (!ct) {
      res.status(400).json({ error: "Қала/аудан табылмады" });
      return;
    }
    targetOblast = ct.oblast_id;
  }

  if (actor.role === "oblast_admin") targetOblast = actor.oblast_id;
  if (actor.role === "city_admin") {
    targetOblast = actor.oblast_id;
    targetCity = actor.city_id;
  }
  if (actor.role === "clinic_admin" || actor.role === "clinic_leadership") {
    targetOblast = actor.oblast_id;
    targetCity = actor.city_id;
    targetClinic = actor.clinic_id;
  }

  const clinicLevel = ["clinic_leadership", "clinic_admin", "pharmacist", "doctor"].includes(role);
  if (clinicLevel && !targetClinic) {
    res.status(400).json({ error: "Емхананы таңдаңыз / Выберите поликлинику" });
    return;
  }
  if (role === "city_admin" && !targetCity) {
    res.status(400).json({ error: "Қала/ауданды таңдаңыз / Выберите город/район" });
    return;
  }
  if (role === "oblast_admin" && !targetOblast) {
    res.status(400).json({ error: "Облысты таңдаңыз / Выберите область" });
    return;
  }
  if (actor.role === "oblast_admin" && targetClinic) {
    const ok = queryOne<{ id: number }>("SELECT id FROM clinics WHERE id = ? AND oblast_id = ?", targetClinic, actor.oblast_id);
    if (!ok) {
      res.status(403).json({ error: "Бұл емхана сіздің облысыңызда емес" });
      return;
    }
  }
  if (actor.role === "city_admin" && targetClinic) {
    const ok = queryOne<{ id: number }>("SELECT id FROM clinics WHERE id = ? AND city_id = ?", targetClinic, actor.city_id);
    if (!ok) {
      res.status(403).json({ error: "Бұл емхана сіздің қалаңызда емес" });
      return;
    }
  }

  try {
    const inserted = runSql(
      `INSERT INTO users (username, password_hash, full_name, role, oblast_id, city_id, clinic_id, specialty, is_active, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
      uname,
      hashPassword(String(password)),
      String(full_name).trim(),
      role,
      targetOblast ?? null,
      role === "oblast_admin" ? null : targetCity ?? null,
      clinicLevel ? targetClinic : null,
      specialty ? String(specialty).trim() : null,
      actor.id
    );
    const created = loadUserById(Number(inserted.lastInsertRowid));
    res.status(201).json({ user: created });
  } catch (err) {
    res.status(409).json({ error: "Мұндай логин бұрыннан бар / Такой логин уже существует" });
  }
});

apiRouter.patch("/users/:id/toggle-active", authMiddleware, (req, res) => {
  const actor = req.user!;
  const targetId = Number(req.params.id);
  const target = loadUserById(targetId);
  if (!target) {
    res.status(404).json({ error: "Пайдаланушы табылмады" });
    return;
  }
  if (!canManageUser(actor, target)) {
    res.status(403).json({ error: "Бұл пайдаланушыны басқаруға құқығыңыз жоқ" });
    return;
  }
  const nextActive = target.is_active ? 0 : 1;
  runSql("UPDATE users SET is_active = ? WHERE id = ?", nextActive, targetId);
  if (!nextActive) revokeAllSessions(targetId);
  res.json({ user: loadUserById(targetId), sessionsRevoked: !nextActive });
});

apiRouter.post("/users/:id/reset-password", authMiddleware, (req, res) => {
  const actor = req.user!;
  const targetId = Number(req.params.id);
  const target = loadUserById(targetId);
  if (!target) {
    res.status(404).json({ error: "Пайдаланушы табылмады" });
    return;
  }
  if (!canManageUser(actor, target)) {
    res.status(403).json({ error: "Бұл пайдаланушының құпиясөзін өзгертуге құқығыңыз жоқ" });
    return;
  }
  const { new_password } = req.body ?? {};
  const pwErr = validatePassword(new_password);
  if (pwErr) {
    res.status(400).json({ error: pwErr });
    return;
  }
  runSql("UPDATE users SET password_hash = ? WHERE id = ?", hashPassword(new_password), targetId);
  revokeAllSessions(targetId);
  res.json({ ok: true, user: loadUserById(targetId) });
});

// ---------------- EXECUTIVE DASHBOARD & CLINICAL DYNAMICS ----------------

apiRouter.get("/dashboard", authMiddleware, (req, res) => {
  const user = req.user!;
  const clinicIds = getAccessibleClinicIds(user);
  const ph = clinicPlaceholders(clinicIds);

  const rxStats = queryOne<{
    total: number;
    planned: number;
    unplanned: number;
    cancelled: number;
  }>(
    `SELECT COUNT(*) AS total,
            COALESCE(SUM(CASE WHEN classification = 'planned' THEN 1 ELSE 0 END), 0) AS planned,
            COALESCE(SUM(CASE WHEN classification = 'unplanned' THEN 1 ELSE 0 END), 0) AS unplanned,
            COALESCE(SUM(CASE WHEN status = 'Отменен' THEN 1 ELSE 0 END), 0) AS cancelled
     FROM prescriptions
     WHERE clinic_id IN (${ph})`,
    ...clinicIds
  ) ?? { total: 0, planned: 0, unplanned: 0, cancelled: 0 };

  const batches = queryAll<{
    id: number;
    clinic_id: number;
    packs: number;
    unit_price_kzt: number;
    expiry_date: string;
  }>(`SELECT id, clinic_id, packs, unit_price_kzt, expiry_date FROM stock_batches WHERE clinic_id IN (${ph}) AND packs > 0`, ...clinicIds);

  let expiringRedValueKzt = 0;
  let expiringAmberValueKzt = 0;
  let expiringRedPacks = 0;
  let expiringAmberPacks = 0;
  const clinicRiskMap = new Map<number, number>();

  for (const b of batches) {
    const d = daysUntil(b.expiry_date);
    const val = b.packs * b.unit_price_kzt;
    if (d <= 30) {
      expiringRedValueKzt += val;
      expiringRedPacks += b.packs;
      clinicRiskMap.set(b.clinic_id, (clinicRiskMap.get(b.clinic_id) ?? 0) + val);
    } else if (d <= 90) {
      expiringAmberValueKzt += val;
      expiringAmberPacks += b.packs;
      clinicRiskMap.set(b.clinic_id, (clinicRiskMap.get(b.clinic_id) ?? 0) + val);
    }
  }

  const redistStats = queryOne<{
    saved_kzt: number;
    pending_savings_kzt: number;
    redistributed_packs: number;
    pending_count: number;
  }>(
    `SELECT COALESCE(SUM(CASE WHEN status = 'completed' THEN estimated_savings_kzt ELSE 0 END), 0) AS saved_kzt,
            COALESCE(SUM(CASE WHEN status IN ('pending', 'approved') THEN estimated_savings_kzt ELSE 0 END), 0) AS pending_savings_kzt,
            COALESCE(SUM(CASE WHEN status = 'completed' THEN packs ELSE 0 END), 0) AS redistributed_packs,
            COALESCE(SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END), 0) AS pending_count
     FROM redistributions
     WHERE from_clinic_id IN (${ph}) OR to_clinic_id IN (${ph})`,
    ...clinicIds,
    ...clinicIds
  ) ?? { saved_kzt: 0, pending_savings_kzt: 0, redistributed_packs: 0, pending_count: 0 };

  const reservationSummary = computeDrugReservationSummary(clinicIds);
  const totalStockPacks = reservationSummary.reduce((s, r) => s + r.total_stock, 0);
  const totalReservedPacks = reservationSummary.reduce((s, r) => s + r.reserved_packs, 0);
  const totalFreeReservePacks = reservationSummary.reduce((s, r) => s + r.free_reserve, 0);
  const criticalDeficitsCount = reservationSummary.filter((r) => r.reserve_deficit > 0).length;
  const totalSuppCostKzt = reservationSummary.reduce((s, r) => s + r.suggested_supp_cost_kzt, 0);

  // Per-clinic summary table
  const clinics = queryAll<{ id: number; code: string; name_kk: string; name_ru: string; oblast_id: number; oblast_name_kk: string }>(
    `SELECT c.id, c.code, c.name_kk, c.name_ru, c.oblast_id, o.name_kk AS oblast_name_kk
     FROM clinics c JOIN oblasts o ON o.id = c.oblast_id
     WHERE c.id IN (${ph}) ORDER BY c.is_pilot DESC, c.id ASC`,
    ...clinicIds
  );

  const clinicBreakdown = clinics.map((c) => {
    const rows = reservationSummary.filter((r) => r.clinic_id === c.id);
    const cRx = queryOne<{ total: number; unplanned: number }>(
      "SELECT COUNT(*) AS total, COALESCE(SUM(CASE WHEN classification = 'unplanned' THEN 1 ELSE 0 END), 0) AS unplanned FROM prescriptions WHERE clinic_id = ?",
      c.id
    ) ?? { total: 0, unplanned: 0 };
    const cSave = queryOne<{ s: number }>(
      "SELECT COALESCE(SUM(estimated_savings_kzt), 0) AS s FROM redistributions WHERE status = 'completed' AND (from_clinic_id = ? OR to_clinic_id = ?)",
      c.id,
      c.id
    )?.s ?? 0;

    return {
      clinic_id: c.id,
      code: c.code,
      name_kk: c.name_kk,
      name_ru: c.name_ru,
      oblast_name_kk: c.oblast_name_kk,
      total_stock: rows.reduce((s, r) => s + r.total_stock, 0),
      reserved_packs: rows.reduce((s, r) => s + r.reserved_packs, 0),
      free_reserve: rows.reduce((s, r) => s + r.free_reserve, 0),
      deficit_drugs: rows.filter((r) => r.reserve_deficit > 0).length,
      expiring_at_risk_kzt: clinicRiskMap.get(c.id) ?? 0,
      unplanned_pct: cRx.total > 0 ? Math.round((cRx.unplanned / cRx.total) * 100) : 0,
      savings_kzt: Number(cSave)
    };
  });

  // -------- CLINICAL & DISPENSARY DYNAMICS ANALYTICS --------
  // 1. Newly added patients trend (monthly growth by diagnosis/drug)
  const newPatientsTrend = queryAll<{
    month: string;
    new_patients: number;
    packs_used: number;
    top_diagnosis: string;
  }>(
    `SELECT substr(issue_date, 1, 7) AS month,
            COUNT(DISTINCT patient_code) AS new_patients,
            COALESCE(SUM(packs), 0) AS packs_used,
            MIN(diagnosis) AS top_diagnosis
     FROM prescriptions
     WHERE clinic_id IN (${ph}) AND classification = 'unplanned' AND status != 'Отменен'
     GROUP BY substr(issue_date, 1, 7)
     ORDER BY month ASC`,
    ...clinicIds
  );

  const newByDrug = queryAll<{
    drug_id: number;
    mnn: string;
    description: string;
    new_patients: number;
    packs_used: number;
  }>(
    `SELECT d.id AS drug_id, d.mnn, d.description,
            COUNT(DISTINCT p.patient_code) AS new_patients,
            COALESCE(SUM(p.packs), 0) AS packs_used
     FROM prescriptions p
     JOIN drugs d ON d.id = p.drug_id
     WHERE p.clinic_id IN (${ph}) AND p.classification = 'unplanned' AND p.status != 'Отменен'
     GROUP BY d.id
     ORDER BY new_patients DESC, packs_used DESC
     LIMIT 6`,
    ...clinicIds
  );

  // 2. Removed from D-register count + freed packs returned to Free Reserve
  const removalStats = queryOne<{
    removed_count: number;
    removed_freed_packs: number;
    total_freed_packs: number;
    open_releases_count: number;
  }>(
    `SELECT COALESCE(SUM(CASE WHEN cancel_reason = 'removed_d_register' THEN 1 ELSE 0 END), 0) AS removed_count,
            COALESCE(SUM(CASE WHEN cancel_reason = 'removed_d_register' THEN freed_packs ELSE 0 END), 0) AS removed_freed_packs,
            COALESCE(SUM(freed_packs), 0) AS total_freed_packs,
            COALESCE(SUM(CASE WHEN reallocation_status = 'open' THEN 1 ELSE 0 END), 0) AS open_releases_count
     FROM regimen_events
     WHERE clinic_id IN (${ph})`,
    ...clinicIds
  ) ?? { removed_count: 0, removed_freed_packs: 0, total_freed_packs: 0, open_releases_count: 0 };

  // 3. Top frequently canceled drugs with reason breakdown & "Себебін тексеру керек" alert
  const cancelByDrugRaw = queryAll<{
    drug_id: number;
    mnn: string;
    description: string;
    total_cancellations: number;
    freed_packs: number;
    adverse_effect: number;
    inefficacy: number;
    regimen_change: number;
    removed_d_register: number;
    transferred_clinic: number;
  }>(
    `SELECT d.id AS drug_id, d.mnn, d.description,
            COUNT(*) AS total_cancellations,
            COALESCE(SUM(e.freed_packs), 0) AS freed_packs,
            COALESCE(SUM(CASE WHEN e.cancel_reason = 'adverse_effect' THEN 1 ELSE 0 END), 0) AS adverse_effect,
            COALESCE(SUM(CASE WHEN e.cancel_reason = 'inefficacy' THEN 1 ELSE 0 END), 0) AS inefficacy,
            COALESCE(SUM(CASE WHEN e.cancel_reason = 'regimen_change' THEN 1 ELSE 0 END), 0) AS regimen_change,
            COALESCE(SUM(CASE WHEN e.cancel_reason = 'removed_d_register' THEN 1 ELSE 0 END), 0) AS removed_d_register,
            COALESCE(SUM(CASE WHEN e.cancel_reason = 'transferred_clinic' THEN 1 ELSE 0 END), 0) AS transferred_clinic
     FROM regimen_events e
     JOIN drugs d ON d.id = e.drug_id
     WHERE e.clinic_id IN (${ph}) AND e.event_type IN ('cancel', 'islo_cancelled')
     GROUP BY d.id
     ORDER BY total_cancellations DESC, freed_packs DESC`,
    ...clinicIds
  );

  const frequentlyCanceledDrugs = cancelByDrugRaw.map((row) => {
    const activePatients = queryOne<{ cnt: number }>(
      `SELECT COUNT(DISTINCT patient_code) AS cnt FROM quotas WHERE clinic_id IN (${ph}) AND drug_id = ?`,
      ...clinicIds,
      row.drug_id
    )?.cnt ?? 0;
    const denom = Math.max(activePatients + row.total_cancellations, 1);
    const cancel_rate_pct = Math.round((row.total_cancellations / denom) * 100);
    const needs_investigation = row.total_cancellations >= 3 || cancel_rate_pct >= 25;
    return {
      ...row,
      cancel_rate_pct,
      needs_investigation
    };
  });

  const openReleases = queryAll(
    `SELECT e.*, d.mnn, d.description, d.unit_type, c.name_kk AS clinic_name_kk, c.code AS clinic_code
     FROM regimen_events e
     JOIN drugs d ON d.id = e.drug_id
     JOIN clinics c ON c.id = e.clinic_id
     WHERE e.clinic_id IN (${ph}) AND e.reallocation_status = 'open'
     ORDER BY e.id DESC`,
    ...clinicIds
  );

  res.json({
    kpis: {
      totalPrescriptions: Number(rxStats.total),
      plannedPrescriptions: Number(rxStats.planned),
      unplannedPrescriptions: Number(rxStats.unplanned),
      plannedPct: rxStats.total > 0 ? Math.round((rxStats.planned / rxStats.total) * 100) : 0,
      unplannedPct: rxStats.total > 0 ? Math.round((rxStats.unplanned / rxStats.total) * 100) : 0,
      avoidedExpirySavingsKzt: Number(redistStats.saved_kzt),
      pendingSavingsKzt: Number(redistStats.pending_savings_kzt),
      redistributedPacks: Number(redistStats.redistributed_packs),
      pendingRedistributionsCount: Number(redistStats.pending_count),
      criticalDeficitsCount,
      expiringRedValueKzt,
      expiringAmberValueKzt,
      totalAtRiskKzt: expiringRedValueKzt + expiringAmberValueKzt,
      expiringRedPacks,
      expiringAmberPacks,
      totalStockPacks,
      totalReservedPacks,
      totalFreeReservePacks,
      totalSuppCostKzt
    },
    clinicBreakdown,
    clinicalDynamics: {
      newPatientsTrend,
      newByDrug,
      removedFromDRegisterCount: Number(removalStats.removed_count),
      removedFreedPacks: Number(removalStats.removed_freed_packs),
      totalFreedPacksAll: Number(removalStats.total_freed_packs),
      openReleasesCount: Number(removalStats.open_releases_count),
      frequentlyCanceledDrugs,
      openReleases
    }
  });
});

// ---------------- QUOTAS, RESERVATION (БРОНЬ / БОС ҚОР) & AUTO SUPPLEMENTAL ----------------

apiRouter.get("/quotas/analysis", authMiddleware, (req, res) => {
  const user = req.user!;
  const clinicIds = getAccessibleClinicIds(user);
  const ph = clinicPlaceholders(clinicIds);

  const summary = computeDrugReservationSummary(clinicIds);

  let quotaSql = `SELECT q.*, d.mnn, d.description, d.packing, d.unit_type, c.name_kk AS clinic_name_kk, c.code AS clinic_code
                  FROM quotas q
                  JOIN drugs d ON d.id = q.drug_id
                  JOIN clinics c ON c.id = q.clinic_id
                  WHERE q.clinic_id IN (${ph})`;
  const params: unknown[] = [...clinicIds];
  if (user.role === "doctor") {
    quotaSql += " AND q.doctor_name = ?";
    params.push(user.full_name);
  }
  quotaSql += " ORDER BY q.id DESC";
  const quotas = queryAll(quotaSql, ...params);

  const openReleases = queryAll(
    `SELECT e.*, d.mnn, d.description, d.unit_type, c.name_kk AS clinic_name_kk, c.code AS clinic_code
     FROM regimen_events e
     JOIN drugs d ON d.id = e.drug_id
     JOIN clinics c ON c.id = e.clinic_id
     WHERE e.clinic_id IN (${ph}) AND e.reallocation_status = 'open'
     ORDER BY e.id DESC`,
    ...clinicIds
  );

  const activeIds = activeDrugIdsForScope(user);
  const drugs = queryAll<{ id: number }>(
    `SELECT d.id, d.mnn, d.description, d.packing, d.unit_type, d.category, d.trade_names FROM drugs d WHERE ${scopeActiveSql(user, "d")} = 1 ORDER BY d.category, d.mnn`
  );

  res.json({
    summary: summary.filter((r) => activeIds.has(r.drug_id)),
    quotas,
    openReleases,
    drugs,
    activeCatalogCount: activeIds.size
  });
});

apiRouter.post("/quotas", authMiddleware, (req, res) => {
  const user = req.user!;
  const clinicIds = getAccessibleClinicIds(user);
  const clinicId = Number(req.body?.clinic_id) || user.clinic_id || clinicIds[0];
  if (!clinicIds.includes(clinicId)) {
    res.status(403).json({ error: "Бұл емханаға қолжетімділік жоқ" });
    return;
  }
  const { patient_code, doctor_name, drug_id, request_type, planned_packs, notes } = req.body ?? {};
  if (!patient_code || !drug_id || !planned_packs) {
    res.status(400).json({ error: "Науқас коды, дәрі және қаптама саны міндетті" });
    return;
  }
  const pPacks = Math.max(1, Number(planned_packs));
  const inserted = runSql(
    `INSERT INTO quotas (clinic_id, patient_code, doctor_name, drug_id, request_type, year, planned_packs, reserved_packs, status, notes)
     VALUES (?, ?, ?, ?, ?, 2026, ?, ?, 'active', ?)`,
    clinicId,
    String(patient_code).trim().toUpperCase(),
    String(doctor_name || user.full_name).trim(),
    Number(drug_id),
    request_type === "midyear_supp" ? "midyear_supp" : "annual_main",
    pPacks,
    pPacks,
    String(notes || "")
  );
  res.status(201).json({ id: Number(inserted.lastInsertRowid) });
});

// Log regimen change / cancellation -> automatically releases reserved packs to Free Reserve + generates suggestion!
apiRouter.post("/regimen-events", authMiddleware, (req, res) => {
  const user = req.user!;
  const clinicIds = getAccessibleClinicIds(user);
  const clinicId = Number(req.body?.clinic_id) || user.clinic_id || clinicIds[0];
  if (!clinicIds.includes(clinicId)) {
    res.status(403).json({ error: "Бұл емханаға қолжетімділік жоқ" });
    return;
  }

  const { quota_id, patient_code, drug_id, event_type, cancel_reason, reduce_by_packs, note } = req.body ?? {};
  if (!event_type || !["cancel", "dose_reduce", "dose_increase"].includes(event_type)) {
    res.status(400).json({ error: "Жарамсыз оқиға түрі" });
    return;
  }

  let targetQuota = quota_id
    ? queryOne<{ id: number; clinic_id: number; patient_code: string; drug_id: number; reserved_packs: number; doctor_name: string }>(
        "SELECT * FROM quotas WHERE id = ? AND clinic_id = ?",
        Number(quota_id),
        clinicId
      )
    : queryOne<{ id: number; clinic_id: number; patient_code: string; drug_id: number; reserved_packs: number; doctor_name: string }>(
        "SELECT * FROM quotas WHERE clinic_id = ? AND patient_code = ? AND drug_id = ? AND status != 'cancelled' ORDER BY id DESC LIMIT 1",
        clinicId,
        String(patient_code || "").trim(),
        Number(drug_id)
      );

  let freedPacks = 0;
  const resolvedDrugId = targetQuota ? targetQuota.drug_id : Number(drug_id);
  const resolvedPatientCode = targetQuota ? targetQuota.patient_code : String(patient_code || "UNLISTED");

  if (!resolvedDrugId) {
    res.status(400).json({ error: "Дәрі таңдалмаған" });
    return;
  }

  if (targetQuota) {
    if (event_type === "cancel") {
      freedPacks = Math.max(0, Number(targetQuota.reserved_packs));
      runSql("UPDATE quotas SET reserved_packs = 0, status = 'cancelled', updated_at = datetime('now') WHERE id = ?", targetQuota.id);
    } else if (event_type === "dose_reduce") {
      const delta = Math.min(Number(targetQuota.reserved_packs), Math.max(1, Number(reduce_by_packs || 2)));
      freedPacks = delta;
      runSql(
        "UPDATE quotas SET reserved_packs = MAX(0, reserved_packs - ?), status = 'reduced', updated_at = datetime('now') WHERE id = ?",
        delta,
        targetQuota.id
      );
    } else if (event_type === "dose_increase") {
      const inc = Math.max(1, Number(reduce_by_packs || 2));
      runSql(
        "UPDATE quotas SET reserved_packs = reserved_packs + ?, planned_packs = planned_packs + ?, updated_at = datetime('now') WHERE id = ?",
        inc,
        inc,
        targetQuota.id
      );
    }
  } else if (event_type === "cancel") {
    freedPacks = Math.max(0, Number(reduce_by_packs || 3));
  }

  // Build smart automatic reallocation suggestion
  let suggestedTarget = "Бос қорға қайтарылды (Свободный резерв)";
  if (freedPacks > 0) {
    const waitingLocal = queryOne<{ patient_code: string }>(
      `SELECT patient_code FROM prescriptions
       WHERE clinic_id = ? AND drug_id = ? AND classification = 'unplanned' AND status != 'Отменен'
       ORDER BY id DESC LIMIT 1`,
      clinicId,
      resolvedDrugId
    );
    if (waitingLocal) {
      suggestedTarget = `Жергілікті кезектегі өтінімнен тыс науқасқа (${waitingLocal.patient_code}) ${freedPacks} қаптама бөлу ұсынылады`;
    } else {
      const allClinicIds = queryAll<{ id: number }>("SELECT id FROM clinics WHERE id != ?", clinicId).map((c) => c.id);
      const otherSummary = computeDrugReservationSummary(allClinicIds).filter((r) => r.drug_id === resolvedDrugId && r.reserve_deficit > 0);
      if (otherSummary.length > 0) {
        const deficitClinic = otherSummary[0];
        suggestedTarget = `Емханада тапшылық жоқ — ${deficitClinic.clinic_name_kk} (тапшылық: ${deficitClinic.reserve_deficit} уп.) емханасына қайта бөлу ұсынылады`;
      }
    }
  }

  const inserted = runSql(
    `INSERT INTO regimen_events (clinic_id, patient_code, drug_id, doctor_name, event_type, cancel_reason, freed_packs, note, reallocation_status, suggested_target)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    clinicId,
    resolvedPatientCode,
    resolvedDrugId,
    user.full_name,
    event_type,
    String(cancel_reason || ""),
    freedPacks,
    String(note || ""),
    freedPacks > 0 ? "open" : "dismissed",
    suggestedTarget
  );

  res.status(201).json({
    id: Number(inserted.lastInsertRowid),
    freed_packs: freedPacks,
    suggested_target: suggestedTarget
  });
});

apiRouter.post("/regimen-events/:id/reallocate", authMiddleware, (req, res) => {
  const user = req.user!;
  const eventId = Number(req.params.id);
  const mode = req.body?.mode === "interclinic" ? "interclinic" : "local";

  const ev = queryOne<{
    id: number;
    clinic_id: number;
    drug_id: number;
    freed_packs: number;
    reallocation_status: string;
  }>("SELECT * FROM regimen_events WHERE id = ?", eventId);

  if (!ev || ev.reallocation_status !== "open") {
    res.status(404).json({ error: "Босатылған бронь табылмады немесе өңделген" });
    return;
  }

  if (mode === "local") {
    const waiting = queryOne<{ patient_code: string; doctor_name: string }>(
      `SELECT patient_code, doctor_name FROM prescriptions
       WHERE clinic_id = ? AND drug_id = ? AND classification = 'unplanned'
       ORDER BY id DESC LIMIT 1`,
      ev.clinic_id,
      ev.drug_id
    );
    const targetPatient = waiting?.patient_code || `WAIT-${ev.id}`;
    runSql(
      `INSERT INTO quotas (clinic_id, patient_code, doctor_name, drug_id, request_type, year, planned_packs, reserved_packs, status, notes)
       VALUES (?, ?, ?, ?, 'midyear_supp', 2026, ?, ?, 'active', ?)`,
      ev.clinic_id,
      targetPatient,
      waiting?.doctor_name || user.full_name,
      ev.drug_id,
      ev.freed_packs,
      ev.freed_packs,
      "Босатылған бронь есебінен қайта бөлінді"
    );
    runSql("UPDATE regimen_events SET reallocation_status = 'reallocated_local' WHERE id = ?", eventId);
    res.json({ ok: true, mode: "local", assigned_patient: targetPatient });
  } else {
    const allOther = queryAll<{ id: number }>("SELECT id FROM clinics WHERE id != ?", ev.clinic_id).map((c) => c.id);
    const deficit = computeDrugReservationSummary(allOther).find((r) => r.drug_id === ev.drug_id && r.reserve_deficit > 0);
    const toClinicId = deficit?.clinic_id ?? allOther[0];
    const drug = queryOne<{ unit_price_kzt: number }>("SELECT unit_price_kzt FROM drugs WHERE id = ?", ev.drug_id);
    const price = drug?.unit_price_kzt ?? 5000;
    runSql(
      `INSERT INTO redistributions (from_clinic_id, to_clinic_id, drug_id, packs, unit_price_kzt, estimated_savings_kzt, reason, status, requested_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?)`,
      ev.clinic_id,
      toClinicId,
      ev.drug_id,
      ev.freed_packs,
      price,
      ev.freed_packs * price,
      "Тоқтатылған рецепттен босаған бронь — емханааралық қайта бөлу",
      user.id
    );
    runSql("UPDATE regimen_events SET reallocation_status = 'reallocated_interclinic' WHERE id = ?", eventId);
    res.json({ ok: true, mode: "interclinic", to_clinic_id: toClinicId });
  }
});

// ---------------- STOCK & EXPIRY (EXTENSIBLE CATALOG) ----------------

apiRouter.get("/stock", authMiddleware, (req, res) => {
  const user = req.user!;
  const clinicIds = getAccessibleClinicIds(user);
  const ph = clinicPlaceholders(clinicIds);
  const category = req.query.category ? String(req.query.category) : "all";

  let sql = `SELECT sb.id, sb.clinic_id, sb.drug_id, sb.batch_number, sb.packs, sb.unit_price_kzt, sb.expiry_date,
                    COALESCE(sb.trade_name, '') AS trade_name, COALESCE(sb.manufacturer, '') AS manufacturer,
                    d.mnn, d.description, d.packing, d.unit_type, d.category, d.storage_temp, d.attributes_json,
                    c.code AS clinic_code, c.name_kk AS clinic_name_kk, c.name_ru AS clinic_name_ru
             FROM stock_batches sb
             JOIN drugs d ON d.id = sb.drug_id
             JOIN clinics c ON c.id = sb.clinic_id
             WHERE sb.clinic_id IN (${ph}) AND sb.packs > 0`;
  const params: unknown[] = [...clinicIds];
  if (category && category !== "all") {
    if (category === "medical_device") {
      sql += " AND d.category IN ('medical_device', 'consumable')";
    } else {
      sql += " AND d.category = ?";
      params.push(category);
    }
  }
  sql += " ORDER BY sb.expiry_date ASC";

  const rows = queryAll<{
    id: number;
    clinic_id: number;
    drug_id: number;
    batch_number: string;
    packs: number;
    unit_price_kzt: number;
    expiry_date: string;
    mnn: string;
    description: string;
    packing: string;
    unit_type: string;
    category: string;
    storage_temp: string;
    attributes_json: string;
    clinic_code: string;
    clinic_name_kk: string;
    clinic_name_ru: string;
  }>(sql, ...params);

  const summary = computeDrugReservationSummary(clinicIds);
  const resMap = new Map(summary.map((s) => [`${s.clinic_id}:${s.drug_id}`, s]));

  let redValueKzt = 0;
  let amberValueKzt = 0;
  let greenValueKzt = 0;

  const enriched = rows.map((r) => {
    const daysLeft = daysUntil(r.expiry_date);
    const alertLevel = daysLeft <= 30 ? "red" : daysLeft <= 90 ? "amber" : "green";
    const totalValueKzt = r.packs * r.unit_price_kzt;
    if (alertLevel === "red") redValueKzt += totalValueKzt;
    else if (alertLevel === "amber") amberValueKzt += totalValueKzt;
    else greenValueKzt += totalValueKzt;

    const rs = resMap.get(`${r.clinic_id}:${r.drug_id}`);
    return {
      ...r,
      days_left: daysLeft,
      alert_level: alertLevel,
      total_value_kzt: totalValueKzt,
      drug_total_stock: rs?.total_stock ?? r.packs,
      drug_reserved_packs: rs?.reserved_packs ?? 0,
      drug_free_reserve: rs?.free_reserve ?? r.packs
    };
  });

  const activeIds = activeDrugIdsForScope(user);
  const visibleBatches = enriched.filter((b) => activeIds.has(b.drug_id));
  const itemMap = new Map<string, any>();
  for (const b of visibleBatches) {
    const key = b.clinic_id + ":" + b.drug_id;
    let it = itemMap.get(key);
    if (!it) {
      const rs = resMap.get(key);
      const drugInfo = queryOne<{ trade_names: string }>("SELECT COALESCE(trade_names, '') AS trade_names FROM drugs WHERE id = ?", b.drug_id);
      it = {
        clinic_id: b.clinic_id,
        clinic_code: b.clinic_code,
        clinic_name_kk: b.clinic_name_kk,
        clinic_name_ru: b.clinic_name_ru,
        drug_id: b.drug_id,
        mnn: b.mnn,
        description: b.description,
        unit_type: b.unit_type,
        category: b.category,
        storage_temp: b.storage_temp,
        catalog_trade_names: drugInfo?.trade_names ?? "",
        total_stock: 0,
        reserved_packs: rs?.reserved_packs ?? 0,
        free_reserve: 0,
        reserve_deficit: rs?.reserve_deficit ?? 0,
        earliest_expiry: b.expiry_date,
        total_value_kzt: 0,
        batches: [] as any[]
      };
      itemMap.set(key, it);
    }
    it.total_stock += Number(b.packs);
    it.total_value_kzt += b.total_value_kzt;
    if (b.expiry_date < it.earliest_expiry) it.earliest_expiry = b.expiry_date;
    it.batches.push({
      id: b.id,
      batch_number: b.batch_number,
      expiry_date: b.expiry_date,
      quantity: Number(b.packs),
      packs: Number(b.packs),
      trade_name: (b as any).trade_name ?? "",
      manufacturer: (b as any).manufacturer ?? "",
      days_left: b.days_left,
      alert_level: b.alert_level,
      unit_price_kzt: b.unit_price_kzt
    });
  }
  for (const rs of summary) {
    const key = rs.clinic_id + ":" + rs.drug_id;
    if (!clinicIds.includes(rs.clinic_id) || itemMap.has(key) || !activeIds.has(rs.drug_id)) continue;
    if (category && category !== "all") {
      if (category === "medical_device" ? !["medical_device", "consumable"].includes(rs.category) : rs.category !== category) continue;
    }
    const drugInfo = queryOne<{ trade_names: string }>("SELECT COALESCE(trade_names, '') AS trade_names FROM drugs WHERE id = ?", rs.drug_id);
    itemMap.set(key, {
      clinic_id: rs.clinic_id, clinic_code: rs.clinic_code, clinic_name_kk: rs.clinic_name_kk, clinic_name_ru: rs.clinic_name_ru,
      drug_id: rs.drug_id, mnn: rs.mnn, description: rs.description, unit_type: rs.unit_type, category: rs.category, storage_temp: rs.storage_temp,
      catalog_trade_names: drugInfo?.trade_names ?? "", total_stock: 0, reserved_packs: rs.reserved_packs, free_reserve: rs.free_reserve,
      reserve_deficit: rs.reserve_deficit, earliest_expiry: null, total_value_kzt: 0, batches: []
    });
  }
  const items = Array.from(itemMap.values()).map((it) => {
    it.free_reserve = Math.max(0, it.total_stock - it.reserved_packs);
    const days = it.earliest_expiry ? daysUntil(it.earliest_expiry) : null;
    it.earliest_days_left = days;
    it.alert_level = days === null ? "green" : days <= 30 ? "red" : days <= 90 ? "amber" : "green";
    it.trade_breakdown = buildTradeBreakdown(it.batches);
    return it;
  }).sort((a, b) => a.mnn.localeCompare(b.mnn) || a.description.localeCompare(b.description));

  res.json({
    batches: visibleBatches,
    items,
    canEdit: canEditStock(user),
    activeCatalogCount: activeIds.size,
    totals: {
      redValueKzt,
      amberValueKzt,
      greenValueKzt,
      atRiskKzt: redValueKzt + amberValueKzt
    }
  });
});


// ---------------- STOCK BATCHES BY TRADE NAME (two-level breakdown) ----------------

interface StockBatchRow {
  id: number;
  clinic_id: number;
  drug_id: number;
  batch_number: string;
  packs: number;
  unit_price_kzt: number;
  expiry_date: string;
  trade_name: string;
  manufacturer: string;
  mnn: string;
  description: string;
  unit_type: string;
  clinic_code: string;
  clinic_name_kk: string;
  clinic_name_ru: string;
  [k: string]: unknown;
}

function buildTradeBreakdown(batches: Array<{ id: number; trade_name: string; manufacturer: string; batch_number: string; expiry_date: string; packs: number }>) {
  const groups = new Map<string, {
    trade_name: string;
    manufacturer: string;
    total_packs: number;
    earliest_expiry: string;
    batches: Array<{ id: number; batch_number: string; expiry_date: string; quantity: number; days_left: number; alert_level: string }>;
  }>();
  for (const b of batches) {
    const trade = (b.trade_name || "").trim();
    const manuf = (b.manufacturer || "").trim();
    const key = trade.toLowerCase() + "||" + manuf.toLowerCase();
    let g = groups.get(key);
    if (!g) {
      g = { trade_name: trade, manufacturer: manuf, total_packs: 0, earliest_expiry: b.expiry_date, batches: [] };
      groups.set(key, g);
    }
    const days = daysUntil(b.expiry_date);
    g.total_packs += Number(b.packs);
    if (b.expiry_date < g.earliest_expiry) g.earliest_expiry = b.expiry_date;
    g.batches.push({ id: b.id, batch_number: b.batch_number, expiry_date: b.expiry_date, quantity: Number(b.packs), days_left: days, alert_level: days <= 30 ? "red" : days <= 90 ? "amber" : "green" });
  }
  return Array.from(groups.values()).sort((a, b) => b.total_packs - a.total_packs || a.trade_name.localeCompare(b.trade_name));
}

function loadStockBatchRows(clinicIds: number[]): StockBatchRow[] {
  if (clinicIds.length === 0) return [];
  const ph = clinicPlaceholders(clinicIds);
  return queryAll<StockBatchRow>(
    "SELECT sb.id, sb.clinic_id, sb.drug_id, sb.batch_number, sb.packs, sb.unit_price_kzt, sb.expiry_date," +
      " COALESCE(sb.trade_name, '') AS trade_name, COALESCE(sb.manufacturer, '') AS manufacturer," +
      " d.mnn, d.description, d.unit_type, c.code AS clinic_code, c.name_kk AS clinic_name_kk, c.name_ru AS clinic_name_ru" +
      " FROM stock_batches sb JOIN drugs d ON d.id = sb.drug_id JOIN clinics c ON c.id = sb.clinic_id" +
      " WHERE sb.clinic_id IN (" + ph + ") AND sb.packs > 0 ORDER BY sb.expiry_date ASC",
    ...clinicIds
  );
}

function tradePillsForClinics(clinicIds: number[]): Map<string, Array<{ trade_name: string; manufacturer: string; packs: number }>> {
  const map = new Map<string, Array<{ trade_name: string; manufacturer: string; packs: number }>>();
  for (const b of loadStockBatchRows(clinicIds)) {
    const trade = (b.trade_name || "").trim();
    if (!trade) continue;
    const key = b.clinic_id + ":" + b.drug_id;
    const arr = map.get(key) ?? [];
    const hit = arr.find((x) => x.trade_name.toLowerCase() === trade.toLowerCase());
    if (hit) hit.packs += Number(b.packs);
    else arr.push({ trade_name: trade, manufacturer: (b.manufacturer || "").trim(), packs: Number(b.packs) });
    map.set(key, arr);
  }
  return map;
}

const STOCK_EDIT_ROLES = ["republic_admin", "oblast_admin", "city_admin", "clinic_leadership", "clinic_admin", "pharmacist"];

function canEditStock(user: AuthUser): boolean {
  return STOCK_EDIT_ROLES.includes(user.role);
}

function normalizeExpiryInput(v: unknown): string | null {
  const s = String(v ?? "").trim();
  const dmy = s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
  if (dmy) return dmy[3] + "-" + dmy[2].padStart(2, "0") + "-" + dmy[1].padStart(2, "0");
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  return null;
}

apiRouter.post("/stock/batches", authMiddleware, (req, res) => {
  const user = req.user!;
  if (!canEditStock(user)) {
    res.status(403).json({ error: "Қалдық қосуға құқығыңыз жоқ / Нет прав на добавление остатков" });
    return;
  }
  const clinicIds = getAccessibleClinicIds(user);
  const clinicId = Number(req.body?.clinic_id) || user.clinic_id || (clinicIds.length === 1 ? clinicIds[0] : 0);
  if (!clinicId || !clinicIds.includes(clinicId)) {
    res.status(403).json({ error: "Емхананы таңдаңыз немесе бұл емханаға құқығыңыз жоқ / Выберите поликлинику или нет доступа" });
    return;
  }
  const drugId = Number(req.body?.drug_id);
  const drug = drugId ? queryOne<{ id: number }>("SELECT id FROM drugs WHERE id = ?", drugId) : undefined;
  if (!drug) {
    res.status(400).json({ error: "Дәріні (МНН) таңдаңыз / Выберите препарат (МНН)" });
    return;
  }
  const quantity = Math.floor(Number(req.body?.quantity ?? req.body?.packs));
  if (!Number.isFinite(quantity) || quantity <= 0) {
    res.status(400).json({ error: "Саны 0-ден үлкен болуы керек / Количество должно быть больше 0" });
    return;
  }
  const expiry = normalizeExpiryInput(req.body?.expiry_date);
  if (!expiry) {
    res.status(400).json({ error: "Жарамдылық мерзімін көрсетіңіз / Укажите срок годности" });
    return;
  }
  const price = Math.max(0, Math.floor(Number(req.body?.unit_price_kzt) || 0)) ||
    (queryOne<{ unit_price_kzt: number }>("SELECT unit_price_kzt FROM drugs WHERE id = ?", drugId)?.unit_price_kzt ?? 0);
  const batchNumber = String(req.body?.batch_number ?? "").trim() || "MAN-" + Date.now().toString().slice(-6);
  const ins = runSql(
    "INSERT INTO stock_batches (clinic_id, drug_id, batch_number, packs, unit_price_kzt, expiry_date, trade_name, manufacturer) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    clinicId,
    drugId,
    batchNumber,
    quantity,
    price,
    expiry,
    String(req.body?.trade_name ?? "").trim(),
    String(req.body?.manufacturer ?? "").trim()
  );
  activateForClinic(clinicId, drugId, user.id);
  res.status(201).json({ ok: true, id: Number(ins.lastInsertRowid) });
});

apiRouter.patch("/stock/batches/:id", authMiddleware, (req, res) => {
  const user = req.user!;
  if (!canEditStock(user)) {
    res.status(403).json({ error: "Қалдықты өзгертуге құқығыңыз жоқ / Нет прав на изменение остатков" });
    return;
  }
  const clinicIds = getAccessibleClinicIds(user);
  const batch = queryOne<{ id: number; clinic_id: number; batch_number: string; packs: number; expiry_date: string; trade_name: string; manufacturer: string }>(
    "SELECT id, clinic_id, batch_number, packs, expiry_date, COALESCE(trade_name, '') AS trade_name, COALESCE(manufacturer, '') AS manufacturer FROM stock_batches WHERE id = ?",
    Number(req.params.id)
  );
  if (!batch || !clinicIds.includes(batch.clinic_id)) {
    res.status(404).json({ error: "Партия табылмады / Партия не найдена" });
    return;
  }
  const b = req.body ?? {};
  let packs = batch.packs;
  if (b.quantity !== undefined || b.packs !== undefined) {
    packs = Math.floor(Number(b.quantity ?? b.packs));
    if (!Number.isFinite(packs) || packs < 0) {
      res.status(400).json({ error: "Саны теріс болмауы керек / Количество не может быть отрицательным" });
      return;
    }
  }
  let expiry = batch.expiry_date;
  if (b.expiry_date !== undefined) {
    const e = normalizeExpiryInput(b.expiry_date);
    if (!e) {
      res.status(400).json({ error: "Жарамдылық мерзімі қате / Неверный срок годности" });
      return;
    }
    expiry = e;
  }
  runSql(
    "UPDATE stock_batches SET batch_number = ?, packs = ?, expiry_date = ?, trade_name = ?, manufacturer = ?, updated_at = datetime('now') WHERE id = ?",
    b.batch_number !== undefined ? String(b.batch_number).trim() || batch.batch_number : batch.batch_number,
    packs,
    expiry,
    b.trade_name !== undefined ? String(b.trade_name).trim() : batch.trade_name,
    b.manufacturer !== undefined ? String(b.manufacturer).trim() : batch.manufacturer,
    batch.id
  );
  res.json({ ok: true, id: batch.id });
});

apiRouter.delete("/stock/batches/:id", authMiddleware, (req, res) => {
  const user = req.user!;
  if (!canEditStock(user)) {
    res.status(403).json({ error: "Қалдықты жоюға құқығыңыз жоқ / Нет прав на удаление остатков" });
    return;
  }
  const clinicIds = getAccessibleClinicIds(user);
  const batch = queryOne<{ id: number; clinic_id: number }>("SELECT id, clinic_id FROM stock_batches WHERE id = ?", Number(req.params.id));
  if (!batch || !clinicIds.includes(batch.clinic_id)) {
    res.status(404).json({ error: "Партия табылмады / Партия не найдена" });
    return;
  }
  runSql("DELETE FROM stock_batches WHERE id = ?", batch.id);
  res.json({ ok: true, id: batch.id });
});

// ---------------- SMART SURPLUS / DEFICIT REDISTRIBUTION ----------------

apiRouter.get("/redistributions", authMiddleware, (req, res) => {
  const user = req.user!;
  const clinicIds = getAccessibleClinicIds(user);
  const ph = clinicPlaceholders(clinicIds);

  const requests = queryAll(
    `SELECT r.*,
            fc.code AS from_clinic_code, fc.name_kk AS from_clinic_name_kk, fc.name_ru AS from_clinic_name_ru,
            tc.code AS to_clinic_code, tc.name_kk AS to_clinic_name_kk, tc.name_ru AS to_clinic_name_ru,
            d.mnn, d.description, d.unit_type
     FROM redistributions r
     JOIN clinics fc ON fc.id = r.from_clinic_id
     JOIN clinics tc ON tc.id = r.to_clinic_id
     JOIN drugs d ON d.id = r.drug_id
     WHERE r.from_clinic_id IN (${ph}) OR r.to_clinic_id IN (${ph})
     ORDER BY CASE r.status WHEN 'pending' THEN 1 WHEN 'approved' THEN 2 WHEN 'completed' THEN 3 ELSE 4 END, r.id DESC`,
    ...clinicIds,
    ...clinicIds
  );

  // Compute smart matches across accessible clinics (or oblast-wide for clinic roles so they can request help!)
  let matchClinicIds = clinicIds;
  if (user.clinic_id && user.oblast_id) {
    matchClinicIds = queryAll<{ id: number }>("SELECT id FROM clinics WHERE oblast_id = ?", user.oblast_id).map((c) => c.id);
  }
  const allSummary = computeDrugReservationSummary(matchClinicIds);
  const matchPh = clinicPlaceholders(matchClinicIds);
  const expiringBatches = queryAll<{
    id: number;
    clinic_id: number;
    drug_id: number;
    packs: number;
    unit_price_kzt: number;
    expiry_date: string;
    batch_number: string;
  }>(
    `SELECT id, clinic_id, drug_id, packs, unit_price_kzt, expiry_date, batch_number
     FROM stock_batches
     WHERE clinic_id IN (${matchPh}) AND packs > 0
     ORDER BY expiry_date ASC`,
    ...matchClinicIds
  );

  const suggestions: Array<{
    from_clinic_id: number;
    from_clinic_code: string;
    from_clinic_name_kk: string;
    to_clinic_id: number;
    to_clinic_code: string;
    to_clinic_name_kk: string;
    drug_id: number;
    mnn: string;
    description: string;
    batch_id: number | null;
    days_left: number;
    suggested_packs: number;
    estimated_savings_kzt: number;
    reason: string;
  }> = [];

  const byDrug = new Map<number, typeof allSummary>();
  for (const row of allSummary) {
    const arr = byDrug.get(row.drug_id) ?? [];
    arr.push(row);
    byDrug.set(row.drug_id, arr);
  }

  for (const [drugId, rows] of byDrug.entries()) {
    const deficits = rows.filter((r) => r.reserve_deficit > 0);
    const donors = rows.filter((r) => r.free_reserve > 5);
    for (const def of deficits) {
      for (const donor of donors) {
        if (donor.clinic_id === def.clinic_id) continue;
        // Only show suggestions relevant to user's jurisdiction
        if (!clinicIds.includes(donor.clinic_id) && !clinicIds.includes(def.clinic_id)) continue;

        const donorBatch = expiringBatches.find((b) => b.clinic_id === donor.clinic_id && b.drug_id === drugId);
        const daysLeft = donorBatch ? daysUntil(donorBatch.expiry_date) : 180;
        const packs = Math.min(def.reserve_deficit, donor.free_reserve);
        if (packs <= 0) continue;

        suggestions.push({
          from_clinic_id: donor.clinic_id,
          from_clinic_code: donor.clinic_code,
          from_clinic_name_kk: donor.clinic_name_kk,
          to_clinic_id: def.clinic_id,
          to_clinic_code: def.clinic_code,
          to_clinic_name_kk: def.clinic_name_kk,
          drug_id: drugId,
          mnn: def.mnn,
          description: def.description,
          batch_id: donorBatch?.id ?? null,
          days_left: daysLeft,
          suggested_packs: packs,
          estimated_savings_kzt: packs * def.unit_price_kzt,
          reason:
            daysLeft <= 90
              ? `Мерзімі ${daysLeft} күнде бітетін бос қор (${donor.free_reserve} уп.) → тапшылық (${def.reserve_deficit} уп.) жабылады`
              : `Бос қор (${donor.free_reserve} уп.) → жоспарлы бронь тапшылығын (${def.reserve_deficit} уп.) жабу`
        });
      }
    }
  }

  suggestions.sort((a, b) => a.days_left - b.days_left || b.estimated_savings_kzt - a.estimated_savings_kzt);

  const activeIds = activeDrugIdsForScope(user);
  res.json({
    requests,
    suggestions: suggestions.filter((sg) => activeIds.has(sg.drug_id)).slice(0, 12),
    drugs: queryAll(`SELECT d.id, d.mnn, d.description, d.unit_type, d.category FROM drugs d WHERE ${scopeActiveSql(user, "d")} = 1 ORDER BY d.mnn`),
    activeCatalogCount: activeIds.size
  });
});

apiRouter.post("/redistributions", authMiddleware, (req, res) => {
  const user = req.user!;
  const { from_clinic_id, to_clinic_id, drug_id, batch_id, packs, reason } = req.body ?? {};
  if (!from_clinic_id || !to_clinic_id || !drug_id || !packs) {
    res.status(400).json({ error: "Барлық өрістер міндетті" });
    return;
  }
  const drug = queryOne<{ unit_price_kzt: number }>("SELECT unit_price_kzt FROM drugs WHERE id = ?", Number(drug_id));
  const price = drug?.unit_price_kzt ?? 5000;
  const qty = Math.max(1, Number(packs));
  const inserted = runSql(
    `INSERT INTO redistributions (from_clinic_id, to_clinic_id, drug_id, batch_id, packs, unit_price_kzt, estimated_savings_kzt, reason, status, requested_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`,
    Number(from_clinic_id),
    Number(to_clinic_id),
    Number(drug_id),
    batch_id ? Number(batch_id) : null,
    qty,
    price,
    qty * price,
    String(reason || "Қайта бөлу сұранысы"),
    user.id
  );
  res.status(201).json({ id: Number(inserted.lastInsertRowid) });
});

apiRouter.patch("/redistributions/:id/approve", authMiddleware, (req, res) => {
  const user = req.user!;
  if (!["republic_admin", "oblast_admin", "city_admin"].includes(user.role)) {
    res.status(403).json({ error: "Тек Қалалық, Облыстық немесе Республикалық админ мақұлдай алады" });
    return;
  }
  const id = Number(req.params.id);
  const rec = queryOne<{ status: string }>("SELECT status FROM redistributions WHERE id = ?", id);
  if (!rec || rec.status !== "pending") {
    res.status(400).json({ error: "Сұраныс pending статусында емес" });
    return;
  }
  runSql("UPDATE redistributions SET status = 'approved', approved_by = ?, updated_at = datetime('now') WHERE id = ?", user.id, id);
  res.json({ ok: true, status: "approved" });
});

apiRouter.patch("/redistributions/:id/confirm", authMiddleware, (req, res) => {
  const user = req.user!;
  const id = Number(req.params.id);
  const rec = queryOne<{
    id: number;
    from_clinic_id: number;
    to_clinic_id: number;
    drug_id: number;
    batch_id: number | null;
    packs: number;
    unit_price_kzt: number;
    status: string;
  }>("SELECT * FROM redistributions WHERE id = ?", id);

  if (!rec || rec.status !== "approved") {
    res.status(400).json({ error: "Тек мақұлданған (approved) сұранысты растауға болады" });
    return;
  }

  db.exec("BEGIN");
  try {
    // Deduct from donor batch (specific batch or earliest-expiring batch)
    const donorBatch = rec.batch_id
      ? queryOne<{ id: number; packs: number; batch_number: string; expiry_date: string }>(
          "SELECT id, packs, batch_number, expiry_date, COALESCE(trade_name, '') AS trade_name, COALESCE(manufacturer, '') AS manufacturer FROM stock_batches WHERE id = ?",
          rec.batch_id
        )
      : queryOne<{ id: number; packs: number; batch_number: string; expiry_date: string }>(
          "SELECT id, packs, batch_number, expiry_date, COALESCE(trade_name, '') AS trade_name, COALESCE(manufacturer, '') AS manufacturer FROM stock_batches WHERE clinic_id = ? AND drug_id = ? AND packs > 0 ORDER BY expiry_date ASC LIMIT 1",
          rec.from_clinic_id,
          rec.drug_id
        );

    let expiryDate = new Date(Date.now() + 90 * 86400000).toISOString().slice(0, 10);
    let batchNum = `RD-${rec.id}`;

    if (donorBatch) {
      expiryDate = donorBatch.expiry_date;
      batchNum = `${donorBatch.batch_number}-TR`;
      runSql("UPDATE stock_batches SET packs = MAX(0, packs - ?), updated_at = datetime('now') WHERE id = ?", rec.packs, donorBatch.id);
    }

    // Credit receiving clinic
    runSql(
      `INSERT INTO stock_batches (clinic_id, drug_id, batch_number, packs, unit_price_kzt, expiry_date, trade_name, manufacturer)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      rec.to_clinic_id,
      rec.drug_id,
      batchNum,
      rec.packs,
      rec.unit_price_kzt,
      expiryDate,
      donorBatch ? ((donorBatch as any).trade_name ?? "") : "",
      donorBatch ? ((donorBatch as any).manufacturer ?? "") : ""
    );

    runSql("UPDATE redistributions SET status = 'completed', confirmed_by = ?, updated_at = datetime('now') WHERE id = ?", user.id, id);
    db.exec("COMMIT");
    res.json({ ok: true, status: "completed" });
  } catch (err) {
    db.exec("ROLLBACK");
    res.status(500).json({ error: "Қайта бөлуді растау кезінде қате" });
  }
});

apiRouter.patch("/redistributions/:id/reject", authMiddleware, (req, res) => {
  const id = Number(req.params.id);
  runSql("UPDATE redistributions SET status = 'rejected', updated_at = datetime('now') WHERE id = ?", id);
  res.json({ ok: true, status: "rejected" });
});

// ---------------- ZERO-PII CLIENT-SIDE EXCEL IMPORT & ADAPTERS ----------------

apiRouter.get("/adapters", authMiddleware, (req, res) => {
  const user = req.user!;
  const clinicIds = getAccessibleClinicIds(user);
  const ph = clinicPlaceholders(clinicIds);
  const logs = queryAll(
    `SELECT l.*, c.name_kk AS clinic_name_kk, u.full_name AS user_name
     FROM import_logs l
     JOIN clinics c ON c.id = l.clinic_id
     LEFT JOIN users u ON u.id = l.user_id
     WHERE l.clinic_id IN (${ph})
     ORDER BY l.id DESC LIMIT 15`,
    ...clinicIds
  );
  res.json({
    adapters: [excelImportAdapter.getStatus(), isloApiAdapter.getStatus()],
    logs
  });
});

apiRouter.post("/import/prescriptions", authMiddleware, (req, res) => {
  const user = req.user!;
  const check = excelImportAdapter.validateZeroPii(req.body);
  if (!check.ok) {
    res.status(400).json({ error: check.violation });
    return;
  }

  const clinicIds = getAccessibleClinicIds(user);
  const clinicId = Number(req.body?.clinic_id) || user.clinic_id || clinicIds[0];
  if (!clinicIds.includes(clinicId)) {
    res.status(403).json({ error: "Бұл емханаға импорт жасауға құқығыңыз жоқ" });
    return;
  }

  const rows: SanitizedPrescriptionRow[] = Array.isArray(req.body?.rows) ? req.body.rows : [];
  if (rows.length === 0) {
    res.status(400).json({ error: "Импортталатын жолдар бос" });
    return;
  }

  let plannedCount = 0;
  let unplannedCount = 0;
  let cancelledReleased = 0;
  let totalFreedPacks = 0;

  db.exec("BEGIN");
  try {
    for (const row of rows) {
      const mnn = String(row.mnn || "").trim();
      const desc = String(row.description || "Стандарт").trim();
      if (!mnn || !row.patient_code || !row.recipe_number) continue;

      let drug = queryOne<{ id: number }>("SELECT id FROM drugs WHERE LOWER(mnn) = LOWER(?) AND LOWER(description) = LOWER(?)", mnn, desc);
      if (!drug) {
        drug = queryOne<{ id: number }>("SELECT id FROM drugs WHERE LOWER(mnn) = LOWER(?) LIMIT 1", mnn);
      }
      if (!drug) {
        const ins = runSql(
          "INSERT INTO drugs (mnn, description, packing, unit, unit_type, category, unit_price_kzt, icd10_default) VALUES (?, ?, ?, ?, ?, 'drug', 5500, ?)",
          mnn,
          desc,
          String(row.packing || "№30"),
          String(row.unit || "Упаковка"),
          String(row.unit || "Упаковка"),
          String(row.diagnosis || "")
        );
        drug = { id: Number(ins.lastInsertRowid) };
      }

      activateForClinic(clinicId, drug.id, user.id);

      const activeQuota = queryOne<{ id: number; reserved_packs: number }>(
        "SELECT id, reserved_packs FROM quotas WHERE clinic_id = ? AND patient_code = ? AND drug_id = ? AND status != 'cancelled' LIMIT 1",
        clinicId,
        row.patient_code,
        drug.id
      );

      const classification: "planned" | "unplanned" = activeQuota ? "planned" : "unplanned";
      if (classification === "planned") plannedCount++;
      else unplannedCount++;

      const status = row.status === "Обеспечен" || row.status === "Отменен" ? row.status : "Выписан";
      const packs = Math.max(1, Number(row.packs || 1));

      runSql(
        `INSERT INTO prescriptions (clinic_id, recipe_number, patient_code, diagnosis, drug_id, packs, unit, issue_date, doctor_name, status, classification, source)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'excel_import')
         ON CONFLICT(clinic_id, recipe_number) DO UPDATE SET
           status = excluded.status,
           packs = excluded.packs,
           classification = excluded.classification,
           imported_at = datetime('now')`,
        clinicId,
        String(row.recipe_number).trim(),
        String(row.patient_code).trim(),
        String(row.diagnosis || ""),
        drug.id,
        packs,
        String(row.unit || "Упаковка"),
        String(row.issue_date || new Date().toISOString().slice(0, 10)),
        String(row.doctor_name || "ИСЛО дәрігері"),
        status,
        classification
      );

      // If ИСЛО status is "Отменен" for a planned patient -> automatically release reserved packs to Free Reserve!
      if (status === "Отменен" && activeQuota && activeQuota.reserved_packs > 0) {
        const freed = Number(activeQuota.reserved_packs);
        runSql("UPDATE quotas SET reserved_packs = 0, status = 'cancelled', updated_at = datetime('now') WHERE id = ?", activeQuota.id);
        runSql(
          `INSERT INTO regimen_events (clinic_id, patient_code, drug_id, doctor_name, event_type, cancel_reason, freed_packs, note, reallocation_status, suggested_target)
           VALUES (?, ?, ?, ?, 'islo_cancelled', 'regimen_change', ?, ?, 'open', ?)`,
          clinicId,
          row.patient_code,
          drug.id,
          String(row.doctor_name || "ИСЛО импорт"),
          freed,
          `ИСЛО рецепті (${row.recipe_number}) «Отменен» статусымен келді. ${freed} қаптама Бронь → Бос қорға автоматты босатылды.`,
          "Емхана ішінде кезектегі науқасқа немесе тапшылығы бар емханаға қайта бөлуге дайын"
        );
        cancelledReleased++;
        totalFreedPacks += freed;
      }
    }

    runSql(
      `INSERT INTO import_logs (clinic_id, user_id, import_type, adapter_name, rows_total, rows_planned, rows_unplanned, rows_cancelled_released)
       VALUES (?, ?, 'prescriptions', 'excel_import', ?, ?, ?, ?)`,
      clinicId,
      user.id,
      rows.length,
      plannedCount,
      unplannedCount,
      cancelledReleased
    );

    db.exec("COMMIT");
    res.json({
      ok: true,
      imported: rows.length,
      planned: plannedCount,
      unplanned: unplannedCount,
      cancelled_released: cancelledReleased,
      freed_packs: totalFreedPacks
    });
  } catch (err) {
    db.exec("ROLLBACK");
    res.status(500).json({ error: "Импорт кезінде қате: " + (err instanceof Error ? err.message : String(err)) });
  }
});

apiRouter.post("/import/stock", authMiddleware, (req, res) => {
  const user = req.user!;
  const clinicIds = getAccessibleClinicIds(user);
  const clinicId = Number(req.body?.clinic_id) || user.clinic_id || clinicIds[0];
  if (!clinicIds.includes(clinicId)) {
    res.status(403).json({ error: "Бұл емханаға қалдық жүктеуге құқығыңыз жоқ" });
    return;
  }
  const rows: SanitizedStockRow[] = Array.isArray(req.body?.rows) ? req.body.rows : [];
  if (rows.length === 0) {
    res.status(400).json({ error: "Жолдар бос" });
    return;
  }

  db.exec("BEGIN");
  try {
    let imported = 0;
    for (const row of rows) {
      const mnn = String(row.mnn || "").trim();
      const desc = String(row.description || "Стандарт").trim();
      if (!mnn) continue;

      let drug = queryOne<{ id: number }>("SELECT id FROM drugs WHERE LOWER(mnn) = LOWER(?) AND LOWER(description) = LOWER(?)", mnn, desc);
      if (!drug) {
        drug = queryOne<{ id: number }>("SELECT id FROM drugs WHERE LOWER(mnn) = LOWER(?) LIMIT 1", mnn);
      }
      if (!drug) {
        const ins = runSql(
          "INSERT INTO drugs (mnn, description, packing, unit, unit_type, category, unit_price_kzt) VALUES (?, ?, ?, 'Упаковка', 'Упаковка', 'drug', ?)",
          mnn,
          desc,
          String(row.packing || "№30"),
          Math.max(100, Number(row.unit_price_kzt || 5000))
        );
        drug = { id: Number(ins.lastInsertRowid) };
      }

      activateForClinic(clinicId, drug.id, user.id);
      runSql(
        `INSERT INTO stock_batches (clinic_id, drug_id, batch_number, packs, unit_price_kzt, expiry_date, trade_name, manufacturer)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        clinicId,
        drug.id,
        String(row.batch_number || `IMP-${Date.now().toString().slice(-4)}`),
        Math.max(1, Number(row.packs || 1)),
        Math.max(100, Number(row.unit_price_kzt || 5000)),
        String(row.expiry_date || new Date(Date.now() + 180 * 86400000).toISOString().slice(0, 10)),
        String(row.trade_name || "").trim(),
        String(row.manufacturer || "").trim()
      );
      imported++;
    }

    runSql(
      `INSERT INTO import_logs (clinic_id, user_id, import_type, adapter_name, rows_total)
       VALUES (?, ?, 'stock', 'excel_import', ?)`,
      clinicId,
      user.id,
      imported
    );
    db.exec("COMMIT");
    res.json({ ok: true, imported });
  } catch (err) {
    db.exec("ROLLBACK");
    res.status(500).json({ error: "Қалдық импорты кезінде қате" });
  }
});

// ---------------- DOCTOR WORKSPACE ----------------

apiRouter.get("/doctor/workspace", authMiddleware, (req, res) => {
  const user = req.user!;
  const clinicIds = getAccessibleClinicIds(user);
  const clinicId = user.clinic_id || clinicIds[0];
  if (!clinicId) {
    res.json({ availability: [], myQuotas: [], myEvents: [] });
    return;
  }

  const summary = computeDrugReservationSummary([clinicId]);
  const availability = summary.map((s) => ({
    ...s,
    availability_status: s.total_stock === 0 ? "out" : s.reserve_deficit > 0 || s.total_stock < 15 ? "low" : "in_stock"
  }));

  const myQuotas = queryAll(
    `SELECT q.*, d.mnn, d.description, d.packing, d.unit_type
     FROM quotas q
     JOIN drugs d ON d.id = q.drug_id
     WHERE q.clinic_id = ? ${user.role === "doctor" ? "AND q.doctor_name = ?" : ""}
     ORDER BY q.status ASC, q.id DESC`,
    ...(user.role === "doctor" ? [clinicId, user.full_name] : [clinicId])
  );

  const myEvents = queryAll(
    `SELECT e.*, d.mnn, d.description
     FROM regimen_events e
     JOIN drugs d ON d.id = e.drug_id
     WHERE e.clinic_id = ?
     ORDER BY e.id DESC LIMIT 15`,
    clinicId
  );

  const activeIds = activeDrugIdsForScope(user);
  const pills = tradePillsForClinics([clinicId]);
  res.json({
    availability: availability
      .filter((a) => activeIds.has(a.drug_id))
      .map((a) => ({ ...a, trade_breakdown: pills.get(a.clinic_id + ":" + a.drug_id) ?? [] })),
    myQuotas,
    myEvents,
    activeCatalogCount: activeIds.size
  });
});
