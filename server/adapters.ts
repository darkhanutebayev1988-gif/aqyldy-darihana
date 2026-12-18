export interface SanitizedPrescriptionRow {
  recipe_number: string;
  patient_code: string;
  diagnosis: string;
  mnn: string;
  description: string;
  packing: string;
  packs: number;
  unit: string;
  issue_date: string;
  doctor_name: string;
  status: "Выписан" | "Обеспечен" | "Отменен";
}

export interface SanitizedStockRow {
  mnn: string;
  description: string;
  packing?: string;
  batch_number: string;
  packs: number;
  unit_price_kzt: number;
  expiry_date: string;
  trade_name?: string;
  manufacturer?: string;
}

export interface DataSourceStatus {
  id: string;
  name_kk: string;
  name_ru: string;
  mode: "active" | "planned";
  description_kk: string;
  description_ru: string;
  zero_pii_enforced: boolean;
}

export interface DataSourceAdapter {
  readonly id: string;
  getStatus(): DataSourceStatus;
  validateZeroPii(payload: unknown): { ok: boolean; violation?: string };
}

const FORBIDDEN_PII_KEYS = new Set([
  "fio",
  "fio_patient",
  "patient_name",
  "iin",
  "иин",
  "фио",
  "фио пациента",
  "аты-жөні",
  "жсн"
]);

function checkObjectForPii(obj: unknown): string | undefined {
  if (!obj || typeof obj !== "object") return undefined;
  if (Array.isArray(obj)) {
    for (const item of obj) {
      const v = checkObjectForPii(item);
      if (v) return v;
    }
    return undefined;
  }
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    const norm = k.trim().toLowerCase();
    if (FORBIDDEN_PII_KEYS.has(norm)) {
      return `Запрещенное поле персональных данных / Дербес дерек өрісі табылды: ${k}`;
    }
    if (typeof v === "string" && /^\d{6}\*{6}$/.test(v.trim())) {
      return `Обнаружен маскированный ИИН в поле ${k} — сервер не принимает ИИН`;
    }
    if (typeof v === "string" && /^\d{12}$/.test(v.trim())) {
      return `Обнаружен 12-значный ИИН в поле ${k} — сервер не принимает ИИН`;
    }
    if (typeof v === "object" && v !== null) {
      const nested = checkObjectForPii(v);
      if (nested) return nested;
    }
  }
  return undefined;
}

export class ExcelImportAdapter implements DataSourceAdapter {
  readonly id = "excel_import";

  getStatus(): DataSourceStatus {
    return {
      id: this.id,
      name_kk: "ИСЛО Excel импорты (Белсенді — Пилот)",
      name_ru: "Импорт Excel из ИСЛО (Активен — Пилот)",
      mode: "active",
      description_kk: "Браузер ішінде ФИО мен ИИН-ді кездейсоқ кодқа ауыстырып, дербес дерексіз жүктеу.",
      description_ru: "Локальная псевдонимизация ФИО и ИИН в браузере без отправки ПДн на сервер.",
      zero_pii_enforced: true
    };
  }

  validateZeroPii(payload: unknown): { ok: boolean; violation?: string } {
    const violation = checkObjectForPii(payload);
    return violation ? { ok: false, violation } : { ok: true };
  }
}

export class IsloApiAdapter implements DataSourceAdapter {
  readonly id = "islo_api";

  getStatus(): DataSourceStatus {
    return {
      id: this.id,
      name_kk: "ИСЛО тікелей API синхрондау (Келесі кезең)",
      name_ru: "Прямая синхронизация API ИСЛО (Следующий этап)",
      mode: "planned",
      description_kk: "Облздрав / ДСМ келісімінен кейін дәрігер рецепт жазған сәтте автоматты синхрондалады. Интерфейс дайын.",
      description_ru: "Автоматическая синхронизация при выписке рецепта после интеграции с ИСЛО. Адаптер готов к подключению.",
      zero_pii_enforced: true
    };
  }

  validateZeroPii(payload: unknown): { ok: boolean; violation?: string } {
    const violation = checkObjectForPii(payload);
    return violation ? { ok: false, violation } : { ok: true };
  }

  async syncFromIslo(): Promise<{ connected: false; message_kk: string; message_ru: string }> {
    return {
      connected: false,
      message_kk: "ИСЛО API адаптері келесі кезеңге дайын. Пилот кезеңінде Excel импортын пайдаланыңыз.",
      message_ru: "Адаптер API ИСЛО подготовлен для следующего этапа. В пилоте используйте импорт Excel."
    };
  }
}

export const excelImportAdapter = new ExcelImportAdapter();
export const isloApiAdapter = new IsloApiAdapter();
