import { describe, expect, it } from 'vitest';
import { moneyLog, moneySummary, moneyText, netWords } from './moneyLog.js';

// formatShekel isolates the number and keeps it with ₪ (no-break space); compare the visible text.
const plain = (s) => s.replace(/[⁦-⁩]/g, '').replace(/ /g, ' ');

let n = 0;
const row = (action, details, minute) => ({
  id: `l${++n}`,
  action,
  details,
  actor: { display_name: 'יורי' },
  created_at: `2026-11-22T20:${String(minute).padStart(2, '0')}:00Z`,
});
const ido = (d) => ({ player_id: 'p1', name: 'עידו', ...d });
const ben = (d) => ({ player_id: 'p2', name: 'בן', ...d });

describe('moneyLog', () => {
  const log = [
    row('buy_in_added', ido({ amount: 50 }), 1),
    row('buy_in_added', ben({ amount: 100 }), 2),
    row('player_moved', ido({ from: 0, to: 2 }), 3),
    row('buy_in_added', ido({ amount: 100 }), 4),
    row('buy_in_added', ido({ amount: 100 }), 5),
    row('buy_in_removed', ido({ amount: 100 }), 6),
    row('buy_in_changed', ben({ old_amount: 100, amount: 150 }), 7),
    row('player_out', ido({ kind: 'amount', chips: 0 }), 8),
    row('result_set', ben({ value: 100 }), 9),
    row('result_set', ben({ value: 300 }), 10),
  ];
  const lines = moneyLog([...log].reverse());

  it('keeps only buy-ins and exits, newest first, with a running total', () => {
    expect(lines.map((l) => [l.name, l.kind, l.total])).toEqual([
      ['בן', 'result', 150],
      ['עידו', 'out', 150],
      ['בן', 'changed', 150],
      ['עידו', 'removed', 150],
      ['עידו', 'in', 250],
      ['עידו', 'in', 150],
      ['בן', 'in', 100],
      ['עידו', 'in', 50],
    ]);
  });

  it('says how a player left or ended, against what they put in', () => {
    expect(plain(moneyText(lines[1]))).toBe('יצא עם מינוס 150 ₪');
    expect(plain(moneyText(lines[0]))).toBe('סיים עם פלוס 150 ₪');
    expect(plain(moneyText(lines[7]))).toBe('נכנס ב־50 ₪');
    expect(plain(moneyText(lines[2]))).toBe('כניסה שונתה מ־100 ₪ ל־150 ₪');
  });

  it('keeps only the last typed result of each player', () => {
    expect(lines.filter((l) => l.kind === 'result')).toHaveLength(1);
    expect(moneyLog([row('result_set', ben({ value: 100 }), 1), row('result_set', ben({ value: null }), 2)])).toEqual([]);
  });

  it('sums each player', () => {
    expect(moneySummary(lines, 'p1')).toEqual({ count: 2, total: 150 });
    expect(moneySummary(lines, 'p2')).toEqual({ count: 1, total: 150 });
  });

  it('words a net', () => {
    expect(netWords(0)).toBe('מאוזן');
    expect(plain(netWords(-200))).toBe('מינוס 200 ₪');
  });
});
