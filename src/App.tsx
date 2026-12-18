import React, { useCallback, useEffect, useState } from "react";
import {
  BarChart3,
  ClipboardList,
  Package,
  ArrowRightLeft,
  Upload,
  Stethoscope,
  Users,
  Menu,
  X,
  ShieldCheck,
  Building2,
  LogOut,
  KeyRound,
  BookOpen
} from "lucide-react";
import { apiFetch, clearStoredToken, getStoredToken, setStoredToken, setUnauthorizedHandler } from "./api";
import { ROLE_LABELS, T } from "./i18n";
import type { Clinic, Lang, User } from "./types";
import { DashboardPage } from "./pages/DashboardPage";
import { QuotasPage } from "./pages/QuotasPage";
import { StockPage } from "./pages/StockPage";
import { RedistributionsPage } from "./pages/RedistributionsPage";
import { ImportPage } from "./pages/ImportPage";
import { DoctorPage } from "./pages/DoctorPage";
import { UsersPage } from "./pages/UsersPage";
import { CatalogPage } from "./pages/CatalogPage";
import { AuthScreen, ChangePasswordModal } from "./pages/AuthScreens";

type TabId = "dashboard" | "quotas" | "stock" | "redistributions" | "import" | "doctor" | "users" | "catalog";

export interface OrgOption {
  id: number;
  oblast_id?: number;
  name_kk: string;
  name_ru: string;
}

function defaultTabFor(role: User["role"]): TabId {
  if (role === "doctor") return "doctor";
  if (role === "pharmacist") return "import";
  return "dashboard";
}

