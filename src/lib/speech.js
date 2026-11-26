// Spracheingabe über die Web Speech API des Browsers (Chrome, Edge, Safari; nicht Firefox).
// Die Erkennung selbst übernimmt der Browser – Chrome schickt die Aufnahme dafür an Google.
import { useCallback, useEffect, useRef, useState } from 'react';

const SpeechRecognitionImpl = typeof window !== 'undefined' ? window.SpeechRecognition || window.webkitSpeechRecognition : null;
// Android-Chrome wiederholt im Dauermodus bereits erkannte Sätze – dort Satz für Satz neu starten
const SPEECH_SINGLE_SHOT = typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent);

export const speechSupported = !!SpeechRecognitionImpl;

const SPEECH_ERRORS = {
  'not-allowed': 'Kein Zugriff aufs Mikrofon. Bitte im Browser (Schloss-Symbol neben der Adresse) erlauben.',
  'service-not-allowed': 'Die Spracheingabe ist in diesem Browser gesperrt. Probier Chrome, Edge oder Safari.',
  'audio-capture': 'Kein Mikrofon gefunden.',
  network: 'Die Spracherkennung ist gerade nicht erreichbar. Bitte Internetverbindung prüfen.',
  'language-not-supported': 'Deutsche Spracheingabe wird von diesem Browser nicht unterstützt.',
};

/**
 * Diktat für mehrere Felder (immer nur eines gleichzeitig).
 * onText(key, text) bekommt jeden fertig erkannten Abschnitt, onError(meldung) Fehler.
 */
export function useDictation({ onText, onError }) {
  const [active, setActive] = useState(null);
  const [interim, setInterim] = useState('');
  const activeRef = useRef(null);
  const recRef = useRef(null);
  const handlers = useRef({ onText, onError });
  handlers.current = { onText, onError };

  const listen = useCallback((key) => {
    const rec = new SpeechRecognitionImpl();
    rec.lang = 'de-DE';
    rec.continuous = !SPEECH_SINGLE_SHOT;
    rec.interimResults = true;
    rec.onresult = (e) => {
      let pending = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const text = e.results[i][0].transcript;
        if (e.results[i].isFinal) {
          if (text.trim()) handlers.current.onText(key, text.trim());
        } else pending += text;
      }
      if (activeRef.current === key) setInterim(pending.trim());
    };
    rec.onerror = (e) => {
      const msg = SPEECH_ERRORS[e.error];
      if (!msg) return; // z. B. 'no-speech' oder 'aborted': einfach weiter zuhören
      handlers.current.onError(msg);
      activeRef.current = null;
      setActive(null);
      setInterim('');
    };
    rec.onend = () => {
      if (recRef.current !== rec) return;
      // Der Browser beendet die Aufnahme nach Pausen von selbst – solange niemand „Stopp“ gedrückt hat, weiter zuhören
      if (activeRef.current === key) {
        try { listen(key); return; } catch { /* fällt unten auf Stopp zurück */ }
      }
      recRef.current = null;
      activeRef.current = null;
      setActive(null);
      setInterim('');
    };
    recRef.current = rec;
    rec.start();
  }, []);

  const stop = useCallback(() => {
    activeRef.current = null;
    setActive(null);
    setInterim('');
    // stop() statt abort(): zuletzt Gesprochenes wird noch fertig erkannt und geliefert
    try { recRef.current?.stop(); } catch { /* schon beendet */ }
  }, []);

  const start = useCallback((key) => {
    if (!SpeechRecognitionImpl) {
      handlers.current.onError('Dein Browser unterstützt keine Spracheingabe. Probier Chrome, Edge oder Safari.');
      return false;
    }
    if (recRef.current) {
      const old = recRef.current;
      recRef.current = null;
      try { old.abort(); } catch { /* egal */ }
    }
    activeRef.current = key;
    setActive(key);
    setInterim('');
    try {
      listen(key);
      return true;
    } catch {
      activeRef.current = null;
      setActive(null);
      handlers.current.onError('Die Spracheingabe konnte nicht gestartet werden.');
      return false;
    }
  }, [listen]);

  // Seite verlassen: Mikrofon sofort freigeben
  useEffect(() => () => {
    activeRef.current = null;
    const rec = recRef.current;
    recRef.current = null;
    try { rec?.abort(); } catch { /* egal */ }
  }, []);

  return { supported: speechSupported, active, interim, start, stop };
}

