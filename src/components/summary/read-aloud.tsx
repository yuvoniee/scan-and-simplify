"use client";

import { useEffect, useRef, useState } from "react";
import { Square, Volume2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SECTION_TITLE } from "@/lib/summary/i18n";
import { SECTION_KEYS, type Language, type SummaryContent } from "@/lib/summary/types";

const LOCALE: Record<Language, string> = { en: "en-IN", hi: "hi-IN", kn: "kn-IN" };
const NO_VOICE: Record<Language, string> = {
  en: "This device has no English voice installed.",
  hi: "This device has no Hindi voice. Install one in the phone's text-to-speech settings (e.g. Google Speech Services → Hindi).",
  kn: "This device has no Kannada voice. Install one in the phone's text-to-speech settings (e.g. Google Speech Services → Kannada).",
};

/** Best voice for the language: exact locale first, then same language. */
function pickVoice(lang: Language): SpeechSynthesisVoice | null {
  const voices = speechSynthesis.getVoices();
  const want = LOCALE[lang].toLowerCase();
  return (
    voices.find((v) => v.lang.toLowerCase().replace("_", "-") === want) ??
    voices.find((v) => v.lang.toLowerCase().startsWith(lang)) ??
    null
  );
}

/**
 * Reads the summary aloud on this device (the phone's own text-to-speech: free, works offline
 * once a voice is installed, nothing is sent anywhere). For patients who find reading hard.
 */
export function ReadAloud({ content, language }: { content: SummaryContent; language: Language }) {
  const [supported, setSupported] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const stopped = useRef(false);

  useEffect(() => {
    setSupported(typeof window !== "undefined" && "speechSynthesis" in window);
    return () => {
      if ("speechSynthesis" in window) speechSynthesis.cancel();
    };
  }, []);

  useEffect(() => {
    if ("speechSynthesis" in window) speechSynthesis.cancel();
    setSpeaking(false);
    setNote(null);
  }, [language, content]);

  if (!supported) return null;

  function stop() {
    stopped.current = true;
    speechSynthesis.cancel();
    setSpeaking(false);
  }

  async function play() {
    setNote(null);
    // Voices load asynchronously on some browsers.
    if (!speechSynthesis.getVoices().length) {
      await new Promise<void>((r) => {
        const t = setTimeout(r, 1500);
        speechSynthesis.addEventListener("voiceschanged", () => { clearTimeout(t); r(); }, { once: true });
      });
    }
    const voice = pickVoice(language);
    if (!voice) {
      setNote(NO_VOICE[language]);
      return;
    }
    speechSynthesis.cancel();
    stopped.current = false;
    const titles = SECTION_TITLE[language];
    const parts = SECTION_KEYS.filter((k) => content[k]?.trim()).map((k) => `${titles[k]}. ${content[k]}`);
    parts.forEach((text, i) => {
      const u = new SpeechSynthesisUtterance(text);
      u.voice = voice;
      u.lang = voice.lang;
      u.rate = 0.9; // a little slower than default: clearer for patients
      if (i === parts.length - 1) u.onend = () => !stopped.current && setSpeaking(false);
      u.onerror = () => setSpeaking(false);
      speechSynthesis.speak(u);
    });
    setSpeaking(true);
  }

  return (
    <div className="space-y-2">
      {speaking ? (
        <Button variant="outline" size="sm" onClick={stop}><Square /> Stop reading</Button>
      ) : (
        <Button variant="outline" size="sm" onClick={play}><Volume2 /> Read aloud</Button>
      )}
      {note && <p role="status" className="text-xs text-amber-700">{note}</p>}
    </div>
  );
}
