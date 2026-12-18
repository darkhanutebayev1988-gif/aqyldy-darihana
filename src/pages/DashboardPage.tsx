import React, { useEffect, useState } from "react";
import {
  TrendingUp,
  AlertTriangle,
  ShieldCheck,
  Package,
  ArrowRightLeft,
  Activity,
  UserPlus,
  UserMinus,
  AlertOctagon,
  Sparkles
} from "lucide-react";
import { apiFetch } from "../api";
import { formatKzt } from "../i18n";
import type { Lang, User, RegimenEvent } from "../types";
import { EmptyBlock, EmptyRow, EMPTY_DATA } from "../components/EmptyState";

interface DashboardData {
  kpis: {
    totalPrescriptions: number;
    plannedPrescriptions: number;
    unplannedPrescriptions: number;
    plannedPct: number;
    unplannedPct: number;
    avoidedExpirySavingsKzt: number;
    pendingSavingsKzt: number;
    redistributedPacks: number;
    pendingRedistributionsCount: number;
    criticalDeficitsCount: number;
    expiringRedValueKzt: number;
    expiringAmberValueKzt: number;
    totalAtRiskKzt: number;
    expiringRedPacks: number;
    expiringAmberPacks: number;
    totalStockPacks: number;
    totalReservedPacks: number;
    totalFreeReservePacks: number;
    totalSuppCostKzt: number;
  };
  clinicBreakdown: Array<{
    clinic_id: number;
    code: string;
    name_kk: string;
    name_ru: string;
    oblast_name_kk: string;
    total_stock: number;
    reserved_packs: number;
    free_reserve: number;
    deficit_drugs: number;
    expiring_at_risk_kzt: number;
    unplanned_pct: number;
    savings_kzt: number;
  }>;
  clinicalDynamics: {
    newPatientsTrend: Array<{ month: string; new_patients: number; packs_used: number; top_diagnosis: string }>;
    newByDrug: Array<{ drug_id: number; mnn: string; description: string; new_patients: number; packs_used: number }>;
    removedFromDRegisterCount: number;
    removedFreedPacks: number;
    totalFreedPacksAll: number;
    openReleasesCount: number;
    frequentlyCanceledDrugs: Array<{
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
      cancel_rate_pct: number;
      needs_investigation: boolean;
    }>;
    openReleases: RegimenEvent[];
  };
}

