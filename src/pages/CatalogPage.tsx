import React, { useEffect, useMemo, useState } from "react";
import { Search, Plus, CheckSquare, Square, BookOpen, X, Snowflake } from "lucide-react";
import { apiFetch, ApiError } from "../api";
import type { Lang, User } from "../types";

interface CatalogItem {
  id: number;
  mnn: string;
  description: string;
  packing: string;
  unit_type: string;
  category: "drug" | "vaccine" | "medical_device" | "consumable";
  storage_temp: string;
  therapeutic_group: string;
  nosology: string;
  icd10_default: string;
  trade_names: string;
  is_custom: number;
  is_active: number;
}

interface CatalogResponse {
  items: CatalogItem[];
  total: number;
  selected: number;
  scope: string;
  canEdit: boolean;
}

type CategoryFilter = "all" | "drug" | "vaccine" | "medical_device";
type SelectionFilter = "all" | "selected" | "unselected";

const CATEGORY_LABEL: Record<string, { kk: string; ru: string }> = {
  drug: { kk: "Дәрі-дәрмек", ru: "Лекарство" },
  vaccine: { kk: "Вакцина", ru: "Вакцина" },
  medical_device: { kk: "Мед. бұйым", ru: "Мед. изделие" },
  consumable: { kk: "Шығыс материалы", ru: "Расходный материал" }
};

function splitGroup(g: string): { kk: string; ru: string } {
  const [kk, ru] = (g || "").split("||");
  return { kk: kk || "Басқа / Қосымша", ru: ru || kk || "Прочее / Дополнительно" };
}

const norm = (s: string) => (s || "").toLocaleLowerCase("ru-RU").replace(/ё/g, "е");

const emptyForm = {
  mnn: "",
  trade_names: "",
  description: "",
  packing: "",
  category: "drug",
  unit_type: "Упаковка",
  storage_temp: "",
  group_kk: "",
  nosology: "",
  is_active: true
};

