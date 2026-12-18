import React from "react";
import { Inbox } from "lucide-react";
import type { Lang } from "../types";

export const EMPTY_DATA = {
  kk: "Деректер жоқ — алғашқы ИСЛО Excel файлын жүктеңіз",
  ru: "Нет данных — загрузите первый файл ИСЛО Excel"
};

export const EmptyRow: React.FC<{ lang: Lang; colSpan: number; text?: { kk: string; ru: string } }> = ({ lang, colSpan, text }) => (
  <tr>
    <td colSpan={colSpan} className="px-4 py-8 text-center text-sm text-slate-500">
      <Inbox className="w-6 h-6 mx-auto mb-2 text-slate-300" />
      {(text ?? EMPTY_DATA)[lang]}
    </td>
  </tr>
);

export const EmptyBlock: React.FC<{ lang: Lang; text?: { kk: string; ru: string } }> = ({ lang, text }) => (
  <div className="py-8 text-center text-sm text-slate-500">
    <Inbox className="w-6 h-6 mx-auto mb-2 text-slate-300" />
    {(text ?? EMPTY_DATA)[lang]}
  </div>
);
