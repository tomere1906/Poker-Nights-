// Online tables: load a table from Supabase, shape it like the local game
// state (so the same UI renders it), and write changes back. RLS decides what
// each user may actually do; the UI only hides what would be refused anyway.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from './supabase.js';
import { DEFAULT_CHIP_VALUE, MAX_PLAYERS, cleanChipValue, cleanSettings, exitChips, exitFor, firstFreeSeat, seatedPlayers, totalIn } from './game.js';
import { firstFreeColor, suggestedColor } from './colors.js';
import { appUrl } from './auth.js';
import { friendlyError } from './errors.js';
import { cleanAdjust, cleanWaivers } from './settlement.js';
import { MONEY_ACTIONS } from './moneyLog.js';

const TABLE_COLUMNS =
  'id, name, manager_id, status, initial_buy_in, rebuy_amounts, rounding, chip_value, buy_in_mode, end_mode, invite_code, created_at, ended_at, settled_at, settled_manually, adjust_method, adjust_player, waivers';

// Same limit as the database check (poker_tables_name_length).
export const MAX_TABLE_NAME = 30;

// Optional: blank means no name.
export function cleanTableName(name) {
  const trimmed = (name ?? '').trim().slice(0, MAX_TABLE_NAME);
  return trimmed || null;
}

function must({ data, error }) {
  if (error) throw error;
  return data;
}

export async function createOnlineTable(settings, buyInMode, name) {
  const row = must(
    await supabase
      .from('poker_tables')
      .insert({
        name: cleanTableName(name),
        initial_buy_in: settings.initialBuyIn,
        rebuy_amounts: settings.rebuyAmounts,
        rounding: settings.rounding,
        chip_value: settings.chipValue,
        // Chips that aren't worth 1 ₪ are counted at the end: start in chips mode.
        end_mode: settings.chipValue === DEFAULT_CHIP_VALUE ? 'net' : 'chips',
        buy_in_mode: buyInMode,
      })
      .select('id')
      .single()
  );
  return row.id;
}

// The link friends open to join: the table id + its secret invite code.
export function inviteLink(view) {
  const url = new URL(appUrl());
  url.searchParams.set('join', view.id);
  url.searchParams.set('key', view.inviteCode); // not 'code': Supabase sign-in uses it
  return url.href;
}

// Join a table with its invite code (RLS checks the code and that it hasn't ended).
// Joining twice is fine: the second time is a no-op.
export async function joinTable(tableId, code) {
  const { error } = await supabase.from('table_members').insert({ table_id: tableId, invite_code: code });
  if (error && error.code !== '23505') throw error;
}

// Tables I manage or joined (RLS returns only those) that are still being
// played, or ended but still open for settling ("פתוח להתחשבנות").
export async function listOpenTables() {
  return must(
    await supabase
      .from('poker_tables')
      .select(`${TABLE_COLUMNS}, table_players(count), settlement_transfers(paid_at)`)
      .or('status.neq.ended,settled_at.is.null')
      .order('created_at', { ascending: false })
  );
}

// How long a closed game stays in the manager's "משחקים שניהלתי" list (for
// fixes via "פתח מחדש לתיקונים"). After that it only leaves the list: the
// game itself and everyone's stats stay.
export const RECENT_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

// Closed games of the last RECENT_DAYS days (RLS returns only my tables), with
// the members so the list can keep only the ones I manage or co-manage.
// Also returns the ids I removed from that list ("הסר מהרשימה").
export async function listRecentGames(now = Date.now()) {
  const [tables, hidden] = await Promise.all([
    supabase
      .from('poker_tables')
      .select(`${TABLE_COLUMNS}, table_members(user_id, is_co_manager), settlement_transfers(paid_at)`)
      .eq('status', 'ended')
      .gte('ended_at', new Date(now - RECENT_DAYS * DAY_MS).toISOString())
      .order('ended_at', { ascending: false }),
    supabase.from('managed_list_hidden').select('table_id'),
  ]);
  return { tables: must(tables), hidden: optional(hidden).map((h) => h.table_id) };
}

// "הסר מהרשימה": only my own list; the game and everyone's stats stay.
export async function hideFromManagedList(tableId) {
  const { error } = await supabase.from('managed_list_hidden').insert({ table_id: tableId });
  if (error && error.code !== '23505') throw error; // already hidden is fine
}

