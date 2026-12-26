import { readFileSync } from "node:fs";
import vm from "node:vm";

// Each view test gets a tab-local storage area and an isolated copy of the
// real draft timers and IME event guard, with no changes to Node globals.
const signals = readFileSync(new URL("../../public/rd/signals.js", import.meta.url), "utf8")
  .replace(/^export (?=(?:const|function) )/gm, "");

export function sessionBrowser(window, { storage = new Map(), wide = false } = {}) {
  const sessionStorage = {
    get length() { return storage.size; },
    key: index => [...storage.keys()][index] ?? null,
    getItem: key => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, String(value)),
    removeItem: key => storage.delete(key),
  };
  const media = new window.EventTarget();
  media.matches = wide;
  const setWide = matches => {
    if (media.matches === matches) return;
    media.matches = matches;
    media.dispatchEvent(new window.Event("change"));
  };
  const globals = {
    window, document: window.document, sessionStorage,
    addEventListener: window.addEventListener.bind(window), removeEventListener: window.removeEventListener.bind(window),
    setTimeout, clearTimeout, matchMedia: () => media,
  };
  const drafts = vm.runInNewContext(
    signals + "\n({readDraft, saveDraft, scheduleDraft, clearDrafts, hasDrafts, guardComposition})",
    globals, { filename: "public/rd/signals.js" });
  return { globals: { ...globals, ...drafts }, media, setWide, storage };
}
