import { describe, expect, it } from 'vitest';
import { MAX_WAIVER, applyWaivers, canWaive, cleanWaivers, settle, storedAdjustment, transferProblems, unwaive } from './settlement.js';

const entries = (o) => Object.entries(o).map(([id, net]) => ({ id, net }));
const netsOf = (r) => Object.fromEntries(r.nets.map((e) => [e.id, e.net]));

describe('waiving a small leftover transfer', () => {
  // The real night: 7 ₪ missing, covered, then Ido (−20) owed 5 ₪ to someone.
  const night = entries({ ido: -20, tomer: 15, shaked: 5 });

  it('without a waiver the small transfer is there', () => {
    const r = settle(night);
    expect(r.transfers).toContainEqual({ from: 'ido', to: 'shaked', amount: 5, cash: 0 });
    expect(r.waived).toEqual([]);
  });

  it('waiving it removes the row and moves both results', () => {
    const r = settle(night, { waivers: [{ from: 'ido', to: 'shaked', amount: 5 }] });
    expect(netsOf(r)).toEqual({ ido: -15, tomer: 15, shaked: 0 });
    expect(r.transfers).toEqual([{ from: 'ido', to: 'tomer', amount: 15, cash: 0 }]);
    expect(r.waived).toEqual([{ from: 'ido', to: 'shaked', amount: 5 }]);
    expect(r.nets.reduce((s, e) => s + e.net, 0)).toBe(0);
    expect(transferProblems(r.nets, r.transfers)).toEqual([]);
  });

  it('only small whole amounts can be waived (under 20 ₪)', () => {
    expect(MAX_WAIVER).toBe(19);
    expect(cleanWaivers([
      { from: 'a', to: 'b', amount: 5 },
      { from: 'a', to: 'b', amount: 19 },
      { from: 'a', to: 'b', amount: 20 },
      { from: 'a', to: 'b', amount: 0 },
      { from: 'a', to: 'b', amount: 2.5 },
      { from: 'a', to: 'a', amount: 5 },
      null,
    ])).toEqual([{ from: 'a', to: 'b', amount: 5 }, { from: 'a', to: 'b', amount: 19 }]);
    expect(cleanWaivers('nonsense')).toEqual([]);
  });

  it('a waiver that no longer fits the results is skipped', () => {
    // Shaked is now a loser: nothing to waive towards him.
    const r = settle(entries({ ido: -20, tomer: 25, shaked: -5 }), { waivers: [{ from: 'ido', to: 'shaked', amount: 5 }] });
    expect(r.waived).toEqual([]);
    expect(netsOf(r)).toEqual({ ido: -20, tomer: 25, shaked: -5 });
  });

  it('a player who is no longer at the table drops the waiver', () => {
    expect(settle(night, { waivers: [{ from: 'ido', to: 'gone', amount: 5 }] }).waived).toEqual([]);
  });

  it('never leaves cash above a loss', () => {
    // Ido paid 20 in cash: waiving 5 would make his loss 15, below his cash.
    const { waived } = applyWaivers(night, [{ from: 'ido', to: 'shaked', amount: 5 }], [{ from: 'ido', amount: 20 }]);
    expect(waived).toEqual([]);
  });

  it('works after rounding and covering a difference', () => {
    // Off by 7: Ido covers it alone, then owes 5 to Shaked; waive that.
    const typed = entries({ ido: -13, tomer: 15, shaked: 5 });
    const r = settle(typed, { unit: 1, adjust: { method: 'player', player: 'ido' }, waivers: [{ from: 'ido', to: 'shaked', amount: 5 }] });
    expect(netsOf(r)).toEqual({ ido: -15, tomer: 15, shaked: 0 });
    expect(r.transfers).toEqual([{ from: 'ido', to: 'tomer', amount: 15, cash: 0 }]);
    // The closed table tells the waiver apart from the covered difference.
    const stored = storedAdjustment(typed, r.nets, 1, r.waived);
    expect(stored.changes).toEqual([{ id: 'ido', amount: -7, share: -7, rounding: 0 }]);
  });

  it('unwaive puts the results back as before the waiver', () => {
    expect(unwaive(entries({ ido: -15, shaked: 0 }), [{ from: 'ido', to: 'shaked', amount: 5 }])).toEqual(entries({ ido: -20, shaked: 5 }));
  });

  it('only small rows paid by transfer offer it', () => {
    expect(canWaive({ amount: 5, cash: 0 })).toBe(true);
    expect(canWaive({ amount: 19, cash: 0 })).toBe(true);
    expect(canWaive({ amount: 20, cash: 0 })).toBe(false);
    expect(canWaive({ amount: 10, cash: 10 })).toBe(false);
  });
});