// "מחק משחק לגמרי": the original manager only (RLS); everything of the game
// goes, including everyone's stats.
export async function deleteGame(tableId) {
  const rows = must(await supabase.from('poker_tables').delete().eq('id', tableId).select('id'));
  if (!rows.length) throw new Error('רק המנהל שפתח את השולחן יכול למחוק אותו');
}

// Pure: the closed games (settled or still open for settling) I managed or
// co-managed in the last RECENT_DAYS days, newest first, minus the ones I
// removed from the list.
export function recentManagedGames(tables, userId, now = Date.now(), hidden = []) {
  const since = now - RECENT_DAYS * DAY_MS;
  const manages = (t) =>
    t.manager_id === userId || (t.table_members ?? []).some((m) => m.user_id === userId && m.is_co_manager);
  return (tables ?? [])
    .filter((t) => t.status === 'ended' && t.ended_at && Date.parse(t.ended_at) >= since && manages(t))
    .filter((t) => !hidden.includes(t.id))
    .sort((a, b) => Date.parse(b.ended_at) - Date.parse(a.ended_at));
}

// Reads that may not exist yet while a migration hasn't been applied: an empty list then.
function optional({ data, error }) {
  if (error && ['42P01', 'PGRST200', 'PGRST205'].includes(error.code)) return [];
  return must({ data, error });
}

async function loadTable(tableId) {
  const [table, players, buyIns, members, log, cash, transfers, phones, money] = await Promise.all([
    // poker_tables reaches profiles several ways (manager, members, players): name the FK.
    supabase
      .from('poker_tables')
      .select(`${TABLE_COLUMNS}, manager:profiles!poker_tables_manager_id_fkey(display_name, color)`)
      .eq('id', tableId)
      .single(),
    supabase
      .from('table_players')
      .select('id, user_id, nickname, color, seat, out_kind, out_chips, absent, final_value, final_net, profile:profiles(display_name, color)')
      .eq('table_id', tableId),
    supabase.from('buy_ins').select('id, player_id, amount, created_at').eq('table_id', tableId).order('created_at'),
    supabase
      .from('table_members')
      .select('user_id, is_co_manager, joined_at, profile:profiles(display_name, color)')
      .eq('table_id', tableId)
      .order('joined_at'),
    supabase
      .from('table_log')
      .select('id, action, details, created_at, actor_id, actor:profiles(display_name)')
      .eq('table_id', tableId)
      .order('created_at', { ascending: false })
      .limit(300),
    supabase.from('cash_payments').select('id, payer_id, amount, created_at').eq('table_id', tableId).order('created_at'),
    // Who pays whom, stored when the table was closed (empty while it's open).
    supabase
      .from('settlement_transfers')
      .select('id, position, from_player, to_player, amount, cash, paid_at, paid_by')
      .eq('table_id', tableId)
      .order('position'),
    // RLS returns only my own number and the numbers of people I have to transfer money to.
    supabase.from('profile_phones').select('user_id, phone, bit_link'),
    // "כניסות ויציאות": every buy-in and exit of the night, never cut off by the
    // 300 newest rows above (results typed at the end log many rows).
    supabase
      .from('table_log')
      .select('id, action, details, created_at, actor_id, actor:profiles(display_name)')
      .eq('table_id', tableId)
      .in('action', MONEY_ACTIONS)
      .order('created_at', { ascending: false })
      .limit(3000),
  ]);
  return {
    table: must(table),
    players: must(players),
    buyIns: must(buyIns),
    members: must(members),
    log: must(log),
    money: must(money),
    cash: must(cash),
    transfers: optional(transfers),
    phones: optional(phones),
  };
}

// Same shape as a local player, plus what the online UI needs.
function toPlayer(row, buyIns) {
  return {
    id: row.id,
    userId: row.user_id,
    seat: row.seat,
    name: row.nickname ?? row.profile?.display_name ?? 'שחקן',
    color: row.color ?? row.profile?.color ?? suggestedColor(row.user_id ?? row.id),
    nickname: row.nickname,
    colorOverride: row.color,
    buyIns: buyIns.map((b) => b.amount),
    buyInTimes: buyIns.map((b) => Date.parse(b.created_at)),
    buyInIds: buyIns.map((b) => b.id),
    out: row.out_kind ? { kind: row.out_kind, chips: row.out_chips } : null,
    // "לא כאן" set by hand on the settlement screen (null = automatic: whoever left).
    absent: row.absent ?? null,
    // What the player leaves with (₪). One source per player: the exit for a
    // player who left mid-game, the end-game value for everyone else.
    finalChips: row.out_kind ? row.out_chips : row.final_value,
    finalNet: row.final_net,
  };
}

