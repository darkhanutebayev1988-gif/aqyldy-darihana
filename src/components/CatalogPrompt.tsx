import React from "react";
import { BookOpen } from "lucide-react";
import type { Lang } from "../types";

export const CatalogPrompt: React.FC<{ lang: Lang; onOpenCatalog?: () => void }> = ({ lang, onOpenCatalog }) => (
  <div className="flex flex-col sm:flex-row sm:items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
    <BookOpen className="w-5 h-5 shrink-0 text-amber-600" />
    <span className="flex-1">
      {lang === "kk"
        ? "Әзірге бірде-бір дәрі таңдалмаған. «Анықтамалық» бөлімінде жұмыс істейтін дәрілерге птичка қойыңыз — солар осы жерде көрінеді."
        : "Пока не выбран ни один препарат. Отметьте нужные препараты в разделе «Справочник» — они появятся здесь."}
    </span>
    {onOpenCatalog && (
      <button
        type="button"
        onClick={onOpenCatalog}
        className="px-3 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700"
      >
        {lang === "kk" ? "Анықтамалықты ашу" : "Открыть справочник"}
      </button>
    )}
  </div>
);
