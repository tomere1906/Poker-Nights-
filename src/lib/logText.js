// Turns a table_log row into a short Hebrew sentence, e.g.
// "אסף הוסיף לעצמו כניסה של 50 ₪". Pure: no React, no Supabase.
import { formatChipValue, formatShekel } from './format.js';
import { EXITS } from './game.js';

const seatLabel = (seat) => `כיסא ${Number(seat) + 1}`;

export function describeLog(entry) {
  const who = entry.actor?.display_name ?? 'המערכת';
  const d = entry.details ?? {};
  const name = d.name ?? 'שחקן';

  switch (entry.action) {
    case 'buy_in_added':
      return d.self
        ? `${who} הוסיף לעצמו כניסה של ${formatShekel(d.amount)}`
        : `${who} הוסיף כניסה של ${formatShekel(d.amount)} ל${name}`;
    case 'buy_in_changed':
      return `${who} שינה כניסה של ${name} מ־${formatShekel(d.old_amount)} ל־${formatShekel(d.amount)}`;
    case 'buy_in_removed':
      return `${who} מחק כניסה של ${formatShekel(d.amount)} של ${name}`;
    case 'player_seated':
      return d.guest ? `${who} הושיב את ${name} (אורח)` : `${who} הושיב את ${name}`;
    case 'player_removed':
      return `${who} הוציא את ${name} מהשולחן`;
    case 'player_moved':
      return `${who} העביר את ${name} מ${seatLabel(d.from)} ל${seatLabel(d.to)}`;
    case 'player_renamed':
      return d.new ? `${who} שינה את השם בשולחן ל־${d.new}` : `${who} החזיר ל${name} את השם שלו`;
    case 'player_recolored':
      return `${who} שינה את הצבע של ${name}`;
    case 'player_out': {
      const exit = EXITS[d.kind];
      if (d.kind === 'amount') return `${who} סימן ש${name} יצא עם ${formatShekel(d.chips)} ${exit.icon}`;
      return `${who} סימן ש${name} יצא: ${exit?.label ?? d.kind} ${exit?.icon ?? ''}`.trim();
    }
    case 'player_back':
      return `${who} החזיר את ${name} למשחק`;
    case 'presence_changed':
      return d.absent ? `${who} סימן ש${name} לא כאן` : `${who} סימן ש${name} כאן`;
    case 'chip_value_changed':
      return `${who} שינה את שווי הצ׳יפ ל־${formatChipValue(d.new)}`;
    case 'table_renamed':
      return d.new ? `${who} קרא לשולחן ״${d.new}״` : `${who} הסיר את שם השולחן`;
    case 'cash_added':
      return `${who} רשם ש${name} שילם ${formatShekel(d.amount)} במזומן 💵`;
    case 'cash_removed':
      return `${who} מחק מזומן של ${formatShekel(d.amount)} של ${name}`;
    case 'transfer_paid':
      return `${who} סימן ששולם: ${name} ← ${d.to ?? 'שחקן'} ${formatShekel(d.amount)} ✓`;
    case 'transfer_unpaid':
      return `${who} ביטל סימון תשלום: ${name} ← ${d.to ?? 'שחקן'} ${formatShekel(d.amount)}`;
    case 'result_set':
      return `${who} הזין תוצאה ל${name}`;
    case 'member_joined':
      return `${name} הצטרף לשולחן`;
    case 'member_removed':
      return `${who} הסיר את ${name} מהשולחן`;
    case 'co_manager_added':
      return `${who} מינה את ${name} למנהל משותף`;
    case 'co_manager_removed':
      return `${who} הסיר את ${name} מהמנהלים`;
    case 'game_started':
      return `${who} התחיל את המשחק`;
    case 'game_settled':
      return d.manual ? `${who} סגר את ההתחשבנות` : 'כולם שילמו ✓ ההתחשבנות נסגרה';
    case 'settling_reopened':
      return `${who} ביטל סימון תשלום – ההתחשבנות נפתחה שוב`;
    case 'game_ended':
      return `${who} סיים את המשחק`;
    case 'game_reset':
      return `${who} החזיר את השולחן להושבה`;
    case 'mode_changed':
      return d.mode === 'self_add' ? `${who} שינה: כל אחד מוסיף לעצמו כניסות` : `${who} שינה: רק מנהלים מוסיפים כניסות`;
    case 'rounding_changed':
      return d.new === 1 ? `${who} שינה: בלי עיגול (לשקל)` : `${who} שינה את עיגול הסכומים ל־${formatShekel(d.new)}`;
    case 'adjust_changed':
      if (d.method === 'equal') return `${who} בחר: את ההפרש מחלקים שווה בין כל השחקנים`;
      if (d.method === 'winners') return `${who} בחר: את ההפרש מחלקים בין המנצחים לפי הרווח`;
      if (d.method === 'player') return d.name ? `${who} בחר: ${d.name} מכסה את ההפרש` : `${who} בחר ששחקן מסוים יכסה את ההפרש`;
      return `${who} ביטל את הבחירה מי מכסה את ההפרש`;
    case 'waivers_changed': {
      // "🤝 לוותר": the new list of waived small transfers.
      const list = (d.waivers ?? []).map((w) => `${w.from_name ?? 'שחקן'} לא מעביר ${formatShekel(w.amount)} ל${w.to_name ?? 'שחקן'}`);
      return list.length ? `${who} ויתר על העברה קטנה: ${list.join(', ')}` : `${who} ביטל את הוויתורים`;
    }
    case 'results_adjusted': {
      // Each player's real change when the results didn't add up, rounding included (written when the game ended).
      // A change made by rounding alone (share 0) says so; old rows have no share.
      const moved = (d.changes ?? [])
        .map((c) => `${c.name ?? 'שחקן'} ${formatShekel(c.amount, { signed: true })}${c.share === 0 ? ' (עיגול)' : ''}`)
        .join(', ');
      return d.gap ? `תיקון הפרש של ${formatShekel(Math.abs(d.gap))}: ${moved}` : `תיקון עיגול: ${moved}`;
    }
    case 'settings_changed': {
      const buttons = (d.rebuy_amounts ?? []).map((a) => `+${a}`).join(' ');
      if (!d.initial_buy_in) return `${who} עדכן את סכומי הכניסה`;
      return `${who} עדכן את הסכומים: כניסה ${formatShekel(d.initial_buy_in)}${buttons ? ` · ${buttons}` : ''}`;
    }
    default:
      return `${who}: ${entry.action}`;
  }
}
