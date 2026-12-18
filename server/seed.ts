import { db, queryOne, runSql } from "./db";

/**
 * Seeds ONLY clean reference data:
 *  - organization hierarchy (oblasts -> cities/districts -> clinics), all with 0 stock / 0 patients
 *  - nomenclature catalog (МНН definitions), 0 stock
 * No users, prescriptions, stock batches, quotas, redistributions, regimen events or import logs are seeded.
 */
export function seedIfEmpty(): void {
  const existing = queryOne<{ cnt: number }>("SELECT COUNT(*) AS cnt FROM oblasts");
  if (existing && existing.cnt > 0) return;

  db.exec("BEGIN");
  try {
    const oblastInsert = (code: string, kk: string, ru: string) =>
      Number(runSql("INSERT INTO oblasts (code, name_kk, name_ru) VALUES (?, ?, ?)", code, kk, ru).lastInsertRowid);
    const atyrauId = oblastInsert("ATY", "Атырау облысы", "Атырауская область");
    const astanaId = oblastInsert("AST", "Астана қаласы", "г. Астана");
    const almatyId = oblastInsert("ALM", "Алматы қаласы", "г. Алматы");
    const shymkentId = oblastInsert("SHY", "Шымкент қаласы", "г. Шымкент");
    const abaiId = oblastInsert("ABA", "Абай облысы", "Абайская область");
    const akmolaId = oblastInsert("AKM", "Ақмола облысы", "Акмолинская область");
    const aktobeId = oblastInsert("AKT", "Ақтөбе облысы", "Актюбинская область");
    const almoblId = oblastInsert("ALMO", "Алматы облысы", "Алматинская область");
    const zhetysuId = oblastInsert("ZHE", "Жетісу облысы", "Жетысуская область");
    const zhambylId = oblastInsert("ZHA", "Жамбыл облысы", "Жамбылская область");
    const ulytauId = oblastInsert("ULY", "Ұлытау облысы", "Улытауская область");
    const karagandaId = oblastInsert("KAR", "Қарағанды облысы", "Карагандинская область");
    const kostanayId = oblastInsert("KOS", "Қостанай облысы", "Костанайская область");
    const kyzylordaId = oblastInsert("KYZ", "Қызылорда облысы", "Кызылординская область");
    const mangystauId = oblastInsert("MAN", "Маңғыстау облысы", "Мангистауская область");
    const pavlodarId = oblastInsert("PAV", "Павлодар облысы", "Павлодарская область");
    const nkzId = oblastInsert("NKZ", "Солтүстік Қазақстан облысы", "Северо-Казахстанская область");
    const turkistanId = oblastInsert("TUR", "Түркістан облысы", "Туркестанская область");
    const ekzId = oblastInsert("EKZ", "Шығыс Қазақстан облысы", "Восточно-Казахстанская область");
    const wkzId = oblastInsert("WKZ", "Батыс Қазақстан облысы", "Западно-Казахстанская область");

    const cityInsert = (oblastId: number, kk: string, ru: string) =>
      Number(runSql("INSERT INTO cities (oblast_id, name_kk, name_ru) VALUES (?, ?, ?)", oblastId, kk, ru).lastInsertRowid);
    const atyrauCityId = cityInsert(atyrauId, "Атырау қаласы", "г. Атырау");
    const makhambetId = cityInsert(atyrauId, "Махамбет ауданы", "Махамбетский район");
    const astanaCityId = cityInsert(astanaId, "Астана қаласы", "г. Астана");
    const almatyCityId = cityInsert(almatyId, "Алматы қаласы", "г. Алматы");
    const aktobeCityId = cityInsert(aktobeId, "Ақтөбе қаласы", "г. Актобе");
    // Remaining oblasts get their administrative center so admins can attach clinics right away
    cityInsert(shymkentId, "Шымкент қаласы", "г. Шымкент");
    cityInsert(abaiId, "Семей қаласы", "г. Семей");
    cityInsert(akmolaId, "Көкшетау қаласы", "г. Кокшетау");
    cityInsert(almoblId, "Қонаев қаласы", "г. Конаев");
    cityInsert(zhetysuId, "Талдықорған қаласы", "г. Талдыкорган");
    cityInsert(zhambylId, "Тараз қаласы", "г. Тараз");
    cityInsert(ulytauId, "Жезқазған қаласы", "г. Жезказган");
    cityInsert(karagandaId, "Қарағанды қаласы", "г. Караганда");
    cityInsert(kostanayId, "Қостанай қаласы", "г. Костанай");
    cityInsert(kyzylordaId, "Қызылорда қаласы", "г. Кызылорда");
    cityInsert(mangystauId, "Ақтау қаласы", "г. Актау");
    cityInsert(pavlodarId, "Павлодар қаласы", "г. Павлодар");
    cityInsert(nkzId, "Петропавл қаласы", "г. Петропавловск");
    cityInsert(turkistanId, "Түркістан қаласы", "г. Туркестан");
    cityInsert(ekzId, "Өскемен қаласы", "г. Усть-Каменогорск");
    cityInsert(wkzId, "Орал қаласы", "г. Уральск");

    const clinicInsert = (cityId: number, oblastId: number, code: string, kk: string, ru: string, isPilot = 0) =>
      runSql(
        "INSERT INTO clinics (city_id, oblast_id, code, name_kk, name_ru, is_pilot) VALUES (?, ?, ?, ?, ?, ?)",
        cityId,
        oblastId,
        code,
        kk,
        ru,
        isPilot
      );

    // Reference list of Atyrau organizations (0 stock / 0 patients). Other clinics are added by admins.
    clinicInsert(atyrauCityId, atyrauId, "AT4", "Атырау қалалық №4 емхана", "Городская поликлиника №4 г. Атырау", 1);
    clinicInsert(atyrauCityId, atyrauId, "AT1", "Атырау қалалық №1 емхана", "Городская поликлиника №1 г. Атырау");
    clinicInsert(atyrauCityId, atyrauId, "AT2", "Атырау қалалық №2 емхана", "Городская поликлиника №2 г. Атырау");
    clinicInsert(atyrauCityId, atyrauId, "AT3", "Атырау қалалық №3 емхана", "Городская поликлиника №3 г. Атырау");
    clinicInsert(atyrauCityId, atyrauId, "AT5", "Атырау қалалық №5 емхана", "Городская поликлиника №5 г. Атырау");
    clinicInsert(makhambetId, atyrauId, "MHM", "Махамбет аудандық ауруханасы", "Махамбетская районная больница");

    const drugInsert = (
      mnn: string,
      desc: string,
      packing: string,
      price: number,
      icd10: string,
      category: "drug" | "vaccine" | "medical_device" | "consumable" = "drug",
      unitType = "Упаковка",
      storageTemp = "+15..+25°C",
      attributes: Record<string, unknown> = {}
    ) =>
      runSql(
        `INSERT INTO drugs (mnn, description, packing, unit, unit_type, category, storage_temp, attributes_json, unit_price_kzt, icd10_default)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        mnn,
        desc,
        packing,
        unitType,
        unitType,
        category,
        storageTemp,
        JSON.stringify(attributes),
        price,
        icd10
      );

    // Reference nomenclature only (0 stock). New МНН + dosage found in ИСЛО Excel imports are added automatically.
    drugInsert("Эмпаглифлозин", "Таблетки, покрытые пленочной оболочкой, 10 мг", "№30", 14500, "E11.7 | Инсулиннезависимый сахарный диабет");
    drugInsert("Эмпаглифлозин", "Таблетки, покрытые пленочной оболочкой, 25 мг", "№30", 18200, "E11.7 | Инсулиннезависимый сахарный диабет");
    drugInsert("Аторвастатин", "Таблетки, покрытые пленочной оболочкой, 10 мг", "№30", 2400, "I25.1 | Атеросклеротическая болезнь сердца");
    drugInsert("Аторвастатин", "Таблетки, покрытые пленочной оболочкой, 40 мг", "№30", 4100, "I25.1 | Атеросклеротическая болезнь сердца");
    drugInsert("Леветирацетам", "Таблетки, покрытые пленочной оболочкой, 500 мг", "№60", 11800, "G40.0 | Локализованная (фокальная) эпилепсия");
    drugInsert("Топирамат", "Таблетки, покрытые пленочной оболочкой, 50 мг", "№60", 9600, "G40.2 | Локализованная симптоматическая эпилепсия");
    drugInsert("Латанопрост", "Капли глазные, 0.005%, 2.5 мл", "№1", 5200, "H40.1 | Первичная открытоугольная глаукома");
    drugInsert("Кандесартан", "Таблетки, 8 мг", "№28", 3600, "I10 | Эссенциальная (первичная) гипертензия");
    drugInsert("Амлодипин", "Таблетки, 5 мг", "№30", 1800, "I10 | Эссенциальная (первичная) гипертензия");
    drugInsert("Торасемид", "Таблетки, 10 мг", "№30", 3200, "I50.0 | Застойная сердечная недостаточность");
    drugInsert("Бисопролол", "Таблетки, покрытые пленочной оболочкой, 5 мг", "№30", 2100, "I11.9 | Гипертензивная болезнь сердца");
    drugInsert("Глимепирид", "Таблетки, 6 мг", "№30", 4800, "E11.9 | Сахарный диабет 2 типа");
    drugInsert(
      "Гриппол Плюс (Вакцина)",
      "Суспензия для в/м и п/к введения, 0.5 мл (тұмауға қарсы)",
      "1 доза",
      3400,
      "Z25.1 | Профилактическая иммунизация против гриппа",
      "vaccine",
      "Доза",
      "+2..+8°C",
      { cold_chain: true }
    );
    drugInsert(
      "Тест-жолақтар глюкометрге",
      "Тест-полоски для определения уровня глюкозы крови, №50",
      "№50",
      4900,
      "E11.7 | Сахарный диабет (самоконтроль)",
      "medical_device",
      "Упаковка",
      "+15..+25°C",
      { dlo_eligible: true }
    );
    drugInsert(
      "Инсулин инелері (шприц-қалам)",
      "Иглы одноразовые стерильные 4 мм (32G), №100",
      "№100",
      3800,
      "E10-E11 | Инсулинотерапия",
      "consumable",
      "Штука",
      "+15..+25°C",
      { dlo_eligible: true, gauge: "32G" }
    );

    db.exec("COMMIT");
    console.log("Seeded clean SyncMed Pharm reference data (organizations + nomenclature, no users, no operational data).");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

/** Usernames of the former demo staff accounts (created before the clean pilot). */
export const LEGACY_DEMO_USERNAMES = [
  "rep_admin",
  "obl_atyrau",
  "city_atyrau",
  "chief_at4",
  "admin_at4",
  "pharm_at4",
  "doc_neuro_at4",
  "doc_endo_at4",
  "doc_cardio_at4",
  "pharm_at1"
];

/**
 * One-time cleanup for databases created by earlier demo builds (e.g. the live Render DB,
 * where the owner has already registered the Superadmin). Removes all fake operational
 * records and demo staff accounts while preserving the real Superadmin and any real
 * accounts created by admins. Runs once, guarded by app_meta.
 */
export function cleanupLegacyDemoDataOnce(): void {
  db.exec("CREATE TABLE IF NOT EXISTS app_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)");
  const done = queryOne<{ value: string }>("SELECT value FROM app_meta WHERE key = 'legacy_demo_cleanup_v1'");
  if (done) return;

  db.exec("BEGIN");
  try {
    for (const table of ["redistributions", "regimen_events", "prescriptions", "quotas", "stock_batches", "import_logs"]) {
      runSql(`DELETE FROM ${table}`);
    }
    const placeholders = LEGACY_DEMO_USERNAMES.map(() => "?").join(",");
    // Never delete a configured superadmin, even if it reused a legacy username.
    const demoUsers = `SELECT id FROM users WHERE username IN (${placeholders}) AND NOT (role = 'republic_admin' AND password_hash LIKE 'scrypt$%')`;
    runSql(`UPDATE users SET created_by = NULL WHERE created_by IN (${demoUsers})`, ...LEGACY_DEMO_USERNAMES);
    runSql(`DELETE FROM sessions WHERE user_id IN (${demoUsers})`, ...LEGACY_DEMO_USERNAMES);
    runSql(`DELETE FROM users WHERE id IN (${demoUsers})`, ...LEGACY_DEMO_USERNAMES);
    runSql("INSERT INTO app_meta (key, value) VALUES ('legacy_demo_cleanup_v1', datetime('now'))");
    db.exec("COMMIT");
    console.log("Legacy demo data cleanup completed (organizations, catalog and real accounts preserved).");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}