// Results in the end-game screen's terms: profit/loss ('net') or chips ('chips').
// The database always stores chips, so switching modes never rewrites anything.
export function finalsFor(players, endMode, chipsOf = (p) => p.finalChips) {
  const finals = {};
  for (const p of players) {
    const chips = chipsOf(p);
    if (chips !== null && chips !== undefined) finals[p.id] = endMode === 'chips' ? chips : chips - totalIn(p);
  }
  return finals;
}

export function toChips(player, value, endMode) {
  if (value === null) return null;
  return endMode === 'chips' ? value : value + totalIn(player);
}

export function toView(raw, userId) {
  const { table } = raw;
  const byPlayer = new Map();
  for (const b of raw.buyIns) byPlayer.set(b.player_id, [...(byPlayer.get(b.player_id) ?? []), b]);
  const players = raw.players.map((p) => toPlayer(p, byPlayer.get(p.id) ?? []));

  const isManager = table.manager_id === userId;
  const me = raw.members.find((m) => m.user_id === userId);
  const canManage = isManager || Boolean(me?.is_co_manager);

  const person = (id, profile, extra) => ({
    userId: id,
    name: profile?.display_name ?? 'שחקן',
    color: profile?.color ?? suggestedColor(id),
    isMe: id === userId,
    ...extra,
  });
  const people = [
    person(table.manager_id, table.manager, { isManager: true, isCoManager: false }),
    // (The manager may also have a member row, e.g. after opening their own invite link.)
    ...raw.members
      .filter((m) => m.user_id !== table.manager_id)
      .map((m) => person(m.user_id, m.profile, { isManager: false, isCoManager: m.is_co_manager })),
  ];
  const seated = new Set(players.map((p) => p.userId).filter(Boolean));
  const ended = table.status === 'ended';

  const endMode = table.end_mode ?? 'net';

  return {
    id: table.id,
    name: table.name ?? null,
    managerName: table.manager?.display_name ?? 'מנהל השולחן',
    status: table.status,
    ended,
    endedAt: table.ended_at ? Date.parse(table.ended_at) : null,
    // The game ended but transfers are still being paid ("פתוח להתחשבנות").
    settling: ended && !table.settled_at,
    settledManually: Boolean(table.settled_manually),
    started: table.status !== 'seating',
    endMode,
    finals: finalsFor(players, endMode),
    settings: cleanSettings({
      initialBuyIn: table.initial_buy_in,
      rebuyAmounts: table.rebuy_amounts,
      rounding: table.rounding,
      chipValue: table.chip_value,
    }),
    buyInMode: table.buy_in_mode,
    // "הסכומים לא מתאזנים": who covers the difference (chosen by the manager).
    adjust: cleanAdjust({ method: table.adjust_method, player: table.adjust_player }),
    // "🤝 לוותר": small leftover transfers the managers waived (see applyWaivers).
    waivers: cleanWaivers(table.waivers),
    inviteCode: table.invite_code,
    players,
    people,
    unseated: people.filter((p) => !seated.has(p.userId)),
    isManager,
    canManage,
    // A player who joined by invite and isn't seated yet picks their own free seat.
    canSeatSelf: !canManage && !ended && !seated.has(userId) && seatedPlayers(players).length < MAX_PLAYERS,
    myUserId: userId,
    // Cash paid into the pot (same shape as the local game's state.cash).
    cash: raw.cash.map((c) => ({ id: c.id, from: c.payer_id, amount: c.amount })),
    // Stored at closing, in display order ([] for tables closed before this existed).
    transfers: (raw.transfers ?? []).map((t) => ({
      id: t.id,
      from: t.from_player,
      to: t.to_player,
      amount: t.amount,
      cash: t.cash,
      paidAt: t.paid_at ? Date.parse(t.paid_at) : null,
    })),
    // { userId: '05…' }: my own number and those of people I have to transfer money to.
    phones: Object.fromEntries((raw.phones ?? []).filter((p) => p.phone).map((p) => [p.user_id, p.phone])),
    // { userId: 'https://www.bitpay.co.il/app/me/…' }: personal Bit links, same privacy as the phones.
    bitLinks: Object.fromEntries((raw.phones ?? []).filter((p) => p.bit_link).map((p) => [p.user_id, p.bit_link])),
    log: raw.log,
    money: raw.money ?? [],
  };
}

