import React, { useEffect, useState } from "react";
import { Upload, ShieldCheck, Download, KeyRound, Lock, FileSpreadsheet, CheckCircle2, Plug } from "lucide-react";
import { apiFetch } from "../api";
import {
  downloadSampleIsloPrescriptionsTemplate,
  downloadSampleStockTemplate,
  parseIsloPrescriptionsExcel,
  parseStockExcel,
  type ParsedPrescriptionPreviewRow,
  type ParsedStockRow
} from "../utils/excelParser";
import {
  exportEncryptedVaultBackup,
  getVaultCount,
  importEncryptedVaultBackup
} from "../utils/cryptoVault";
import type { Lang, User } from "../types";

interface AdapterStatus {
  id: string;
  name_kk: string;
  name_ru: string;
  mode: "active" | "planned";
  description_kk: string;
  description_ru: string;
  zero_pii_enforced: boolean;
}

interface ImportLog {
  id: number;
  clinic_name_kk: string;
  user_name: string;
  import_type: string;
  rows_total: number;
  rows_planned: number;
  rows_unplanned: number;
  rows_cancelled_released: number;
  created_at: string;
}

export const ImportPage: React.FC<{ lang: Lang; user: User }> = ({ lang, user }) => {
  const [tab, setTab] = useState<"prescriptions" | "stock">("prescriptions");
  const [adapters, setAdapters] = useState<AdapterStatus[]>([]);
  const [logs, setLogs] = useState<ImportLog[]>([]);
  const [rxPreview, setRxPreview] = useState<ParsedPrescriptionPreviewRow[]>([]);
  const [stockPreview, setStockPreview] = useState<ParsedStockRow[]>([]);
  const [vaultCount, setVaultCount] = useState<number>(getVaultCount());
  const [passphrase, setPassphrase] = useState("Atyrau2026!");
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const loadAdapters = () => {
    apiFetch<{ adapters: AdapterStatus[]; logs: ImportLog[] }>("/adapters").then((res) => {
      setAdapters(res.adapters);
      setLogs(res.logs);
    });
  };

  useEffect(() => {
    loadAdapters();
  }, [user.id]);

  const handleRxFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = await parseIsloPrescriptionsExcel(file, user.clinic_code || "AT4");
      setRxPreview(parsed);
      setVaultCount(getVaultCount());
      setStatusMsg(
        lang === "kk"
          ? `${parsed.length} жол браузер ішінде оқылды. ФИО мен ИИН кездейсоқ кодқа ауыстырылды — серверге жіберілмейді!`
          : `Прочитано ${parsed.length} строк в браузере. ФИО и ИИН заменены случайными кодами — на сервер не уходят!`
      );
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Excel parse error");
    }
  };

  const handleStockFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = await parseStockExcel(file);
      setStockPreview(parsed);
      setStatusMsg(`${parsed.length} ${lang === "kk" ? "қалдық партиясы оқылды." : "партий остатков прочитано."}`);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Excel parse error");
    }
  };

  const confirmRxImport = async () => {
    if (rxPreview.length === 0) return;
    setBusy(true);
    try {
      // ONLY sanitized Zero-PII payload leaves the browser!
      const sanitizedRows = rxPreview.map((r) => r.sanitized);
      const res = await apiFetch<{
        imported: number;
        planned: number;
        unplanned: number;
        cancelled_released: number;
        freed_packs: number;
      }>("/import/prescriptions", {
        method: "POST",
        body: JSON.stringify({ rows: sanitizedRows })
      });
      setStatusMsg(
        lang === "kk"
          ? `Сәтті жүктелді: ${res.imported} рецепт (Жоспарлы: ${res.planned}, Өтінімнен тыс: ${res.unplanned}, «Отменен» босаған бронь: ${res.freed_packs} уп.).`
          : `Успешно загружено: ${res.imported} рецептов (Плановых: ${res.planned}, Вне плана: ${res.unplanned}, освобождено от «Отменен»: ${res.freed_packs} уп.).`
      );
      setRxPreview([]);
      loadAdapters();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Import error");
    } finally {
      setBusy(false);
    }
  };

  const confirmStockImport = async () => {
    if (stockPreview.length === 0) return;
    setBusy(true);
    try {
      const res = await apiFetch<{ imported: number }>("/import/stock", {
        method: "POST",
        body: JSON.stringify({ rows: stockPreview })
      });
      setStatusMsg(lang === "kk" ? `${res.imported} қалдық партиясы сәтті сақталды!` : `Сохранено ${res.imported} партий остатков!`);
      setStockPreview([]);
      loadAdapters();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Import error");
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadVault = async () => {
    const json = await exportEncryptedVaultBackup(passphrase);
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `SyncMed_Pharm_Local_Vault_AES256_${new Date().toISOString().slice(0, 10)}.aqvault.json`;
    a.click();
    URL.revokeObjectURL(url);
    setStatusMsg(lang === "kk" ? "Шифрланған AES-GCM резервтік көшірме (USB үшін) жүктелді!" : "Зашифрованная копия AES-GCM (для USB) скачана!");
  };

  const handleRestoreVault = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const restored = await importEncryptedVaultBackup(text, passphrase);
      setVaultCount(getVaultCount());
      setStatusMsg(lang === "kk" ? `${restored} науқас коды жергілікті қоймаға қалпына келтірілді!` : `Восстановлено ${restored} кодов пациентов в локальное хранилище!`);
    } catch {
      setStatusMsg(lang === "kk" ? "Құпиясөз қате немесе файл зақымдалған." : "Неверный пароль или поврежденный файл.");
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
          {lang === "kk" ? "ИСЛО Excel импорты — Дербес дерексіз (Zero-PII)" : "Импорт Excel из ИСЛО — Без персональных данных (Zero-PII)"}
        </h1>
        <p className="text-sm text-slate-500 mt-0.5">
          {lang === "kk"
            ? "ФИО мен ИИН тек осы браузерде өңделеді және шифрланған жергілікті кестеде сақталады. Серверге тек кездейсоқ кодтар (AT4-XXXXX) жіберіледі."
            : "ФИО и ИИН обрабатываются только локально в браузере. На сервер отправляются исключительно случайные коды (AT4-XXXXX)."}
        </p>
      </div>

      {/* DataSourceAdapter Architecture Status Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {adapters.map((a) => (
          <div
            key={a.id}
            className={`rounded-xl border p-4 flex items-start gap-3 ${
              a.mode === "active" ? "bg-emerald-50 border-emerald-200" : "bg-slate-50 border-slate-200"
            }`}
          >
            <Plug className={`w-5 h-5 shrink-0 mt-0.5 ${a.mode === "active" ? "text-emerald-600" : "text-slate-400"}`} />
            <div className="text-xs sm:text-sm">
              <div className="font-bold text-slate-900 flex items-center gap-2">
                <span>{lang === "kk" ? a.name_kk : a.name_ru}</span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                    a.mode === "active" ? "bg-emerald-600 text-white" : "bg-slate-300 text-slate-700"
                  }`}
                >
                  {a.mode === "active" ? "ACTIVE" : "READY / STUB"}
                </span>
              </div>
              <p className="text-xs text-slate-600 mt-1">{lang === "kk" ? a.description_kk : a.description_ru}</p>
            </div>
          </div>
        ))}
      </div>

      {statusMsg && (
        <div className="bg-indigo-50 border border-indigo-200 text-indigo-950 px-4 py-3 rounded-xl text-sm flex justify-between items-center">
          <span>{statusMsg}</span>
          <button onClick={() => setStatusMsg(null)} className="text-xs underline">OK</button>
        </div>
      )}

      {/* Import Type Tabs */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div className="flex gap-2">
            <button
              onClick={() => setTab("prescriptions")}
              className={`px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold ${
                tab === "prescriptions" ? "bg-emerald-600 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              }`}
            >
              {lang === "kk" ? "1. ИСЛО «Выписанные» (Рецепттер)" : "1. ИСЛО «Выписанные» (Рецепты)"}
            </button>
            <button
              onClick={() => setTab("stock")}
              className={`px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold ${
                tab === "stock" ? "bg-emerald-600 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              }`}
            >
              {lang === "kk" ? "2. «Остатки» (Қалдық және мерзім)" : "2. «Остатки» (Склады и сроки)"}
            </button>
          </div>
          <button
            onClick={tab === "prescriptions" ? downloadSampleIsloPrescriptionsTemplate : downloadSampleStockTemplate}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-50"
          >
            <Download className="w-3.5 h-3.5" />
            {lang === "kk" ? "Үлгі Excel жүктеу (.xlsx)" : "Скачать шаблон Excel (.xlsx)"}
          </button>
        </div>

        {tab === "prescriptions" ? (
          <div className="space-y-4">
            <label className="flex flex-col items-center justify-center border-2 border-dashed border-emerald-300 rounded-xl p-6 bg-emerald-50/30 cursor-pointer hover:bg-emerald-50/60 transition">
              <FileSpreadsheet className="w-8 h-8 text-emerald-600 mb-2" />
              <span className="text-sm font-semibold text-slate-800">
                {lang === "kk" ? "ИСЛО «Выписанные» (.xlsx, .xls, .csv) файлын таңдаңыз" : "Выберите файл ИСЛО «Выписанные» (.xlsx, .xls, .csv)"}
              </span>
              <span className="text-xs text-slate-500 mt-1">
                {lang === "kk" ? "Файл тек сіздің компьютеріңізде оқылады — ФИО/ИИН серверге бармайды" : "Файл читается локально — ФИО/ИИН не передаются"}
              </span>
              <input type="file" accept=".xlsx,.xls,.csv" onChange={handleRxFile} className="hidden" />
            </label>

            {/* Side-by-Side Privacy Verification Preview */}
            {rxPreview.length > 0 && (
              <div className="space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                    <ShieldCheck className="w-5 h-5 text-emerald-600" />
                    {lang === "kk"
                      ? "Құпиялылықты тексеру: Жергілікті файл vs Серверге жіберілетін дерек"
                      : "Проверка приватности: Локальный файл vs Отправка на сервер"}
                  </div>
                  <button
                    disabled={busy}
                    onClick={confirmRxImport}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs sm:text-sm font-semibold hover:bg-emerald-700 disabled:opacity-50"
                  >
                    <Upload className="w-4 h-4" />
                    {lang === "kk" ? `Серверге дербес дерексіз жіберу (${rxPreview.length})` : `Отправить без ПДн (${rxPreview.length})`}
                  </button>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {/* Local Only Side */}
                  <div className="border border-rose-200 rounded-xl overflow-hidden">
                    <div className="bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-900 flex items-center gap-1.5">
                      <Lock className="w-3.5 h-3.5" />
                      {lang === "kk" ? "Жергілікті файлда (ТЕК ОСЫ КОМПЬЮТЕРДЕ ҚАЛАДЫ)" : "В локальном файле (ОСТАЕТСЯ НА ЭТОМ ПК)"}
                    </div>
                    <div className="divide-y divide-slate-100 text-xs">
                      {rxPreview.slice(0, 6).map((r, i) => (
                        <div key={i} className="px-3.5 py-2 flex justify-between gap-2">
                          <div>
                            <div className="font-semibold text-slate-800">{r.local_fio}</div>
                            <div className="text-slate-500 font-mono">ИИН: {r.local_iin}</div>
                          </div>
                          <div className="text-right text-slate-500">{r.sanitized.recipe_number}</div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Server Payload Side */}
                  <div className="border border-emerald-200 rounded-xl overflow-hidden">
                    <div className="bg-emerald-50 px-3.5 py-2 text-xs font-bold text-emerald-900 flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {lang === "kk" ? "Серверге жіберіледі — дербес дерексіз (Zero-PII)" : "Отправляется на сервер — без ПДн (Zero-PII)"}
                    </div>
                    <div className="divide-y divide-slate-100 text-xs">
                      {rxPreview.slice(0, 6).map((r, i) => (
                        <div key={i} className="px-3.5 py-2 flex justify-between gap-2">
                          <div>
                            <div className="font-mono font-bold text-emerald-700">{r.sanitized.patient_code}</div>
                            <div className="text-slate-600">{r.sanitized.mnn} ({r.sanitized.packs} уп.)</div>
                          </div>
                          <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 h-fit font-medium">
                            {r.sanitized.status}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            <label className="flex flex-col items-center justify-center border-2 border-dashed border-indigo-300 rounded-xl p-6 bg-indigo-50/30 cursor-pointer hover:bg-indigo-50/60 transition">
              <FileSpreadsheet className="w-8 h-8 text-indigo-600 mb-2" />
              <span className="text-sm font-semibold text-slate-800">
                {lang === "kk" ? "«Остатки» (.xlsx, .xls, .csv) файлын таңдаңыз" : "Выберите файл «Остатки» (.xlsx, .xls, .csv)"}
              </span>
              <input type="file" accept=".xlsx,.xls,.csv" onChange={handleStockFile} className="hidden" />
            </label>
            {stockPreview.length > 0 && (
              <div className="flex items-center justify-between bg-slate-50 p-3.5 rounded-lg border border-slate-200">
                <span className="text-sm font-medium text-slate-800">
                  {stockPreview.length} {lang === "kk" ? "партия импорттауға дайын" : "партий готово к импорту"}
                </span>
                <button
                  disabled={busy}
                  onClick={confirmStockImport}
                  className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700"
                >
                  {lang === "kk" ? "Қалдықтарды сақтау" : "Сохранить остатки"}
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Local AES-GCM Encrypted Vault & USB Backup */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <KeyRound className="w-5 h-5 text-indigo-600" />
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                {lang === "kk" ? "Жергілікті шифрланған кесте (Код ↔ ФИО/ИИН) — USB резерв" : "Локальная зашифрованная таблица (Код ↔ ФИО/ИИН) — USB бэкап"}
              </h2>
              <p className="text-xs text-slate-500">
                {lang === "kk"
                  ? `Браузерде сақталған кодтар саны: ${vaultCount}. Тек емхана ішінде AES-GCM-256 арқылы шифрланады.`
                  : `Сохранено кодов в браузере: ${vaultCount}. Шифрование AES-GCM-256 только внутри поликлиники.`}
              </p>
            </div>
          </div>
        </div>
        <div className="flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center">
          <input
            type="password"
            value={passphrase}
            onChange={(e) => setPassphrase(e.target.value)}
            placeholder={lang === "kk" ? "Шифрлау кілт-сөзі" : "Пароль шифрования"}
            className="px-3 py-2 border border-slate-300 rounded-lg text-xs sm:text-sm sm:w-60"
          />
          <button
            onClick={handleDownloadVault}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800"
          >
            <Download className="w-3.5 h-3.5" />
            {lang === "kk" ? "USB-ге шифрлап жүктеу (.aqvault)" : "Скачать шифрованный бэкап (.aqvault)"}
          </button>
          <label className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-50 cursor-pointer">
            <Upload className="w-3.5 h-3.5" />
            {lang === "kk" ? "Резервтен қалпына келтіру" : "Восстановить из бэкапа"}
            <input type="file" accept=".json,.aqvault" onChange={handleRestoreVault} className="hidden" />
          </label>
        </div>
      </div>

      {/* Recent Import Logs */}
      {logs.length > 0 && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 text-sm font-bold text-slate-900">
            {lang === "kk" ? "Соңғы импорттар журналы" : "Журнал последних импортов"}
          </div>
          <div className="divide-y divide-slate-100 text-xs sm:text-sm">
            {logs.slice(0, 6).map((l) => (
              <div key={l.id} className="px-4 py-2.5 flex flex-wrap justify-between gap-2">
                <div>
                  <span className="font-semibold text-slate-800">{l.clinic_name_kk}</span>{" "}
                  <span className="text-slate-500">({l.import_type}) • {l.rows_total} жол</span>
                </div>
                <div className="text-xs text-slate-500">{l.created_at}</div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
