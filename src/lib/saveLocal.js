// "📊 שמור בסטטיסטיקה שלי": a local game (played on one phone, nobody signed
// in) is saved as a closed online table, so it counts in the signed-in user's
// stats like any other game. The user picks which player they were; everyone
// else is saved as a guest (a guest can later be linked to a real account).
// Everything goes through the normal rules (RLS, end_game's checks): the user
// is the manager of the new table, so nothing new is allowed.
import { supabase } from './supabase.js';
import { createOnlineTable } from './onlineTable.js';
import { isAbsent, netOf, seatedPlayers, totalIn } from './game.js';
import { cleanAdjust, settle } from './settlement.js';

function must({ data, error }) {
  if (error) throw error;
  return data;
}

export const LOCAL_TABLE_NAME = 'שולחן מקומי';

// The rows to write, from the local state (pure, tested). meId: the local
// player who is the signed-in user. newId: makes the seat ids.
// Throws a Hebrew error when the game can't be saved yet.
export function localGamePlan(state, meId, newId = () => crypto.randomUUID()) {
  const players = state.players ?? [];
  if (players.length < 2) throw new Error('צריך לפחות שני שחקנים');
  if (!players.some((p) => p.id === meId)) throw new Error('בחר מי מהשחקנים זה אתה');
  if (players.some((p) => netOf(state, p) === null)) throw new Error('לכל שחקן צריכה להיות תוצאה');

  const ids = new Map(players.map((p) => [p.id, newId()]));
  const idOf = (id) => ids.get(id) ?? null;
  const entries = players.map((p) => ({ id: p.id, net: netOf(state, p) }));
  // Exactly what the settlement screen showed.
  const result = settle(entries, {
    unit: state.settings.rounding,
    cash: state.cash ?? [],
    absent: players.filter(isAbsent).map((p) => p.id),
    adjust: state.adjust,
    waivers: state.waivers ?? [],
  });

  const row = (p, seat) => ({
    id: idOf(p.id),
    me: p.id === meId,
    name: (p.name ?? '').trim().slice(0, 30) || 'אורח',
    color: p.color,
    seat,
    buyIns: p.buyIns,
    out: p.out ? { kind: p.out.kind, chips: p.out.chips } : null,
    // What they left with, in ₪ (players who left mid-game: their exit).
    finalValue: p.out ? null : netOf(state, p) + totalIn(p),
  });
  const seated = seatedPlayers(players).sort((a, b) => a.seat - b.seat);
  const adjust = cleanAdjust(state.adjust);

  return {
    settings: state.settings,
    // Players who left mid-game first: each takes a seat for a moment (their
    // buy-ins need one), then leaves it, so a full table still fits.
    out: players.filter((p) => p.out).map((p) => row(p, 0)),
    seated: seated.map((p, i) => row(p, i)),
    cash: (state.cash ?? []).filter((c) => ids.has(c.from)).map((c) => ({ payer: idOf(c.from), amount: c.amount })),
    adjust: adjust && { method: adjust.method, player: adjust.player ? idOf(adjust.player) : null },
    waivers: result.waived.map((w) => ({ from: idOf(w.from), to: idOf(w.to), amount: w.amount })),
    nets: Object.fromEntries(result.nets.map((e) => [idOf(e.id), e.net])),
    transfers: result.transfers.map((t) => ({ from: idOf(t.from), to: idOf(t.to), amount: t.amount, cash: t.cash ?? 0 })),
  };
}

// Writes the plan as a new closed table (the user is its manager). Returns
// the table id. On any failure the half-written table is deleted again.
export async function saveLocalGame(plan, userId, name) {
  const tableId = await createOnlineTable(plan.settings, 'managers', name || LOCAL_TABLE_NAME);
  const seatRow = (p) => ({
    id: p.id,
    table_id: tableId,
    user_id: p.me ? userId : null,
    nickname: p.me ? null : p.name,
    color: p.me ? null : p.color,
    seat: p.seat,
  });
  const buyIns = (p) => p.buyIns.map((amount) => ({ table_id: tableId, player_id: p.id, amount }));
  try {
    for (const p of plan.out) {
      must(await supabase.from('table_players').insert(seatRow(p)));
      if (p.buyIns.length) must(await supabase.from('buy_ins').insert(buyIns(p)));
      must(await supabase.from('table_players').update({ out_kind: p.out.kind, out_chips: p.out.chips, seat: null }).eq('id', p.id));
    }
    if (plan.seated.length) {
      must(await supabase.from('table_players').insert(plan.seated.map((p) => ({ ...seatRow(p), final_value: p.finalValue }))));
      const rows = plan.seated.flatMap(buyIns);
      if (rows.length) must(await supabase.from('buy_ins').insert(rows));
    }
    if (plan.cash.length) {
      must(await supabase.from('cash_payments').insert(plan.cash.map((c) => ({ table_id: tableId, payer_id: c.payer, amount: c.amount }))));
    }
    const extra = {};
    if (plan.adjust) Object.assign(extra, { adjust_method: plan.adjust.method, adjust_player: plan.adjust.player });
    if (plan.waivers.length) extra.waivers = plan.waivers;
    if (Object.keys(extra).length) must(await supabase.from('poker_tables').update(extra).eq('id', tableId));
    must(await supabase.rpc('end_game', { p_table: tableId, p_nets: plan.nets, p_transfers: plan.transfers }));
    // A night that already happened: nobody pays through the app, so the settling
    // is closed (a game with no transfers is settled by the database already).
    if (plan.transfers.length) must(
      await supabase
        .from('poker_tables')
        .update({ settled_at: new Date().toISOString(), settled_manually: true })
        .eq('id', tableId)
    );
    return tableId;
  } catch (e) {
    await supabase.from('poker_tables').delete().eq('id', tableId);
    throw e;
  }
}