// ---------- Gesprochenes in Zutaten- bzw. Schrittzeilen umwandeln ----------

const SPEECH_NUMBERS = {
  ein: 1, eine: 1, einen: 1, einem: 1, einer: 1, eins: 1, zwei: 2, drei: 3, vier: 4, fünf: 5, sechs: 6, sieben: 7,
  acht: 8, neun: 9, zehn: 10, elf: 11, zwölf: 12, fünfzehn: 15, zwanzig: 20, dreißig: 30, vierzig: 40, fünfzig: 50,
  hundert: 100, einhundert: 100, zweihundert: 200, dreihundert: 300, vierhundert: 400, fünfhundert: 500, tausend: 1000,
};
const SPEECH_UNITS = [
  [/^(gramm|gr\.?)$/, 'g'],
  [/^(kilogramm|kilo)$/, 'kg'],
  [/^milliliter$/, 'ml'],
  [/^liter$/, 'l'],
  [/^(esslöffel|el)$/, 'EL'],
  [/^(teelöffel|tl)$/, 'TL'],
  [/^prisen?$/, 'Prise'],
  [/^stücke?$/, 'Stück'],
  [/^bunde?$/, 'Bund'],
  [/^dosen?$/, 'Dose'],
  [/^(packung|packungen|päckchen|pack|pck\.?)$/, 'Pck.'],
  [/^tassen?$/, 'Tasse'],
  [/^zehen?$/, 'Zehe'],
  [/^scheiben?$/, 'Scheibe'],
];
const W = '[A-Za-zÄÖÜäöüß]'; // Buchstabe inkl. Umlaute (\b kennt keine Umlaute)
const NUM_WORDS = Object.keys(SPEECH_NUMBERS).sort((a, b) => b.length - a.length).join('|');
const UNIT_WORDS = 'gramm|gr|kilogramm|kilo|milliliter|liter|esslöffel|teelöffel|el|tl|prisen?|stücke?|bunde?|dosen?|packungen|packung|päckchen|pack|tassen?|zehen?|scheiben?';
const AMOUNT = '\\d+(?:[.,/]\\d+)?';

const speechUnit = (word) => SPEECH_UNITS.find(([re]) => re.test(word.toLowerCase()))?.[1] ?? null;
const speechWord = (re) => new RegExp(`(^|[^A-Za-zÄÖÜäöüß])(?:${re})(?!${W})`, 'gi');

function speechAmounts(text) {
  const to = (value) => (_, pre) => `${pre}${value}`;
  return text
    // „eineinhalb“, „anderthalb“, „zweieinhalb“, „eine halbe“, „ein Viertel“ …
    .replace(speechWord('eineinhalb|anderthalb'), to('1,5'))
    .replace(new RegExp(`(^|[^A-Za-zÄÖÜäöüß])(${NUM_WORDS})einhalb(?!${W})`, 'gi'), (_, pre, n) => `${pre}${SPEECH_NUMBERS[n.toLowerCase()]},5`)
    .replace(new RegExp(`(^|[^A-Za-zÄÖÜäöüß])(?:1|ein|eine|einen|einer|einem)\\s+halbe[nrs]?(?!${W})`, 'gi'), to('1/2'))
    .replace(new RegExp(`(^\\s*)halbe[nrs]?(?!${W})`, 'i'), to('1/2'))
    .replace(new RegExp(`(^|[^A-Za-zÄÖÜäöüß])(?:1|ein|eine|einen)\\s+viertel(?!${W})`, 'gi'), to('1/4'))
    .replace(speechWord('dreiviertel'), to('3/4'))
    // Zahlwort direkt vor einer Einheit: „zwei Esslöffel“ → „2 Esslöffel“
    .replace(new RegExp(`(^|[^A-Za-zÄÖÜäöüß])(${NUM_WORDS})(?=\\s+(?:${UNIT_WORDS})(?!${W}))`, 'gi'), (_, pre, n) => `${pre}${SPEECH_NUMBERS[n.toLowerCase()]}`);
}

