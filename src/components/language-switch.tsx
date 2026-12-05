"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { UI_LANG_KEY, type UiLang } from "@/lib/i18n/ui-dictionary";
import { UI_LANG_EVENT } from "./ui-translator";

const OPTIONS: { value: UiLang; label: string }[] = [
  { value: "en", label: "English" },
  { value: "hi", label: "हिन्दी" },
  { value: "kn", label: "ಕನ್ನಡ" },
];

/** Language of the app's menus and buttons (saved on this device). Summaries keep their own language. */
export function LanguageSwitch({ compact = false }: { compact?: boolean }) {
  const [lang, setLang] = useState<UiLang>("en");
  useEffect(() => {
    const s = localStorage.getItem(UI_LANG_KEY);
    if (s === "hi" || s === "kn" || s === "en") setLang(s);
  }, []);
  function pick(l: UiLang) {
    setLang(l);
    localStorage.setItem(UI_LANG_KEY, l);
    window.dispatchEvent(new Event(UI_LANG_EVENT));
  }
  return (
    <div role="radiogroup" aria-label="App language" data-no-translate className={cn("grid grid-cols-3 gap-2", compact && "max-w-xs")}>
      {OPTIONS.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={lang === o.value}
          onClick={() => pick(o.value)}
          className={cn(
            "inline-flex items-center justify-center rounded-xl border text-sm font-medium",
            compact ? "h-9" : "h-11",
            lang === o.value ? "border-teal-900 bg-teal-900 text-ivory" : "border-line bg-surface text-teal-900 hover:bg-sage-50"
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
