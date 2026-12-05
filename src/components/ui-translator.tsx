"use client";

import { useEffect } from "react";
import { GREETINGS, UI_DICT, UI_LANG_KEY, type UiLang } from "@/lib/i18n/ui-dictionary";

export const UI_LANG_EVENT = "sas-ui-lang-change";

/**
 * Shows the app's fixed labels in Hindi or Kannada. Only text that exactly matches a known
 * English label is swapped, so patient names, values and summaries are never changed.
 * Summaries (any element with its own lang attribute) and anything marked
 * data-no-translate are skipped. The original English is remembered for switching back.
 */
export function UiTranslator() {
  useEffect(() => {
    const original = new WeakMap<Node, string>();
    const originalAttr = new WeakMap<Element, Record<string, string>>();
    const ATTRS = ["placeholder", "aria-label", "title"];
    let lang: UiLang = "en";

    const lookup = (s: string) => {
      if (lang === "en") return null;
      const key = s.trim();
      return UI_DICT[lang].get(key) ?? GREETINGS[lang][key] ?? null;
    };
    const skip = (el: Element | null) => !!el?.closest("[data-no-translate], script, style, textarea, [lang]:not(html)");

    function textNode(n: Text) {
      if (skip(n.parentElement)) return;
      const src = original.get(n) ?? n.nodeValue ?? "";
      const t = lookup(src);
      if (t) {
        if (!original.has(n)) original.set(n, n.nodeValue ?? "");
        const next = src.replace(src.trim(), t);
        if (n.nodeValue !== next) n.nodeValue = next;
      } else if (original.has(n) && lang === "en") {
        if (n.nodeValue !== src) n.nodeValue = src;
      }
    }
    function element(el: Element) {
      if (skip(el)) return;
      for (const a of ATTRS) {
        const saved = originalAttr.get(el)?.[a];
        const src = saved ?? el.getAttribute(a);
        if (!src) continue;
        const t = lookup(src);
        if (t) {
          originalAttr.set(el, { ...(originalAttr.get(el) ?? {}), [a]: src });
          if (el.getAttribute(a) !== t) el.setAttribute(a, t);
        } else if (saved && lang === "en") el.setAttribute(a, saved);
      }
    }
    function walk(root: Node) {
      if (root.nodeType === Node.TEXT_NODE) return textNode(root as Text);
      if (root.nodeType !== Node.ELEMENT_NODE) return;
      element(root as Element);
      const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
      for (let n = w.nextNode(); n; n = w.nextNode()) {
        if (n.nodeType === Node.TEXT_NODE) textNode(n as Text);
        else element(n as Element);
      }
    }

    const observer = new MutationObserver((muts) => {
      observer.disconnect();
      for (const m of muts) {
        if (m.type === "characterData") {
          original.delete(m.target); // React changed the text: treat the new value as the source
          textNode(m.target as Text);
        } else m.addedNodes.forEach(walk);
      }
      start();
    });
    const start = () => observer.observe(document.body, { childList: true, subtree: true, characterData: true });

    const apply = () => {
      const saved = localStorage.getItem(UI_LANG_KEY);
      lang = saved === "hi" || saved === "kn" ? saved : "en";
      document.documentElement.dataset.uiLang = lang;
      observer.disconnect();
      walk(document.body);
      start();
    };
    // Wait until React has finished hydrating the server HTML: changing it earlier causes a mismatch.
    let timer: ReturnType<typeof setTimeout> | undefined;
    const startAfterLoad = () => { timer = setTimeout(apply, 250); };
    if (document.readyState === "complete") startAfterLoad();
    else window.addEventListener("load", startAfterLoad, { once: true });
    window.addEventListener(UI_LANG_EVENT, apply);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("load", startAfterLoad);
      observer.disconnect();
      window.removeEventListener(UI_LANG_EVENT, apply);
    };
  }, []);
  return null;
}
