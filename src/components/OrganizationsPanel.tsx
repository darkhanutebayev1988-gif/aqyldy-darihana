import React, { useEffect, useState } from "react";
import { Building2, Plus } from "lucide-react";
import { apiFetch } from "../api";
import type { Clinic, Lang, User } from "../types";

interface CityRow {
  id: number;
  oblast_id: number;
  name_kk: string;
  name_ru: string;
}
interface OblastRow {
  id: number;
  code: string;
  name_kk: string;
  name_ru: string;
}
interface OrgsResponse {
  oblasts: OblastRow[];
  cities: CityRow[];
  clinics: Clinic[];
  canManage: boolean;
}

export const OrganizationsPanel: React.FC<{ lang: Lang; user: User }> = ({ lang, user }) => {
  const [data, setData] = useState<OrgsResponse | null>(null);
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<"clinic" | "city" | "oblast">("clinic");
  const [nameKk, setNameKk] = useState("");
  const [nameRu, setNameRu] = useState("");
  const [code, setCode] = useState("");
  const [oblastId, setOblastId] = useState("");
  const [cityId, setCityId] = useState("");
  const [msg, setMsg] = useState<string | null>(null);

  const load = () => {
    apiFetch<OrgsResponse>("/orgs").then(setData).catch(() => undefined);
  };
  useEffect(() => {
    load();
  }, [user.id]);

  if (!data || !data.canManage) return null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (kind === "oblast") {
        await apiFetch("/orgs/oblasts", { method: "POST", body: JSON.stringify({ name_kk: nameKk, name_ru: nameRu, code }) });
      } else if (kind === "city") {
        await apiFetch("/orgs/cities", { method: "POST", body: JSON.stringify({ name_kk: nameKk, name_ru: nameRu, oblast_id: oblastId ? Number(oblastId) : undefined }) });
      } else {
        await apiFetch("/orgs/clinics", { method: "POST", body: JSON.stringify({ name_kk: nameKk, name_ru: nameRu, code, city_id: cityId ? Number(cityId) : undefined }) });
      }
      setMsg(lang === "kk" ? "Ұйым қосылды!" : "Организация добавлена!");
      setNameKk("");
      setNameRu("");
      setCode("");
      load();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Error");
    }
  };

  const cityOptions = data.cities.filter((c) => !oblastId || String(c.oblast_id) === oblastId);

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Building2 className="w-4 h-4 text-emerald-600" />
            {lang === "kk" ? "Ұйымдар (облыстар, қалалар/аудандар, емханалар)" : "Организации (области, города/районы, поликлиники)"}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {data.oblasts.length} {lang === "kk" ? "облыс/қала" : "областей/городов"} • {data.cities.length} {lang === "kk" ? "қала/аудан" : "городов/районов"} • {data.clinics.length} {lang === "kk" ? "емхана" : "поликлиник"}
          </p>
        </div>
        <button
          onClick={() => setOpen((v) => !v)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800"
        >
          <Plus className="w-3.5 h-3.5" />
          {lang === "kk" ? "Ұйым қосу" : "Добавить организацию"}
        </button>
      </div>
      {msg && <div className="text-xs bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-lg px-3 py-2">{msg}</div>}
      {open && (
        <form onSubmit={submit} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 items-end border-t border-slate-100 pt-3">
          <select value={kind} onChange={(e) => setKind(e.target.value as "clinic" | "city" | "oblast")} className="px-3 py-2 border border-slate-300 rounded-lg text-sm">
            <option value="clinic">{lang === "kk" ? "Емхана / мекеме" : "Поликлиника / организация"}</option>
            {user.role !== "city_admin" && <option value="city">{lang === "kk" ? "Қала / аудан" : "Город / район"}</option>}
            {user.role === "republic_admin" && <option value="oblast">{lang === "kk" ? "Облыс" : "Область"}</option>}
          </select>
          {kind === "city" && user.role === "republic_admin" && (
            <select required value={oblastId} onChange={(e) => setOblastId(e.target.value)} className="px-3 py-2 border border-slate-300 rounded-lg text-sm">
              <option value="">{lang === "kk" ? "— Облыс —" : "— Область —"}</option>
              {data.oblasts.map((o) => (
                <option key={o.id} value={o.id}>{lang === "kk" ? o.name_kk : o.name_ru}</option>
              ))}
            </select>
          )}
          {kind === "clinic" && user.role !== "city_admin" && (
            <>
              {user.role === "republic_admin" && (
                <select value={oblastId} onChange={(e) => { setOblastId(e.target.value); setCityId(""); }} className="px-3 py-2 border border-slate-300 rounded-lg text-sm">
                  <option value="">{lang === "kk" ? "— Облыс (сүзгі) —" : "— Область (фильтр) —"}</option>
                  {data.oblasts.map((o) => (
                    <option key={o.id} value={o.id}>{lang === "kk" ? o.name_kk : o.name_ru}</option>
                  ))}
                </select>
              )}
              <select required value={cityId} onChange={(e) => setCityId(e.target.value)} className="px-3 py-2 border border-slate-300 rounded-lg text-sm">
                <option value="">{lang === "kk" ? "— Қала / аудан —" : "— Город / район —"}</option>
                {cityOptions.map((c) => (
                  <option key={c.id} value={c.id}>{lang === "kk" ? c.name_kk : c.name_ru}</option>
                ))}
              </select>
            </>
          )}
          <input required value={nameKk} onChange={(e) => setNameKk(e.target.value)} placeholder={lang === "kk" ? "Атауы (қазақша)" : "Название (каз.)"} className="px-3 py-2 border border-slate-300 rounded-lg text-sm" />
          <input value={nameRu} onChange={(e) => setNameRu(e.target.value)} placeholder={lang === "kk" ? "Атауы (орысша, міндетті емес)" : "Название (рус., необязательно)"} className="px-3 py-2 border border-slate-300 rounded-lg text-sm" />
          {kind !== "city" && (
            <input value={code} onChange={(e) => setCode(e.target.value)} placeholder={lang === "kk" ? "Код (мыс. AT6, міндетті емес)" : "Код (напр. AT6, необязательно)"} className="px-3 py-2 border border-slate-300 rounded-lg text-sm" />
          )}
          <button type="submit" className="px-4 py-2 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700">
            {lang === "kk" ? "Қосу" : "Добавить"}
          </button>
        </form>
      )}
    </div>
  );
};
