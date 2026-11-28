import { describe, expect, it } from 'vitest';
import { personalStats, sortMates, withAverages, withMe } from './stats.js';

const day = (n) => Date.UTC(2026, 9, n, 22);
const game = (n, net, buyInTotal = 100, buyInCount = 1) => ({
  tableId: `t${n}`,
  tableName: `ערב ${n}`,
  endedAt: day(n),
  net,
  buyInTotal,
  buyInCount,
  playerCount: 5,
});

describe('personalStats', () => {
  // Given out of order on purpose: everything is computed by date.
  const games = [game(3, -100, 100, 1), game(1, 50), game(2, 120, 200, 3), game(5, 30), game(4, 0, 150, 2), game(6, 40)];
  const s = personalStats(games);

  it('counts games, total and a whole-shekel average', () => {
    expect(s.count).toBe(6);
    expect(s.total).toBe(140);
    expect(s.average).toBe(23); // 140 / 6 = 23.3
  });

  it('finds the best and worst night', () => {
    expect(s.best.tableId).toBe('t2');
    expect(s.worst.tableId).toBe('t3');
  });

  it('counts "הפסיד הכל" nights (left with nothing)', () => {
    expect(s.lostAll).toBe(1);
  });

  it('averages buy-ins per night', () => {
    expect(s.avgBuyIns).toBe(1.5); // (1+1+3+1+2+1) / 6
    expect(s.avgBuyInAmount).toBe(125); // 750 / 6
  });

  it('tracks the current and best winning streak (an even night breaks it)', () => {
    // nights: +50 +120 −100 0 +30 +40 → best 2, current 2
    expect(s.bestStreak).toBe(2);
    expect(s.currentStreak).toBe(2);
    expect(personalStats([game(1, 10), game(2, 20), game(3, 30), game(4, -5)])).toMatchObject({ bestStreak: 3, currentStreak: 0 });
  });

  it('builds the cumulative series in date order, and the list newest first', () => {
    expect(s.series.map((g) => g.cumulative)).toEqual([50, 170, 70, 70, 100, 140]);
    expect(s.recent[0].tableId).toBe('t6');
  });

  it('handles no games at all', () => {
    expect(personalStats([])).toMatchObject({ count: 0, total: 0, average: 0, best: null, worst: null, currentStreak: 0, bestStreak: 0 });
  });
});

describe('tablemates', () => {
  const mates = withAverages([
    { key: 'a', name: 'אסף', games: 4, total: 100 },
    { key: 'b', name: 'בן', games: 1, total: 150 },
    { key: 'g', name: 'דני', isGuest: true, games: 2, total: -40 },
  ]);

  it('adds a whole-shekel average', () => {
    expect(mates.map((m) => m.average)).toEqual([25, 150, -20]);
  });

  it('sorts by total, games or average', () => {
    expect(sortMates(mates, 'total').map((m) => m.key)).toEqual(['b', 'a', 'g']);
    expect(sortMates(mates, 'games').map((m) => m.key)).toEqual(['a', 'g', 'b']);
    expect(sortMates(mates, 'average').map((m) => m.key)).toEqual(['b', 'a', 'g']);
  });
});

describe('personalStats with imported nights', () => {
  const imported = (n, net) => ({ tableId: `import:${n}`, imported: true, tableName: null, endedAt: day(n), net, buyInTotal: 0, buyInCount: 0, playerCount: null });
  const s = personalStats([game(1, 100, 200, 2), imported(2, -300), game(3, -100, 100, 1), imported(4, 0), imported(5, 20)]);

  it('count in the totals, the best/worst night and the streaks', () => {
    expect(s.count).toBe(5);
    expect(s.total).toBe(-280);
    expect(s.worst.tableId).toBe('import:2');
    expect(s.currentStreak).toBe(1);
  });

  it('wins, losses and break-even nights are all counted', () => {
    expect(s).toMatchObject({ wins: 2, losses: 2, evens: 1 });
  });

  it('stats that need buy-ins come only from the games that have them', () => {
    expect(s.withBuyIns).toBe(2);
    expect(s.avgBuyIns).toBe(1.5);
    expect(s.avgBuyInAmount).toBe(150);
    expect(s.lostAll).toBe(1); // game 3: −100 of 100 put in
  });

  it('…and are null (not shown) when no game has buy-ins', () => {
    expect(personalStats([imported(1, 50), imported(2, -50)])).toMatchObject({ withBuyIns: 0, avgBuyIns: null, avgBuyInAmount: null, lostAll: null });
  });
});

describe('withMe', () => {
  const mates = [
    { key: 'u2', userId: 'u2', name: 'עידו', games: 3, total: 200 },
    { key: 'guest:בן', userId: null, isGuest: true, name: 'בן', games: 1, total: -50 },
  ];
  const me = { userId: 'u1', name: 'תומר', color: 3 };

  it('adds me, from my online games only, so I can be ranked with everyone', () => {
    const games = [{ net: 100 }, { net: -40 }, { net: 500, imported: true }];
    const ranked = sortMates(withAverages(withMe(mates, games, me)));
    expect(ranked.map((m) => m.name)).toEqual(['עידו', 'תומר', 'בן']);
    expect(ranked[1]).toMatchObject({ isMe: true, games: 2, total: 60, average: 30 });
  });

  it('adds nothing when I have no online games', () => {
    expect(withMe(mates, [{ net: 10, imported: true }], me)).toBe(mates);
  });
});