/** Ein erkannter Abschnitt → Zutatenzeilen wie „200 g Spaghetti“. */
export function speechToIngredientLines(chunk) {
  const text = speechAmounts(chunk)
    // Gesprochene oder erkannte Trennungen
    .replace(speechWord('komma|nächste zutat|neue zeile|und dann|dann|und|sowie|außerdem'), (_, pre) => `${pre}\n`)
    // Satzzeichen trennen – aber nicht „1,5“ oder Abkürzungen wie „Pck.“
    .replace(/;|,(?!\d)/g, '\n')
    .replace(/(\S*)\.(?=\s|$)/g, (all, word) => (/^(pck|gr|ca|bzw|evtl|el|tl)$/i.test(word) ? all : `${word}\n`))
    // „… Spaghetti 2 EL Olivenöl“: vor einer neuen Mengenangabe trennen
    .replace(new RegExp(`(${W})\\s+(?=${AMOUNT}\\s*${W})`, 'g'), '$1\n');
  return text
    .split('\n')
    .map((line) => {
      let l = line.trim();
      if (!l) return '';
      // Zahlwort am Zeilenanfang: „zwei Eier“ → „2 Eier“
      l = l.replace(new RegExp(`^(${NUM_WORDS})(?=\\s)(?!\\s+(?:paar|bisschen|wenig|handvoll|schuss|spritzer)(?!${W}))`, 'i'),(n) => String(SPEECH_NUMBERS[n.toLowerCase()]));
      // Einheit direkt nach der Menge vereinheitlichen: „200 Gramm“ → „200 g“
      l = l.replace(new RegExp(`^(${AMOUNT})\\s*(${W}+\\.?)`), (all, amount, word) => {
        const unit = speechUnit(word);
        return unit ? `${amount} ${unit}` : all;
      });
      return l.charAt(0).toUpperCase() + l.slice(1);
    })
    .filter(Boolean);
}

/**
 * Ein erkannter Abschnitt → Teile für die Zubereitung. Ein neuer Schritt beginnt nur bei „nächster Schritt“,
 * „neuer Schritt“, „Schritt 3“ oder „neue Zeile“ – Sprechpausen mitten im Schritt trennen nicht.
 * Ein leerer erster Teil heißt: mit einem neuen Schritt beginnen.
 */
export function speechToStepParts(chunk) {
  return chunk
    .replace(new RegExp(`(^|[^A-Za-zÄÖÜäöüß])(?:(?:nächster|neuer|erster|zweiter|dritter|vierter|fünfter|sechster|siebter|achter|neunter|zehnter|letzter) schritt|nächster punkt|neue zeile|absatz|schritt\\s+(?:\\d+|${NUM_WORDS}))(?!${W})[.:,]?`, 'gi'), (_, pre) => `${pre}\n`)
    .split('\n')
    .map((part) => part.trim());
}

/** Text des Eingabefelds um einen erkannten Abschnitt ergänzen. */
export function appendSpoken(kind, current, chunk) {
  let out = current || '';
  if (kind === 'ingredients') {
    // Pause mitten in „anderthalb … Liter Milch“: Zeile mit nur einer Menge (ggf. Einheit) weiterführen
    const lastBreak = out.lastIndexOf('\n');
    const last = out.slice(lastBreak + 1);
    const unitsOnly = SPEECH_UNITS.map(([, u]) => u.replace('.', '\\.')).join('|');
    if (new RegExp(`^${AMOUNT}(?:\\s+(?:${unitsOnly}))?$`).test(last.trim())) {
      out = out.slice(0, lastBreak + 1);
      chunk = `${last.trim()} ${chunk}`;
    }
    const lines = speechToIngredientLines(chunk);
    if (!lines.length) return out;
    if (out && !out.endsWith('\n')) out += '\n';
    return out + lines.join('\n');
  }
  speechToStepParts(chunk).forEach((part, i) => {
    if (i > 0 && out && !out.endsWith('\n')) out += '\n';
    if (!part) return;
    if (!out || out.endsWith('\n')) out += part.charAt(0).toUpperCase() + part.slice(1);
    else out += ' ' + part;
  });
  return out;
}
