// "🃏 יומן ידיים" (prototype): recorded hands are kept on this phone only, per
// table (localStorage). Sharing and saving online come later.
const KEY = 'poker-nights-hands';
const BLINDS_KEY = 'poker-nights-blinds';

function readAll() {
  try {
    const all = JSON.parse(localStorage.getItem(KEY));
    return all && typeof all === 'object' ? all : {};
  } catch {
    return {};
  }
}

function writeAll(all) {
  try {
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    // Storage full or blocked: the hand isn't kept.
  }
}

// The table's hands, newest first: [{ id, at, setup, events }].
export function loadHands(tableKey) {
  const list = readAll()[tableKey];
  return Array.isArray(list) ? [...list].sort((a, b) => b.at - a.at) : [];
}

export function saveHand(tableKey, hand) {
  const all = readAll();
  const list = (all[tableKey] ?? []).filter((h) => h.id !== hand.id);
  all[tableKey] = [...list, hand];
  writeAll(all);
}

export function deleteHand(tableKey, id) {
  const all = readAll();
  all[tableKey] = (all[tableKey] ?? []).filter((h) => h.id !== id);
  writeAll(all);
}

// Which player I was last time (by name: local tables have no accounts).
const ME_KEY = 'poker-nights-hand-me';
export function lastMeName() {
  try {
    return localStorage.getItem(ME_KEY);
  } catch {
    return null;
  }
}
export function rememberMeName(name) {
  try {
    if (name) localStorage.setItem(ME_KEY, name);
  } catch {
    // ignore
  }
}

// The blinds used last time (the next hand starts with them).
export function lastBlinds() {
  try {
    const b = JSON.parse(localStorage.getItem(BLINDS_KEY));
    if (b && b.sb > 0 && b.bb > 0) return b;
  } catch {
    // ignore
  }
  return { sb: 5, bb: 10 };
}

export function rememberBlinds(blinds) {
  try {
    localStorage.setItem(BLINDS_KEY, JSON.stringify(blinds));
  } catch {
    // ignore
  }
}
