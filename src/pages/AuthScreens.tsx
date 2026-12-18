import React, { useState } from "react";
import { Lock, ShieldCheck, KeyRound, LogOut, X } from "lucide-react";
import { apiFetch } from "../api";
import type { Lang, User } from "../types";

const LangToggle: React.FC<{ lang: Lang; setLang: (l: Lang) => void }> = ({ lang, setLang }) => (
  <div className="flex rounded-lg border border-slate-200 overflow-hidden text-xs font-bold bg-white">
    <button type="button" onClick={() => setLang("kk")} className={`px-2.5 py-1.5 ${lang === "kk" ? "bg-emerald-600 text-white" : "text-slate-600 hover:bg-slate-50"}`}>
      ҚАЗ
    </button>
    <button type="button" onClick={() => setLang("ru")} className={`px-2.5 py-1.5 ${lang === "ru" ? "bg-emerald-600 text-white" : "text-slate-600 hover:bg-slate-50"}`}>
      РУС
    </button>
  </div>
);

export const AuthScreen: React.FC<{
  lang: Lang;
  setLang: (l: Lang) => void;
  mode: "setup" | "login";
  notice?: string | null;
  onAuthenticated: (token: string, user: User) => void;
}> = ({ lang, setLang, mode, notice, onAuthenticated }) => {
  const [fullName, setFullName] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (mode === "setup") {
      if (password.length < 8) {
        setError(lang === "kk" ? "Құпиясөз кемінде 8 таңбадан тұруы керек" : "Пароль должен содержать минимум 8 символов");
        return;
      }
      if (password !== confirm) {
        setError(lang === "kk" ? "Құпиясөздер сәйкес келмейді" : "Пароли не совпадают");
        return;
      }
    }
    setBusy(true);
    try {
      const res =
        mode === "setup"
          ? await apiFetch<{ token: string; user: User }>("/auth/setup-superadmin", {
              method: "POST",
              body: JSON.stringify({ full_name: fullName, username, password, confirm_password: confirm })
            })
          : await apiFetch<{ token: string; user: User }>("/auth/login", {
              method: "POST",
              body: JSON.stringify({ username, password })
            });
      onAuthenticated(res.token, res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-emerald-50 to-slate-50 flex flex-col">
      <div className="flex justify-end p-4">
        <LangToggle lang={lang} setLang={setLang} />
      </div>
      <div className="flex-1 flex items-start sm:items-center justify-center px-4 pb-10">
        <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-sm p-6 sm:p-8">
          <div className="flex items-center gap-3 mb-5">
            <div className="w-11 h-11 rounded-xl bg-emerald-600 text-white flex items-center justify-center font-bold text-lg">SP</div>
            <div>
              <div className="font-bold text-slate-900 text-lg leading-tight">SyncMed Pharm</div>
              <div className="text-xs text-slate-500">{lang === "kk" ? "Орталықтандырылған ДЛО жүйесі" : "Централизованная система ДЛО"}</div>
            </div>
          </div>

          <h1 className="text-base sm:text-lg font-bold text-slate-900 flex items-center gap-2">
            {mode === "setup" ? <ShieldCheck className="w-5 h-5 text-emerald-600" /> : <Lock className="w-5 h-5 text-emerald-600" />}
            {mode === "setup"
              ? lang === "kk" ? "Алғашқы баптау (Суперадмин тіркеу)" : "Первоначальная настройка (регистрация суперадмина)"
              : lang === "kk" ? "Кіру" : "Вход"}
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-1 mb-4">
            {mode === "setup"
              ? lang === "kk"
                ? "Жүйеге алғаш рет кіру. Республикалық суперадмин аккаунтын өзіңіз жасаңыз — құпиясөзді тек сіз білесіз."
                : "Первый запуск системы. Создайте собственную учетную запись республиканского суперадмина — пароль знаете только вы."
              : lang === "kk"
                ? "Логин мен құпиясөзіңізді енгізіңіз. Логинді сіздің деңгейіңіздегі админ береді."
                : "Введите логин и пароль. Логин выдает администратор вашего уровня."}
          </p>

          {notice && <div className="mb-3 text-xs sm:text-sm bg-amber-50 border border-amber-200 text-amber-900 rounded-lg px-3 py-2">{notice}</div>}
          {error && <div className="mb-3 text-xs sm:text-sm bg-rose-50 border border-rose-200 text-rose-800 rounded-lg px-3 py-2">{error}</div>}

          <form onSubmit={submit} className="space-y-3">
            {mode === "setup" && (
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">{lang === "kk" ? "Аты-жөні" : "ФИО"}</label>
                <input
                  required
                  autoComplete="name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full px-3 py-2.5 border border-slate-300 rounded-lg text-sm"
                />
              </div>
            )}
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">{lang === "kk" ? "Логин" : "Логин"}</label>
              <input
                required
                autoComplete="username"
                autoCapitalize="none"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder={mode === "setup" ? "admin" : ""}
                className="w-full px-3 py-2.5 border border-slate-300 rounded-lg text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">{lang === "kk" ? "Құпиясөз" : "Пароль"}</label>
              <input
                required
                type="password"
                autoComplete={mode === "setup" ? "new-password" : "current-password"}
                minLength={mode === "setup" ? 8 : undefined}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === "setup" ? (lang === "kk" ? "Кемінде 8 таңба" : "Минимум 8 символов") : ""}
                className="w-full px-3 py-2.5 border border-slate-300 rounded-lg text-sm"
              />
            </div>
            {mode === "setup" && (
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">{lang === "kk" ? "Құпиясөзді қайталаңыз" : "Повторите пароль"}</label>
                <input
                  required
                  type="password"
                  autoComplete="new-password"
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  className="w-full px-3 py-2.5 border border-slate-300 rounded-lg text-sm"
                />
              </div>
            )}
            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 disabled:opacity-60"
            >
              {busy
                ? lang === "kk" ? "Тексерілуде..." : "Проверка..."
                : mode === "setup"
                  ? lang === "kk" ? "Суперадминді тіркеу және кіру" : "Зарегистрировать суперадмина и войти"
                  : lang === "kk" ? "Кіру" : "Войти"}
            </button>
          </form>

          <div className="mt-5 pt-4 border-t border-slate-100 text-[11px] text-slate-500 flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
            {lang === "kk" ? "Дербес дерексіз (Zero-PII) • Тек медицина қызметкерлеріне арналған" : "Без ПДн (Zero-PII) • Только для медицинских работников"}
          </div>
        </div>
      </div>
    </div>
  );
};

