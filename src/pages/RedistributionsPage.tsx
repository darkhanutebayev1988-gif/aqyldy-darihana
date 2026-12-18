import React, { useEffect, useState } from "react";
import { ArrowRightLeft, CheckCircle2, Sparkles, XCircle, Send } from "lucide-react";
import { apiFetch } from "../api";
import { formatKzt } from "../i18n";
import type { Lang, RedistributionRequest, RedistributionSuggestion, User } from "../types";
import { EmptyRow } from "../components/EmptyState";
import { CatalogPrompt } from "../components/CatalogPrompt";


interface RedistResponse {
  requests: RedistributionRequest[];
  suggestions: RedistributionSuggestion[];
  activeCatalogCount?: number;
}

export const RedistributionsPage: React.FC<{ lang: Lang; user: User; onNavigate?: (tab: string) => void }> = ({ lang, user, onNavigate }) => {
  const [data, setData] = useState<RedistResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);

  const load = () => {
    setLoading(true);
    apiFetch<RedistResponse>("/redistributions")
      .then(setData)
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, [user.id]);

  const createFromSuggestion = async (s: RedistributionSuggestion) => {
    try {
      await apiFetch("/redistributions", {
        method: "POST",
        body: JSON.stringify({
          from_clinic_id: s.from_clinic_id,
          to_clinic_id: s.to_clinic_id,
          drug_id: s.drug_id,
          batch_id: s.batch_id,
          packs: s.suggested_packs,
          reason: s.reason
        })
      });
      setNotice(lang === "kk" ? "Қайта бөлу сұранысы жіберілді!" : "Запрос на перераспределение создан!");
      load();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Error");
    }
  };

  const act = async (id: number, action: "approve" | "confirm" | "reject") => {
    try {
      await apiFetch(`/redistributions/${id}/${action}`, { method: "PATCH" });
      setNotice(
        action === "approve"
          ? lang === "kk" ? "Қайта бөлу мақұлданды!" : "Перераспределение одобрено!"
          : action === "confirm"
            ? lang === "kk" ? "Қабылдау расталды! Қалдықтар мен үнем (₸) жаңартылды." : "Получение подтверждено! Остатки и экономия (₸) обновлены."
            : lang === "kk" ? "Сұраныс қабылданбады." : "Запрос отклонен."
      );
      load();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Error");
    }
  };

  const canApprove = ["republic_admin", "oblast_admin", "city_admin"].includes(user.role);

  if (loading || !data) {
    return <div className="p-8 text-center text-slate-500">{lang === "kk" ? "Жүктелуде..." : "Загрузка..."}</div>;
  }

  return (
    <div className="space-y-6">
      {data && data.activeCatalogCount === 0 && <CatalogPrompt lang={lang} onOpenCatalog={onNavigate ? () => onNavigate("catalog") : undefined} />}
      <div>
        <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
          {lang === "kk" ? "Артық және тапшы дәрілерді қайта бөлу" : "Умное перераспределение излишков и дефицита"}
        </h1>
        <p className="text-sm text-slate-500 mt-0.5">
          {lang === "kk"
            ? "Жүйе бос қоры немесе мерзімі <90 күн қалған емханаларды тапшылығы бар емханалармен автоматты жұптайды."
            : "Система автоматически сопоставляет клиники с излишком/истекающим сроком (<90 дн.) с клиниками, где есть дефицит."}
        </p>
      </div>

      {notice && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 px-4 py-2.5 rounded-lg text-sm flex justify-between items-center">
          <span>{notice}</span>
          <button onClick={() => setNotice(null)} className="text-xs underline">OK</button>
        </div>
      )}

      {/* Smart Suggestions */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-4 py-3.5 border-b border-slate-100 flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-emerald-600" />
          <h2 className="text-sm font-bold text-slate-900">
            {lang === "kk" ? "Автоматты ұсыныстар (Артық → Тапшы)" : "Автоматические предложения (Излишек → Дефицит)"}
          </h2>
        </div>
        {data.suggestions.length === 0 ? (
          <div className="p-6 text-sm text-slate-500 text-center">
            {lang === "kk" ? "Қазір жаңа автоматты жұптар жоқ." : "Сейчас нет новых автоматических совпадений."}
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {data.suggestions.map((s, idx) => (
              <div key={idx} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50">
                <div>
                  <div className="font-bold text-slate-900 text-sm flex items-center gap-2 flex-wrap">
                    <span>{s.mnn}</span>
                    <span className="text-xs font-normal text-slate-500">{s.description}</span>
                    <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-xs font-bold">
                      {s.suggested_packs} уп. • {formatKzt(s.estimated_savings_kzt)}
                    </span>
                  </div>
                  <div className="text-xs text-slate-700 mt-1 flex items-center gap-1.5 flex-wrap">
                    <span className="font-semibold text-indigo-700">{s.from_clinic_name_kk}</span>
                    <ArrowRightLeft className="w-3.5 h-3.5 text-slate-400" />
                    <span className="font-semibold text-rose-700">{s.to_clinic_name_kk}</span>
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">{s.reason}</div>
                </div>
                <button
                  onClick={() => createFromSuggestion(s)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 shrink-0"
                >
                  <Send className="w-3.5 h-3.5" />
                  {lang === "kk" ? "Сұраныс жасау" : "Создать запрос"}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Active & Historical Requests */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-4 py-3.5 border-b border-slate-100">
          <h2 className="text-sm font-bold text-slate-900">
            {lang === "kk" ? "Қайта бөлу сұраныстары мен тарихы" : "Запросы и история перераспределений"}
          </h2>
        </div>
        <div className="overflow-x-auto scrollbar-thin">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead className="bg-slate-50 text-slate-600 text-xs uppercase">
              <tr>
                <th className="px-4 py-2.5">{lang === "kk" ? "Бағыт (Қайдан → Қайда)" : "Маршрут"}</th>
                <th className="px-3 py-2.5">{lang === "kk" ? "Дәрі" : "Препарат"}</th>
                <th className="px-3 py-2.5 text-right">{lang === "kk" ? "Көлем / Үнем" : "Кол-во / Экономия"}</th>
                <th className="px-3 py-2.5">{lang === "kk" ? "Статус" : "Статус"}</th>
                <th className="px-4 py-2.5 text-right">{lang === "kk" ? "Әрекет" : "Действие"}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.requests.length === 0 && (
                <EmptyRow lang={lang} colSpan={5} text={{ kk: "Деректер жоқ — қайта бөлу сұраныстары әлі жоқ", ru: "Нет данных — запросов на перераспределение пока нет" }} />
              )}
              {data.requests.map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-3">
                    <div className="font-semibold text-slate-900">
                      {r.from_clinic_code} → {r.to_clinic_code}
                    </div>
                    <div className="text-xs text-slate-500">
                      {lang === "kk" ? `${r.from_clinic_name_kk} → ${r.to_clinic_name_kk}` : `${r.from_clinic_name_ru} → ${r.to_clinic_name_ru}`}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">{r.reason}</div>
                  </td>
                  <td className="px-3 py-3">
                    <div className="font-medium text-slate-900">{r.mnn}</div>
                    <div className="text-xs text-slate-500">{r.description}</div>
                  </td>
                  <td className="px-3 py-3 text-right">
                    <div className="font-bold text-slate-900">{r.packs} {r.unit_type}</div>
                    <div className="text-xs font-semibold text-emerald-700">{formatKzt(r.estimated_savings_kzt)}</div>
                  </td>
                  <td className="px-3 py-3">
                    <span
                      className={`px-2.5 py-1 rounded-full text-xs font-bold ${
                        r.status === "pending"
                          ? "bg-amber-100 text-amber-800"
                          : r.status === "approved"
                            ? "bg-blue-100 text-blue-800"
                            : r.status === "completed"
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-slate-200 text-slate-600"
                      }`}
                    >
                      {r.status === "pending"
                        ? lang === "kk" ? "Мақұлдауды күтуде" : "Ожидает одобрения"
                        : r.status === "approved"
                          ? lang === "kk" ? "Мақұлданды (Жолда)" : "Одобрено (В пути)"
                          : r.status === "completed"
                            ? lang === "kk" ? "Орындалды" : "Выполнено"
                            : lang === "kk" ? "Қабылданбады" : "Отклонено"}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="flex justify-end gap-1.5">
                      {r.status === "pending" && canApprove && (
                        <>
                          <button
                            onClick={() => act(r.id, "approve")}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            {lang === "kk" ? "Мақұлдау" : "Одобрить"}
                          </button>
                          <button
                            onClick={() => act(r.id, "reject")}
                            className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-slate-100 text-slate-700 text-xs font-semibold hover:bg-slate-200"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                      {r.status === "approved" && (
                        <button
                          onClick={() => act(r.id, "confirm")}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          {lang === "kk" ? "Қабылдауды растау" : "Подтвердить получение"}
                        </button>
                      )}
                      {r.status === "pending" && !canApprove && (
                        <span className="text-xs text-slate-400">
                          {lang === "kk" ? "Қала/Облыс админін күтуде" : "Ждет админа"}
                        </span>
                      )}
                    </div>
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
