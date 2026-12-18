import React, { useEffect, useState } from "react";
import { UserPlus, ShieldBan, ShieldCheck, Users, KeyRound } from "lucide-react";
import { apiFetch } from "../api";
import { ROLE_LABELS } from "../i18n";
import type { Clinic, Lang, User, UserRole } from "../types";
import type { OrgOption } from "../App";
import { OrganizationsPanel } from "../components/OrganizationsPanel";

export const UsersPage: React.FC<{
  lang: Lang;
  user: User;
  clinics: Clinic[];
  oblasts: OrgOption[];
  cities: OrgOption[];
}> = ({ lang, user, clinics, oblasts, cities }) => {
  const [users, setUsers] = useState<User[]>([]);
  const [creatableRoles, setCreatableRoles] = useState<UserRole[]>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);

  const [form, setForm] = useState({
    username: "",
    password: "",
    full_name: "",
    role: "" as UserRole | "",
    clinic_id: user.clinic_id ? String(user.clinic_id) : "",
    oblast_id: user.oblast_id ? String(user.oblast_id) : "",
    city_id: user.city_id ? String(user.city_id) : "",
    specialty: ""
  });
  const [resetTarget, setResetTarget] = useState<User | null>(null);
  const [resetPassword, setResetPassword] = useState("");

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
      if (form.password.length < 8) {
        setMsg(lang === "kk" ? "Бастапқы құпиясөз кемінде 8 таңбадан тұруы керек" : "Начальный пароль должен содержать минимум 8 символов");
        return;
      }
      await apiFetch("/users", {
        method: "POST",
        body: JSON.stringify({
          username: form.username,
          password: form.password,
          full_name: form.full_name,
          role: form.role,
          clinic_id: form.clinic_id ? Number(form.clinic_id) : null,
          oblast_id: form.oblast_id ? Number(form.oblast_id) : null,
          city_id: form.city_id ? Number(form.city_id) : null,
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

  const submitReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    if (resetPassword.length < 8) {
      setMsg(lang === "kk" ? "Жаңа құпиясөз кемінде 8 таңбадан тұруы керек" : "Новый пароль должен содержать минимум 8 символов");
      return;
    }
    try {
      await apiFetch(`/users/${resetTarget.id}/reset-password`, {
        method: "POST",
        body: JSON.stringify({ new_password: resetPassword })
      });
      setMsg(
        lang === "kk"
          ? `${resetTarget.full_name} үшін жаңа құпиясөз орнатылды, оның барлық сессиялары жабылды.`
          : `Для ${resetTarget.full_name} установлен новый пароль, все его сессии закрыты.`
      );
      setResetTarget(null);
      setResetPassword("");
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
              required
              minLength={8}
              autoComplete="new-password"
              placeholder={lang === "kk" ? "Бастапқы құпиясөз (кемінде 8 таңба)" : "Начальный пароль (минимум 8 символов)"}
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
            {form.role === "oblast_admin" && user.role === "republic_admin" && (
              <select
                required
                value={form.oblast_id}
                onChange={(e) => setForm({ ...form, oblast_id: e.target.value })}
                className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
              >
                <option value="">{lang === "kk" ? "— Облысты таңдаңыз —" : "— Выберите область —"}</option>
                {oblasts.map((o) => (
                  <option key={o.id} value={o.id}>
                    {lang === "kk" ? o.name_kk : o.name_ru}
                  </option>
                ))}
              </select>
            )}
            {form.role === "city_admin" && !user.city_id && (
              <select
                required
                value={form.city_id}
                onChange={(e) => setForm({ ...form, city_id: e.target.value })}
                className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
              >
                <option value="">{lang === "kk" ? "— Қала / ауданды таңдаңыз —" : "— Выберите город / район —"}</option>
                {cities.map((ct) => (
                  <option key={ct.id} value={ct.id}>
                    {lang === "kk" ? ct.name_kk : ct.name_ru}
                  </option>
                ))}
              </select>
            )}
            {["clinic_leadership", "clinic_admin"].includes(form.role) && !user.clinic_id && (
              <select
                required
                value={form.clinic_id}
                onChange={(e) => setForm({ ...form, clinic_id: e.target.value })}
                className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
              >
                <option value="">{lang === "kk" ? "— Емхананы таңдаңыз —" : "— Выберите поликлинику —"}</option>
                {clinics.map((cl) => (
                  <option key={cl.id} value={cl.id}>
                    {lang === "kk" ? cl.name_kk : cl.name_ru}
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

      <OrganizationsPanel lang={lang} user={user} />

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
                        <div className="flex justify-end gap-1.5 flex-wrap">
                        <button
                          onClick={() => {
                            setResetTarget(u);
                            setResetPassword("");
                          }}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 text-slate-700 hover:bg-slate-200"
                        >
                          <KeyRound className="w-3.5 h-3.5" />
                          {lang === "kk" ? "Құпиясөзді қалпына келтіру" : "Сбросить пароль"}
                        </button>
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
                        </div>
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
      {resetTarget && (
        <div className="fixed inset-0 z-40 bg-slate-900/40 flex items-center justify-center p-4" onClick={() => setResetTarget(null)}>
          <form
            onSubmit={submitReset}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-white rounded-2xl border border-slate-200 shadow-lg p-5 space-y-3"
          >
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-emerald-600" />
              {lang === "kk" ? "Құпиясөзді қалпына келтіру" : "Сброс пароля"}
            </h3>
            <p className="text-xs text-slate-500">
              {resetTarget.full_name} (@{resetTarget.username}).{" "}
              {lang === "kk"
                ? "Жаңа құпиясөзді орнатып, оны қызметкерге қауіпсіз жолмен жеткізіңіз."
                : "Задайте новый пароль и передайте его сотруднику безопасным способом."}
            </p>
            <input
              required
              type="password"
              minLength={8}
              autoComplete="new-password"
              value={resetPassword}
              onChange={(e) => setResetPassword(e.target.value)}
              placeholder={lang === "kk" ? "Жаңа құпиясөз (кемінде 8 таңба)" : "Новый пароль (минимум 8 символов)"}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
            />
            <div className="flex gap-2">
              <button type="button" onClick={() => setResetTarget(null)} className="flex-1 py-2 rounded-lg border border-slate-300 text-sm font-semibold text-slate-700">
                {lang === "kk" ? "Болдырмау" : "Отмена"}
              </button>
              <button type="submit" className="flex-1 py-2 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700">
                {lang === "kk" ? "Сақтау" : "Сохранить"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
