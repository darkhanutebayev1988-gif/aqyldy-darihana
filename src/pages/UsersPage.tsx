import React, { useEffect, useState } from "react";
import { UserPlus, ShieldBan, ShieldCheck, Users } from "lucide-react";
import { apiFetch } from "../api";
import { ROLE_LABELS } from "../i18n";
import type { Clinic, Lang, User, UserRole } from "../types";

export const UsersPage: React.FC<{
  lang: Lang;
  user: User;
  clinics: Clinic[];
}> = ({ lang, user, clinics }) => {
  const [users, setUsers] = useState<User[]>([]);
  const [creatableRoles, setCreatableRoles] = useState<UserRole[]>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);

  const [form, setForm] = useState({
    username: "",
    password: "",
    full_name: "",
    role: "" as UserRole | "",
    clinic_id: user.clinic_id ? String(user.clinic_id) : clinics[0] ? String(clinics[0].id) : "",
    specialty: ""
  });

  const load = () => {
    setLoading(true);
    apiFetch<{ users: User[]; creatableRoles: UserRole[] }>("/users")
      .then((res) => {
        setUsers(res.users);
        setCreatableRoles(res.creatableRoles);
        if (!form.role && res.creatableRoles.length > 0) {
          setForm((f) => ({ ...f, role: res.creatableRoles[0] }));
        }
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, [user.id]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch("/users", {
        method: "POST",
        body: JSON.stringify({
          username: form.username,
          password: form.password || "demo1234",
          full_name: form.full_name,
          role: form.role,
          clinic_id: form.clinic_id ? Number(form.clinic_id) : null,
          specialty: form.specialty
        })
      });
      setForm({ ...form, username: "", password: "", full_name: "", specialty: "" });
      setMsg(lang === "kk" ? "Жаңа пайдаланушы сәтті ашылды!" : "Новый пользователь успешно создан!");
      load();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Error");
    }
  };

  const toggleActive = async (target: User) => {
    try {
      await apiFetch(`/users/${target.id}/toggle-active`, { method: "PATCH" });
      setMsg(
        target.is_active
          ? lang === "kk" ? `${target.full_name} дереу бұғатталды!` : `${target.full_name} немедленно заблокирован!`
          : lang === "kk" ? `${target.full_name} қайта белсендірілді!` : `${target.full_name} разблокирован!`
      );
      load();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Error");
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold text-slate-900 flex items-center gap-2">
          <Users className="w-6 h-6 text-emerald-600" />
          {lang === "kk" ? "Пайдаланушылар және 7 деңгейлі логин басқару" : "Пользователи и 7-уровневое управление доступом"}
        </h1>
        <p className="text-sm text-slate-500 mt-0.5">
          {lang === "kk"
            ? "Сатылы иерархия: әр деңгей тек өз құзыретіндегі қызметкерлерге логин ашып, қажет болса бірден бұғаттай алады."
            : "Иерархия: каждый уровень открывает и мгновенно блокирует логины только в своей юрисдикции."}
        </p>
      </div>

      {msg && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 px-4 py-2.5 rounded-lg text-sm flex justify-between items-center">
          <span>{msg}</span>
          <button onClick={() => setMsg(null)} className="text-xs underline">OK</button>
        </div>
      )}

      {/* Create Subordinate Account Form */}
      {creatableRoles.length > 0 ? (
        <form onSubmit={handleCreate} className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-3">
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <UserPlus className="w-4 h-4 text-emerald-600" />
            {lang === "kk" ? "Жаңа логин ашу" : "Создать новый логин"}
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <input
              required
              value={form.full_name}
              onChange={(e) => setForm({ ...form, full_name: e.target.value })}
              placeholder={lang === "kk" ? "Аты-жөні (ФИО)" : "ФИО сотрудника"}
              className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
            />
            <input
              required
              value={form.username}
              onChange={(e) => setForm({ ...form, username: e.target.value })}
              placeholder={lang === "kk" ? "Логин (мысалы: doc_kdo2)" : "Логин (например: doc_kdo2)"}
              className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
            />
            <input
              type="password"
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              placeholder={lang === "kk" ? "Құпиясөз (әдепкі: demo1234)" : "Пароль (по умолч.: demo1234)"}
              className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
            />
            <select
              value={form.role}
              onChange={(e) => setForm({ ...form, role: e.target.value as UserRole })}
              className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
            >
              {creatableRoles.map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABELS[r][lang]}
                </option>
              ))}
            </select>
            {clinics.length > 0 && !user.clinic_id && (
              <select
                value={form.clinic_id}
                onChange={(e) => setForm({ ...form, clinic_id: e.target.value })}
                className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
              >
                <option value="">{lang === "kk" ? "— Мекеме таңдаңыз —" : "— Выберите клинику —"}</option>
                {clinics.map((c) => (
                  <option key={c.id} value={c.id}>
                    {lang === "kk" ? c.name_kk : c.name_ru}
                  </option>
                ))}
              </select>
            )}
            <input
              value={form.specialty}
              onChange={(e) => setForm({ ...form, specialty: e.target.value })}
              placeholder={lang === "kk" ? "Мамандығы (мыс. Невролог)" : "Специальность (напр. Невролог)"}
              className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
            />
          </div>
          <button
            type="submit"
            className="px-4 py-2 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700"
          >
            {lang === "kk" ? "Логин ашу" : "Создать аккаунт"}
          </button>
        </form>
      ) : (
        <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-xs sm:text-sm text-slate-600">
          {lang === "kk"
            ? "Сіздің рөліңізде тек қарау режимі: жаңа логиндерді емхана админі немесе жоғарғы деңгей админі ашады."
            : "Для вашей роли доступен только просмотр: создание логинов доступно администраторам."}
        </div>
      )}

      {/* Users Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-slate-500">{lang === "kk" ? "Жүктелуде..." : "Загрузка..."}</div>
        ) : (
          <div className="overflow-x-auto scrollbar-thin">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="bg-slate-50 text-slate-600 text-xs uppercase">
                <tr>
                  <th className="px-4 py-2.5">{lang === "kk" ? "Аты-жөні / Логин" : "ФИО / Логин"}</th>
                  <th className="px-3 py-2.5">{lang === "kk" ? "Рөл" : "Роль"}</th>
                  <th className="px-3 py-2.5">{lang === "kk" ? "Аумақ / Емхана" : "Юрисдикция"}</th>
                  <th className="px-3 py-2.5">{lang === "kk" ? "Статус" : "Статус"}</th>
                  <th className="px-4 py-2.5 text-right">{lang === "kk" ? "Басқару" : "Управление"}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((u) => (
                  <tr key={u.id} className={!u.is_active ? "bg-rose-50/40 opacity-75" : ""}>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">{u.full_name}</div>
                      <div className="text-xs font-mono text-slate-500">@{u.username} {u.specialty ? `• ${u.specialty}` : ""}</div>
                    </td>
                    <td className="px-3 py-3 text-xs font-medium text-slate-700">{ROLE_LABELS[u.role][lang]}</td>
                    <td className="px-3 py-3 text-xs text-slate-600">
                      {u.clinic_name_kk || u.city_name_kk || u.oblast_name_kk || (lang === "kk" ? "Республика" : "Республика")}
                    </td>
                    <td className="px-3 py-3">
                      {u.is_active ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-xs font-bold">
                          <ShieldCheck className="w-3 h-3" /> {lang === "kk" ? "Белсенді" : "Активен"}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 text-xs font-bold">
                          <ShieldBan className="w-3 h-3" /> {lang === "kk" ? "Бұғатталған" : "Заблокирован"}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {u.canManage ? (
                        <button
                          onClick={() => toggleActive(u)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                            u.is_active
                              ? "bg-rose-100 text-rose-800 hover:bg-rose-200"
                              : "bg-emerald-100 text-emerald-800 hover:bg-emerald-200"
                          }`}
                        >
                          {u.is_active
                            ? lang === "kk" ? "Бұғаттау" : "Заблокировать"
                            : lang === "kk" ? "Белсендіру" : "Разблокировать"}
                        </button>
                      ) : (
                        <span className="text-xs text-slate-400">—</span>
                      )}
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
