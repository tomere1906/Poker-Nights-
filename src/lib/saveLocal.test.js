import { describe, expect, it, vi } from 'vitest';

vi.mock('./supabase.js', () => ({ supabase: {} }));
const { localGamePlan } = await import('./saveLocal.js');

const settings = { initialBuyIn: 100, rebuyAmounts: [50, 100], rounding: 1, chipValue: 1 };
const player = (id, name, seat, buyIns, extra = {}) => ({ id, name, color: 2, seat, buyIns, buyInTimes: [], ...extra });
let n = 0;
const newId = () => `seat-${++n}`;

function night() {
  return {
    settings,
    endMode: 'net',
    players: [
      player('a', 'תומר', 0, [100, 50]),
      player('b', 'יורי', 1, [100]),
      player('c', 'עידו', null, [100], { out: { kind: 'lost_all', chips: 0 } }),
    ],
    finals: { a: 60, b: 40 },
    cash: [{ id: 'k', from: 'c', amount: 50 }],
    adjust: null,
    waivers: [],
  };
}

describe('saving a local game to my stats', () => {
  it('maps every player, buy-in, exit, result, cash and transfer to the new seats', () => {
    n = 0;
    const plan = localGamePlan(night(), 'a', newId);
    const ids = Object.fromEntries([...plan.out, ...plan.seated].map((p) => [p.name, p.id]));
    expect(plan.out).toEqual([
      { id: ids['עידו'], me: false, name: 'עידו', color: 2, seat: 0, buyIns: [100], out: { kind: 'lost_all', chips: 0 }, finalValue: null },
    ]);
    expect(plan.seated.map((p) => [p.name, p.seat, p.me, p.finalValue])).toEqual([
      ['תומר', 0, true, 210],
      ['יורי', 1, false, 140],
    ]);
    expect(plan.nets).toEqual({ [ids['תומר']]: 60, [ids['יורי']]: 40, [ids['עידו']]: -100 });
    expect(plan.cash).toEqual([{ payer: ids['עידו'], amount: 50 }]);
    // Every transfer is between the new seats and they settle the results.
    const balance = Object.fromEntries(Object.keys(plan.nets).map((k) => [k, 0]));
    for (const t of plan.transfers) {
      balance[t.from] -= t.amount;
      balance[t.to] += t.amount;
    }
    expect(balance).toEqual(plan.nets);
  });

  it('keeps the waivers and the choice of who covers a difference, on the new seats', () => {
    n = 0;
    const state = { ...night(), finals: { a: 75, b: 40 }, adjust: { method: 'player', player: 'a' }, waivers: [{ from: 'c', to: 'b', amount: 5 }] };
    const plan = localGamePlan(state, 'b', newId);
    const ids = Object.fromEntries([...plan.out, ...plan.seated].map((p) => [p.name, p.id]));
    expect(plan.adjust).toEqual({ method: 'player', player: ids['תומר'] });
    expect(plan.waivers).toEqual([{ from: ids['עידו'], to: ids['יורי'], amount: 5 }]);
    expect(Object.values(plan.nets).reduce((s, v) => s + v, 0)).toBe(0);
    expect(plan.seated.find((p) => p.me).name).toBe('יורי');
  });

  it('refuses a game that is not ready, in Hebrew', () => {
    expect(() => localGamePlan(night(), 'nobody')).toThrow('בחר מי מהשחקנים זה אתה');
    expect(() => localGamePlan({ ...night(), finals: { a: 60 } }, 'a')).toThrow('לכל שחקן צריכה להיות תוצאה');
    expect(() => localGamePlan({ ...night(), players: [player('a', 'תומר', 0, [100])] }, 'a')).toThrow('צריך לפחות שני שחקנים');
  });
});
