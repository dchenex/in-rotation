// Remembers things in this browser: your settings, and per username, what was already found.
// Used by app.js and the release check. If the browser won't save, it remembers until you close the page.

const PREFIX = 'in-rotation:';
const CACHE = `${PREFIX}cache:`;
const DEFAULTS = { username: '', sort: 'popular' };

export function createStore(storage) {
  const unsaved = new Map(); // what couldn't be saved, kept until the page closes
  let blocked = false;

  function read(key, fallback) {
    try {
      const text = unsaved.has(key) ? unsaved.get(key) : storage.getItem(key);
      if (text === null) return fallback;
      try { return JSON.parse(text) ?? fallback; } catch { return fallback; } // damaged
    } catch {
      blocked = true;
      return fallback;
    }
  }

  function dropCaches() {
    const keys = Array.from({ length: storage.length }, (_, i) => storage.key(i));
    keys.filter(key => key?.startsWith(CACHE)).forEach(key => storage.removeItem(key));
  }

  function write(key, value) {
    const text = JSON.stringify(value);
    try {
      try { storage.setItem(key, text); } catch { dropCaches(); storage.setItem(key, text); }
      unsaved.delete(key);
    } catch {
      unsaved.set(key, text);
    }
  }

  const saved = read(`${PREFIX}settings`, {});
  let settings = { ...DEFAULTS, ...saved };

  return {
    get settings() { return settings; },
    saveSettings(patch) {
      settings = { ...settings, ...patch };
      write(`${PREFIX}settings`, settings);
    },
    person(username) {
      const base = `${PREFIX}person:${encodeURIComponent(username.trim().toLowerCase())}:`;
      return {
        get: (name, fallback) => read(base + name, fallback),
        set: (name, value) => write(base + name, value),
      };
    },
    /** One thing kept for everyone who uses this browser, such as the Spotify sign-in. */
    keep(name) {
      return { get: () => read(PREFIX + name, null), set: value => write(PREFIX + name, value) };
    },
    cache(name, maxAgeMs) {
      return {
        get(key) {
          const entry = read(`${CACHE}${name}:${key}`, null);
          return entry && Date.now() - entry.at <= maxAgeMs ? entry.value : null;
        },
        set(key, value) { write(`${CACHE}${name}:${key}`, { at: Date.now(), value }); },
      };
    },
    /** False when something you'd miss next time isn't saved. Losing a cache only costs a repeat request. */
    working: () => !blocked && ![...unsaved.keys()].some(key => !key.startsWith(CACHE)),
  };
}
