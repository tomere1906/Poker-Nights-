// "The player sees what was recorded for them": when someone else adds, cancels
// or changes a buy-in on my seat, my phone shows it with my new total, so a
// mistake is caught at the table, not at the end of the night. Pure.
import { formatShekel } from './format.js';
import { totalIn } from './game.js';

const ACTIONS = new Set(['buy_in_added', 'buy_in_removed', 'buy_in_changed']);

// fresh: new table_log rows (any order); me: my seat in the current view (or
// null); userId: me. Returns the text for the latest one that's about my seat
// and done by someone else, or null.
export function buyInNotice(fresh, me, userId) {
  if (!me) return null;
  const mine = fresh
    .filter((l) => ACTIONS.has(l.action) && l.details?.player_id === me.id && l.actor_id !== userId)
    .sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
  const last = mine[mine.length - 1];
  if (!last) return null;
  const who = last.actor?.display_name;
  const d = last.details;
  const total = `סה״כ ${formatShekel(totalIn(me))}`;
  const by = who ? ` (${who})` : '';
  if (last.action === 'buy_in_added') return `💰 נרשמה לך כניסה של ${formatShekel(d.amount)}${by} · ${total}`;
  if (last.action === 'buy_in_removed') return `↩️ בוטלה לך כניסה של ${formatShekel(d.amount)}${by} · ${total}`;
  return `✏️ הכניסה שלך שונתה ל־${formatShekel(d.amount)}${by} · ${total}`;
}
