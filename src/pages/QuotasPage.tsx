import React, { useEffect, useState } from "react";
import { Download, Plus, ShieldCheck, AlertTriangle, Sparkles, ArrowRightLeft, UserCheck } from "lucide-react";
import { apiFetch } from "../api";
import { formatKzt } from "../i18n";
import { exportSupplementalRequestExcel } from "../utils/excelParser";
import type { DrugReservationSummary, Lang, RegimenEvent, User } from "../types";
import { EmptyRow } from "../components/EmptyState";
import { CatalogPrompt } from "../components/CatalogPrompt";


interface QuotaRecord {
  id: number;
  clinic_id: number;
  clinic_code: string;
  clinic_name_kk: string;
  patient_code: string;
  doctor_name: string;
  drug_id: number;
  mnn: string;
  description: string;
  request_type: "annual_main" | "midyear_supp";
  planned_packs: number;
  reserved_packs: number;
  status: "active" | "reduced" | "cancelled";
  notes: string;
}

interface QuotasResponse {
  summary: DrugReservationSummary[];
  quotas: QuotaRecord[];
  openReleases: RegimenEvent[];
  drugs: Array<{ id: number; mnn: string; description: string; packing: string; unit_type: string; category: string }>;
  activeCatalogCount?: number;
}

export const QuotasPage: React.FC<{ lang: Lang; user: User; onNavigate?: (tab: string) => void }> = ({ lang, user, onNavigate }) => {
  const [data, setData] = useState<QuotasResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [showAdd, setShowAdd] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const [form, setForm] = useState({
    patient_code: "AT4-NEW99",
    drug_id: "",
    request_type: "midyear_supp" as "annual_main" | "midyear_supp",
    planned_packs: 6,
    notes: ""
  });

  const load = () => {
    setLoading(true);
    apiFetch<QuotasResponse>("/quotas/analysis")
      .then((res) => {
        setData(res);
        if (!form.drug_id && res.drugs.length > 0) {
          setForm((f) => ({ ...f, drug_id: String(res.drugs[0].id) }));
        }
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, [user.id]);

  const handleAddQuota = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch("/quotas", {
        method: "POST",
        body: JSON.stringify({
          patient_code: form.patient_code,
          drug_id: Number(form.drug_id),
          request_type: form.request_type,
          planned_packs: Number(form.planned_packs),
          notes: form.notes
        })
      });
      setShowAdd(false);
      setMessage(lang === "kk" ? "Жаңа өтінім және цифрлық бронь тіркелді!" : "Новая заявка и цифровая бронь сохранены!");
      load();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Error");
    }
  };

  const handleReallocate = async (eventId: number, mode: "local" | "interclinic") => {
    try {
      await apiFetch(`/regimen-events/${eventId}/reallocate`, {
        method: "POST",
        body: JSON.stringify({ mode })
      });
      setMessage(
        mode === "local"
          ? lang === "kk"
            ? "Босаған бронь емхана ішінде кезектегі науқасқа сәтті бөлінді!"
            : "Освобожденная бронь успешно передана ожидающему пациенту клиники!"
          : lang === "kk"
            ? "Босаған бронь емханааралық қайта бөлуге жіберілді!"
            : "Освобожденная бронь отправлена на межклиническое перераспределение!"
      );
      load();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Error");
    }
  };

  if (loading || !data) {
    return <div className="p-8 text-center text-slate-500">{lang === "kk" ? "Жүктелуде..." : "Загрузка..."}</div>;
  }

  const totalSuppPacks = data.summary.reduce((s, r) => s + r.suggested_supp_packs, 0);
  const totalSuppCost = data.summary.reduce((s, r) => s + r.suggested_supp_cost_kzt, 0);

  return (
    <div className="space-y-6">
      {data && data.activeCatalogCount === 0 && <CatalogPrompt lang={lang} onOpenCatalog={onNavigate ? () => onNavigate("catalog") : undefined} />}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
            {lang === "kk" ? "Өтінімдер, «Бронь / Бос қор» және «Ортақ қазан»" : "Заявки, «Бронь / Свободный резерв» и внеплановый расход"}
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {lang === "kk"
              ? "Негізгі өтінім (жыл басы) + Доп. өтінім (жыл ортасы) және өтінімнен тыс кеткен дәрілер есебі."
              : "Основная заявка (начало года) + Доп. заявка (середина года) и контроль внезаявочной утечки."}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => exportSupplementalRequestExcel(data.summary)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 transition"
          >
            <Download className="w-4 h-4" />
            {lang === "kk" ? `Авто Доп. өтінім (.xlsx) — ${totalSuppPacks} уп.` : `Авто Доп. заявка (.xlsx) — ${totalSuppPacks} уп.`}
          </button>
          <button
            onClick={() => setShowAdd((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 transition"
          >
            <Plus className="w-4 h-4" />
            {lang === "kk" ? "Өтінім қосу" : "Добавить заявку"}
          </button>
        </div>
      </div>

      {message && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 px-4 py-2.5 rounded-lg text-sm flex justify-between items-center">
          <span>{message}</span>
          <button onClick={() => setMessage(null)} className="text-xs underline">OK</button>
        </div>
      )}

      {/* Digital Reservation Explainer Banner */}
      <div className="bg-indigo-50 border border-indigo-200 rounded-xl p-4 flex items-start gap-3">
        <ShieldCheck className="w-5 h-5 text-indigo-600 shrink-0 mt-0.5" />
        <div className="text-xs sm:text-sm text-indigo-950">
          <strong>{lang === "kk" ? "Цифрлық «Бронь» және «Бос қор» принципі:" : "Принцип цифровой «Брони» и «Свободного резерва»:"}</strong>{" "}
          {lang === "kk"
            ? "Қораптар науқасқа жеке-жеке штрих-кодпен байланбайды. Жалпы қалдық цифрлық түрде екі бөлікке бөлінеді: Жоспарлы науқастар броні (Бронь) және Бос қор (Свободный резерв). Дәрігер емді тоқтатқанда немесе дозаны азайтқанда, бронь автоматты түрде Бос қорға босатылады."
            : "Коробки не привязываются штрих-кодом к пациенту. Общий остаток делится цифрово на Бронь (под плановых пациентов) и Свободный резерв. При отмене или снижении дозы бронь автоматически возвращается в Свободный резерв."}
        </div>
      </div>

      {/* Open Freed-Pack Reallocation Suggestions */}
      {data.openReleases.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 space-y-3">
          <div className="flex items-center gap-2 text-amber-900 font-bold text-sm">
            <Sparkles className="w-4 h-4 text-amber-600" />
            {lang === "kk"
              ? "Босатылған бронь — автоматты қайта бөлу ұсыныстары"
              : "Освобожденная бронь — автоматические предложения перераспределения"}
          </div>
          <div className="space-y-2">
            {data.openReleases.map((ev) => (
              <div
                key={ev.id}
                className="bg-white rounded-lg border border-amber-200 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="text-xs sm:text-sm">
                  <div className="font-bold text-slate-900">
                    {ev.mnn} — <span className="text-emerald-700">+{ev.freed_packs} {ev.unit_type || "уп."}</span>{" "}
                    <span className="text-xs font-normal text-slate-500">({ev.patient_code} • {ev.clinic_code})</span>
                  </div>
                  <div className="text-xs text-slate-600 mt-0.5">{ev.note}</div>
                  <div className="text-xs text-amber-800 font-medium mt-1">→ {ev.suggested_target}</div>
                </div>
                <div className="flex flex-wrap gap-2 shrink-0">
                  <button
                    onClick={() => handleReallocate(ev.id, "local")}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"
                  >
                    <UserCheck className="w-3.5 h-3.5" />
                    {lang === "kk" ? "Кезектегі науқасқа бөлу" : "Передать ожидающему"}
                  </button>
                  <button
                    onClick={() => handleReallocate(ev.id, "interclinic")}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700"
                  >
                    <ArrowRightLeft className="w-3.5 h-3.5" />
                    {lang === "kk" ? "Басқа емханаға жіберу" : "В другую клинику"}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Add Quota Form */}
      {showAdd && (
        <form onSubmit={handleAddQuota} className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm grid grid-cols-1 sm:grid-cols-5 gap-3 items-end">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              {lang === "kk" ? "Науқас коды (ФИО-сыз)" : "Код пациента (без ФИО)"}
            </label>
            <input
              value={form.patient_code}
              onChange={(e) => setForm({ ...form, patient_code: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
              required
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-600 mb-1">{lang === "kk" ? "Дәрі (МНН)" : "Препарат (МНН)"}</label>
            <select
              value={form.drug_id}
              onChange={(e) => setForm({ ...form, drug_id: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
            >
              {data.drugs.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.mnn} — {d.description}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">{lang === "kk" ? "Өтінім түрі" : "Тип заявки"}</label>
            <select
              value={form.request_type}
              onChange={(e) => setForm({ ...form, request_type: e.target.value as "annual_main" | "midyear_supp" })}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
            >
              <option value="annual_main">{lang === "kk" ? "Негізгі өтінім (жыл басы)" : "Основная (начало года)"}</option>
              <option value="midyear_supp">{lang === "kk" ? "Доп. өтінім (жыл ортасы)" : "Доп. заявка (середина года)"}</option>
            </select>
          </div>
          <div className="flex gap-2">
            <div className="w-24">
              <label className="block text-xs font-semibold text-slate-600 mb-1">{lang === "kk" ? "Қаптама" : "Уп."}</label>
              <input
                type="number"
                min={1}
                value={form.planned_packs}
                onChange={(e) => setForm({ ...form, planned_packs: Number(e.target.value) })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
              />
            </div>
            <button type="submit" className="flex-1 px-3 py-2 bg-emerald-600 text-white rounded-lg text-sm font-semibold hover:bg-emerald-700">
              {lang === "kk" ? "Сақтау" : "Сохранить"}
            </button>
          </div>
        </form>
      )}

      {/* Per-Drug Reservation & Leakage Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-4 py-3.5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-slate-900">
            {lang === "kk"
              ? "Дәрілер бойынша Бронь, Бос қор және «Ортақ қазан» талдауы"
              : "Анализ Брони, Свободного резерва и внепланового расхода"}
          </h2>
          <span className="text-xs font-semibold text-emerald-700">
            {lang === "kk" ? `Авто Доп. өтінім сомасы: ${formatKzt(totalSuppCost)}` : `Сумма авто Доп. заявки: ${formatKzt(totalSuppCost)}`}
          </span>
        </div>
        <div className="overflow-x-auto scrollbar-thin">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead className="bg-slate-50 text-slate-600 text-xs uppercase">
              <tr>
                <th className="px-4 py-2.5">{lang === "kk" ? "Дәрі (МНН) / Емхана" : "Препарат / Клиника"}</th>
                <th className="px-3 py-2.5 text-right">{lang === "kk" ? "Жалпы қалдық" : "Всего"}</th>
                <th className="px-3 py-2.5 text-right text-indigo-700">{lang === "kk" ? "Бронь" : "Бронь"}</th>
                <th className="px-3 py-2.5 text-right text-emerald-700">{lang === "kk" ? "Бос қор" : "Своб. резерв"}</th>
                <th className="px-3 py-2.5 text-right">{lang === "kk" ? "Жоспарлы / Тыс" : "План / Вне плана"}</th>
                <th className="px-3 py-2.5 text-center">{lang === "kk" ? "Тәуекел" : "Риск"}</th>
                <th className="px-4 py-2.5 text-right">{lang === "kk" ? "Авто Доп. өтінім" : "Авто Доп. заявка"}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.summary.filter((r) => r.category === "drug").length === 0 && <EmptyRow lang={lang} colSpan={7} />}
              {data.summary.filter((r) => r.category === "drug").map((r) => (
                <tr key={`${r.clinic_id}-${r.drug_id}`} className={r.reserve_deficit > 0 ? "bg-rose-50/40" : ""}>
                  <td className="px-4 py-3">
                    <div className="font-semibold text-slate-900">{r.mnn}</div>
                    <div className="text-xs text-slate-500">{r.description} • <span className="font-medium">{r.clinic_code}</span></div>
                  </td>
                  <td className="px-3 py-3 text-right font-bold text-slate-900">{r.total_stock}</td>
                  <td className="px-3 py-3 text-right font-semibold text-indigo-700">{r.reserved_packs}</td>
                  <td className="px-3 py-3 text-right">
                    {r.reserve_deficit > 0 ? (
                      <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 font-bold text-xs">
                        -{r.reserve_deficit} {lang === "kk" ? "тапшы" : "дефицит"}
                      </span>
                    ) : (
                      <span className="font-semibold text-emerald-700">{r.free_reserve}</span>
                    )}
                  </td>
                  <td className="px-3 py-3 text-right">
                    <span className="text-slate-700">{r.consumed_planned}</span>
                    {" / "}
                    <span className={r.consumed_unplanned > 0 ? "text-amber-700 font-bold" : "text-slate-400"}>
                      {r.consumed_unplanned}
                    </span>
                  </td>
                  <td className="px-3 py-3 text-center">
                    {r.affected_planned_patients > 0 ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-600 text-white text-xs font-semibold">
                        <AlertTriangle className="w-3 h-3" />
                        {r.affected_planned_patients} {lang === "kk" ? "науқас" : "пац."}
                      </span>
                    ) : (
                      <span className="text-emerald-600 text-xs font-medium">{lang === "kk" ? "Қауіпсіз" : "Ок"}</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {r.suggested_supp_packs > 0 ? (
                      <div>
                        <span className="font-bold text-indigo-700">+{r.suggested_supp_packs} уп.</span>
                        <div className="text-[11px] text-slate-500">{formatKzt(r.suggested_supp_cost_kzt)}</div>
                      </div>
                    ) : (
                      <span className="text-slate-400">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Patient-level Quotas Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-100">
          <h3 className="text-sm font-bold text-slate-900">
            {lang === "kk" ? "Науқас кодтары бойынша тіркелген квоталар (Дербес дерексіз)" : "Квоты по псевдонимизированным кодам пациентов (Zero-PII)"}
          </h3>
        </div>
        <div className="overflow-x-auto scrollbar-thin">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead className="bg-slate-50 text-slate-600 text-xs uppercase">
              <tr>
                <th className="px-4 py-2.5">{lang === "kk" ? "Науқас коды" : "Код пациента"}</th>
                <th className="px-3 py-2.5">{lang === "kk" ? "Дәрігер" : "Врач"}</th>
                <th className="px-3 py-2.5">{lang === "kk" ? "Дәрі" : "Препарат"}</th>
                <th className="px-3 py-2.5">{lang === "kk" ? "Түрі" : "Тип"}</th>
                <th className="px-3 py-2.5 text-right">{lang === "kk" ? "Жоспар / Бронь" : "План / Бронь"}</th>
                <th className="px-4 py-2.5">{lang === "kk" ? "Статус" : "Статус"}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.quotas.length === 0 && (
                <EmptyRow lang={lang} colSpan={6} text={{ kk: "Деректер жоқ — өтінімдер әлі енгізілмеген", ru: "Нет данных — заявки пока не внесены" }} />
              )}
              {data.quotas.slice(0, 25).map((q) => (
                <tr key={q.id}>
                  <td className="px-4 py-2.5 font-mono font-bold text-indigo-700">{q.patient_code}</td>
                  <td className="px-3 py-2.5 text-slate-700">{q.doctor_name}</td>
                  <td className="px-3 py-2.5">
                    <div className="font-medium text-slate-900">{q.mnn}</div>
                    <div className="text-xs text-slate-500">{q.description}</div>
                  </td>
                  <td className="px-3 py-2.5">
                    <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${q.request_type === "annual_main" ? "bg-slate-100 text-slate-700" : "bg-blue-100 text-blue-800"}`}>
                      {q.request_type === "annual_main"
                        ? lang === "kk" ? "Негізгі (жыл басы)" : "Основная"
                        : lang === "kk" ? "Доп. өтінім" : "Доп. заявка"}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 text-right font-semibold">
                    {q.planned_packs} / <span className="text-indigo-700">{q.reserved_packs}</span>
                  </td>
                  <td className="px-4 py-2.5">
                    <span
                      className={`px-2 py-0.5 rounded-full text-xs font-semibold ${
                        q.status === "active"
                          ? "bg-emerald-100 text-emerald-800"
                          : q.status === "reduced"
                            ? "bg-amber-100 text-amber-800"
                            : "bg-slate-200 text-slate-600 line-through"
                      }`}
                    >
                      {q.status === "active"
                        ? lang === "kk" ? "Белсенді" : "Активна"
                        : q.status === "reduced"
                          ? lang === "kk" ? "Азайтылды" : "Снижена"
                          : lang === "kk" ? "Тоқтатылды (Босады)" : "Отменена"}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