export const ChangePasswordModal: React.FC<{ lang: Lang; onClose: () => void }> = ({ lang, onClose }) => {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (next.length < 8) {
      setError(lang === "kk" ? "Жаңа құпиясөз кемінде 8 таңбадан тұруы керек" : "Новый пароль должен содержать минимум 8 символов");
      return;
    }
    if (next !== confirm) {
      setError(lang === "kk" ? "Құпиясөздер сәйкес келмейді" : "Пароли не совпадают");
      return;
    }
    setBusy(true);
    try {
      await apiFetch("/auth/change-password", {
        method: "POST",
        body: JSON.stringify({ current_password: current, new_password: next, confirm_password: confirm })
      });
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-40 bg-slate-900/40 flex items-center justify-center p-4" onClick={onClose}>
      <div className="w-full max-w-sm bg-white rounded-2xl border border-slate-200 shadow-lg p-5" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-emerald-600" />
            {lang === "kk" ? "Құпиясөзді өзгерту" : "Сменить пароль"}
          </h2>
          <button onClick={onClose} className="p-1 rounded text-slate-500 hover:bg-slate-100" aria-label="Close">
            <X className="w-4 h-4" />
          </button>
        </div>
        {done ? (
          <div className="space-y-3">
            <div className="text-sm bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-lg px-3 py-2">
              {lang === "kk" ? "Құпиясөз сәтті өзгертілді. Басқа құрылғылардағы сессиялар жабылды." : "Пароль успешно изменен. Сессии на других устройствах закрыты."}
            </div>
            <button onClick={onClose} className="w-full py-2 rounded-lg bg-emerald-600 text-white text-sm font-semibold">OK</button>
          </div>
        ) : (
          <form onSubmit={submit} className="space-y-3">
            {error && <div className="text-xs bg-rose-50 border border-rose-200 text-rose-800 rounded-lg px-3 py-2">{error}</div>}
            <input
              required
              type="password"
              autoComplete="current-password"
              value={current}
              onChange={(e) => setCurrent(e.target.value)}
              placeholder={lang === "kk" ? "Ағымдағы құпиясөз" : "Текущий пароль"}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
            />
            <input
              required
              type="password"
              autoComplete="new-password"
              value={next}
              onChange={(e) => setNext(e.target.value)}
              placeholder={lang === "kk" ? "Жаңа құпиясөз (кемінде 8 таңба)" : "Новый пароль (минимум 8 символов)"}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
            />
            <input
              required
              type="password"
              autoComplete="new-password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              placeholder={lang === "kk" ? "Жаңа құпиясөзді қайталаңыз" : "Повторите новый пароль"}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
            />
            <button disabled={busy} type="submit" className="w-full py-2 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 disabled:opacity-60">
              {lang === "kk" ? "Сақтау" : "Сохранить"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
};

export const LogoutIcon = LogOut;