// Writes. Each takes the current view (for seat math) and throws on failure.
function makeActions(view) {
  const tableId = view.id;
  // Players sitting at the table, in seat order (those who left have no seat).
  const players = () => seatedPlayers(view.players).sort((a, b) => a.seat - b.seat);

  // One row per bill: each is an indivisible unit in the settlement.
  async function insertCash({ from, bills }) {
    must(await supabase.from('cash_payments').insert(bills.map((amount) => ({ table_id: tableId, payer_id: from, amount }))));
  }

  async function setSeat(playerId, seat) {
    must(await supabase.from('table_players').update({ seat }).eq('id', playerId));
  }

  // A user keeps their profile color unless another one was picked (per-table override).
  async function insertPlayer({ seat, name, amount, color, userId }) {
    const freeColor = color ?? firstFreeColor(view.players.map((p) => p.color));
    const person = userId && view.people.find((p) => p.userId === userId);
    const row = userId
      ? { table_id: tableId, user_id: userId, seat, color: person && freeColor !== person.color ? freeColor : null }
      : { table_id: tableId, nickname: name, color: freeColor, seat };
    const player = must(await supabase.from('table_players').insert(row).select('id').single());
    must(await supabase.from('buy_ins').insert({ table_id: tableId, player_id: player.id, amount }));
  }

  return {
    // Setup: exact seat or the first free one. Game on: insert at a position, shifting the rest.
    async add({ seat, position, name, amount, color, userId }) {
      if (!view.started) {
        const target = seat ?? firstFreeSeat(view.players);
        if (target === null) throw new Error('השולחן מלא');
        return insertPlayer({ seat: target, name, amount, color, userId });
      }
      const count = players().length;
      if (count >= MAX_PLAYERS) throw new Error('השולחן מלא');
      const at = Math.min(Math.max(position ?? count, 0), count);
      for (const p of players().reverse()) if (p.seat >= at) await setSeat(p.id, p.seat + 1);
      return insertPlayer({ seat: at, name, amount, color, userId });
    },

    // A member takes their own seat: the tapped free seat, or (game on) the end of the table.
    // No buy-in here: in "רק מנהלים" mode only managers add buy-ins.
    async seatSelf(seat) {
      const target = seat ?? (view.started ? players().length : firstFreeSeat(view.players));
      if (target === null) throw new Error('השולחן מלא');
      must(await supabase.from('table_players').insert({ table_id: tableId, user_id: view.myUserId, seat: target }));
    },

    async buyIn(player, amount) {
      must(await supabase.from('buy_ins').insert({ table_id: tableId, player_id: player.id, amount }));
    },

    async undoBuyIn(player) {
      const last = player.buyInIds[player.buyInIds.length - 1];
      if (player.buyInIds.length > 1 && last) must(await supabase.from('buy_ins').delete().eq('id', last));
    },

    async remove(player) {
      must(await supabase.from('table_players').delete().eq('id', player.id));
      if (view.started && !player.out) {
        for (const p of players()) if (p.seat > player.seat) await setSeat(p.id, p.seat - 1);
      }
    },

    // Onto an empty seat: move. Onto a player: swap the two, atomically in the
    // database (seats are unique per table, so two separate updates would collide).
    async move(playerId, seat) {
      must(await supabase.rpc('swap_seats', { p_player: playerId, p_seat: seat }));
    },

    // Close the seat gaps (keeping the order) and mark the game as started.
    async start() {
      const ordered = players();
      for (let i = 0; i < ordered.length; i++) if (ordered[i].seat !== i) await setSeat(ordered[i].id, i);
      must(await supabase.from('poker_tables').update({ status: 'playing' }).eq('id', tableId));
    },

    async setIdentity(player, { nickname, color }) {
      must(await supabase.from('table_players').update({ nickname, color }).eq('id', player.id));
    },

    async setBuyInMode(mode) {
      must(await supabase.from('poker_tables').update({ buy_in_mode: mode }).eq('id', tableId));
    },

    async setCoManager(userId, isCoManager) {
      must(
        await supabase
          .from('table_members')
          .update({ is_co_manager: isCoManager })
          .eq('table_id', tableId)
          .eq('user_id', userId)
      );
    },

    // Left mid-game: the seat becomes free (the players after it close the gap),
    // the exit amount (₪) prefills the end-game screen. cash: { from, bills } left when leaving, or null.
    // A player who already left can have their exit changed: no seat to give up, and the new amount replaces any result.
    async markOut(player, kind, amount, cash = null) {
      // The exit is now the result: an older end-game value for them goes away.
      const out = { out_kind: kind, out_chips: exitChips(player, kind, amount), seat: null, final_value: null };
      must(await supabase.from('table_players').update(out).eq('id', player.id));
      // Only a seated player frees a seat (careful: in JS, 1 > null is true).
      if (!player.out) for (const p of players()) if (p.seat > player.seat) await setSeat(p.id, p.seat - 1);
      if (cash) await insertCash(cash);
    },

    // Cash paid during the night (managers and co-managers; logged).
    async addCash(cash) {
      await insertCash(cash);
    },

    async removeCash(id) {
      must(await supabase.from('cash_payments').delete().eq('id', id));
    },

    // "לא כאן" / "כאן" on the settlement screen (managers and co-managers; logged).
    async setAbsent(playerId, absent) {
      must(await supabase.from('table_players').update({ absent }).eq('id', playerId));
    },

    // "חזר לשחק": no exit and no result yet.
    // Back in the game at the end of the table, if a seat is free.
    async markBack(player) {
      const seat = players().length;
      if (seat >= MAX_PLAYERS) throw new Error('אין כיסא פנוי – מישהו צריך לפנות מקום קודם');
      must(
        await supabase
          .from('table_players')
          .update({ out_kind: null, out_chips: null, final_value: null, seat })
          .eq('id', player.id)
      );
    },

    async setName(name) {
      must(await supabase.from('poker_tables').update({ name: cleanTableName(name) }).eq('id', tableId));
    },

    // The buy-in buttons, mid-game too (managers and co-managers; logged).
    async setAmounts({ initialBuyIn, rebuyAmounts }) {
      must(
        await supabase
          .from('poker_tables')
          .update({ initial_buy_in: initialBuyIn, rebuy_amounts: rebuyAmounts })
          .eq('id', tableId)
      );
    },

    // "שווי צ'יפ" in ₪ (managers and co-managers; logged).
    async setChipValue(value) {
      must(await supabase.from('poker_tables').update({ chip_value: cleanChipValue(value) }).eq('id', tableId));
    },

    // "עיגול סכומים" (the database lets only the manager change it).
    async setRounding(unit) {
      must(await supabase.from('poker_tables').update({ rounding: unit }).eq('id', tableId));
    },

    // Who covers results that don't add up (the database lets only the manager choose; logged).
    async setAdjust(adjust) {
      const choice = cleanAdjust(adjust);
      must(
        await supabase
          .from('poker_tables')
          .update({ adjust_method: choice?.method ?? null, adjust_player: choice?.player ?? null })
          .eq('id', tableId)
      );
    },

    // "🤝 לוותר" / "החזר": the waived small transfers (managers; checked and logged by the database).
    async setWaivers(waivers) {
      must(await supabase.from('poker_tables').update({ waivers: cleanWaivers(waivers) }).eq('id', tableId));
    },

    async setEndMode(mode) {
      must(await supabase.from('poker_tables').update({ end_mode: mode }).eq('id', tableId));
    },

    // chips: what the player left with (null clears it). For a player who left
    // mid-game the end-game value IS the exit: it updates the exit (and can't be cleared).
    async setFinalChips(playerId, chips) {
      const player = view.players.find((p) => p.id === playerId);
      if (player?.out) {
        if (chips === null || chips < 0) return;
        const exit = exitFor(player, chips);
        must(
          await supabase
            .from('table_players')
            .update({ out_kind: exit.kind, out_chips: exit.chips, final_value: null })
            .eq('id', playerId)
        );
        return;
      }
      must(await supabase.from('table_players').update({ final_value: chips }).eq('id', playerId));
    },

    // nets: the settled whole-shekel results ({ id, net }[]); transfers: who pays
    // whom, as shown ({ from, to, amount, cash }[]). One transaction: the database
    // checks the results add up to 0, the transfers match them, and that only the
    // manager ends the game.
    async endGame(nets, transfers) {
      const byId = Object.fromEntries(nets.map((e) => [e.id, e.net]));
      const rows = transfers.map((t) => ({ from: t.from, to: t.to, amount: t.amount, cash: t.cash ?? 0 }));
      const result = await supabase.rpc('end_game', { p_table: tableId, p_nets: byId, p_transfers: rows });
      // Before the migration that stores transfers: close the old way.
      if (result.error?.code === 'PGRST202') {
        must(await supabase.rpc('end_game', { p_table: tableId, p_nets: byId }));
        return;
      }
      must(result);
    },

    // "שולם ✓" (payer, receiver, managers; the database stamps who and when).
    async setPaid(transferId, paid) {
      must(
        await supabase
          .from('settlement_transfers')
          .update({ paid_at: paid ? new Date().toISOString() : null })
          .eq('id', transferId)
      );
    },

    // The manager closes the settling by hand (it also closes by itself when everyone paid).
    async closeSettling() {
      must(
        await supabase
          .from('poker_tables')
          .update({ settled_at: new Date().toISOString(), settled_manually: true })
          .eq('id', tableId)
      );
    },

    async reopen() {
      must(await supabase.from('poker_tables').update({ status: 'playing' }).eq('id', tableId));
    },

    async deleteTable() {
      must(await supabase.from('poker_tables').delete().eq('id', tableId));
    },
  };
}

