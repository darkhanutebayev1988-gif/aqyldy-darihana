import React, { useEffect, useMemo, useState } from "react";
import { Snowflake, Package, AlertTriangle, CheckCircle2, Clock, Plus, ChevronDown, ChevronRight, Trash2, X } from "lucide-react";
import { apiFetch } from "../api";
import { formatKzt } from "../i18n";
import type { Clinic, Lang, StockBatch, User } from "../types";
import { EmptyBlock } from "../components/EmptyState";
import { CatalogPrompt } from "../components/CatalogPrompt";

interface ItemBatch {
  id: number;
  batch_number: string;
  expiry_date: string;
  quantity: number;
  trade_name: string;
  manufacturer: string;
  days_left: number;
  alert_level: "red" | "amber" | "green";
}

interface TradeGroup {
  trade_name: string;
  manufacturer: string;
  total_packs: number;
  earliest_expiry: string;
  batches: Array<{ id: number; batch_number: string; expiry_date: string; quantity: number; days_left: number; alert_level: "red" | "amber" | "green" }>;
}

interface StockItem {
  clinic_id: number;
  clinic_code: string;
  clinic_name_kk: string;
  clinic_name_ru: string;
  drug_id: number;
  mnn: string;
  description: string;
  unit_type: string;
  category: string;
  storage_temp: string;
  catalog_trade_names: string;
  total_stock: number;
  reserved_packs: number;
  free_reserve: number;
  reserve_deficit: number;
  earliest_expiry: string | null;
  earliest_days_left: number | null;
  alert_level: "red" | "amber" | "green";
  total_value_kzt: number;
  batches: ItemBatch[];
  trade_breakdown: TradeGroup[];
}

interface StockResponse {
  batches: StockBatch[];
  items?: StockItem[];
  canEdit?: boolean;
  totals: { redValueKzt: number; amberValueKzt: number; greenValueKzt: number; atRiskKzt: number };
  activeCatalogCount?: number;
}

interface CatalogOption {
  id: number;
  mnn: string;
  description: string;
  trade_names: string;
  unit_type: string;
  is_active: number;
}

const alertCls = (lvl: string) =>
  lvl === "red" ? "bg-rose-100 text-rose-800" : lvl === "amber" ? "bg-amber-100 text-amber-800" : "bg-emerald-100 text-emerald-800";

const norm = (s: string) => (s || "").toLocaleLowerCase("ru-RU").replace(/ё/g, "е");

