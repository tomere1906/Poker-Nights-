import { describe, expect, it } from 'vitest';
import { buyInNotice as raw } from './buyInNotice.js';

// formatShekel isolates the number and keeps it with ₪ (no-break space); compare the visible text.
const buyInNotice = (...a) => raw(...a)?.replace(/[⁦-⁩]/g, '').replace(/ /g, ' ') ?? null;

const me = { id: 'p1', userId: 'u1', buyIns: [100, 50] };
const row = (action, details, extra = {}) => ({
  id: Math.random(),
  action,
  details: { player_id: 'p1', name: 'תומר', ...details },
  actor_id: 'u2',
  actor: { display_name: 'יורי' },
  created_at: '2026-11-22T20:00:00Z',
  ...extra,
});

describe('buyInNotice', () => {
  it('tells me a buy-in someone else added, with who and my new total', () => {
    expect(buyInNotice([row('buy_in_added', { amount: 50 })], me, 'u1')).toBe(
      '💰 נרשמה לך כניסה של 50 ₪ (יורי) · סה״כ 150 ₪'
    );
  });

  it('tells me about a cancelled or changed buy-in', () => {
    expect(buyInNotice([row('buy_in_removed', { amount: 100 })], me, 'u1')).toBe(
      '↩️ בוטלה לך כניסה של 100 ₪ (יורי) · סה״כ 150 ₪'
    );
    expect(buyInNotice([row('buy_in_changed', { old_amount: 100, amount: 50 })], me, 'u1')).toBe(
      '✏️ הכניסה שלך שונתה ל־50 ₪ (יורי) · סה״כ 150 ₪'
    );
  });

  it('stays quiet about my own actions, other seats and other actions', () => {
    expect(buyInNotice([row('buy_in_added', { amount: 50 }, { actor_id: 'u1' })], me, 'u1')).toBeNull();
    expect(buyInNotice([row('buy_in_added', { amount: 50, player_id: 'p2' })], me, 'u1')).toBeNull();
    expect(buyInNotice([row('player_moved', { from: 0, to: 1 })], me, 'u1')).toBeNull();
    expect(buyInNotice([row('buy_in_added', { amount: 50 })], null, 'u1')).toBeNull();
  });

  it('shows only the latest one when several arrive together', () => {
    const fresh = [
      row('buy_in_removed', { amount: 100 }, { created_at: '2026-11-22T20:01:00Z' }),
      row('buy_in_added', { amount: 100 }, { created_at: '2026-11-22T20:00:00Z' }),
    ];
    expect(buyInNotice(fresh, me, 'u1')).toMatch(/^↩️ בוטלה/);
  });

  it('works without the actor name', () => {
    expect(buyInNotice([row('buy_in_added', { amount: 50 }, { actor: null })], me, 'u1')).toBe(
      '💰 נרשמה לך כניסה של 50 ₪ · סה״כ 150 ₪'
    );
  });
});