export const CatalogPage: React.FC<{ lang: Lang; user: User }> = ({ lang, user }) => {
  const kk = lang === "kk";
  const [data, setData] = useState<CatalogResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<CategoryFilter>("all");
  const [group, setGroup] = useState<string>("all");
  const [selection, setSelection] = useState<SelectionFilter>("all");
  const [busy, setBusy] = useState<Set<number>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({ ...emptyForm });
  const [saving, setSaving] = useState(false);

  const load = async () => {
    try {
      const res = await apiFetch<CatalogResponse>("/catalog");
      setData(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user.id]);

  const items = data?.items ?? [];
  const canEdit = data?.canEdit ?? false;

  const groups = useMemo(() => {
    const seen = new Map<string, { kk: string; ru: string }>();
    for (const it of items) if (!seen.has(it.therapeutic_group)) seen.set(it.therapeutic_group, splitGroup(it.therapeutic_group));
    return Array.from(seen.entries());
  }, [items]);

  const tokens = norm(search).split(/\s+/).filter(Boolean);
  const found = items.filter((it) => {
    if (category === "drug" && it.category !== "drug") return false;
    if (category === "vaccine" && it.category !== "vaccine") return false;
    if (category === "medical_device" && it.category !== "medical_device" && it.category !== "consumable") return false;
    if (group !== "all" && it.therapeutic_group !== group) return false;
    if (selection === "selected" && Number(it.is_active) !== 1) return false;
    if (selection === "unselected" && Number(it.is_active) === 1) return false;
    if (tokens.length === 0) return true;
    const hay = norm([it.mnn, it.trade_names, it.description, it.therapeutic_group.replace("||", " "), it.nosology, it.icd10_default, it.packing].join(" "));
    return tokens.every((t) => hay.includes(t));
  });

  const grouped = useMemo(() => {
    const map = new Map<string, CatalogItem[]>();
    for (const it of found) {
      const arr = map.get(it.therapeutic_group) ?? [];
      arr.push(it);
      map.set(it.therapeutic_group, arr);
    }
    return Array.from(map.entries());
  }, [found]);

  const selectedCount = items.filter((i) => Number(i.is_active) === 1).length;

  const applyLocal = (ids: Set<number>, active: boolean) =>
    setData((d) => (d ? { ...d, items: d.items.map((it) => (ids.has(it.id) ? { ...it, is_active: active ? 1 : 0 } : it)) } : d));

  const toggle = async (it: CatalogItem) => {
    if (!canEdit || busy.has(it.id)) return;
    const next = Number(it.is_active) !== 1;
    applyLocal(new Set([it.id]), next);
    setBusy((b) => new Set(b).add(it.id));
    try {
      await apiFetch(`/catalog/${it.id}/toggle`, { method: "PATCH", body: JSON.stringify({ is_active: next }) });
    } catch (e) {
      applyLocal(new Set([it.id]), !next);
      setError(e instanceof ApiError ? e.message : String(e));
    } finally {
      setBusy((b) => {
        const n = new Set(b);
        n.delete(it.id);
        return n;
      });
    }
  };

  const bulk = async (active: boolean) => {
    const ids = found.map((f) => f.id);
    if (!canEdit || ids.length === 0) return;
    const prev = new Map(items.map((i) => [i.id, Number(i.is_active) === 1]));
    applyLocal(new Set(ids), active);
    try {
      await apiFetch("/catalog/bulk-toggle", { method: "POST", body: JSON.stringify({ ids, is_active: active }) });
    } catch (e) {
      setData((d) => (d ? { ...d, items: d.items.map((it) => (prev.has(it.id) ? { ...it, is_active: prev.get(it.id) ? 1 : 0 } : it)) } : d));
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const submitNew = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await apiFetch("/catalog", { method: "POST", body: JSON.stringify(form) });
      setShowAdd(false);
      setForm({ ...emptyForm });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  const scopeNote =
    data?.scope === "clinic"
      ? kk
        ? "Таңдау сіздің емханаңыз үшін сақталады."
        : "Выбор сохраняется для вашей поликлиники."
      : kk
        ? "Таңдау барлық бағынысты емханалар үшін қолданылады."
        : "Выбор применяется для всех подведомственных поликлиник.";

  const pills: Array<{ id: CategoryFilter; kk: string; ru: string }> = [
    { id: "all", kk: "Барлығы", ru: "Все" },
    { id: "drug", kk: "Дәрі-дәрмек", ru: "Лекарства" },
    { id: "vaccine", kk: "Вакциналар", ru: "Вакцины" },
    { id: "medical_device", kk: "Мед. бұйымдар", ru: "Мед. изделия" }
  ];
  const selPills: Array<{ id: SelectionFilter; kk: string; ru: string }> = [
    { id: "all", kk: "Барлығы", ru: "Все" },
    { id: "selected", kk: "Тек таңдалғандар ✓", ru: "Только выбранные ✓" },
    { id: "unselected", kk: "Таңдалмағандар", ru: "Невыбранные" }
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 flex items-center gap-2">
            <BookOpen className="w-6 h-6 text-emerald-600" />
            {kk ? "Анықтамалық / Каталог" : "Справочник / Каталог"}
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {kk
              ? "Қазақстан ДЛО номенклатурасы (№ҚР ДСМ-75 бұйрығы бойынша анықтамалық). Жұмыс істейтін позицияларға птичка қойыңыз."
              : "Номенклатура ДЛО Казахстана (справочно, по приказу №ҚР ДСМ-75). Отметьте позиции, с которыми работаете."}
          </p>
          <p className="text-xs text-slate-400 mt-0.5">{scopeNote}</p>
        </div>
        <div className="flex items-center gap-2">
          <span className="px-3 py-1.5 rounded-full bg-emerald-100 text-emerald-800 text-sm font-bold whitespace-nowrap">
            {kk ? "Таңдалды" : "Выбрано"}: {selectedCount} / {items.length}
          </span>
          {canEdit && (
            <button
              onClick={() => setShowAdd(true)}
              className="px-3 py-2 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 flex items-center gap-1.5 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              {kk ? "Жаңа позиция қосу" : "Добавить позицию"}
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">
          <span className="flex-1">{error}</span>
          <button onClick={() => setError(null)} aria-label="close"><X className="w-4 h-4" /></button>
        </div>
      )}

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-3 sm:p-4 space-y-3">
        <div className="relative">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={kk ? "МНН, сауда атауы, доза, топ немесе АХЖ-10 бойынша іздеу..." : "Поиск по МНН, торговому названию, дозе, группе или МКБ-10..."}
            className="w-full pl-9 pr-3 py-2.5 border border-slate-300 rounded-lg text-sm"
          />
        </div>
        <div className="flex flex-wrap gap-2">
          {pills.map((p) => (
            <button
              key={p.id}
              onClick={() => setCategory(p.id)}
              className={`px-3.5 py-1.5 rounded-full text-xs sm:text-sm font-semibold transition ${
                category === p.id ? "bg-emerald-600 text-white shadow-sm" : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-50"
              }`}
            >
              {kk ? p.kk : p.ru}
            </button>
          ))}
        </div>
        <div className="flex flex-col sm:flex-row gap-2 sm:items-center">
          <select
            value={group}
            onChange={(e) => setGroup(e.target.value)}
            className="px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white sm:w-80"
          >
            <option value="all">{kk ? "Барлық терапевтік топтар" : "Все терапевтические группы"}</option>
            {groups.map(([key, g]) => (
              <option key={key} value={key}>{kk ? g.kk : g.ru}</option>
            ))}
          </select>
          <div className="flex flex-wrap gap-1 rounded-lg bg-slate-100 p-1">
            {selPills.map((p) => (
              <button
                key={p.id}
                onClick={() => setSelection(p.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold ${selection === p.id ? "bg-white text-emerald-700 shadow-sm" : "text-slate-600 hover:text-slate-900"}`}
              >
                {kk ? p.kk : p.ru}
              </button>
            ))}
          </div>
        </div>
        {canEdit && (
          <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-100">
            <span className="text-xs text-slate-500">{kk ? `Табылды: ${found.length}` : `Найдено: ${found.length}`}</span>
            <button
              onClick={() => bulk(true)}
              disabled={found.length === 0}
              className="px-3 py-1.5 rounded-lg border border-emerald-300 text-emerald-700 text-xs font-semibold hover:bg-emerald-50 disabled:opacity-50 flex items-center gap-1"
            >
              <CheckSquare className="w-3.5 h-3.5" />
              {kk ? "Табылғандардың бәрін таңдау" : "Выбрать все найденные"}
            </button>
            <button
              onClick={() => bulk(false)}
              disabled={found.length === 0}
              className="px-3 py-1.5 rounded-lg border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-50 disabled:opacity-50 flex items-center gap-1"
            >
              <Square className="w-3.5 h-3.5" />
              {kk ? "Таңдауды алу" : "Снять выбор"}
            </button>
          </div>
        )}
      </div>

      {loading ? (
        <div className="text-sm text-slate-500 py-8 text-center">{kk ? "Жүктелуде..." : "Загрузка..."}</div>
      ) : found.length === 0 ? (
        <div className="text-sm text-slate-500 py-8 text-center bg-white rounded-xl border border-slate-200">
          {kk ? "Сәйкес позиция табылмады" : "Подходящих позиций не найдено"}
        </div>
      ) : (
        grouped.map(([gkey, rows]) => {
          const g = splitGroup(gkey);
          const gSel = rows.filter((r) => Number(r.is_active) === 1).length;
          return (
            <div key={gkey || "none"} className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-100 flex items-center justify-between">
                <h2 className="text-sm font-bold text-slate-800">{kk ? g.kk : g.ru}</h2>
                <span className="text-xs text-slate-500">{gSel} / {rows.length}</span>
              </div>
              <ul className="divide-y divide-slate-100">
                {rows.map((it) => {
                  const active = Number(it.is_active) === 1;
                  return (
                    <li
                      key={it.id}
                      onClick={() => toggle(it)}
                      className={`flex items-start gap-3 px-4 py-3 ${canEdit ? "cursor-pointer hover:bg-slate-50" : ""} ${active ? "bg-emerald-50/40" : ""}`}
                    >
                      <input
                        type="checkbox"
                        checked={active}
                        disabled={!canEdit}
                        onChange={() => toggle(it)}
                        onClick={(e) => e.stopPropagation()}
                        aria-label={it.mnn}
                        className="mt-1 w-5 h-5 accent-emerald-600 shrink-0 cursor-pointer"
                      />
                      <div className="flex-1 min-w-0">
                        <div className="flex flex-wrap items-baseline gap-x-2">
                          <span className="font-semibold text-slate-900">{it.mnn}</span>
                          <span className="text-sm text-slate-600">{it.description}</span>
                          {it.is_custom === 1 && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-700 font-semibold">{kk ? "қолмен қосылған" : "добавлено вручную"}</span>
                          )}
                        </div>
                        {it.trade_names && (
                          <div className="text-xs text-slate-500 mt-0.5">
                            <span className="font-medium text-slate-600">{kk ? "Сауда атаулары: " : "Торговые наименования: "}</span>
                            {it.trade_names}
                          </div>
                        )}
                        <div className="flex flex-wrap gap-1.5 mt-1 text-[11px]">
                          <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">{CATEGORY_LABEL[it.category]?.[lang] ?? it.category}</span>
                          {it.nosology && <span className="px-1.5 py-0.5 rounded bg-sky-50 text-sky-700">{kk ? "АХЖ-10" : "МКБ-10"}: {it.nosology}</span>}
                          <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">{it.packing} · {it.unit_type}</span>
                          {it.storage_temp && (
                            <span className={`px-1.5 py-0.5 rounded flex items-center gap-0.5 ${it.storage_temp.includes("+2") ? "bg-cyan-50 text-cyan-700" : "bg-slate-100 text-slate-600"}`}>
                              {it.storage_temp.includes("+2") && <Snowflake className="w-3 h-3" />}
                              {it.storage_temp}
                            </span>
                          )}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })
      )}

      {showAdd && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-end sm:items-center justify-center p-0 sm:p-4" onClick={() => setShowAdd(false)}>
          <form
            onSubmit={submitNew}
            onClick={(e) => e.stopPropagation()}
            className="bg-white w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl shadow-xl p-5 space-y-3 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">{kk ? "Жаңа позиция қосу" : "Добавить новую позицию"}</h3>
              <button type="button" onClick={() => setShowAdd(false)}><X className="w-5 h-5 text-slate-500" /></button>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">{kk ? "МНН / негізгі атауы" : "МНН / основное наименование"} *</label>
              <input required value={form.mnn} onChange={(e) => setForm({ ...form, mnn: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">{kk ? "Сауда атаулары / Торговые наименования" : "Торговые наименования"}</label>
              <input value={form.trade_names} onChange={(e) => setForm({ ...form, trade_names: e.target.value })} placeholder={kk ? "мыс. Кеппра, Эпитерра" : "напр. Кеппра, Эпитерра"} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">{kk ? "Доза / форма" : "Доза / форма"} *</label>
                <input required value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder={kk ? "мыс. Таблетки, 500 мг" : "напр. Таблетки, 500 мг"} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">{kk ? "Қаптама" : "Фасовка"}</label>
                <input value={form.packing} onChange={(e) => setForm({ ...form, packing: e.target.value })} placeholder="№30" className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">{kk ? "Санат" : "Категория"}</label>
                <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white">
                  <option value="drug">{kk ? "Дәрі-дәрмек" : "Лекарство"}</option>
                  <option value="vaccine">{kk ? "Вакцина" : "Вакцина"}</option>
                  <option value="medical_device">{kk ? "Медициналық бұйым" : "Медицинское изделие"}</option>
                  <option value="consumable">{kk ? "Шығыс материалы" : "Расходный материал"}</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">{kk ? "Өлшем бірлігі" : "Единица измерения"}</label>
                <select value={form.unit_type} onChange={(e) => setForm({ ...form, unit_type: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white">
                  {["Упаковка", "Доза", "Штука", "Флакон", "Шприц"].map((u) => <option key={u} value={u}>{u}</option>)}
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">{kk ? "Сақтау температурасы" : "Температура хранения"}</label>
                <input value={form.storage_temp} onChange={(e) => setForm({ ...form, storage_temp: e.target.value })} placeholder={form.category === "vaccine" ? "+2..+8°C" : "+15..+25°C"} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">{kk ? "АХЖ-10 / диагноз" : "МКБ-10 / диагноз"}</label>
                <input value={form.nosology} onChange={(e) => setForm({ ...form, nosology: e.target.value })} placeholder="G40" className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">{kk ? "Терапевтік топ" : "Терапевтическая группа"}</label>
              <input list="catalog-groups" value={form.group_kk} onChange={(e) => setForm({ ...form, group_kk: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" />
              <datalist id="catalog-groups">
                {groups.map(([key, g]) => <option key={key} value={kk ? g.kk : g.ru} />)}
              </datalist>
            </div>
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" checked={form.is_active} onChange={(e) => setForm({ ...form, is_active: e.target.checked })} className="w-4 h-4 accent-emerald-600" />
              {kk ? "Бірден таңдалған деп белгілеу" : "Сразу отметить как выбранную"}
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowAdd(false)} className="px-4 py-2 rounded-lg border border-slate-300 text-sm">{kk ? "Болдырмау" : "Отмена"}</button>
              <button type="submit" disabled={saving} className="px-4 py-2 rounded-lg bg-emerald-600 text-white text-sm font-semibold disabled:opacity-50">{kk ? "Қосу" : "Добавить"}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
