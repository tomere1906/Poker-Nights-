// Stats from closed online games. Pure: the rows come from the my_games /
// my_tablemates views (src/lib/statsData.js), which already contain only
// games the viewer played in. Amounts are whole shekels.

// game: { tableId, tableName, endedAt (ms), net, buyInTotal, buyInCount, playerCount, imported? }
// Imported nights (from a file) count everywhere, except in stats that need buy-ins.
export function personalStats(games) {
  const sorted = [...games].sort((a, b) => a.endedAt - b.endedAt);
  const count = sorted.length;
  const total = sorted.reduce((sum, g) => sum + g.net, 0);

  let best = null;
  let worst = null;
  let run = 0;
  let bestStreak = 0;
  let cumulative = 0;
  const series = [];
  for (const g of sorted) {
    if (!best || g.net > best.net) best = g;
    if (!worst || g.net < worst.net) worst = g;
    // A winning streak: nights in profit in a row (an even night breaks it).
    run = g.net > 0 ? run + 1 : 0;
    bestStreak = Math.max(bestStreak, run);
    cumulative += g.net;
    series.push({ ...g, cumulative });
  }

  // Stats that need buy-ins come only from the games that have them (imported
  // nights don't); null when no game has them, so the screen leaves them out.
  const withBuyIns = sorted.filter((g) => !g.imported && g.buyInCount > 0);
  const buyInCount = withBuyIns.reduce((sum, g) => sum + g.buyInCount, 0);
  const buyInTotal = withBuyIns.reduce((sum, g) => sum + g.buyInTotal, 0);
  const n = withBuyIns.length;

  return {
    count,
    total,
    average: count ? Math.round(total / count) : 0,
    best,
    worst,
    wins: sorted.filter((g) => g.net > 0).length,
    losses: sorted.filter((g) => g.net < 0).length,
    evens: sorted.filter((g) => g.net === 0).length,
    // How many games the buy-in stats below come from.
    withBuyIns: n,
    // "הפסיד הכל": left with no chips at all.
    lostAll: n ? withBuyIns.filter((g) => g.net + g.buyInTotal === 0).length : null,
    // Buy-ins per night (count, one decimal) and their average amount (whole shekels).
    avgBuyIns: n ? Math.round((buyInCount / n) * 10) / 10 : null,
    avgBuyInAmount: n ? Math.round(buyInTotal / n) : null,
    currentStreak: run,
    bestStreak,
    series,
    // Newest first, for the list of games.
    recent: [...sorted].reverse(),
  };
}

// mate: { key, userId, isGuest, name, color, games, total, lastPlayed }
export function withAverages(mates) {
  return mates.map((m) => ({ ...m, average: m.games ? Math.round(m.total / m.games) : 0 }));
}

export const MATE_SORTS = {
  total: { label: 'סה״כ', value: (m) => m.total },
  games: { label: 'משחקים', value: (m) => m.games },
  average: { label: 'ממוצע', value: (m) => m.average },
};

// Highest first; ties by more games, then by name.
export function sortMates(mates, by = 'total') {
  const value = MATE_SORTS[by]?.value ?? MATE_SORTS.total.value;
  return [...mates].sort(
    (a, b) => value(b) - value(a) || b.games - a.games || a.name.localeCompare(b.name, 'he')
  );
}

// "החבר׳ה שלי" with me in it, so I see where I stand: my online games (imported
// nights have no tablemates, so they're left out, like everyone else's numbers).
// me: { userId, name, color }. Marked isMe for the screen.
export function withMe(mates, games, me) {
  const online = games.filter((g) => !g.imported);
  if (online.length === 0) return mates;
  const row = {
    key: `me:${me.userId}`,
    userId: me.userId,
    isGuest: false,
    isMe: true,
    name: me.name,
    color: me.color,
    games: online.length,
    total: online.reduce((s, g) => s + g.net, 0),
  };
  return [...mates.filter((m) => m.userId !== me.userId), row];
}