export const DashboardPage: React.FC<{
  lang: Lang;
  user: User;
  onNavigate: (tab: string) => void;
}> = ({ lang, user, onNavigate }) => {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    apiFetch<DashboardData>("/dashboard")
      .then(setData)
      .finally(() => setLoading(false));
  }, [user.id]);

  if (loading || !data) {
    return <div className="p-8 text-center text-slate-500">{lang === "kk" ? "Деректер жүктелуде..." : "Загрузка аналитики..."}</div>;
  }

  const { kpis, clinicBreakdown, clinicalDynamics } = data;
  const maxTrend = Math.max(1, ...clinicalDynamics.newPatientsTrend.map((m) => m.new_patients));
  const reservedPct = kpis.totalStockPacks > 0 ? Math.min(100, Math.round((kpis.totalReservedPacks / kpis.totalStockPacks) * 100)) : 0;

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
            {lang === "kk" ? "Аналитика, үнем және Д-есеп динамикасы" : "Аналитика, экономия и динамика Д-учета"}
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {user.clinic_name_kk || user.city_name_kk || user.oblast_name_kk || (lang === "kk" ? "Қазақстан Республикасы (барлық облыстар)" : "Республика Казахстан (все области)")}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => onNavigate("quotas")}
            className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-medium hover:bg-emerald-700 transition"
          >
            {lang === "kk" ? "Өтінімдер және Бронь →" : "Заявки и Бронь →"}
          </button>
          <button
            onClick={() => onNavigate("redistributions")}
            className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-700 text-xs font-medium hover:bg-slate-50 transition"
          >
            {lang === "kk" ? `Қайта бөлу (${kpis.pendingRedistributionsCount})` : `Перераспределение (${kpis.pendingRedistributionsCount})`}
          </button>
        </div>
      </div>

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
          <div className="flex items-center justify-between text-emerald-700">
            <span className="text-xs font-semibold uppercase tracking-wide">
              {lang === "kk" ? "Үнемделген қаражат" : "Сэкономлено средств"}
            </span>
            <TrendingUp className="w-4 h-4" />
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-2">{formatKzt(kpis.avoidedExpirySavingsKzt)}</div>
          <div className="text-xs text-slate-500 mt-1">
            {lang === "kk"
              ? `${kpis.redistributedPacks} қаптама қайта бөлінді • Күтуде: ${formatKzt(kpis.pendingSavingsKzt)}`
              : `${kpis.redistributedPacks} уп. перераспределено • В ожидании: ${formatKzt(kpis.pendingSavingsKzt)}`}
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
          <div className="flex items-center justify-between text-amber-600">
            <span className="text-xs font-semibold uppercase tracking-wide">
              {lang === "kk" ? "Өтінімнен тыс ағын" : "Внезаявочный расход"}
            </span>
            <AlertTriangle className="w-4 h-4" />
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-2">{kpis.unplannedPct}%</div>
          <div className="text-xs text-slate-500 mt-1">
            {lang === "kk"
              ? `Жоспарлы: ${kpis.plannedPrescriptions} (${kpis.plannedPct}%) • Тыс: ${kpis.unplannedPrescriptions}`
              : `Плановых: ${kpis.plannedPrescriptions} (${kpis.plannedPct}%) • Вне плана: ${kpis.unplannedPrescriptions}`}
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
          <div className="flex items-center justify-between text-rose-600">
            <span className="text-xs font-semibold uppercase tracking-wide">
              {lang === "kk" ? "Мерзімі жақын (Тәуекел)" : "Риск списания (<90 дн.)"}
            </span>
            <AlertOctagon className="w-4 h-4" />
          </div>
          <div className="text-2xl font-bold text-rose-700 mt-2">{formatKzt(kpis.totalAtRiskKzt)}</div>
          <div className="text-xs text-slate-500 mt-1">
            {lang === "kk"
              ? `<30 күн: ${formatKzt(kpis.expiringRedValueKzt)} • <90 күн: ${formatKzt(kpis.expiringAmberValueKzt)}`
              : `<30 дн.: ${formatKzt(kpis.expiringRedValueKzt)} • <90 дн.: ${formatKzt(kpis.expiringAmberValueKzt)}`}
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
          <div className="flex items-center justify-between text-indigo-600">
            <span className="text-xs font-semibold uppercase tracking-wide">
              {lang === "kk" ? "Сыни тапшылықтар" : "Критический дефицит"}
            </span>
            <Package className="w-4 h-4" />
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-2">{kpis.criticalDeficitsCount}</div>
          <div className="text-xs text-slate-500 mt-1">
            {lang === "kk"
              ? `Авто Доп. өтінім: ${formatKzt(kpis.totalSuppCostKzt)}`
              : `Авто Доп. заявка: ${formatKzt(kpis.totalSuppCostKzt)}`}
          </div>
        </div>
      </div>

      {/* Digital Reservation Model Visual Bar */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              {lang === "kk"
                ? "Цифрлық резерв моделі: Жалпы қалдық = Бронь (Жоспарлы) + Бос қор"
                : "Цифровая модель резерва: Общий остаток = Бронь (Плановые) + Свободный резерв"}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {lang === "kk"
                ? "Дәрі қораптары науқасқа штрих-кодпен байланбайды — жүйе квотаны цифрлық «Бронь» және «Бос қор» арқылы басқарады."
                : "Упаковки не привязываются штрих-кодом к пациенту — учет ведется через цифровую Бронь и Свободный резерв."}
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs font-medium">
            <span className="text-slate-700">
              {lang === "kk" ? "Жалпы:" : "Всего:"} <strong>{kpis.totalStockPacks}</strong>
            </span>
            <span className="text-indigo-700">
              {lang === "kk" ? "Бронь:" : "Бронь:"} <strong>{kpis.totalReservedPacks}</strong>
            </span>
            <span className="text-emerald-700">
              {lang === "kk" ? "Бос қор:" : "Свободный:"} <strong>{kpis.totalFreeReservePacks}</strong>
            </span>
          </div>
        </div>
        <div className="w-full h-3.5 bg-emerald-100 rounded-full overflow-hidden flex">
          <div
            className="bg-indigo-600 h-full transition-all"
            style={{ width: `${reservedPct}%` }}
            title={`Бронь: ${kpis.totalReservedPacks}`}
          />
          <div
            className="bg-emerald-500 h-full transition-all"
            style={{ width: `${Math.max(0, 100 - reservedPct)}%` }}
            title={`Бос қор: ${kpis.totalFreeReservePacks}`}
          />
        </div>
        {clinicalDynamics.openReleasesCount > 0 && (
          <div className="mt-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-amber-50 border border-amber-200 rounded-lg px-3.5 py-2.5 text-xs text-amber-900">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-600 shrink-0" />
              <span>
                {lang === "kk"
                  ? `Тоқтатылған рецепттерден ${clinicalDynamics.openReleasesCount} босатылған бронь қайта бөлуді күтіп тұр!`
                  : `Ожидают перераспределения ${clinicalDynamics.openReleasesCount} освобожденных броней от отмененных назначений!`}
              </span>
            </div>
            <button
              onClick={() => onNavigate("quotas")}
              className="text-amber-900 font-semibold underline hover:text-amber-700 shrink-0"
            >
              {lang === "kk" ? "Қайта бөлуді көру →" : "Перейти к перераспределению →"}
            </button>
          </div>
        )}
      </div>

      {/* CLINICAL & DISPENSARY DYNAMICS ANALYTICS */}
      <div className="space-y-4">
        <div className="flex items-center gap-2">
          <Activity className="w-5 h-5 text-emerald-600" />
          <h2 className="text-lg font-bold text-slate-900">
            {lang === "kk" ? "Клиникалық және Д-есеп динамикасы" : "Клиническая динамика и движение Д-учета"}
          </h2>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* 1. Newly Added Patients Monthly Trend */}
          <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm lg:col-span-2">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
                <UserPlus className="w-4 h-4 text-blue-600" />
                {lang === "kk"
                  ? "Жаңадан қосылған науқастар динамикасы (ай сайын)"
                  : "Динамика новых пациентов (по месяцам)"}
              </h3>
              <span className="text-xs text-slate-500">
                {lang === "kk" ? "Өтінімнен тыс / жаңа Д-есеп" : "Вне плана / новый Д-учет"}
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 items-end h-36 pt-4">
              {clinicalDynamics.newPatientsTrend.length === 0 && (
                <div className="col-span-2 sm:col-span-4">
                  <EmptyBlock lang={lang} />
                </div>
              )}
              {clinicalDynamics.newPatientsTrend.map((m) => {
                const h = Math.max(18, Math.round((m.new_patients / maxTrend) * 100));
                return (
                  <div key={m.month} className="flex flex-col items-center gap-1.5 h-full justify-end">
                    <span className="text-xs font-bold text-blue-700">+{m.new_patients}</span>
                    <div
                      className="w-full max-w-[56px] bg-gradient-to-t from-blue-600 to-sky-400 rounded-t-md transition-all"
                      style={{ height: `${h}%` }}
                      title={`${m.month}: ${m.new_patients} науқас, ${m.packs_used} уп.`}
                    />
                    <span className="text-[11px] font-medium text-slate-600">{m.month}</span>
                  </div>
                );
              })}
            </div>
            <div className="mt-4 pt-3 border-t border-slate-100">
              <div className="text-xs font-semibold text-slate-600 mb-2">
                {lang === "kk" ? "Жаңа науқастар ең көп қосылған дәрілер:" : "Топ препаратов по новым пациентам:"}
              </div>
              <div className="flex flex-wrap gap-2">
                {clinicalDynamics.newByDrug.map((d) => (
                  <span
                    key={d.drug_id}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-blue-50 text-blue-800 text-xs font-medium"
                  >
                    <span>{d.mnn}</span>
                    <span className="font-bold">+{d.new_patients}</span>
                    <span className="text-blue-500">({d.packs_used} уп.)</span>
                  </span>
                ))}
              </div>
            </div>
          </div>

          {/* 2. Removed from D-register + Freed Packs */}
          <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm flex flex-col justify-between">
            <div>
              <h3 className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
                <UserMinus className="w-4 h-4 text-emerald-600" />
                {lang === "kk" ? "Д-есептен шығарылғандар" : "Снятые с Д-учета"}
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                {lang === "kk"
                  ? "Д-есептен шығу және схема тоқтату кезінде бронь автоматты түрде Бос қорға қайтарылады."
                  : "При снятии с Д-учета или отмене схемы бронь автоматически возвращается в Свободный резерв."}
              </p>
              <div className="mt-4 grid grid-cols-2 gap-3">
                <div className="bg-slate-50 rounded-lg p-3 border border-slate-100">
                  <div className="text-xs text-slate-500">{lang === "kk" ? "Д-есептен шықты" : "Снято с Д-учета"}</div>
                  <div className="text-2xl font-bold text-slate-900 mt-1">{clinicalDynamics.removedFromDRegisterCount}</div>
                </div>
                <div className="bg-emerald-50 rounded-lg p-3 border border-emerald-100">
                  <div className="text-xs text-emerald-700">{lang === "kk" ? "Бос қорға қайтты" : "Возврат в резерв"}</div>
                  <div className="text-2xl font-bold text-emerald-700 mt-1">+{clinicalDynamics.totalFreedPacksAll} уп.</div>
                </div>
              </div>
            </div>
            <div className="mt-4 pt-3 border-t border-slate-100 text-xs text-slate-600 flex items-center justify-between">
              <span>{lang === "kk" ? "Оның ішінде Д-есептен шығу:" : "В т.ч. снятие с Д-учета:"}</span>
              <span className="font-bold text-emerald-700">+{clinicalDynamics.removedFreedPacks} уп.</span>
            </div>
          </div>
        </div>

        {/* 3. Top Frequently Canceled Drugs with Reason Breakdown & Investigation Alert */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-4 py-3.5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                {lang === "kk" ? "Жиі тоқтатылатын дәрілер (себептері бойынша талдау)" : "Часто отменяемые препараты (разбор причин)"}
              </h3>
              <p className="text-xs text-slate-500">
                {lang === "kk"
                  ? "Тоқтату деңгейі жоғары дәрілер автоматты түрде «Себебін тексеру керек» белгісімен ерекшеленеді."
                  : "Препараты с высокой частотой отмен автоматически помечаются флагом «Требуется проверка причины»."}
              </p>
            </div>
          </div>
          <div className="overflow-x-auto scrollbar-thin">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="bg-slate-50 text-slate-600 text-xs uppercase">
                <tr>
                  <th className="px-4 py-2.5">{lang === "kk" ? "Дәрі (МНН)" : "Препарат (МНН)"}</th>
                  <th className="px-3 py-2.5 text-center">{lang === "kk" ? "Тоқтату саны" : "Отмен"}</th>
                  <th className="px-3 py-2.5 text-center">{lang === "kk" ? "Жанама әсер" : "Побочн."}</th>
                  <th className="px-3 py-2.5 text-center">{lang === "kk" ? "Тиімсіздік" : "Неэфф."}</th>
                  <th className="px-3 py-2.5 text-center">{lang === "kk" ? "Схема ауысуы" : "Смена схемы"}</th>
                  <th className="px-3 py-2.5 text-center">{lang === "kk" ? "Д-есеп / Ауысу" : "Д-учет / Перевод"}</th>
                  <th className="px-3 py-2.5 text-center">{lang === "kk" ? "Босаған қор" : "Освобождено"}</th>
                  <th className="px-4 py-2.5">{lang === "kk" ? "Статус / Сигнал" : "Статус / Сигнал"}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {clinicalDynamics.frequentlyCanceledDrugs.length === 0 && (
                  <EmptyRow lang={lang} colSpan={8} text={{ kk: "Деректер жоқ — тоқтатулар мен өзгерістер тіркелген жоқ", ru: "Нет данных — отмены и изменения пока не зафиксированы" }} />
                )}
                {clinicalDynamics.frequentlyCanceledDrugs.map((d) => (
                  <tr key={d.drug_id} className={d.needs_investigation ? "bg-rose-50/40" : ""}>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">{d.mnn}</div>
                      <div className="text-xs text-slate-500">{d.description}</div>
                    </td>
                    <td className="px-3 py-3 text-center font-bold text-slate-900">
                      {d.total_cancellations} <span className="text-xs font-normal text-slate-500">({d.cancel_rate_pct}%)</span>
                    </td>
                    <td className="px-3 py-3 text-center">
                      {d.adverse_effect > 0 ? (
                        <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 font-semibold text-xs">{d.adverse_effect}</span>
                      ) : (
                        <span className="text-slate-300">0</span>
                      )}
                    </td>
                    <td className="px-3 py-3 text-center">
                      {d.inefficacy > 0 ? (
                        <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-semibold text-xs">{d.inefficacy}</span>
                      ) : (
                        <span className="text-slate-300">0</span>
                      )}
                    </td>
                    <td className="px-3 py-3 text-center">{d.regimen_change}</td>
                    <td className="px-3 py-3 text-center">{d.removed_d_register + d.transferred_clinic}</td>
                    <td className="px-3 py-3 text-center font-semibold text-emerald-700">+{d.freed_packs} уп.</td>
                    <td className="px-4 py-3">
                      {d.needs_investigation ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-rose-600 text-white text-xs font-semibold">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          {lang === "kk" ? "Себебін тексеру керек" : "Требуется проверка причины"}
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-xs">
                          {lang === "kk" ? "Қалыпты" : "В норме"}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Multi-Clinic / Oblast Breakdown */}
      {clinicBreakdown.length > 1 && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-4 py-3.5 border-b border-slate-100 flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <ArrowRightLeft className="w-4 h-4 text-emerald-600" />
              {lang === "kk" ? "Мекемелер бойынша теңгерім" : "Баланс по медорганизациям"}
            </h3>
            <span className="text-xs text-slate-500">{clinicBreakdown.length} {lang === "kk" ? "емхана" : "организаций"}</span>
          </div>
          <div className="overflow-x-auto scrollbar-thin">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="bg-slate-50 text-slate-600 text-xs uppercase">
                <tr>
                  <th className="px-4 py-2.5">{lang === "kk" ? "Емхана" : "Поликлиника"}</th>
                  <th className="px-3 py-2.5 text-right">{lang === "kk" ? "Жалпы" : "Всего"}</th>
                  <th className="px-3 py-2.5 text-right">{lang === "kk" ? "Бронь" : "Бронь"}</th>
                  <th className="px-3 py-2.5 text-right">{lang === "kk" ? "Бос қор" : "Своб."}</th>
                  <th className="px-3 py-2.5 text-center">{lang === "kk" ? "Тапшы дәрі" : "Дефицит"}</th>
                  <th className="px-3 py-2.5 text-right">{lang === "kk" ? "Тәуекел (<90к)" : "Риск (<90д)"}</th>
                  <th className="px-4 py-2.5 text-right">{lang === "kk" ? "Үнем (₸)" : "Экономия (₸)"}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {clinicBreakdown.map((c) => (
                  <tr key={c.clinic_id} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5">
                      <div className="font-semibold text-slate-900">{lang === "kk" ? c.name_kk : c.name_ru}</div>
                      <div className="text-xs text-slate-500">{c.oblast_name_kk} • {c.code}</div>
                    </td>
                    <td className="px-3 py-2.5 text-right font-medium">{c.total_stock}</td>
                    <td className="px-3 py-2.5 text-right text-indigo-700 font-medium">{c.reserved_packs}</td>
                    <td className="px-3 py-2.5 text-right text-emerald-700 font-semibold">{c.free_reserve}</td>
                    <td className="px-3 py-2.5 text-center">
                      {c.deficit_drugs > 0 ? (
                        <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 font-bold text-xs">{c.deficit_drugs}</span>
                      ) : (
                        <span className="text-emerald-600 text-xs">0</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-right text-amber-700 font-medium">{formatKzt(c.expiring_at_risk_kzt)}</td>
                    <td className="px-4 py-2.5 text-right text-emerald-700 font-bold">{formatKzt(c.savings_kzt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
