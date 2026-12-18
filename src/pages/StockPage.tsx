import React, { useEffect, useState } from "react";
import { Snowflake, Package, AlertTriangle, CheckCircle2, Clock } from "lucide-react";
import { apiFetch } from "../api";
import { formatKzt } from "../i18n";
import type { Lang, StockBatch, User } from "../types";
import { EmptyRow } from "../components/EmptyState";
import { CatalogPrompt } from "../components/CatalogPrompt";


interface StockResponse {
  batches: StockBatch[];
  totals: {
    redValueKzt: number;
    amberValueKzt: number;
    greenValueKzt: number;
    atRiskKzt: number;
  };
  activeCatalogCount?: number;
}

export const StockPage: React.FC<{ lang: Lang; user: User; onNavigate?: (tab: string) => void }> = ({ lang, user, onNavigate }) => {
  const [data, setData] = useState<StockResponse | null>(null);
  const [category, setCategory] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    apiFetch<StockResponse>(`/stock?category=${category}`)
      .then(setData)
      .finally(() => setLoading(false));
  }, [user.id, category]);

  const categories = [
    { id: "all", kk: "Барлығы", ru: "Все" },
    { id: "drug", kk: "Дәрі-дәрмек", ru: "Лекарства" },
    { id: "vaccine", kk: "Вакциналар", ru: "Вакцины" },
    { id: "medical_device", kk: "Мед. бұйымдар", ru: "Мед. изделия" }
  ];

  const filtered = (data?.batches ?? []).filter(
    (b) =>
      b.mnn.toLowerCase().includes(search.toLowerCase()) ||
      b.batch_number.toLowerCase().includes(search.toLowerCase()) ||
      b.clinic_name_kk.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
            {lang === "kk" ? "Қалдықтар, жарамдылық мерзімі және каталог" : "Остатки, сроки годности и каталог"}
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {lang === "kk"
              ? "Кеңейтілетін номенклатура: ДЛО дәрілері, вакциналар (+2..+8°C) және медициналық бұйымдар."
              : "Расширяемый каталог: препараты ДЛО, вакцины (+2..+8°C) и медицинские изделия."}
          </p>
        </div>
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={lang === "kk" ? "МНН, партия немесе емхана іздеу..." : "Поиск по МНН, партии или клинике..."}
          className="px-3.5 py-2 border border-slate-300 rounded-lg text-sm w-full sm:w-72 bg-white"
        />
      </div>

      {/* Extensible Category Filter Pills */}
      <div className="flex flex-wrap gap-2">
        {categories.map((c) => (
          <button
            key={c.id}
            onClick={() => setCategory(c.id)}
            className={`px-3.5 py-1.5 rounded-full text-xs sm:text-sm font-semibold transition ${
              category === c.id
                ? "bg-emerald-600 text-white shadow-sm"
                : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-50"
            }`}
          >
            {lang === "kk" ? c.kk : c.ru}
          </button>
        ))}
      </div>

      {data && data.activeCatalogCount === 0 && <CatalogPrompt lang={lang} onOpenCatalog={onNavigate ? () => onNavigate("catalog") : undefined} />}

      {/* Risk Summary Cards */}
      {data && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-rose-50 border border-rose-200 rounded-xl p-4">
            <div className="flex items-center gap-2 text-rose-700 text-xs font-bold uppercase">
              <AlertTriangle className="w-4 h-4" />
              {lang === "kk" ? "Қызыл аймақ (<30 күн)" : "Красная зона (<30 дн.)"}
            </div>
            <div className="text-xl font-bold text-rose-900 mt-1.5">{formatKzt(data.totals.redValueKzt)}</div>
          </div>
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-4">
            <div className="flex items-center gap-2 text-amber-700 text-xs font-bold uppercase">
              <Clock className="w-4 h-4" />
              {lang === "kk" ? "Сары аймақ (31–90 күн)" : "Желтая зона (31–90 дн.)"}
            </div>
            <div className="text-xl font-bold text-amber-900 mt-1.5">{formatKzt(data.totals.amberValueKzt)}</div>
          </div>
          <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4">
            <div className="flex items-center gap-2 text-emerald-700 text-xs font-bold uppercase">
              <CheckCircle2 className="w-4 h-4" />
              {lang === "kk" ? "Жасыл аймақ (>90 күн)" : "Зеленая зона (>90 дн.)"}
            </div>
            <div className="text-xl font-bold text-emerald-900 mt-1.5">{formatKzt(data.totals.greenValueKzt)}</div>
          </div>
        </div>
      )}

      {/* Stock Batches Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-slate-500">{lang === "kk" ? "Жүктелуде..." : "Загрузка..."}</div>
        ) : (
          <div className="overflow-x-auto scrollbar-thin">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="bg-slate-50 text-slate-600 text-xs uppercase">
                <tr>
                  <th className="px-4 py-2.5">{lang === "kk" ? "Атауы (МНН) / Санат" : "Наименование / Категория"}</th>
                  <th className="px-3 py-2.5">{lang === "kk" ? "Емхана / Партия" : "Клиника / Партия"}</th>
                  <th className="px-3 py-2.5 text-right">{lang === "kk" ? "Партия саны" : "В партии"}</th>
                  <th className="px-3 py-2.5 text-center">{lang === "kk" ? "Бронь / Бос қор" : "Бронь / Своб."}</th>
                  <th className="px-3 py-2.5 text-right">{lang === "kk" ? "Құны (₸)" : "Стоимость (₸)"}</th>
                  <th className="px-4 py-2.5">{lang === "kk" ? "Жарамдылық мерзімі" : "Срок годности"}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.length === 0 && (
                  <EmptyRow
                    lang={lang}
                    colSpan={6}
                    text={
                      search || category !== "all"
                        ? { kk: "Бұл сүзгі бойынша қалдық жоқ", ru: "По этому фильтру остатков нет" }
                        : { kk: "Қалдық жоқ — «Остатки» Excel файлын жүктеңіз", ru: "Остатков нет — загрузите Excel-файл «Остатки»" }
                    }
                  />
                )}
                {filtered.map((b) => (
                  <tr key={b.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900 flex items-center gap-1.5 flex-wrap">
                        <span>{b.mnn}</span>
                        {b.category === "vaccine" && (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-sky-100 text-sky-800 text-[10px] font-bold">
                            <Snowflake className="w-3 h-3" /> {b.storage_temp}
                          </span>
                        )}
                        {(b.category === "medical_device" || b.category === "consumable") && (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-purple-100 text-purple-800 text-[10px] font-bold">
                            <Package className="w-3 h-3" /> {lang === "kk" ? "Мед. бұйым" : "Мед. изделие"}
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500">{b.description} • {b.unit_type}</div>
                    </td>
                    <td className="px-3 py-3">
                      <div className="font-medium text-slate-800">{b.clinic_code}</div>
                      <div className="text-xs font-mono text-slate-500">{b.batch_number}</div>
                    </td>
                    <td className="px-3 py-3 text-right font-bold text-slate-900">
                      {b.packs} <span className="text-xs font-normal text-slate-500">{b.unit_type}</span>
                    </td>
                    <td className="px-3 py-3 text-center text-xs">
                      <span className="text-indigo-700 font-semibold">{b.drug_reserved_packs}</span>
                      {" / "}
                      <span className="text-emerald-700 font-semibold">{b.drug_free_reserve}</span>
                    </td>
                    <td className="px-3 py-3 text-right font-medium text-slate-700">{formatKzt(b.total_value_kzt)}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold ${
                          b.alert_level === "red"
                            ? "bg-rose-100 text-rose-800"
                            : b.alert_level === "amber"
                              ? "bg-amber-100 text-amber-800"
                              : "bg-emerald-100 text-emerald-800"
                        }`}
                      >
                        {b.expiry_date} ({b.days_left} {lang === "kk" ? "күн" : "дн."})
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
