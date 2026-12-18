import type { Lang, UserRole, CancelReason } from "./types";

export const ROLE_LABELS: Record<UserRole, { kk: string; ru: string; shortKk: string; shortRu: string }> = {
  republic_admin: {
    kk: "Республикалық админ (ДСМ / СК-Фармация)",
    ru: "Республиканский админ (МЗ РК / СК-Фармация)",
    shortKk: "Республика",
    shortRu: "Республика"
  },
  oblast_admin: {
    kk: "Облыстық админ (ОблДСБ)",
    ru: "Областной админ (УЗО)",
    shortKk: "Облыс",
    shortRu: "Область"
  },
  city_admin: {
    kk: "Қалалық / аудандық админ",
    ru: "Городской / районный админ",
    shortKk: "Қала / Аудан",
    shortRu: "Город / Район"
  },
  clinic_leadership: {
    kk: "Емхана басшылығы (Бас дәрігер)",
    ru: "Руководство поликлиники (Главврач)",
    shortKk: "Бас дәрігер",
    shortRu: "Главврач"
  },
  clinic_admin: {
    kk: "Емхана админі (Дәріхана меңгерушісі)",
    ru: "Админ поликлиники (Зав. аптекой)",
    shortKk: "Емхана админі",
    shortRu: "Админ клиники"
  },
  pharmacist: {
    kk: "Дәріханашы / ДЛО маманы",
    ru: "Фармацевт / специалист ДЛО",
    shortKk: "Дәріханашы",
    shortRu: "Фармацевт"
  },
  doctor: {
    kk: "Дәрігер",
    ru: "Врач",
    shortKk: "Дәрігер",
    shortRu: "Врач"
  }
};

export const CANCEL_REASON_LABELS: Record<CancelReason, { kk: string; ru: string }> = {
  adverse_effect: { kk: "Жанама әсер", ru: "Побочный эффект" },
  inefficacy: { kk: "Тиімсіздік", ru: "Неэффективность" },
  regimen_change: { kk: "Схема ауысуы", ru: "Смена схемы" },
  removed_d_register: { kk: "Д-есептен шығу", ru: "Снятие с Д-учета" },
  transferred_clinic: { kk: "Басқа емханаға ауысу", ru: "Перевод в другую поликлинику" }
};

export const T = {
  appName: { kk: "Ақылды дәріхана", ru: "Ақылды дәріхана" },
  appSubtitle: { kk: "Орталықтандырылған ДЛО жүйесі", ru: "Централизованная система ДЛО" },
  demoRole: { kk: "Рөлді ауыстыру (Демо)", ru: "Сменить роль (Демо)" },
  nav: {
    dashboard: { kk: "Аналитика және үнем", ru: "Аналитика и экономия" },
    quotas: { kk: "Өтінімдер және «Бронь»", ru: "Заявки и «Бронь»" },
    stock: { kk: "Қалдықтар және мерзім", ru: "Остатки и сроки" },
    redistributions: { kk: "Қайта бөлу", ru: "Перераспределение" },
    import: { kk: "ИСЛО Excel импорт", ru: "Импорт Excel ИСЛО" },
    doctor: { kk: "Дәрігер кабинеті", ru: "Кабинет врача" },
    users: { kk: "Пайдаланушылар", ru: "Пользователи" }
  },
  common: {
    packs: { kk: "қаптама", ru: "уп." },
    loading: { kk: "Жүктелуде...", ru: "Загрузка..." },
    save: { kk: "Сақтау", ru: "Сохранить" },
    cancel: { kk: "Болдырмау", ru: "Отмена" },
    confirm: { kk: "Растау", ru: "Подтвердить" },
    approve: { kk: "Мақұлдау", ru: "Одобрить" },
    reject: { kk: "Қабылдамау", ru: "Отклонить" },
    totalStock: { kk: "Жалпы қалдық", ru: "Общий остаток" },
    reserved: { kk: "Бронь (Жоспарлы)", ru: "Бронь (Плановые)" },
    freeReserve: { kk: "Бос қор", ru: "Свободный резерв" },
    deficit: { kk: "Тапшылық", ru: "Дефицит" },
    zeroPiiBadge: { kk: "Дербес дерексіз (Zero-PII)", ru: "Без ПДн (Zero-PII)" }
  }
} as const;

export function formatKzt(value: number): string {
  return new Intl.NumberFormat("ru-RU").format(Math.round(value)) + " ₸";
}

export function t(pair: { kk: string; ru: string }, lang: Lang): string {
  return pair[lang];
}
