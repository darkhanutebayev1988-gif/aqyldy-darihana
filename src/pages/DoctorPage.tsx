import React, { useEffect, useState } from "react";
import { Stethoscope, AlertTriangle, CheckCircle2, XCircle, Sparkles } from "lucide-react";
import { apiFetch } from "../api";
import { CANCEL_REASON_LABELS } from "../i18n";
import type { CancelReason, DrugReservationSummary, Lang, RegimenEvent, User } from "../types";
import { EmptyBlock } from "../components/EmptyState";
import { CatalogPrompt } from "../components/CatalogPrompt";


interface DoctorQuota {
  id: number;
  patient_code: string;
  drug_id: number;
  mnn: string;
  description: string;
  request_type: string;
  planned_packs: number;
  reserved_packs: number;
  status: string;
}

interface WorkspaceResponse {
  availability: DrugReservationSummary[];
  myQuotas: DoctorQuota[];
  myEvents: RegimenEvent[];
  activeCatalogCount?: number;
}

export const DoctorPage: React.FC<{ lang: Lang; user: User; onNavigate?: (tab: string) => void }> = ({ lang, user, onNavigate }) => {
  const [data, setData] = useState<WorkspaceResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedQuotaId, setSelectedQuotaId] = useState<string>("");
  const [eventType, setEventType] = useState<"cancel" | "dose_reduce" | "dose_increase">("cancel");
  const [cancelReason, setCancelReason] = useState<CancelReason>("adverse_effect");
  const [reducePacks, setReducePacks] = useState(2);
  const [note, setNote] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);

  const load = () => {
    setLoading(true);
    apiFetch<WorkspaceResponse>("/doctor/workspace")
      .then((res) => {
        setData(res);
        const active = res.myQuotas.find((q) => q.status !== "cancelled");
        if (active && !selectedQuotaId) setSelectedQuotaId(String(active.id));
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, [user.id]);

  const submitEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedQuotaId) return;
    try {
      const res = await apiFetch<{ freed_packs: number; suggested_target: string }>("/regimen-events", {
        method: "POST",
        body: JSON.stringify({
          quota_id: Number(selectedQuotaId),
          event_type: eventType,
          cancel_reason: eventType === "cancel" ? cancelReason : "regimen_change",
          reduce_by_packs: reducePacks,
          note
        })
      });
      setFeedback(
        res.freed_packs > 0
          ? lang === "kk"
            ? `Сақталды! ${res.freed_packs} қаптама Бронь → Бос қорға автоматты босатылды. Ұсыныс: ${res.suggested_target}`
            : `Сохранено! ${res.freed_packs} уп. освобождены в Свободный резерв. Предложение: ${res.suggested_target}`
          : lang === "kk"
            ? "Тағайындау өзгерісі тіркелді!"
            : "Изменение схемы зафиксировано!"
      );
      setNote("");
      load();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Error");
    }
  };

  if (loading || !data) {
    return <div className="p-8 text-center text-slate-500">{lang === "kk" ? "Жүктелуде..." : "Загрузка..."}</div>;
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold text-slate-900 flex items-center gap-2">
          <Stethoscope className="w-6 h-6 text-emerald-600" />
          {lang === "kk" ? "Дәрігер кабинеті — Қолжетімді дәрілер және өз квоталарым" : "Кабинет врача — Наличие препаратов и мои квоты"}
        </h1>
        <p className="text-sm text-slate-500 mt-0.5">
          {user.full_name} {user.specialty ? `• ${user.specialty}` : ""} • {user.clinic_name_kk}
        </p>
      </div>

      {feedback && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-950 px-4 py-3 rounded-xl text-sm flex items-start gap-2">
          <Sparkles className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
          <span className="flex-1">{feedback}</span>
          <button onClick={() => setFeedback(null)} className="text-xs underline">OK</button>
        </div>
      )}

      {data.availability && data.activeCatalogCount === 0 && <CatalogPrompt lang={lang} onOpenCatalog={onNavigate ? () => onNavigate("catalog") : undefined} />}

      {/* Real-time Clinic Drug Availability */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-4 py-3.5 border-b border-slate-100">
          <h2 className="text-sm font-bold text-slate-900">
            {lang === "kk" ? "Емхана дәріханасындағы тегін дәрілердің нақты жағдайы" : "Актуальное наличие бесплатных препаратов в аптеке поликлиники"}
          </h2>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 p-4">
          {data.availability.filter((a) => a.category === "drug").length === 0 && (
            <div className="sm:col-span-2 lg:col-span-3">
              <EmptyBlock lang={lang} />
            </div>
          )}
          {data.availability.filter((a) => a.category === "drug").map((a) => (
            <div
              key={a.drug_id}
              className={`rounded-xl border p-3.5 ${
                a.availability_status === "out"
                  ? "border-rose-300 bg-rose-50/40"
                  : a.availability_status === "low"
                    ? "border-amber-300 bg-amber-50/40"
                    : "border-slate-200 bg-white"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-bold text-slate-900 text-sm">{a.mnn}</div>
                  <div className="text-xs text-slate-500">{a.description}</div>
                </div>
                {a.availability_status === "in_stock" ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-bold shrink-0">
                    <CheckCircle2 className="w-3 h-3" /> {lang === "kk" ? "Бар" : "Есть"}
                  </span>
                ) : a.availability_status === "low" ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[11px] font-bold shrink-0">
                    <AlertTriangle className="w-3 h-3" /> {lang === "kk" ? "Аз / Тапшы" : "Мало"}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 text-[11px] font-bold shrink-0">
                    <XCircle className="w-3 h-3" /> {lang === "kk" ? "Жоқ" : "Нет"}
                  </span>
                )}
              </div>
              <div className="mt-3 pt-2.5 border-t border-slate-100 grid grid-cols-3 text-center text-xs">
                <div>
                  <div className="text-slate-400">{lang === "kk" ? "Жалпы" : "Всего"}</div>
                  <div className="font-bold text-slate-900">{a.total_stock}</div>
                </div>
                <div>
                  <div className="text-slate-400">{lang === "kk" ? "Бронь" : "Бронь"}</div>
                  <div className="font-bold text-indigo-700">{a.reserved_packs}</div>
                </div>
                <div>
                  <div className="text-slate-400">{lang === "kk" ? "Бос қор" : "Своб."}</div>
                  <div className={`font-bold ${a.reserve_deficit > 0 ? "text-rose-600" : "text-emerald-700"}`}>
                    {a.reserve_deficit > 0 ? `-${a.reserve_deficit}` : a.free_reserve}
                  </div>
                </div>
              </div>
              {(a.trade_breakdown ?? []).length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1">
                  {(a.trade_breakdown ?? []).map((tb, i) => (
                    <span key={i} className="text-[11px] px-1.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-100" title={tb.manufacturer || undefined}>
                      {tb.trade_name}: {tb.packs}
                    </span>
                  ))}
                </div>
              )}
              {a.consumed_unplanned > 0 && a.reserve_deficit > 0 && (
                <div className="mt-2 text-[11px] text-rose-700 font-medium bg-rose-100/70 rounded px-2 py-1">
                  {lang === "kk"
                    ? `Назар аударыңыз: Өтінімнен тыс науқастарға ${a.consumed_unplanned} уп. кетіп қалды!`
                    : `Внимание: Внезаявочным пациентам ушло ${a.consumed_unplanned} уп.!`}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Log Regimen Change / Cancellation (Releases Бронь -> Бос қор!) */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-4">
        <div>
          <h2 className="text-sm font-bold text-slate-900">
            {lang === "kk"
              ? "Емдеу схемасын өзгерту / тоқтату (Броньді Бос қорға автоматты босату)"
              : "Изменение / отмена схемы лечения (авто-освобождение Брони в Свободный резерв)"}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {lang === "kk"
              ? "Дәрі тоқтатылғанда («Отмена») себебін таңдаңыз — бұл клиникалық аналитикаға түседі және босаған қаптамаларды басқа науқасқа бағыттайды."
              : "При отмене укажите причину — данные попадут в клиническую аналитику, а освобожденные упаковки перейдут в резерв."}
          </p>
        </div>

        <form onSubmit={submitEvent} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              {lang === "kk" ? "Науқас квотасы (Код • Дәрі • Бронь)" : "Квота пациента (Код • Препарат • Бронь)"}
            </label>
            <select
              value={selectedQuotaId}
              onChange={(e) => setSelectedQuotaId(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
            >
              {data.myQuotas
                .filter((q) => q.status !== "cancelled")
                .map((q) => (
                  <option key={q.id} value={q.id}>
                    {q.patient_code} — {q.mnn} ({lang === "kk" ? "Бронь" : "Бронь"}: {q.reserved_packs} уп.)
                  </option>
                ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">{lang === "kk" ? "Әрекет түрі" : "Действие"}</label>
            <select
              value={eventType}
              onChange={(e) => setEventType(e.target.value as "cancel" | "dose_reduce" | "dose_increase")}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
            >
              <option value="cancel">{lang === "kk" ? "Тоқтату (Отмена — броньді толық босату)" : "Отмена (освободить всю бронь)"}</option>
              <option value="dose_reduce">{lang === "kk" ? "Дозаны азайту (бөлігін босату)" : "Снижение дозы (освободить часть)"}</option>
              <option value="dose_increase">{lang === "kk" ? "Дозаны арттыру" : "Повышение дозы"}</option>
            </select>
          </div>

          {eventType === "cancel" ? (
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">{lang === "kk" ? "Тоқтату себебі" : "Причина отмены"}</label>
              <select
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value as CancelReason)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
              >
                {(Object.keys(CANCEL_REASON_LABELS) as CancelReason[]).map((k) => (
                  <option key={k} value={k}>
                    {CANCEL_REASON_LABELS[k][lang]}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">{lang === "kk" ? "Қаптама саны" : "Кол-во уп."}</label>
              <input
                type="number"
                min={1}
                value={reducePacks}
                onChange={(e) => setReducePacks(Number(e.target.value))}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
              />
            </div>
          )}

          <div className="sm:col-span-3">
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={lang === "kk" ? "Қысқаша клиникалық түсініктеме (міндетті емес)..." : "Краткий клинический комментарий..."}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
            />
          </div>
          <button
            type="submit"
            className="px-4 py-2 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700"
          >
            {lang === "kk" ? "Тіркеу және броньді жаңарту" : "Зафиксировать и обновить бронь"}
          </button>
        </form>
      </div>
    </div>
  );
};
