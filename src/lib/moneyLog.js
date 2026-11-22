// "💰 כניסות ויציאות": the part of the table log that matters when someone
// says "I didn't buy in that many times". Only buy-ins and exits, each with the
// player's running total, so every line can be checked on its own. Pure.
import { formatShekel } from './format.js';

export const MONEY_ACTIONS = ['buy_in_added', 'buy_in_removed', 'buy_in_changed', 'player_out', 'player_back', 'result_set'];

// "מינוס 200 ₪" / "פלוס 80 ₪" / "מאוזן": how a player ended, in words.
export function netWords(net) {
  if (net === 0) return 'מאוזן';
  return `${net > 0 ? 'פלוס' : 'מינוס'} ${formatShekel(Math.abs(net))}`;
}

// entries: table_log rows (any order). Returns the lines, newest first:
// { id, playerId, name, kind: 'in' | 'removed' | 'changed' | 'out' | 'back' | 'result',
//   amount, total (their buy-ins after this line), net (out/result), who, at }.
// Results are typed (and saved) many times at the end of the night: only each
// player's last one is kept, and its net counts all of their buy-ins.
export function moneyLog(entries) {
  const rows = entries
    .filter((e) => MONEY_ACTIONS.includes(e.action) && e.details?.player_id)
    .sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)) || String(a.id).localeCompare(String(b.id)));

  const totals = new Map();
  const lastResult = new Map();
  const lines = [];
  for (const e of rows) {
    const d = e.details;
    const playerId = d.player_id;
    const before = totals.get(playerId) ?? 0;
    const base = { id: e.id, playerId, name: d.name ?? 'שחקן', who: e.actor?.display_name ?? null, at: e.created_at };
    let line = null;
    if (e.action === 'buy_in_added') line = { kind: 'in', amount: d.amount, total: before + d.amount };
    else if (e.action === 'buy_in_removed') line = { kind: 'removed', amount: d.amount, total: before - d.amount };
    else if (e.action === 'buy_in_changed')
      line = { kind: 'changed', from: d.old_amount, amount: d.amount, total: before - d.old_amount + d.amount };
    else if (e.action === 'player_out') line = { kind: 'out', amount: d.chips ?? 0, total: before, net: (d.chips ?? 0) - before };
    else if (e.action === 'player_back') line = { kind: 'back', total: before };
    else if (e.action === 'result_set') {
      if (d.value === null || d.value === undefined) lastResult.delete(playerId);
      else lastResult.set(playerId, { ...base, kind: 'result', amount: d.value });
      continue;
    }
    totals.set(playerId, line.total);
    lines.push({ ...base, ...line });
  }
  for (const r of lastResult.values()) {
    const total = totals.get(r.playerId) ?? 0;
    lines.push({ ...r, total, net: r.amount - total });
  }
  return lines.sort((a, b) => String(b.at).localeCompare(String(a.at)));
}

// One line as a sentence (the name is shown next to it).
export function moneyText(line) {
  switch (line.kind) {
    case 'in':
      return `נכנס ב־${formatShekel(line.amount)}`;
    case 'removed':
      return `בוטלה כניסה של ${formatShekel(line.amount)}`;
    case 'changed':
      return `כניסה שונתה מ־${formatShekel(line.from)} ל־${formatShekel(line.amount)}`;
    case 'out':
      return line.net === 0 ? 'יצא מאוזן' : `יצא עם ${netWords(line.net)}`;
    case 'back':
      return 'חזר לשחק';
    default:
      return line.net === 0 ? 'סיים מאוזן' : `סיים עם ${netWords(line.net)}`;
  }
}

// Per player: how many buy-ins and how much in total (for the filter's summary).
export function moneySummary(lines, playerId) {
  const own = lines.filter((l) => l.playerId === playerId);
  const count = own.reduce((n, l) => n + (l.kind === 'in' ? 1 : l.kind === 'removed' ? -1 : 0), 0);
  const latest = own[0];
  return { count, total: latest ? latest.total : 0 };
}
