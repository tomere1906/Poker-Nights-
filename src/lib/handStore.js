// "🃏 יומן ידיים": a local table's hands are kept on this phone (localStorage,
// per table key); an online table's hands are kept online (below).
import { supabase } from './supabase.js';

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

// ---------------------------------------------------------------------------
// Online tables: hands are kept in hand_logs (see the migration
// 20261225100000_hand_logs.sql). Who sees a hand is the author's choice:
// 'private' (only me), 'table' (everyone at the table), 'person' (one person).
// ---------------------------------------------------------------------------

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function must({ data, error }) {
  if (error) throw error;
  return data;
}

// The hands I can see at this table, newest first.
export async function loadHandsOnline(tableId) {
  const rows = must(
    await supabase
      .from('hand_logs')
      .select('id, created_by, setup, events, visibility, shared_with, created_at')
      .eq('table_id', tableId)
      .order('created_at', { ascending: false })
  );
  return rows.map((r) => ({
    id: r.id,
    at: Date.parse(r.created_at),
    setup: r.setup,
    events: r.events,
    visibility: r.visibility,
    sharedWith: r.shared_with,
    authorId: r.created_by,
  }));
}

// A new hand is added, one loaded from the table is updated. Returns its id.
export async function saveHandOnline(tableId, hand) {
  if (UUID.test(hand.id)) {
    must(await supabase.from('hand_logs').update({ setup: hand.setup, events: hand.events }).eq('id', hand.id));
    return hand.id;
  }
  const row = must(
    await supabase.from('hand_logs').insert({ table_id: tableId, setup: hand.setup, events: hand.events }).select('id').single()
  );
  return row.id;
}

export async function shareHandOnline(id, visibility, sharedWith = null) {
  must(
    await supabase
      .from('hand_logs')
      .update({ visibility, shared_with: visibility === 'person' ? sharedWith : null })
      .eq('id', id)
  );
}

export async function deleteHandOnline(id) {
  must(await supabase.from('hand_logs').delete().eq('id', id));
}
