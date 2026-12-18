import * as XLSX from "xlsx";
import { pseudonymizePatient } from "./cryptoVault";

export interface ParsedPrescriptionPreviewRow {
  // Local-only fields (shown in preview, NEVER sent to server!)
  local_fio: string;
  local_iin: string;
  // Sanitized Zero-PII fields sent to server
  sanitized: {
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
  };
}

export interface ParsedStockRow {
  mnn: string;
  description: string;
  packing: string;
  batch_number: string;
  packs: number;
  unit_price_kzt: number;
  expiry_date: string;  trade_name: string;
  manufacturer: string;
}

function findCol(row: Record<string, unknown>, candidates: string[]): string {
  const entries = Object.entries(row);
  for (const cand of candidates) {
    const low = cand.toLowerCase();
    const hit = entries.find(([k, v]) => k.toLowerCase().includes(low) && v !== undefined && v !== null && String(v).trim() !== "");
    if (hit && hit[1] !== undefined && hit[1] !== null) {
      return String(hit[1]).trim();
    }
  }
  return "";
}

function normalizeDate(val: string): string {
  if (!val) return new Date().toISOString().slice(0, 10);
  // DD.MM.YYYY -> YYYY-MM-DD
  const dmy = val.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
  if (dmy) {
    return `${dmy[3]}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}`;
  }
  if (/^\d{4}-\d{2}-\d{2}/.test(val)) return val.slice(0, 10);
  return new Date().toISOString().slice(0, 10);
}

export async function parseIsloPrescriptionsExcel(
  file: File,
  clinicPrefix = "AT4"
): Promise<ParsedPrescriptionPreviewRow[]> {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: "array" });
  const sheet = wb.Sheets[wb.SheetNames[0]];
  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: "" });

  const results: ParsedPrescriptionPreviewRow[] = [];
  for (const row of rawRows) {
    const recipe = findCol(row, ["№ рецепта", "номер рецепта", "рецепт"]);
    const fio = findCol(row, ["фио пациента", "пациент", "науқас"]);
    const iin = findCol(row, ["иин", "жсн"]);
    const diag = findCol(row, ["диагноз", "мкб"]);
    const mnn = findCol(row, ["мнн", "номенклатура", "наименование"]);
    const desc = findCol(row, ["описание", "характеристика", "доза"]);
    const packing = findCol(row, ["фасовка"]);
    const qtyRaw = findCol(row, ["количество", "кол-во", "саны"]);
    const unit = findCol(row, ["ед.изм", "ед. изм", "өлшем"]) || "Упаковка";
    const dateRaw = findCol(row, ["дата выписки", "дата"]);
    const doctor = findCol(row, ["фио врача", "врач", "дәрігер"]);
    const statusRaw = findCol(row, ["статус"]);

    if (!recipe && !mnn) continue;

    const { code } = pseudonymizePatient(fio || "Пациент-" + recipe, iin || "000000", clinicPrefix);
    const status: "Выписан" | "Обеспечен" | "Отменен" =
      statusRaw.toLowerCase().includes("обеспеч")
        ? "Обеспечен"
        : statusRaw.toLowerCase().includes("отмен")
          ? "Отменен"
          : "Выписан";

    results.push({
      local_fio: fio || "(көрсетілмеген)",
      local_iin: iin || "******",
      sanitized: {
        recipe_number: recipe || `RX-${Date.now()}-${results.length}`,
        patient_code: code,
        diagnosis: diag,
        mnn,
        description: desc || "Стандарт",
        packing: packing || "№30",
        packs: Math.max(1, Number(String(qtyRaw).replace(",", ".")) || 1),
        unit,
        issue_date: normalizeDate(dateRaw),
        doctor_name: doctor || "ИСЛО дәрігері",
        status
      }
    });
  }
  return results;
}

export async function parseStockExcel(file: File): Promise<ParsedStockRow[]> {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: "array" });
  const sheet = wb.Sheets[wb.SheetNames[0]];
  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: "" });

  const results: ParsedStockRow[] = [];
  const TRADE_KEYS = ["торговое наименование", "торговое название", "торговое имя", "сауда атауы", "бренд", "trade"];
  const MANUF_KEYS = ["производитель", "өндіруші", "завод", "manufacturer"];
  for (const row of rawRows) {
    // Skip trade-name / manufacturer columns when locating the MNN column ("Торговое наименование" also contains "наименование")
    const mnnRow: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(row)) {
      const kl = k.toLowerCase();
      if (TRADE_KEYS.some((x) => kl.includes(x)) || MANUF_KEYS.some((x) => kl.includes(x))) continue;
      mnnRow[k] = v;
    }
    const mnn = findCol(mnnRow, ["мнн", "наименование", "атауы"]);
    if (!mnn) continue;
    const desc = findCol(row, ["описание", "характеристика", "доза"]) || "Стандарт";
    const packing = findCol(row, ["фасовка"]) || "№30";
    const batch = findCol(row, ["серия", "партия"]) || `IMP-${Math.floor(1000 + Math.random() * 9000)}`;
    const packs = Math.max(1, Number(findCol(row, ["количество", "остаток", "саны"])) || 10);
    const price = Math.max(100, Number(findCol(row, ["цена", "бағасы", "тенге"])) || 5000);
    const expiry = normalizeDate(findCol(row, ["срок", "годности", "мерзімі"]));
    const tradeName = findCol(row, TRADE_KEYS);
    const manufacturer = findCol(row, MANUF_KEYS);

    results.push({ mnn, description: desc, packing, batch_number: batch, packs, unit_price_kzt: price, expiry_date: expiry, trade_name: tradeName, manufacturer });
  }
  return results;
}

