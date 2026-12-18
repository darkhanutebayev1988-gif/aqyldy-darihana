import { db, queryOne, runSql } from "./db";
import { hashPassword } from "./auth";

function addDays(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

export function seedIfEmpty(): void {
  const existing = queryOne<{ cnt: number }>("SELECT COUNT(*) AS cnt FROM oblasts");
  if (existing && existing.cnt > 0) return;

  db.exec("BEGIN");
  try {
    // 1. Oblasts
    const atyrauId = Number(
      runSql("INSERT INTO oblasts (code, name_kk, name_ru) VALUES (?, ?, ?)", "ATY", "Атырау облысы", "Атырауская область").lastInsertRowid
    );
    const astanaId = Number(
      runSql("INSERT INTO oblasts (code, name_kk, name_ru) VALUES (?, ?, ?)", "AST", "Астана қаласы", "г. Астана").lastInsertRowid
    );
    const almatyId = Number(
      runSql("INSERT INTO oblasts (code, name_kk, name_ru) VALUES (?, ?, ?)", "ALM", "Алматы қаласы", "г. Алматы").lastInsertRowid
    );
    const aktobeId = Number(
      runSql("INSERT INTO oblasts (code, name_kk, name_ru) VALUES (?, ?, ?)", "AKT", "Ақтөбе облысы", "Актюбинская область").lastInsertRowid
    );

    // 2. Cities / Districts
    const atyrauCityId = Number(
      runSql("INSERT INTO cities (oblast_id, name_kk, name_ru) VALUES (?, ?, ?)", atyrauId, "Атырау қаласы", "г. Атырау").lastInsertRowid
    );
    const makhambetId = Number(
      runSql("INSERT INTO cities (oblast_id, name_kk, name_ru) VALUES (?, ?, ?)", atyrauId, "Махамбет ауданы", "Махамбетский район").lastInsertRowid
    );
    const astanaCityId = Number(
      runSql("INSERT INTO cities (oblast_id, name_kk, name_ru) VALUES (?, ?, ?)", astanaId, "Астана қаласы", "г. Астана").lastInsertRowid
    );
    const almatyCityId = Number(
      runSql("INSERT INTO cities (oblast_id, name_kk, name_ru) VALUES (?, ?, ?)", almatyId, "Алматы қаласы", "г. Алматы").lastInsertRowid
    );
    const aktobeCityId = Number(
      runSql("INSERT INTO cities (oblast_id, name_kk, name_ru) VALUES (?, ?, ?)", aktobeId, "Ақтөбе қаласы", "г. Актобе").lastInsertRowid
    );

    // 3. Clinics
    const clinicInsert = (cityId: number, oblastId: number, code: string, kk: string, ru: string, isPilot = 0) =>
      Number(
        runSql(
          "INSERT INTO clinics (city_id, oblast_id, code, name_kk, name_ru, is_pilot) VALUES (?, ?, ?, ?, ?, ?)",
          cityId,
          oblastId,
          code,
          kk,
          ru,
          isPilot
        ).lastInsertRowid
      );

    const at4 = clinicInsert(atyrauCityId, atyrauId, "AT4", "Атырау қалалық №4 емхана", "Городская поликлиника №4 г. Атырау", 1);
    const at1 = clinicInsert(atyrauCityId, atyrauId, "AT1", "Атырау қалалық №1 емхана", "Городская поликлиника №1 г. Атырау", 0);
    const at2 = clinicInsert(atyrauCityId, atyrauId, "AT2", "Атырау қалалық №2 емхана", "Городская поликлиника №2 г. Атырау", 0);
    const at3 = clinicInsert(atyrauCityId, atyrauId, "AT3", "Атырау қалалық №3 емхана", "Городская поликлиника №3 г. Атырау", 0);
    const at5 = clinicInsert(atyrauCityId, atyrauId, "AT5", "Атырау қалалық №5 емхана", "Городская поликлиника №5 г. Атырау", 0);
    const mhm = clinicInsert(makhambetId, atyrauId, "MHM", "Махамбет аудандық ауруханасы", "Махамбетская районная больница", 0);
    const ast1 = clinicInsert(astanaCityId, astanaId, "AST1", "Астана қалалық №9 емхана", "Городская поликлиника №9 г. Астана", 0);
    const alm1 = clinicInsert(almatyCityId, almatyId, "ALM1", "Алматы қалалық №12 емхана", "Городская поликлиника №12 г. Алматы", 0);
    const akt1 = clinicInsert(aktobeCityId, aktobeId, "AKT1", "Ақтөбе қалалық №3 емхана", "Городская поликлиника №3 г. Актобе", 0);

    // 4. Users (All 7 roles + additional staff)
    const demoPass = hashPassword("demo1234");
    const addUser = (
      username: string,
      fullName: string,
      role: string,
      oblastId: number | null,
      cityId: number | null,
      clinicId: number | null,
      specialty: string | null = null,
      createdBy: number | null = null
    ) =>
      Number(
        runSql(
          `INSERT INTO users (username, password_hash, full_name, role, oblast_id, city_id, clinic_id, specialty, is_active, created_by)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
          username,
          demoPass,
          fullName,
          role,
          oblastId,
          cityId,
          clinicId,
          specialty,
          createdBy
        ).lastInsertRowid
      );

    const repAdmin = addUser("rep_admin", "Ерлан Сәрсенов (ДСМ / СК-Фармация)", "republic_admin", null, null, null, "Республикалық үйлестіруші");
    const oblAdmin = addUser("obl_atyrau", "Гүлнар Қасымова (Атырау ОблДСБ)", "oblast_admin", atyrauId, null, null, "Облыстық ДЛО админі", repAdmin);
    const cityAdmin = addUser("city_atyrau", "Марат Жұмағалиев (Атырау қ.)", "city_admin", atyrauId, atyrauCityId, null, "Қалалық үйлестіруші", oblAdmin);
    const chiefAt4 = addUser("chief_at4", "Асқар Бекмұхамедов (Бас дәрігер)", "clinic_leadership", atyrauId, atyrauCityId, at4, "Бас дәрігер", cityAdmin);
    const adminAt4 = addUser("admin_at4", "Сәуле Нұрғалиева (Дәріхана меңгерушісі)", "clinic_admin", atyrauId, atyrauCityId, at4, "Дәріхана меңгерушісі", cityAdmin);
    const pharmAt4 = addUser("pharm_at4", "Айгүл Төлегенова (ДЛО маманы)", "pharmacist", atyrauId, atyrauCityId, at4, "Дәріханашы / ДЛО", adminAt4);
    const docNeuro = addUser("doc_neuro_at4", "Утебаев Дархан Бахитович", "doctor", atyrauId, atyrauCityId, at4, "Невролог (КДО)", adminAt4);
    addUser("doc_endo_at4", "Әлия Сейітова", "doctor", atyrauId, atyrauCityId, at4, "Эндокринолог", adminAt4);
    addUser("doc_cardio_at4", "Нұрлан Қайыров", "doctor", atyrauId, atyrauCityId, at4, "Кардиолог", adminAt4);
    addUser("pharm_at1", "Динара Әбілова", "pharmacist", atyrauId, atyrauCityId, at1, "Дәріханашы / ДЛО", cityAdmin);

    // 5. Authentic ИСЛО Drugs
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
      Number(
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
        ).lastInsertRowid
      );

    const dEmpa10 = drugInsert("Эмпаглифлозин", "Таблетки, покрытые пленочной оболочкой, 10 мг", "№30", 14500, "E11.7 | Инсулиннезависимый сахарный диабет");
    const dEmpa25 = drugInsert("Эмпаглифлозин", "Таблетки, покрытые пленочной оболочкой, 25 мг", "№30", 18200, "E11.7 | Инсулиннезависимый сахарный диабет");
    const dAtor10 = drugInsert("Аторвастатин", "Таблетки, покрытые пленочной оболочкой, 10 мг", "№30", 2400, "I25.1 | Атеросклеротическая болезнь сердца");
    const dAtor40 = drugInsert("Аторвастатин", "Таблетки, покрытые пленочной оболочкой, 40 мг", "№30", 4100, "I25.1 | Атеросклеротическая болезнь сердца");
    const dLeve500 = drugInsert("Леветирацетам", "Таблетки, покрытые пленочной оболочкой, 500 мг", "№60", 11800, "G40.0 | Локализованная (фокальная) эпилепсия");
    const dTopi50 = drugInsert("Топирамат", "Таблетки, покрытые пленочной оболочкой, 50 мг", "№60", 9600, "G40.2 | Локализованная симптоматическая эпилепсия");
    const dLatano = drugInsert("Латанопрост", "Капли глазные, 0.005%, 2.5 мл", "№1", 5200, "H40.1 | Первичная открытоугольная глаукома");
    const dCande8 = drugInsert("Кандесартан", "Таблетки, 8 мг", "№28", 3600, "I10 | Эссенциальная (первичная) гипертензия");
    const dAmlo5 = drugInsert("Амлодипин", "Таблетки, 5 мг", "№30", 1800, "I10 | Эссенциальная (первичная) гипертензия");
    const dTora10 = drugInsert("Торасемид", "Таблетки, 10 мг", "№30", 3200, "I50.0 | Застойная сердечная недостаточность");
    const dBiso5 = drugInsert("Бисопролол", "Таблетки, покрытые пленочной оболочкой, 5 мг", "№30", 2100, "I11.9 | Гипертензивная болезнь сердца");
    const dGlime6 = drugInsert("Глимепирид", "Таблетки, 6 мг", "№30", 4800, "E11.9 | Сахарный диабет 2 типа");
    // Extensible catalog items: Vaccine (cold-chain) + Medical Device + Consumable
    const dFluVac = drugInsert(
      "Гриппол Плюс (Вакцина)",
      "Суспензия для в/м и п/к введения, 0.5 мл (тұмауға қарсы)",
      "1 доза",
      3400,
      "Z25.1 | Профилактическая иммунизация против гриппа",
      "vaccine",
      "Доза",
      "+2..+8°C",
      { cold_chain: true, age_group: "6 мес+" }
    );
    const dTestStrips = drugInsert(
      "Тест-жолақтар глюкометрге",
      "Тест-полоски для определения уровня глюкозы крови, №50",
      "№50",
      4900,
      "E11.7 | Сахарный диабет (самоконтроль)",
      "medical_device",
      "Упаковка",
      "+15..+25°C",
      { dlo_eligible: true, device_compat: "Universal" }
    );
    const dInsulinNeedles = drugInsert(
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

    // 6. Stock Batches across clinics (with Red <30d, Amber <90d, Green >90d)
    const addBatch = (clinicId: number, drugId: number, batch: string, packs: number, price: number, daysToExpiry: number) =>
      Number(
        runSql(
          "INSERT INTO stock_batches (clinic_id, drug_id, batch_number, packs, unit_price_kzt, expiry_date) VALUES (?, ?, ?, ?, ?, ?)",
          clinicId,
          drugId,
          batch,
          packs,
          price,
          addDays(daysToExpiry)
        ).lastInsertRowid
      );

    // AT4 (Pilot Clinic) — mix of deficits, tight reserves, and expiring-soon batches
    addBatch(at4, dLeve500, "LV-2025-09", 18, 11800, 145);
    addBatch(at4, dTopi50, "TP-2025-04", 26, 9600, 210);
    addBatch(at4, dEmpa25, "EM-2025-11", 14, 18200, 120);
    addBatch(at4, dEmpa10, "EM-2024-88", 35, 14500, 22);   // RED (<30d) expiring soon!
    addBatch(at4, dEmpa10, "EM-2026-01", 40, 14500, 260);
    addBatch(at4, dAtor40, "AT-2025-02", 52, 4100, 68);    // AMBER (<90d)
    addBatch(at4, dAtor10, "AT-2026-03", 95, 2400, 310);
    addBatch(at4, dLatano, "LT-2025-07", 24, 5200, 19);    // RED (<30d)
    addBatch(at4, dCande8, "CN-2026-04", 60, 3600, 190);
    addBatch(at4, dAmlo5, "AM-2026-05", 110, 1800, 290);
    addBatch(at4, dTora10, "TR-2025-08", 28, 3200, 54);    // AMBER (<90d)
    addBatch(at4, dBiso5, "BS-2026-02", 85, 2100, 240);
    addBatch(at4, dGlime6, "GL-2025-12", 16, 4800, 150);
    addBatch(at4, dFluVac, "VAC-2026-09", 180, 3400, 72);   // Cold chain vaccine (+2..+8°C)
    addBatch(at4, dTestStrips, "TS-2026-14", 65, 4900, 195);
    addBatch(at4, dInsulinNeedles, "IN-2026-08", 90, 3800, 320);

    // AT1 — Surplus of Леветирацетам 500 мг (expiring in 48 days!) and Эмпаглифлозин 25 мг
    const bAt1Leve = addBatch(at1, dLeve500, "LV-2024-77", 45, 11800, 48); // AMBER surplus -> great match for AT4!
    addBatch(at1, dEmpa25, "EM-2025-19", 38, 18200, 62);                   // AMBER surplus -> great match for AT4!
    addBatch(at1, dEmpa10, "EM-2026-04", 15, 14500, 220);                  // Deficit at AT1 -> AT4 expiring batch can go here!
    addBatch(at1, dAtor40, "AT-2026-01", 40, 4100, 280);
    addBatch(at1, dCande8, "CN-2025-09", 90, 3600, 25);                    // RED surplus

    // AT2 — Deficit of Эмпаглифлозин 10 мг & Латанопрост; surplus of Топирамат 50 мг
    const bAt2Topi = addBatch(at2, dTopi50, "TP-2024-61", 42, 9600, 39);   // AMBER surplus
    addBatch(at2, dEmpa10, "EM-2026-02", 8, 14500, 180);                   // Deficit
    addBatch(at2, dLatano, "LT-2026-01", 5, 5200, 210);                    // Deficit -> AT4 RED batch matches!
    addBatch(at2, dGlime6, "GL-2025-03", 55, 4800, 58);                    // AMBER surplus

    // AT3 — Surplus of Глимепирид & Бисопролол, deficit of Кандесартан
    addBatch(at3, dGlime6, "GL-2025-01", 65, 4800, 27);                    // RED surplus
    addBatch(at3, dCande8, "CN-2026-02", 12, 3600, 195);                   // Deficit
    addBatch(at3, dLeve500, "LV-2026-02", 34, 11800, 180);

    // AT5 — Deficit of Леветирацетам, surplus of Торасемид
    addBatch(at5, dLeve500, "LV-2026-03", 6, 11800, 240);
    addBatch(at5, dTora10, "TR-2025-05", 70, 3200, 24);                    // RED surplus
    addBatch(at5, dAtor10, "AT-2025-11", 120, 2400, 75);

    // Makhambet District Hospital — Rural clinic with deficits
    addBatch(mhm, dEmpa25, "EM-2026-03", 4, 18200, 200);
    addBatch(mhm, dLeve500, "LV-2026-04", 5, 11800, 175);
    addBatch(mhm, dAtor40, "AT-2025-06", 48, 4100, 44);                    // AMBER surplus

    // Other Oblasts (for Republic Admin view)
    addBatch(ast1, dEmpa25, "EM-AST-01", 120, 18200, 180);
    addBatch(ast1, dLeve500, "LV-AST-02", 85, 11800, 52);
    addBatch(alm1, dEmpa10, "EM-ALM-01", 140, 14500, 21);                  // RED
    addBatch(alm1, dTopi50, "TP-ALM-03", 60, 9600, 190);
    addBatch(akt1, dLeve500, "LV-AKT-01", 12, 11800, 220);                 // Deficit in neighbor oblast
    addBatch(akt1, dCande8, "CN-AKT-02", 95, 3600, 70);

    // 7. Quotas (Annual Main + Mid-Year Supp) with Digital Reservation ("Бронь")
    const addQuota = (
      clinicId: number,
      patientCode: string,
      doctorName: string,
      drugId: number,
      reqType: "annual_main" | "midyear_supp",
      planned: number,
      reserved: number,
      status: "active" | "reduced" | "cancelled" = "active",
      notes = ""
    ) =>
      runSql(
        `INSERT INTO quotas (clinic_id, patient_code, doctor_name, drug_id, request_type, year, planned_packs, reserved_packs, status, notes)
         VALUES (?, ?, ?, ?, ?, 2026, ?, ?, ?, ?)`,
        clinicId,
        patientCode,
        doctorName,
        drugId,
        reqType,
        planned,
        reserved,
        status,
        notes
      );

    // AT4 — Dr. Utebayev (Neurologist) planned patients on Леветирацетам 500 мг & Топирамат 50 мг
    addQuota(at4, "AT4-7K2M9", "Утебаев Дархан Бахитович", dLeve500, "annual_main", 12, 7, "active", "Жылдық негізгі өтінім");
    addQuota(at4, "AT4-3P8N4", "Утебаев Дархан Бахитович", dLeve500, "annual_main", 12, 8, "active", "Жылдық негізгі өтінім");
    addQuota(at4, "AT4-9R5W2", "Утебаев Дархан Бахитович", dLeve500, "annual_main", 12, 9, "active", "Жылдық негізгі өтінім");
    addQuota(at4, "AT4-4H6T8", "Утебаев Дархан Бахитович", dLeve500, "midyear_supp", 6, 5, "active", "Жыл ортасы доп. өтінім");
    // Total AT4 Леветирацетам reserved = 29 packs, while stock is only 18 packs -> clear deficit due to unplanned leakage!

    addQuota(at4, "AT4-2M7C5", "Утебаев Дархан Бахитович", dTopi50, "annual_main", 12, 6, "active", "Жылдық негізгі өтінім");
    addQuota(at4, "AT4-8V3X1", "Утебаев Дархан Бахитович", dTopi50, "annual_main", 12, 7, "active", "Жылдық негізгі өтінім");
    addQuota(at4, "AT4-5D9F2", "Утебаев Дархан Бахитович", dTopi50, "annual_main", 6, 0, "cancelled", "Схема ауыстырылды, бронь босатылды");

    // AT4 — Endocrinologist (Әлия Сейітова) planned patients on Эмпаглифлозин 25 мг, 10 мг & Глимепирид
    addQuota(at4, "AT4-6B4K7", "Әлия Сейітова", dEmpa25, "annual_main", 12, 8, "active");
    addQuota(at4, "AT4-1N8Q3", "Әлия Сейітова", dEmpa25, "annual_main", 12, 9, "active");
    addQuota(at4, "AT4-5W2Z9", "Әлия Сейітова", dEmpa25, "midyear_supp", 6, 5, "active");
    // Total AT4 Эмпаглифлозин 25 мг reserved = 22 packs, stock = 14 packs -> deficit!

    addQuota(at4, "AT4-7J5L1", "Әлия Сейітова", dEmpa10, "annual_main", 12, 7, "active");
    addQuota(at4, "AT4-3C9M6", "Әлия Сейітова", dEmpa10, "annual_main", 12, 8, "active");
    addQuota(at4, "AT4-4P2R8", "Әлия Сейітова", dGlime6, "annual_main", 12, 10, "active");
    addQuota(at4, "AT4-9T6V4", "Әлия Сейітова", dGlime6, "annual_main", 12, 9, "active");

    // AT4 — Cardiologist (Нұрлан Қайыров)
    addQuota(at4, "AT4-8K1X5", "Нұрлан Қайыров", dAtor40, "annual_main", 12, 8, "active");
    addQuota(at4, "AT4-2F7N3", "Нұрлан Қайыров", dCande8, "annual_main", 12, 9, "active");
    addQuota(at4, "AT4-6G4S2", "Нұрлан Қайыров", dBiso5, "annual_main", 12, 7, "active");
    addQuota(at4, "AT4-5M9Y7", "Нұрлан Қайыров", dTora10, "annual_main", 12, 8, "active");
    addQuota(at4, "AT4-1R3H6", "Нұрлан Қайыров", dLatano, "annual_main", 6, 4, "active");

    // Other clinics' quotas so redistribution matcher sees real deficits & surpluses
    addQuota(at1, "AT1-4K8M2", "Жанатова Г.С.", dEmpa10, "annual_main", 24, 24, "active");
    addQuota(at1, "AT1-9P2N5", "Жанатова Г.С.", dLeve500, "annual_main", 12, 10, "active");
    addQuota(at2, "AT2-3W7R1", "Смағұлов Е.Т.", dEmpa10, "annual_main", 24, 22, "active");
    addQuota(at2, "AT2-6M4T8", "Смағұлов Е.Т.", dLatano, "annual_main", 18, 16, "active");
    addQuota(at3, "AT3-8N5V2", "Құрманғалиева А.Б.", dCande8, "annual_main", 30, 26, "active");
    addQuota(at5, "AT5-2H9K4", "Тілеубергенов Б.Қ.", dLeve500, "annual_main", 24, 20, "active");
    addQuota(mhm, "MHM-7C3P6", "Баймұханов С.А.", dEmpa25, "annual_main", 18, 16, "active");
    addQuota(mhm, "MHM-5R8L1", "Баймұханов С.А.", dLeve500, "annual_main", 18, 15, "active");
    addQuota(akt1, "AKT-9D4M7", "Есенова М.Р.", dLeve500, "annual_main", 36, 32, "active");

    // 8. Prescriptions (showing Planned vs Unplanned "Ортақ қазан" leakage!)
    const addRx = (
      clinicId: number,
      recipe: string,
      patientCode: string,
      diag: string,
      drugId: number,
      packs: number,
      daysAgo: number,
      doctor: string,
      status: "Выписан" | "Обеспечен" | "Отменен",
      classification: "planned" | "unplanned"
    ) =>
      runSql(
        `INSERT INTO prescriptions (clinic_id, recipe_number, patient_code, diagnosis, drug_id, packs, unit, issue_date, doctor_name, status, classification, source)
         VALUES (?, ?, ?, ?, ?, ?, 'Упаковка', ?, ?, ?, ?, 'seed')`,
        clinicId,
        recipe,
        patientCode,
        diag,
        drugId,
        packs,
        addDays(-daysAgo),
        doctor,
        status,
        classification
      );

    // AT4 Леветирацетам: Planned consumed = 11, Unplanned ("Ортақ қазан") = 9 packs!
    addRx(at4, "U-062666914", "AT4-7K2M9", "G40.0 | Локализованная эпилепсия", dLeve500, 5, 18, "Утебаев Дархан Бахитович", "Обеспечен", "planned");
    addRx(at4, "U-062666915", "AT4-3P8N4", "G40.0 | Локализованная эпилепсия", dLeve500, 4, 14, "Утебаев Дархан Бахитович", "Обеспечен", "planned");
    addRx(at4, "U-062666916", "AT4-9R5W2", "G40.0 | Локализованная эпилепсия", dLeve500, 3, 9, "Утебаев Дархан Бахитович", "Выписан", "planned");
    addRx(at4, "B-06262021", "AT4-UNP01", "G40.0 | Локализованная эпилепсия", dLeve500, 4, 12, "Қабылдау дәрігері (учаске №3)", "Обеспечен", "unplanned");
    addRx(at4, "B-06262022", "AT4-UNP02", "G40.2 | Симптоматическая эпилепсия", dLeve500, 3, 7, "Қабылдау дәрігері (учаске №7)", "Обеспечен", "unplanned");
    addRx(at4, "B-06262023", "AT4-UNP03", "G40.0 | Локализованная эпилепсия", dLeve500, 2, 3, "Қабылдау дәрігері (жаңа тіркелген)", "Выписан", "unplanned");

    // AT4 Эмпаглифлозин 25 мг: Planned consumed = 7, Unplanned = 8 packs!
    addRx(at4, "U-062667101", "AT4-6B4K7", "E11.7 | Инсулиннезависимый сахарный диабет", dEmpa25, 4, 16, "Әлия Сейітова", "Обеспечен", "planned");
    addRx(at4, "U-062667102", "AT4-1N8Q3", "E11.7 | Инсулиннезависимый сахарный диабет", dEmpa25, 3, 11, "Әлия Сейітова", "Обеспечен", "planned");
    addRx(at4, "B-06262105", "AT4-UNP04", "E11.7 | Инсулиннезависимый сахарный диабет", dEmpa25, 5, 10, "Учаскелік терапевт №2", "Обеспечен", "unplanned");
    addRx(at4, "B-06262106", "AT4-UNP05", "E11.7 | Инсулиннезависимый сахарный диабет", dEmpa25, 3, 4, "Учаскелік терапевт №5", "Выписан", "unplanned");

    // AT4 Other drugs
    addRx(at4, "U-062667201", "AT4-2M7C5", "G40.2 | Локализованная эпилепсия", dTopi50, 4, 15, "Утебаев Дархан Бахитович", "Обеспечен", "planned");
    addRx(at4, "U-062667202", "AT4-5D9F2", "G40.2 | Локализованная эпилепсия", dTopi50, 2, 6, "Утебаев Дархан Бахитович", "Отменен", "planned");
    addRx(at4, "U-062667203", "AT4-7J5L1", "E11.7 | Сахарный диабет 2 типа", dEmpa10, 5, 12, "Әлия Сейітова", "Обеспечен", "planned");
    addRx(at4, "U-062667204", "AT4-8K1X5", "I25.1 | Атеросклеротическая болезнь сердца", dAtor40, 4, 8, "Нұрлан Қайыров", "Обеспечен", "planned");
    addRx(at4, "B-06262201", "AT4-UNP06", "I25.1 | Атеросклеротическая болезнь сердца", dAtor40, 3, 5, "Учаскелік терапевт №1", "Обеспечен", "unplanned");
    addRx(at4, "U-062667205", "AT4-4P2R8", "E11.9 | Сахарный диабет 2 типа", dGlime6, 2, 6, "Әлия Сейітова", "Обеспечен", "planned");
    addRx(at4, "B-06262202", "AT4-UNP07", "E11.9 | Сахарный диабет 2 типа", dGlime6, 4, 2, "Учаскелік терапевт №4", "Обеспечен", "unplanned");
    addRx(at4, "U-062667206", "AT4-2F7N3", "I10 | Эссенциальная гипертензия", dCande8, 3, 9, "Нұрлан Қайыров", "Обеспечен", "planned");
    addRx(at4, "U-062667207", "AT4-1R3H6", "H40.1 | Глаукома", dLatano, 2, 13, "Нұрлан Қайыров", "Обеспечен", "planned");

    // Other clinics prescriptions
    addRx(at1, "U-062668001", "AT1-4K8M2", "E11.7 | Сахарный диабет 2 типа", dEmpa10, 6, 10, "Жанатова Г.С.", "Обеспечен", "planned");
    addRx(at2, "U-062668002", "AT2-3W7R1", "E11.7 | Сахарный диабет 2 типа", dEmpa10, 5, 8, "Смағұлов Е.Т.", "Выписан", "planned");
    addRx(at5, "U-062668003", "AT5-2H9K4", "G40.0 | Эпилепсия", dLeve500, 4, 7, "Тілеубергенов Б.Қ.", "Обеспечен", "planned");
    addRx(mhm, "U-062668004", "MHM-7C3P6", "E11.7 | Сахарный диабет 2 типа", dEmpa25, 3, 5, "Баймұханов С.А.", "Выписан", "planned");

    // 9. Redistributions (Completed showing real savings + Pending ready to approve!)
    runSql(
      `INSERT INTO redistributions (from_clinic_id, to_clinic_id, drug_id, batch_id, packs, unit_price_kzt, estimated_savings_kzt, reason, status, requested_by, approved_by, confirmed_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, NULL, NULL)`,
      at1,
      at4,
      dLeve500,
      bAt1Leve,
      20,
      11800,
      236000,
      "Атырау №1 емханада 48 күнде мерзімі бітетін артық қор бар; №4 емханада 11 қаптама тапшылық",
      pharmAt4
    );

    runSql(
      `INSERT INTO redistributions (from_clinic_id, to_clinic_id, drug_id, batch_id, packs, unit_price_kzt, estimated_savings_kzt, reason, status, requested_by, approved_by, confirmed_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'approved', ?, ?, NULL)`,
      at2,
      at4,
      dTopi50,
      bAt2Topi,
      12,
      9600,
      115200,
      "Мерзімі 39 күнде бітетін партияны есептен шығарудан сақтау (қалалық деңгей мақұлдады)",
      pharmAt4,
      cityAdmin
    );

    // Completed redistributions (already saved ₸!)
    runSql(
      `INSERT INTO redistributions (from_clinic_id, to_clinic_id, drug_id, batch_id, packs, unit_price_kzt, estimated_savings_kzt, reason, status, requested_by, approved_by, confirmed_by)
       VALUES (?, ?, ?, NULL, ?, ?, ?, ?, 'completed', ?, ?, ?)`,
      at4,
      at2,
      dEmpa10,
      18,
      14500,
      261000,
      "Мерзімі 25 күн қалған Эмпаглифлозин 10 мг №2 емханаға уақытылы берілді",
      pharmAt4,
      cityAdmin,
      adminAt4
    );

    runSql(
      `INSERT INTO redistributions (from_clinic_id, to_clinic_id, drug_id, batch_id, packs, unit_price_kzt, estimated_savings_kzt, reason, status, requested_by, approved_by, confirmed_by)
       VALUES (?, ?, ?, NULL, ?, ?, ?, ?, 'completed', ?, ?, ?)`,
      at3,
      mhm,
      dGlime6,
      30,
      4800,
      144000,
      "Махамбет аудандық ауруханасының тапшылығы облыс ішінде жабылды",
      oblAdmin,
      oblAdmin,
      oblAdmin
    );

    runSql(
      `INSERT INTO redistributions (from_clinic_id, to_clinic_id, drug_id, batch_id, packs, unit_price_kzt, estimated_savings_kzt, reason, status, requested_by, approved_by, confirmed_by)
       VALUES (?, ?, ?, NULL, ?, ?, ?, ?, 'completed', ?, ?, ?)`,
      ast1,
      akt1,
      dLeve500,
      25,
      11800,
      295000,
      "Облысаралық қайта бөлу: Астана → Ақтөбе (мерзімі 52 күн)",
      repAdmin,
      repAdmin,
      repAdmin
    );

    // 10. Regimen Release Events & Cancellation Reasons (Clinical & Dispensary Dynamics + Бронь -> Бос қор!)
    const addEvent = (
      clinicId: number,
      patientCode: string,
      drugId: number,
      doctorName: string,
      eventType: "cancel" | "dose_reduce" | "dose_increase" | "islo_cancelled",
      cancelReason: string,
      freedPacks: number,
      note: string,
      reallocStatus: "open" | "reallocated_local" | "reallocated_interclinic" | "dismissed",
      suggestedTarget: string,
      daysAgo: number
    ) =>
      runSql(
        `INSERT INTO regimen_events (clinic_id, patient_code, drug_id, doctor_name, event_type, cancel_reason, freed_packs, note, reallocation_status, suggested_target, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        clinicId,
        patientCode,
        drugId,
        doctorName,
        eventType,
        cancelReason,
        freedPacks,
        note,
        reallocStatus,
        suggestedTarget,
        addDays(-daysAgo) + " 10:30:00"
      );

    // Топирамат 50 мг — high cancellation rate (3 cancellations: adverse_effect, regimen_change, inefficacy) -> triggers "Себебін тексеру керек"!
    addEvent(at4, "AT4-5D9F2", dTopi50, "Утебаев Дархан Бахитович", "cancel", "regimen_change", 6, "Емдеу схемасы Леветирацетамға ауыстырылды. 6 қаптама Бронь → Бос қорға босатылды.", "open", "Емхана ішінде кезекте тұрған науқасқа немесе №5 емханаға қайта бөлуге дайын", 5);
    addEvent(at4, "AT4-9X2L1", dTopi50, "Утебаев Дархан Бахитович", "cancel", "adverse_effect", 5, "Жанама әсер (ұйқышылдық, парестезия) байқалды. Бронь босатылды.", "reallocated_local", "Жергілікті кезектегі науқасқа қайта бөлінді", 24);
    addEvent(at4, "AT4-4K7V8", dTopi50, "Утебаев Дархан Бахитович", "cancel", "inefficacy", 4, "Ұстамалар жиілігі төмендемеді — тиімсіздікке байланысты тоқтатылды.", "reallocated_local", "Жергілікті кезектегі науқасқа қайта бөлінді", 42);

    // Глимепирид 6 мг — 3 cancellations (adverse_effect x2, removed_d_register x1) -> triggers investigation alert!
    addEvent(at4, "AT4-3M8Q2", dGlime6, "Әлия Сейітова", "cancel", "adverse_effect", 5, "Жиі гипогликемия (жанама әсер). 5 қаптама Бос қорға қайтарылды.", "open", "Атырау №4 емханада кезектегі науқастарға бағыттау ұсынылады", 8);
    addEvent(at4, "AT4-7N1W4", dGlime6, "Әлия Сейітова", "cancel", "adverse_effect", 4, "Гипогликемиялық эпизодтар — Эмпаглифлозинге ауыстырылды.", "reallocated_local", "Жергілікті кезектегі науқасқа қайта бөлінді", 35);
    addEvent(at4, "AT4-2R5P9", dGlime6, "Әлия Сейітова", "cancel", "removed_d_register", 6, "Науқас Д-есептен шығарылды (басқа өңірге көшу).", "reallocated_interclinic", "Махамбет аудандық ауруханасына қайта бөлінді", 52);

    // Additional D-register removals & transfers across drugs
    addEvent(at4, "AT4-6H3K1", dAtor40, "Нұрлан Қайыров", "cancel", "removed_d_register", 4, "Д-есептен шығарылды. 4 қаптама Бос қорға босатылды.", "reallocated_local", "Жергілікті кезектегі науқасқа берілді", 19);
    addEvent(at4, "AT4-1V9T3", dCande8, "Нұрлан Қайыров", "cancel", "transferred_clinic", 5, "Науқас №2 емханаға ауысты. 5 қаптама Бос қорға босатылды.", "open", "Атырау №3 емханаға қайта бөлу ұсынылады", 11);
    addEvent(at1, "AT1-8B2M4", dEmpa10, "Жанатова Г.С.", "cancel", "removed_d_register", 7, "Д-есептен шығарылды. 7 қаптама Бос қорға босатылды.", "reallocated_local", "Жергілікті науқасқа қайта бөлінді", 29);
    addEvent(at2, "AT2-5C6N8", dTora10, "Смағұлов Е.Т.", "cancel", "inefficacy", 3, "Тиімсіздік себебінен тоқтатылды.", "reallocated_local", "Жергілікті резервке қайтарылды", 15);
    addEvent(at4, "AT4-8J4P2", dLeve500, "Утебаев Дархан Бахитович", "dose_reduce", "regimen_change", 3, "Доза 1000 мг → 500 мг төмендетілді. 3 қаптама Бос қорға босатылды.", "reallocated_local", "Өтінімнен тыс науқасқа бағытталды", 12);

    // Earlier-month unplanned/new patient prescriptions for 4-month Newly Added Patients trend
    addRx(at4, "B-06259001", "AT4-NEW11", "E11.7 | Инсулиннезависимый сахарный диабет", dEmpa25, 2, 95, "Әлия Сейітова", "Обеспечен", "unplanned");
    addRx(at4, "B-06259002", "AT4-NEW12", "G40.0 | Локализованная эпилепсия", dLeve500, 2, 88, "Утебаев Дархан Бахитович", "Обеспечен", "unplanned");
    addRx(at4, "B-06259003", "AT4-NEW13", "I25.1 | Атеросклеротическая болезнь сердца", dAtor40, 2, 66, "Нұрлан Қайыров", "Обеспечен", "unplanned");
    addRx(at4, "B-06259004", "AT4-NEW14", "E11.7 | Инсулиннезависимый сахарный диабет", dEmpa10, 2, 61, "Әлия Сейітова", "Обеспечен", "unplanned");
    addRx(at4, "B-06259005", "AT4-NEW15", "G40.0 | Локализованная эпилепсия", dLeve500, 2, 58, "Утебаев Дархан Бахитович", "Обеспечен", "unplanned");
    addRx(at4, "B-06259006", "AT4-NEW16", "I10 | Эссенциальная гипертензия", dCande8, 2, 38, "Нұрлан Қайыров", "Обеспечен", "unplanned");
    addRx(at4, "B-06259007", "AT4-NEW17", "E11.7 | Инсулиннезависимый сахарный диабет", dEmpa25, 3, 34, "Әлия Сейітова", "Обеспечен", "unplanned");
    addRx(at4, "B-06259008", "AT4-NEW18", "G40.0 | Локализованная эпилепсия", dLeve500, 2, 31, "Утебаев Дархан Бахитович", "Обеспечен", "unplanned");
    addRx(at1, "B-06259009", "AT1-NEW21", "E11.7 | Инсулиннезависимый сахарный диабет", dEmpa10, 2, 40, "Жанатова Г.С.", "Обеспечен", "unplanned");
    addRx(at2, "B-06259010", "AT2-NEW22", "H40.1 | Первичная открытоугольная глаукома", dLatano, 2, 22, "Смағұлов Е.Т.", "Обеспечен", "unplanned");

    // 11. Sample Import Log
    runSql(
      `INSERT INTO import_logs (clinic_id, user_id, import_type, adapter_name, rows_total, rows_planned, rows_unplanned, rows_cancelled_released)
       VALUES (?, ?, 'prescriptions', 'excel_import', 19, 12, 7, 1)`,
      at4,
      pharmAt4
    );

    db.exec("COMMIT");
    console.log("Seeded Ақылды дәріхана database with realistic Kazakhstani DLO data.");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}