export const App: React.FC = () => {
  const [lang, setLang] = useState<Lang>(() => (localStorage.getItem("syncmed_lang") === "ru" ? "ru" : "kk"));
  const [user, setUser] = useState<User | null>(null);
  const [clinics, setClinics] = useState<Clinic[]>([]);
  const [oblasts, setOblasts] = useState<OrgOption[]>([]);
  const [cities, setCities] = useState<OrgOption[]>([]);
  const [needsSetup, setNeedsSetup] = useState<boolean | null>(null);
  const [activeTab, setActiveTab] = useState<TabId>("dashboard");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const changeLang = (l: Lang) => {
    setLang(l);
    localStorage.setItem("syncmed_lang", l);
  };

  const loadMe = useCallback(async () => {
    const me = await apiFetch<{ user: User; clinics: Clinic[]; oblasts: OrgOption[]; cities: OrgOption[] }>("/auth/me");
    setUser(me.user);
    setClinics(me.clinics);
    setOblasts(me.oblasts ?? []);
    setCities(me.cities ?? []);
    return me.user;
  }, []);

  const refreshSetupStatus = useCallback(async () => {
    const s = await apiFetch<{ needsSetup: boolean }>("/auth/setup-status");
    setNeedsSetup(s.needsSetup);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setUser(null);
      setNotice(lang === "kk" ? "Сессия аяқталды немесе аккаунт бұғатталды. Қайта кіріңіз." : "Сессия истекла или аккаунт заблокирован. Войдите снова.");
    });
    return () => setUnauthorizedHandler(null);
  }, [lang]);

  useEffect(() => {
    (async () => {
      try {
        await refreshSetupStatus();
        if (getStoredToken()) {
          try {
            const u = await loadMe();
            setActiveTab(defaultTabFor(u.role));
          } catch {
            clearStoredToken();
          }
        }
      } finally {
        setLoading(false);
      }
    })();
  }, [loadMe, refreshSetupStatus]);

  const onAuthenticated = async (token: string) => {
    setStoredToken(token);
    setNotice(null);
    const u = await loadMe();
    setActiveTab(defaultTabFor(u.role));
    await refreshSetupStatus();
  };

  const logout = async () => {
    try {
      await apiFetch("/auth/logout", { method: "POST" });
    } catch {
      // ignore network errors on logout
    }
    clearStoredToken();
    setUser(null);
    setMobileMenuOpen(false);
    setNotice(null);
    await refreshSetupStatus().catch(() => undefined);
  };

  const navItems: Array<{ id: TabId; label: { kk: string; ru: string }; icon: React.ReactNode; show: boolean }> = [
    { id: "dashboard", label: T.nav.dashboard, icon: <BarChart3 className="w-4 h-4" />, show: user?.role !== "doctor" },
    {
      id: "doctor",
      label: T.nav.doctor,
      icon: <Stethoscope className="w-4 h-4" />,
      show: user?.role === "doctor" || user?.role === "clinic_admin" || user?.role === "clinic_leadership"
    },
    { id: "quotas", label: T.nav.quotas, icon: <ClipboardList className="w-4 h-4" />, show: true },
    { id: "stock", label: T.nav.stock, icon: <Package className="w-4 h-4" />, show: true },
    { id: "redistributions", label: T.nav.redistributions, icon: <ArrowRightLeft className="w-4 h-4" />, show: user?.role !== "doctor" },
    { id: "import", label: T.nav.import, icon: <Upload className="w-4 h-4" />, show: user?.role !== "doctor" },
    { id: "catalog", label: { kk: "Анықтамалық / Каталог", ru: "Справочник / Каталог" }, icon: <BookOpen className="w-4 h-4" />, show: true },
    { id: "users", label: T.nav.users, icon: <Users className="w-4 h-4" />, show: user?.role !== "doctor" && user?.role !== "pharmacist" }
  ];

  if (loading || needsSetup === null) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-slate-600 text-sm">
        {lang === "kk" ? "SyncMed Pharm жүктелуде..." : "Загрузка SyncMed Pharm..."}
      </div>
    );
  }

  if (!user) {
    return <AuthScreen lang={lang} setLang={changeLang} mode={needsSetup ? "setup" : "login"} notice={notice} onAuthenticated={onAuthenticated} />;
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 bg-white border-b border-slate-200 px-3 sm:px-5 h-16 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="lg:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100"
            aria-label="Menu"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
          <div className="w-8 h-8 rounded-lg bg-emerald-600 text-white flex items-center justify-center font-bold shrink-0">SP</div>
          <div className="min-w-0">
            <div className="font-bold text-slate-900 text-sm sm:text-base truncate leading-tight">{T.appName[lang]}</div>
            <div className="text-[11px] text-slate-500 hidden sm:block truncate">{T.appSubtitle[lang]}</div>
          </div>
          <span className="hidden xl:inline-flex items-center gap-1 ml-2 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-semibold">
            <ShieldCheck className="w-3.5 h-3.5" />
            {T.common.zeroPiiBadge[lang]}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={() => setShowPasswordModal(true)}
            className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
            title={lang === "kk" ? "Құпиясөзді өзгерту" : "Сменить пароль"}
          >
            <KeyRound className="w-3.5 h-3.5" />
            <span className="hidden md:inline">{lang === "kk" ? "Құпиясөзді өзгерту" : "Сменить пароль"}</span>
          </button>
          <button
            onClick={logout}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-rose-50 hover:text-rose-700"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>{lang === "kk" ? "Шығу" : "Выйти"}</span>
          </button>

          {/* ҚАЗ / РУС Toggle */}
          <div className="flex rounded-lg border border-slate-200 overflow-hidden text-xs font-bold">
            <button onClick={() => changeLang("kk")} className={`px-2.5 py-1.5 ${lang === "kk" ? "bg-emerald-600 text-white" : "bg-white text-slate-600 hover:bg-slate-50"}`}>
              ҚАЗ
            </button>
            <button onClick={() => changeLang("ru")} className={`px-2.5 py-1.5 ${lang === "ru" ? "bg-emerald-600 text-white" : "bg-white text-slate-600 hover:bg-slate-50"}`}>
              РУС
            </button>
          </div>
        </div>
      </header>

      <div className="flex-1 flex relative">
        {mobileMenuOpen && <div onClick={() => setMobileMenuOpen(false)} className="fixed inset-0 bg-slate-900/40 z-20 lg:hidden" />}

        {/* Sidebar */}
        <aside
          className={`fixed lg:static inset-y-0 left-0 top-16 lg:top-0 z-20 w-64 bg-white border-r border-slate-200 flex flex-col transition-transform duration-200 ${
            mobileMenuOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
          }`}
        >
          <div className="p-4 border-b border-slate-100 bg-slate-50/70">
            <div className="text-xs font-bold text-emerald-700 uppercase tracking-wide">{ROLE_LABELS[user.role][lang]}</div>
            <div className="text-sm font-bold text-slate-900 mt-0.5 truncate">{user.full_name}</div>
            <div className="text-xs text-slate-500 mt-0.5 flex items-center gap-1 truncate">
              <Building2 className="w-3.5 h-3.5 shrink-0" />
              <span>{user.clinic_name_kk || user.city_name_kk || user.oblast_name_kk || "ҚР ДСМ / СК-Фармация"}</span>
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5 font-mono">@{user.username}</div>
          </div>

          <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
            {navItems
              .filter((item) => item.show)
              .map((item) => (
                <button
                  key={item.id}
                  onClick={() => {
                    setActiveTab(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium transition ${
                    activeTab === item.id ? "bg-emerald-600 text-white shadow-sm" : "text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  {item.icon}
                  <span>{item.label[lang]}</span>
                </button>
              ))}
          </nav>

          <div className="p-3 border-t border-slate-100 space-y-1">
            <button
              onClick={() => {
                setShowPasswordModal(true);
                setMobileMenuOpen(false);
              }}
              className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-sm text-slate-700 hover:bg-slate-100"
            >
              <KeyRound className="w-4 h-4" />
              {lang === "kk" ? "Құпиясөзді өзгерту" : "Сменить пароль"}
            </button>
            <button onClick={logout} className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-sm text-rose-700 hover:bg-rose-50">
              <LogOut className="w-4 h-4" />
              {lang === "kk" ? "Шығу" : "Выйти"}
            </button>
            <div className="px-3 pt-1 text-[11px] text-slate-500">
              <div className="font-semibold text-slate-700">{lang === "kk" ? "Пилот: Атырау қ. №4 емхана" : "Пилот: Поликлиника №4 г. Атырау"}</div>
              <div>SyncMed Pharm • SQLite + Zero-PII</div>
            </div>
          </div>
        </aside>

        {/* Main Content */}
        <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto overflow-x-hidden">
          {activeTab === "dashboard" && <DashboardPage lang={lang} user={user} onNavigate={(tab) => setActiveTab(tab as TabId)} />}
          {activeTab === "quotas" && <QuotasPage lang={lang} user={user} onNavigate={(tab) => setActiveTab(tab as TabId)} />}
          {activeTab === "stock" && <StockPage lang={lang} user={user} onNavigate={(tab) => setActiveTab(tab as TabId)} />}
          {activeTab === "redistributions" && <RedistributionsPage lang={lang} user={user} onNavigate={(tab) => setActiveTab(tab as TabId)} />}
          {activeTab === "import" && <ImportPage lang={lang} user={user} />}
          {activeTab === "doctor" && <DoctorPage lang={lang} user={user} onNavigate={(tab) => setActiveTab(tab as TabId)} />}
          {activeTab === "catalog" && <CatalogPage lang={lang} user={user} />}
          {activeTab === "users" && <UsersPage lang={lang} user={user} clinics={clinics} oblasts={oblasts} cities={cities} />}
        </main>
      </div>

      {showPasswordModal && <ChangePasswordModal lang={lang} onClose={() => setShowPasswordModal(false)} />}
    </div>
  );
};