// PGRST116 = no row: the table was deleted, or this user isn't in it (any more).
export function loadErrorText(e) {
  return friendlyError(e);
}

// { view, error, loading, live, actions, refresh }. Every action reloads the table
// afterwards, and so does every change anyone else makes (Realtime, below).
export function useOnlineTable(tableId, userId) {
  const [raw, setRaw] = useState(null);
  const [error, setError] = useState(null);
  const [live, setLive] = useState(false);
  const latest = useRef(0);

  const refresh = useCallback(async () => {
    // Loads can overlap (my action + its Realtime echo): only the newest one wins.
    const request = ++latest.current;
    try {
      const data = await loadTable(tableId);
      if (request !== latest.current) return;
      setRaw(data);
      setError(null);
    } catch (e) {
      if (request !== latest.current) return;
      // Gone (deleted / removed from it): stop showing it. A network hiccup keeps the last view.
      if (e?.code === 'PGRST116') setRaw(null);
      setError(loadErrorText(e));
    }
  }, [tableId]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  // Live updates. Every change at a table (buy-ins, seats, names, members, start/end,
  // settings) writes a log row in the same transaction, so one subscription to new
  // log rows of this table covers everything. Realtime checks RLS for each
  // subscriber, so only people in the table get the rows. The event is only a
  // "something changed" ping: the table is reloaded through the normal RLS reads.
  useEffect(() => {
    let timer;
    // One action can write several rows (e.g. starting the game moves seats): reload once.
    const reloadSoon = () => {
      clearTimeout(timer);
      timer = setTimeout(refresh, 250);
    };
    const channel = supabase
      .channel(`table-log:${tableId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'table_log', filter: `table_id=eq.${tableId}` }, reloadSoon)
      .subscribe((status) => {
        setLive(status === 'SUBSCRIBED');
        // (Re)connected: catch up on anything missed meanwhile.
        if (status === 'SUBSCRIBED') reloadSoon();
      });
    // Phones drop the connection in the background: catch up on return.
    const onVisible = () => {
      if (document.visibilityState === 'visible') reloadSoon();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', reloadSoon);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', reloadSoon);
      supabase.removeChannel(channel);
    };
  }, [tableId, refresh]);

  const view = useMemo(() => (raw ? toView(raw, userId) : null), [raw, userId]);

  const actions = useMemo(() => {
    if (!view) return null;
    const base = makeActions(view);
    return Object.fromEntries(
      Object.entries(base).map(([name, fn]) => [
        name,
        async (...args) => {
          try {
            return await fn(...args);
          } finally {
            await refresh();
          }
        },
      ])
    );
  }, [view, refresh]);

  return { view, error, loading: !raw && !error, live, actions, refresh };
}