export const StockPage: React.FC<{ lang: Lang; user: User; onNavigate?: (tab: string) => void }> = ({ lang, user, onNavigate }) => {
  const kk = lang === "kk";
  const [data, setData] = useState<StockResponse | null>(null);
  const [category, setCategory] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [view, setView] = useState<"mnn" | "trade">("mnn");
  const [loading, setLoading] = useState(true);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [showAdd, setShowAdd] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    setLoading(true);
    apiFetch<StockResponse>(`/stock?category=${category}`)
      .then(setData)
      .finally(() => setLoading(false));
  }, [user.id, category, reloadKey]);

  const categories = [
    { id: "all", kk: "Барлығы", ru: "Все" },
    { id: "drug", kk: "Дәрі-дәрмек", ru: "Лекарства" },
    { id: "vaccine", kk: "Вакциналар", ru: "Вакцины" },
    { id: "medical_device", kk: "Мед. бұйымдар", ru: "Мед. изделия" }
  ];

  const q = norm(search.trim());
  const items = useMemo(() => {
    const all = data?.items ?? [];
    if (!q) return all;
    return all.filter(
      (it) =>
        norm(it.mnn).includes(q) ||
        norm(it.description).includes(q) ||
        norm(it.clinic_name_kk).includes(q) ||
        it.batches.some((b) => norm(b.trade_name).includes(q) || norm(b.manufacturer).includes(q) || norm(b.batch_number).includes(q))
    );
  }, [data, q]);

  const tradeRows = useMemo(() => {
    const rows: Array<{ item: StockItem; group: TradeGroup }> = [];
    for (const it of items) {
      for (const g of it.trade_breakdown) {
        if (
          q &&
          !(
            norm(g.trade_name).includes(q) ||
            norm(g.manufacturer).includes(q) ||
            norm(it.mnn).includes(q) ||
            norm(it.description).includes(q) ||
            g.batches.some((b) => norm(b.batch_number).includes(q))
          )
        )
          continue;
        rows.push({ item: it, group: g });
      }
    }
    return rows.sort((a, b) => (a.group.trade_name || a.item.mnn).localeCompare(b.group.trade_name || b.item.mnn));
  }, [items, q]);

  const canEdit = Boolean(data?.canEdit) && user.role !== "doctor";
  const multiClinic = new Set((data?.items ?? []).map((i) => i.clinic_id)).size > 1 || !user.clinic_id;

  const toggleCollapse = (key: string) =>
    setCollapsed((s) => {
      const n = new Set(s);
      if (n.has(key)) n.delete(key);
      else n.add(key);
      return n;
    });

  const deleteBatch = async (id: number) => {
    if (!window.confirm(kk ? "Бұл партияны жою керек пе?" : "Удалить эту партию?")) return;
    try {
      await apiFetch(`/stock/batches/${id}`, { method: "DELETE" });
      setReloadKey((k) => k + 1);
    } catch (e) {
      setNotice(e instanceof Error ? e.message : String(e));
    }
  };

  const noTrade = kk ? "Сауда атауы көрсетілмеген" : "Торговое наименование не указано";

  const ExpiryBadge: React.FC<{ date: string; days: number; level: string }> = ({ date, days, level }) => (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold whitespace-nowrap ${alertCls(level)}`}>
      {date} ({days} {kk ? "күн" : "дн."})
    </span>
  );

  const TradeGroupBlock: React.FC<{ item: StockItem; group: TradeGroup }> = ({ item, group }) => (
    <div className="rounded-lg border border-slate-200 bg-white">
      <div className="flex flex-wrap items-center gap-2 px-3 py-2 bg-slate-50/70 rounded-t-lg">
        <span className="font-semibold text-slate-900 text-sm">{group.trade_name || <span className="italic text-slate-500">{noTrade}</span>}</span>
        {group.manufacturer && <span className="text-xs text-slate-500">· {group.manufacturer}</span>}
        <span className="ml-auto text-sm font-bold text-slate-900">
          {group.total_packs} <span className="text-xs font-normal text-slate-500">{item.unit_type}</span>
        </span>
      </div>
      <ul className="divide-y divide-slate-100">
        {group.batches.map((b) => (
          <li key={b.id} className="flex flex-wrap items-center gap-2 px-3 py-1.5 text-xs">
            <span className="font-mono text-slate-600">{kk ? "Серия" : "Серия"}: {b.batch_number}</span>
            <span className="text-slate-700 font-semibold">{b.quantity} {item.unit_type}</span>
            <span className="ml-auto"><ExpiryBadge date={b.expiry_date} days={b.days_left} level={b.alert_level} /></span>
            {canEdit && (
              <button onClick={() => deleteBatch(b.id)} className="text-slate-400 hover:text-rose-600" title={kk ? "Жою" : "Удалить"}>
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
            {kk ? "Қалдықтар, жарамдылық мерзімі және сауда атаулары" : "Остатки, сроки годности и торговые наименования"}
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {kk
              ? "МНН бойынша жалпы қалдық, бронь және бос қор; әр сауда атауы, өндіруші және серия бөлек көрсетіледі."
              : "Общий остаток, бронь и свободный резерв по МНН; каждое торговое наименование, производитель и серия показаны отдельно."}
          </p>
        </div>
        <div className="flex flex-col sm:flex-row gap-2 w-full sm:w-auto">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={kk ? "МНН, сауда атауы, серия..." : "МНН, торговое название, серия..."}
            className="px-3.5 py-2 border border-slate-300 rounded-lg text-sm w-full sm:w-72 bg-white"
          />
          {canEdit && (
            <button
              onClick={() => setShowAdd(true)}
              className="px-3 py-2 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              {kk ? "Қалдық / Партия қосу" : "Добавить остаток / партию"}
            </button>
          )}
        </div>
      </div>

      {notice && (
        <div className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">
          <span className="flex-1">{notice}</span>
          <button onClick={() => setNotice(null)}><X className="w-4 h-4" /></button>
        </div>
      )}

      {data && data.activeCatalogCount === 0 && <CatalogPrompt lang={lang} onOpenCatalog={onNavigate ? () => onNavigate("catalog") : undefined} />}

      <div className="flex flex-wrap items-center gap-2">
        {categories.map((c) => (
          <button
            key={c.id}
            onClick={() => setCategory(c.id)}
            className={`px-3.5 py-1.5 rounded-full text-xs sm:text-sm font-semibold transition ${
              category === c.id ? "bg-emerald-600 text-white shadow-sm" : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-50"
            }`}
          >
            {kk ? c.kk : c.ru}
          </button>
        ))}
        <div className="flex gap-1 rounded-lg bg-slate-100 p-1 sm:ml-auto">
          <button
            onClick={() => setView("mnn")}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold ${view === "mnn" ? "bg-white text-emerald-700 shadow-sm" : "text-slate-600"}`}
          >
            {kk ? "МНН бойынша" : "По МНН"}
          </button>
          <button
            onClick={() => setView("trade")}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold ${view === "trade" ? "bg-white text-emerald-700 shadow-sm" : "text-slate-600"}`}
          >
            {kk ? "Сауда атаулары бойынша" : "По торговым наименованиям"}
          </button>
        </div>
      </div>

      {data && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-rose-50 border border-rose-200 rounded-xl p-4">
            <div className="flex items-center gap-2 text-rose-700 text-xs font-bold uppercase"><AlertTriangle className="w-4 h-4" />{kk ? "Қызыл аймақ (<30 күн)" : "Красная зона (<30 дн.)"}</div>
            <div className="text-xl font-bold text-rose-900 mt-1.5">{formatKzt(data.totals.redValueKzt)}</div>
          </div>
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-4">
            <div className="flex items-center gap-2 text-amber-700 text-xs font-bold uppercase"><Clock className="w-4 h-4" />{kk ? "Сары аймақ (31–90 күн)" : "Желтая зона (31–90 дн.)"}</div>
            <div className="text-xl font-bold text-amber-900 mt-1.5">{formatKzt(data.totals.amberValueKzt)}</div>
          </div>
          <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4">
            <div className="flex items-center gap-2 text-emerald-700 text-xs font-bold uppercase"><CheckCircle2 className="w-4 h-4" />{kk ? "Жасыл аймақ (>90 күн)" : "Зеленая зона (>90 дн.)"}</div>
            <div className="text-xl font-bold text-emerald-900 mt-1.5">{formatKzt(data.totals.greenValueKzt)}</div>
          </div>
        </div>
      )}

      {loading ? (
        <div className="p-8 text-center text-slate-500 bg-white rounded-xl border border-slate-200">{kk ? "Жүктелуде..." : "Загрузка..."}</div>
      ) : view === "mnn" ? (
        <div className="space-y-3">
          {items.length === 0 && (
            <div className="bg-white rounded-xl border border-slate-200">
              <EmptyBlock lang={lang} text={search || category !== "all" ? { kk: "Бұл сүзгі бойынша қалдық жоқ", ru: "По этому фильтру остатков нет" } : { kk: "Қалдық жоқ — «Остатки» Excel файлын жүктеңіз немесе партия қосыңыз", ru: "Остатков нет — загрузите Excel «Остатки» или добавьте партию" }} />
            </div>
          )}
          {items.map((it) => {
            const key = it.clinic_id + ":" + it.drug_id;
            const open = !collapsed.has(key);
            return (
              <div key={key} className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                <button onClick={() => toggleCollapse(key)} className="w-full text-left px-4 py-3 flex flex-col sm:flex-row sm:items-center gap-2 hover:bg-slate-50">
                  <div className="flex items-start gap-2 flex-1 min-w-0">
                    {open ? <ChevronDown className="w-4 h-4 mt-1 text-slate-400 shrink-0" /> : <ChevronRight className="w-4 h-4 mt-1 text-slate-400 shrink-0" />}
                    <div className="min-w-0">
                      <div className="font-bold text-slate-900 flex flex-wrap items-center gap-1.5">
                        <span>{it.mnn}</span>
                        {it.category === "vaccine" && (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-sky-100 text-sky-800 text-[10px] font-bold"><Snowflake className="w-3 h-3" /> {it.storage_temp}</span>
                        )}
                        {(it.category === "medical_device" || it.category === "consumable") && (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-purple-100 text-purple-800 text-[10px] font-bold"><Package className="w-3 h-3" /> {kk ? "Мед. бұйым" : "Мед. изделие"}</span>
                        )}
                        {multiClinic && <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-semibold">{it.clinic_code}</span>}
                      </div>
                      <div className="text-xs text-slate-500">{it.description}</div>
                      {it.trade_breakdown.some((g) => g.trade_name) && (
                        <div className="flex flex-wrap gap-1 mt-1">
                          {it.trade_breakdown.filter((g) => g.trade_name).map((g, i) => (
                            <span key={i} className="text-[11px] px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700">{g.trade_name}: {g.total_packs}</span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="grid grid-cols-4 gap-2 text-center text-xs sm:w-96 shrink-0">
                    <div><div className="text-slate-400">{kk ? "Барлығы" : "Всего"}</div><div className="font-bold text-slate-900 text-sm">{it.total_stock}</div></div>
                    <div><div className="text-slate-400">{kk ? "Бронь" : "Бронь"}</div><div className="font-bold text-indigo-700 text-sm">{it.reserved_packs}</div></div>
                    <div><div className="text-slate-400">{kk ? "Бос қор" : "Своб."}</div><div className={`font-bold text-sm ${it.reserve_deficit > 0 ? "text-rose-600" : "text-emerald-700"}`}>{it.reserve_deficit > 0 ? `-${it.reserve_deficit}` : it.free_reserve}</div></div>
                    <div>
                      <div className="text-slate-400">{kk ? "Ең жақын мерзім" : "Ближайший срок"}</div>
                      {it.earliest_expiry ? <ExpiryBadge date={it.earliest_expiry} days={it.earliest_days_left ?? 0} level={it.alert_level} /> : <span className="text-slate-400">—</span>}
                    </div>
                  </div>
                </button>
                {open && (
                  <div className="px-4 pb-3 space-y-2 border-t border-slate-100 pt-3">
                    {it.trade_breakdown.length === 0 && <div className="text-xs text-slate-500">{kk ? "Партия жоқ" : "Партий нет"}</div>}
                    {it.trade_breakdown.map((g, i) => <TradeGroupBlock key={i} item={it} group={g} />)}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          {tradeRows.length === 0 ? (
            <EmptyBlock lang={lang} text={{ kk: "Қалдық жоқ", ru: "Остатков нет" }} />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead className="bg-slate-50 text-slate-600 text-xs uppercase">
                  <tr>
                    <th className="px-4 py-2.5">{kk ? "Сауда атауы / Өндіруші" : "Торговое наименование / Производитель"}</th>
                    <th className="px-3 py-2.5">{kk ? "МНН + доза" : "МНН + доза"}</th>
                    {multiClinic && <th className="px-3 py-2.5">{kk ? "Емхана" : "Поликлиника"}</th>}
                    <th className="px-3 py-2.5 text-right">{kk ? "Саны" : "Кол-во"}</th>
                    <th className="px-3 py-2.5">{kk ? "Сериялар және мерзімдері" : "Серии и сроки"}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {tradeRows.map(({ item, group }, idx) => (
                    <tr key={idx} className="hover:bg-slate-50 align-top">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900">{group.trade_name || <span className="italic text-slate-500">{noTrade}</span>}</div>
                        {group.manufacturer && <div className="text-xs text-slate-500">{group.manufacturer}</div>}
                      </td>
                      <td className="px-3 py-3"><div className="text-slate-800">{item.mnn}</div><div className="text-xs text-slate-500">{item.description}</div></td>
                      {multiClinic && <td className="px-3 py-3 text-slate-700">{item.clinic_code}</td>}
                      <td className="px-3 py-3 text-right font-bold text-slate-900">{group.total_packs}</td>
                      <td className="px-3 py-3">
                        <div className="flex flex-col gap-1">
                          {group.batches.map((b) => (
                            <div key={b.id} className="flex flex-wrap items-center gap-2">
                              <span className="font-mono text-xs text-slate-600">{b.batch_number}</span>
                              <span className="text-xs font-semibold">{b.quantity}</span>
                              <ExpiryBadge date={b.expiry_date} days={b.days_left} level={b.alert_level} />
                              {canEdit && <button onClick={() => deleteBatch(b.id)} className="text-slate-400 hover:text-rose-600"><Trash2 className="w-3.5 h-3.5" /></button>}
                            </div>
                          ))}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {showAdd && (
        <AddBatchModal
          lang={lang}
          user={user}
          onClose={() => setShowAdd(false)}
          onSaved={() => {
            setShowAdd(false);
            setReloadKey((k) => k + 1);
          }}
        />
      )}
    </div>
  );
};

const AddBatchModal: React.FC<{ lang: Lang; user: User; onClose: () => void; onSaved: () => void }> = ({ lang, user, onClose, onSaved }) => {
  const kk = lang === "kk";
  const [drugs, setDrugs] = useState<CatalogOption[]>([]);
  const [clinics, setClinics] = useState<Clinic[]>([]);
  const [drugId, setDrugId] = useState("");
  const [clinicId, setClinicId] = useState(user.clinic_id ? String(user.clinic_id) : "");
  const [trade, setTrade] = useState("");
  const [manufacturer, setManufacturer] = useState("");
  const [batch, setBatch] = useState("");
  const [expiry, setExpiry] = useState("");
  const [qty, setQty] = useState(1);
  const [drugSearch, setDrugSearch] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const needsClinic = !user.clinic_id;

  useEffect(() => {
    apiFetch<{ items: CatalogOption[] }>("/catalog").then((r) => setDrugs(r.items.filter((i) => Number(i.is_active) === 1))).catch(() => undefined);
    if (needsClinic) {
      apiFetch<{ clinics: Clinic[] }>("/orgs").then((r) => {
        setClinics(r.clinics);
        if (!clinicId && r.clinics.length > 0) setClinicId(String(r.clinics[0].id));
      }).catch(() => undefined);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const selected = drugs.find((d) => String(d.id) === drugId);
  const chips = (selected?.trade_names || "").split(",").map((s) => s.trim()).filter(Boolean);
  const ds = norm(drugSearch);
  const visibleDrugs = ds ? drugs.filter((d) => norm(d.mnn).includes(ds) || norm(d.trade_names || "").includes(ds) || norm(d.description).includes(ds)) : drugs;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await apiFetch("/stock/batches", {
        method: "POST",
        body: JSON.stringify({
          clinic_id: clinicId ? Number(clinicId) : undefined,
          drug_id: Number(drugId),
          trade_name: trade,
          manufacturer,
          batch_number: batch,
          expiry_date: expiry,
          quantity: qty
        })
      });
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-end sm:items-center justify-center sm:p-4" onClick={onClose}>
      <form onSubmit={submit} onClick={(e) => e.stopPropagation()} className="bg-white w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl shadow-xl p-5 space-y-3 max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-bold text-slate-900">{kk ? "Қалдық / Партия қосу" : "Добавить остаток / партию"}</h3>
          <button type="button" onClick={onClose}><X className="w-5 h-5 text-slate-500" /></button>
        </div>
        {error && <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">{error}</div>}
        {needsClinic && (
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">{kk ? "Емхана" : "Поликлиника"}</label>
            <select value={clinicId} onChange={(e) => setClinicId(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white">
              {clinics.map((c) => <option key={c.id} value={c.id}>{kk ? c.name_kk : c.name_ru}</option>)}
            </select>
          </div>
        )}
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">{kk ? "Дәрі (МНН + доза) — тек таңдалғандар" : "Препарат (МНН + доза) — только выбранные"} *</label>
          <input value={drugSearch} onChange={(e) => setDrugSearch(e.target.value)} placeholder={kk ? "МНН немесе сауда атауы бойынша сүзу..." : "Фильтр по МНН или торговому названию..."} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm mb-1.5" />
          <select required value={drugId} onChange={(e) => { setDrugId(e.target.value); setTrade(""); }} size={Math.min(6, Math.max(3, visibleDrugs.length))} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white">
            {visibleDrugs.map((d) => <option key={d.id} value={d.id}>{d.mnn} — {d.description}</option>)}
          </select>
          {drugs.length === 0 && <p className="text-xs text-amber-700 mt-1">{kk ? "Алдымен «Анықтамалықта» дәрілерді таңдаңыз." : "Сначала отметьте препараты в «Справочнике»."}</p>}
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">{kk ? "Сауда атауы" : "Торговое наименование"}</label>
          {chips.length > 0 && (
            <div className="flex flex-wrap gap-1.5 mb-1.5">
              {chips.map((c) => (
                <button type="button" key={c} onClick={() => setTrade(c)} className={`px-2.5 py-1 rounded-full text-xs font-semibold border ${trade === c ? "bg-indigo-600 text-white border-indigo-600" : "bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100"}`}>{c}</button>
              ))}
            </div>
          )}
          <input value={trade} onChange={(e) => setTrade(e.target.value)} placeholder={kk ? "Тізімнен таңдаңыз немесе жазыңыз" : "Выберите из списка или введите"} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">{kk ? "Өндіруші (міндетті емес)" : "Производитель (необязательно)"}</label>
            <input value={manufacturer} onChange={(e) => setManufacturer(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">{kk ? "Серия / Партия" : "Серия / Партия"}</label>
            <input value={batch} onChange={(e) => setBatch(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">{kk ? "Жарамдылық мерзімі" : "Срок годности"} *</label>
            <input required type="date" value={expiry} onChange={(e) => setExpiry(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">{kk ? "Саны" : "Количество"} *</label>
            <input required type="number" min={1} value={qty} onChange={(e) => setQty(Number(e.target.value))} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" />
          </div>
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg border border-slate-300 text-sm">{kk ? "Болдырмау" : "Отмена"}</button>
          <button type="submit" disabled={saving || !drugId} className="px-4 py-2 rounded-lg bg-emerald-600 text-white text-sm font-semibold disabled:opacity-50">{kk ? "Сақтау" : "Сохранить"}</button>
        </div>
      </form>
    </div>
  );
};