export function downloadSampleIsloPrescriptionsTemplate(): void {
  const rows = [
    {
      "№ рецепта": "U-062670001",
      "ФИО пациента": "Сейітов Нұрлан Асанұлы",
      "ИИН": "680412******",
      "Диагноз": "G40.0 | Локализованная (фокальная) эпилепсия",
      "МНН / Номенклатура / Наименование": "Леветирацетам",
      "Описание / Характеристика": "Таблетки, покрытые пленочной оболочкой, 500 мг",
      "Фасовка": "№60",
      "Количество": 2,
      "Ед.изм.": "Упаковка",
      "Дата выписки": "18.12.2026",
      "ФИО врача": "Утебаев Дархан Бахитович",
      "Статус": "Выписан"
    },
    {
      "№ рецепта": "B-062670002",
      "ФИО пациента": "Қасымова Гүлмира Бекқызы",
      "ИИН": "590823******",
      "Диагноз": "E11.7 | Инсулиннезависимый сахарный диабет",
      "МНН / Номенклатура / Наименование": "Эмпаглифлозин",
      "Описание / Характеристика": "Таблетки, покрытые пленочной оболочкой, 25 мг",
      "Фасовка": "№30",
      "Количество": 3,
      "Ед.изм.": "Упаковка",
      "Дата выписки": "18.12.2026",
      "ФИО врача": "Әлия Сейітова",
      "Статус": "Обеспечен"
    },
    {
      "№ рецепта": "U-062670003",
      "ФИО пациента": "Мұратов Серік Ерланұлы",
      "ИИН": "741105******",
      "Диагноз": "G40.2 | Локализованная симптоматическая эпилепсия",
      "МНН / Номенклатура / Наименование": "Топирамат",
      "Описание / Характеристика": "Таблетки, покрытые пленочной оболочкой, 50 мг",
      "Фасовка": "№60",
      "Количество": 2,
      "Ед.изм.": "Упаковка",
      "Дата выписки": "18.12.2026",
      "ФИО врача": "Утебаев Дархан Бахитович",
      "Статус": "Отменен"
    }
  ];
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Выписанные");
  XLSX.writeFile(wb, "ISLO_Vypisannye_Sample.xlsx");
}

export function downloadSampleStockTemplate(): void {
  const rows = [
    {
      "МНН / Наименование": "Леветирацетам",
      "Торговое наименование": "Кеппра",
      "Производитель": "UCB Pharma",
      "Описание / Характеристика": "Таблетки, покрытые пленочной оболочкой, 500 мг",
      "Фасовка": "№60",
      "Серия / Партия": "LV-2026-NEW1",
      "Количество (уп.)": 30,
      "Цена за уп. (₸)": 11800,
      "Срок годности": "15.08.2027"
    },
    {
      "МНН / Наименование": "Эмпаглифлозин",
      "Торговое наименование": "Джардинс",
      "Производитель": "Boehringer Ingelheim",
      "Описание / Характеристика": "Таблетки, покрытые пленочной оболочкой, 25 мг",
      "Фасовка": "№30",
      "Серия / Партия": "EM-2026-NEW2",
      "Количество (уп.)": 25,
      "Цена за уп. (₸)": 18200,
      "Срок годности": "20.02.2027"
    }
  ];
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Остатки");
  XLSX.writeFile(wb, "ISLO_Ostatki_Sample.xlsx");
}

export function exportSupplementalRequestExcel(
  rows: Array<{
    clinic_name_kk: string;
    mnn: string;
    description: string;
    packing: string;
    total_stock: number;
    reserved_packs: number;
    consumed_unplanned: number;
    suggested_supp_packs: number;
    suggested_supp_cost_kzt: number;
  }>
): void {
  const data = rows
    .filter((r) => r.suggested_supp_packs > 0)
    .map((r, idx) => ({
      "№": idx + 1,
      "Емхана / Медорганизация": r.clinic_name_kk,
      "МНН / Наименование": r.mnn,
      "Доза / Форма": r.description,
      "Фасовка": r.packing,
      "Қазіргі қалдық (уп.)": r.total_stock,
      "Жоспарлы бронь (уп.)": r.reserved_packs,
      "Өтінімнен тыс кеткен (уп.)": r.consumed_unplanned,
      "Доп. өтінім (уп.)": r.suggested_supp_packs,
      "Болжамды сома (₸)": r.suggested_supp_cost_kzt
    }));
  const ws = XLSX.utils.json_to_sheet(data);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Доп_өтінім_2026");
  XLSX.writeFile(wb, "SyncMed_Pharm_Dop_Otinim_2026.xlsx");
}
