import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SETTINGS,
  EXITS,
  MAX_PLAYERS,
  seatedPlayers,
  isLegacyGame,
  chipsToShekels,
  cleanChipValue,
  cleanSettings,
  gameReducer,
  initialState,
  initials,
  isAbsent,
  netOf,
  normalizeState,
  onTableTotal,
  boxCount,
  potTotal,
  shekelsToChips,
  timesOf,
  totalIn,
} from './game.js';

function add(state, name, position = state.players.length, amount = 100) {
  return gameReducer(state, { type: 'addPlayer', position, name, amount });
}

const order = (state) => [...state.players].sort((a, b) => a.seat - b.seat).map((p) => p.name);
const started = { ...initialState, started: true };
const seat = (state, name, seatNo = null) => gameReducer(state, { type: 'seatPlayer', seat: seatNo, name, amount: 50 });
const seats = (state) => Object.fromEntries(state.players.map((p) => [p.name, p.seat]));

describe('table settings', () => {
  it('opens a fresh table with the chosen settings', () => {
    let s = seat({ ...initialState, tableOpen: true }, 'old');
    s = gameReducer(s, { type: 'openTable', settings: { initialBuyIn: 30, rebuyAmounts: [60, 30, 100] } });
    expect(s.tableOpen).toBe(true);
    expect(s.players).toEqual([]);
    expect(s.settings).toEqual({ initialBuyIn: 30, rebuyAmounts: [30, 60, 100], rounding: 10, chipValue: 1 });
  });

  it('cleans settings: 2-4 distinct positive buttons, else defaults', () => {
    expect(cleanSettings({ initialBuyIn: 40, rebuyAmounts: [100, 0, 100, 50] })).toEqual({
      initialBuyIn: 40,
      rebuyAmounts: [50, 100],
      rounding: 10,
      chipValue: 1,
    });
    // Rounding: 1 / 5 / 10 / 50 ₪, default 10 (also for saves from before the setting).
    expect(cleanSettings({ initialBuyIn: 40, rebuyAmounts: [50, 100], rounding: 50 }).rounding).toBe(50);
    expect(cleanSettings({ initialBuyIn: 40, rebuyAmounts: [50, 100], rounding: 7 }).rounding).toBe(10);
    expect(cleanSettings({ initialBuyIn: 40, rebuyAmounts: [10, 20, 30, 40, 50] }).rebuyAmounts).toEqual([10, 20, 30, 40]);
    expect(cleanSettings({ initialBuyIn: 0, rebuyAmounts: [70] })).toEqual(DEFAULT_SETTINGS);
    expect(cleanSettings(undefined)).toEqual(DEFAULT_SETTINGS);
  });

  it('changes the rounding of the open table only', () => {
    let s = gameReducer(initialState, { type: 'openTable', settings: { initialBuyIn: 30, rebuyAmounts: [30, 60] } });
    s = gameReducer(seat(s, 'א'), { type: 'setRounding', unit: 50 });
    expect(s.settings).toEqual({ initialBuyIn: 30, rebuyAmounts: [30, 60], rounding: 50, chipValue: 1 });
    expect(s.players).toHaveLength(1);
    expect(gameReducer(s, { type: 'setRounding', unit: 3 }).settings.rounding).toBe(10);
  });

  it('keeps the choice of who covers results that do not add up, until a new game', () => {
    let s = gameReducer(initialState, { type: 'openTable', settings: {} });
    expect(s.adjust).toBeNull();
    s = gameReducer(seat(s, 'א'), { type: 'setAdjust', adjust: { method: 'winners' } });
    expect(s.adjust).toEqual({ method: 'winners' });
    s = gameReducer(s, { type: 'setAdjust', adjust: { method: 'player', player: 'x' } });
    expect(s.adjust).toEqual({ method: 'player', player: 'x' });
    expect(s.waivers).toEqual([]);
    s = gameReducer(s, { type: 'setWaivers', waivers: [{ from: 'a', to: 'b', amount: 5 }, { from: 'a', to: 'b', amount: 50 }] });
    expect(s.waivers).toEqual([{ from: 'a', to: 'b', amount: 5 }]);
    expect(normalizeState({ ...s, waivers: 'junk' }).waivers).toEqual([]);
    expect(s.savedTableId).toBeNull();
    const saved = gameReducer(s, { type: 'markSaved', tableId: 't1' });
    expect(saved.savedTableId).toBe('t1');
    expect(normalizeState({ ...saved, savedTableId: 5 }).savedTableId).toBeNull();
    expect(gameReducer(saved, { type: 'newGame' }).savedTableId).toBeNull();
    expect(gameReducer(s, { type: 'setAdjust', adjust: { method: 'nonsense' } }).adjust).toBeNull();
    expect(gameReducer(s, { type: 'newGame' }).adjust).toBeNull();
    // Saves from before the choice existed (or with a broken one) load with none.
    expect(normalizeState({ ...s, adjust: undefined }).adjust).toBeNull();
    expect(normalizeState({ ...s, adjust: { method: 'all' } }).adjust).toBeNull();
    expect(normalizeState(s).adjust).toEqual({ method: 'player', player: 'x' });
  });

  it('changes the buy-in buttons mid-game, keeping players and rounding', () => {
    let s = gameReducer(initialState, { type: 'openTable', settings: { initialBuyIn: 50, rebuyAmounts: [50, 100], rounding: 5 } });
    s = gameReducer(s, { type: 'startGame' });
    s = add(s, 'א', 0, 50);
    s = gameReducer(s, { type: 'setAmounts', initialBuyIn: 200, rebuyAmounts: [500, 200, 1000] });
    expect(s.settings).toEqual({ initialBuyIn: 200, rebuyAmounts: [200, 500, 1000], rounding: 5, chipValue: 1 });
    expect(totalIn(s.players[0])).toBe(50);
    // Invalid amounts fall back to the defaults instead of breaking the table.
    expect(gameReducer(s, { type: 'setAmounts', initialBuyIn: 0, rebuyAmounts: [] }).settings.rebuyAmounts).toEqual(DEFAULT_SETTINGS.rebuyAmounts);
  });

  it('a new game closes the table but remembers the settings', () => {
    let s = gameReducer(initialState, { type: 'openTable', settings: { initialBuyIn: 30, rebuyAmounts: [30, 60] } });
    s = gameReducer(seat(s, 'א'), { type: 'newGame' });
    expect(s.tableOpen).toBe(false);
    expect(s.players).toEqual([]);
    expect(s.settings.rebuyAmounts).toEqual([30, 60]);
  });

  it('keeps a game saved by the first version (v1), exactly as the app loads it', () => {
    // The exact shape v1 stored in localStorage (poker-night-v1): no tableOpen,
    // settings or cash; 10-color palette; a game at the end screen in chips mode.
    const v1 = {
      players: [
        { id: 'a', name: 'עידו', seat: 0, color: 9, buyIns: [50, 100], buyInTimes: [1, 2] },
        { id: 'b', name: 'אור', seat: 1, color: 2, buyIns: [50] },
      ],
      view: 'end',
      started: true,
      finals: { a: 200, b: 0 },
      endMode: 'chips',
    };
    const s = normalizeState(JSON.parse(JSON.stringify(v1)));
    expect(s.tableOpen).toBe(true);
    expect(isLegacyGame(v1)).toBe(true);
    expect(s.players.map((p) => [p.name, p.color, p.buyIns])).toEqual([
      ['עידו', 9, [50, 100]],
      ['אור', 2, [50]],
    ]);
    expect(s).toMatchObject({ view: 'end', started: true, finals: { a: 200, b: 0 }, endMode: 'chips', cash: [] });
    expect(netOf(s, s.players[0])).toBe(50);
    expect(s.settings).toEqual(DEFAULT_SETTINGS);
    // Nothing saved yet, or a save from this version: not a legacy game.
    expect(normalizeState({})).toMatchObject({ players: [], tableOpen: false, started: false, view: 'table' });
    expect(isLegacyGame({})).toBe(false);
    expect(isLegacyGame({ ...v1, tableOpen: false })).toBe(false);
  });

  it('treats an old save with players as an open table with default settings', () => {
    const s = normalizeState({ players: [{ id: 'x', name: 'x', seat: 0, color: 0, buyIns: [50] }] });
    expect(s.tableOpen).toBe(true);
    expect(s.settings).toEqual(DEFAULT_SETTINGS);
    expect(normalizeState({ players: [] }).tableOpen).toBe(false);
  });
});

describe('setup (before the game starts)', () => {
  it('seats players in the exact seat tapped, or the first free one', () => {
    let s = seat(seat(initialState, 'א', 4), 'ב', 0);
    s = seat(s, 'ג');
    expect(seats(s)).toEqual({ א: 4, ב: 0, ג: 1 });
    expect(seat(s, 'ד', 4).players).toHaveLength(3); // seat taken
  });

  it('stops at 9 seats', () => {
    let s = initialState;
    for (let i = 0; i < MAX_PLAYERS + 1; i++) s = seat(s, `p${i}`);
    expect(s.players).toHaveLength(MAX_PLAYERS);
  });

  it('frees the seat on removal and lets players move to empty seats', () => {
    let s = seat(seat(initialState, 'א', 2), 'ב', 5);
    s = gameReducer(s, { type: 'removePlayer', id: s.players[0].id });
    expect(seats(s)).toEqual({ ב: 5 });
    s = gameReducer(s, { type: 'moveSeat', id: s.players[0].id, seat: 8 });
    expect(seats(s)).toEqual({ ב: 8 });
  });

  it('starting the game closes the gaps, keeping the order around the table', () => {
    let s = seat(seat(seat(initialState, 'א', 7), 'ב', 1), 'ג', 4);
    s = gameReducer(s, { type: 'startGame' });
    expect(s.started).toBe(true);
    expect(seats(s)).toEqual({ ב: 0, ג: 1, א: 2 });
  });

  it('a new game goes back to setup', () => {
    const s = gameReducer(gameReducer(seat(initialState, 'א'), { type: 'startGame' }), { type: 'newGame' });
    expect(s.started).toBe(false);
    expect(s.players).toEqual([]);
  });
});

describe('gameReducer (game started)', () => {
  it('adds players and tracks buy-ins', () => {
    let s = add(started, 'עידו', 0, 100);
    const id = s.players[0].id;
    s = gameReducer(s, { type: 'addBuyIn', id, amount: 50 });
    expect(totalIn(s.players[0])).toBe(150);
    expect(s.players[0].buyIns).toHaveLength(2);
    s = gameReducer(s, { type: 'undoBuyIn', id });
    expect(totalIn(s.players[0])).toBe(100);
  });

  it('records when each buy-in happened, and undo drops its time too', () => {
    let s = gameReducer(started, { type: 'addPlayer', position: 0, name: 'א', amount: 50, at: 1000 });
    const id = s.players[0].id;
    s = gameReducer(s, { type: 'addBuyIn', id, amount: 100, at: 2000 });
    expect(timesOf(s.players[0])).toEqual([1000, 2000]);
    s = gameReducer(s, { type: 'undoBuyIn', id });
    expect(timesOf(s.players[0])).toEqual([1000]);
  });

  it('shows no time for buy-ins saved before times were tracked', () => {
    let s = { ...started, players: [{ id: 'x', name: 'x', seat: 0, color: 0, buyIns: [50, 50] }] };
    s = gameReducer(s, { type: 'addBuyIn', id: 'x', amount: 100, at: 3000 });
    expect(timesOf(s.players[0])).toEqual([null, null, 3000]);
  });

  it('never undoes the initial buy-in', () => {
    let s = add(started, 'אור');
    s = gameReducer(s, { type: 'undoBuyIn', id: s.players[0].id });
    expect(s.players[0].buyIns).toEqual([100]);
  });

  it('inserts a player between others and keeps seats contiguous', () => {
    let s = add(add(add(started, 'א'), 'ב'), 'ג');
    s = add(s, 'חדש', 1);
    expect(order(s)).toEqual(['א', 'חדש', 'ב', 'ג']);
    s = gameReducer(s, { type: 'removePlayer', id: s.players.find((p) => p.name === 'א').id });
    expect(order(s)).toEqual(['חדש', 'ב', 'ג']);
    expect(s.players.map((p) => p.seat).sort()).toEqual([0, 1, 2]);
  });

  it(`caps the table at ${MAX_PLAYERS} players`, () => {
    let s = started;
    for (let i = 0; i < MAX_PLAYERS + 2; i++) s = add(s, `p${i}`);
    expect(s.players).toHaveLength(MAX_PLAYERS);
  });

  it('swaps players when dragged onto another seat', () => {
    let s = add(add(add(started, 'א'), 'ב'), 'ג');
    s = gameReducer(s, { type: 'moveSeat', id: s.players[0].id, seat: 2 });
    expect(order(s)).toEqual(['ג', 'ב', 'א']);
  });

  it('stores final chips and clears everything on a new game', () => {
    let s = add(started, 'א');
    const id = s.players[0].id;
    s = gameReducer(s, { type: 'setFinal', id, amount: 0 });
    expect(s.finals[id]).toBe(0);
    s = gameReducer(s, { type: 'setFinal', id, amount: null });
    expect(id in s.finals).toBe(false);
    s = gameReducer(s, { type: 'newGame' });
    expect(s).toEqual(initialState);
  });

  it('takes results as profit/loss by default and converts when switching to chips', () => {
    let s = add(started, 'א', 0, 150);
    const p = s.players[0];
    s = gameReducer(s, { type: 'setFinal', id: p.id, amount: -70 });
    expect(netOf(s, p)).toBe(-70);
    s = gameReducer(s, { type: 'setEndMode', mode: 'chips' });
    expect(s.finals[p.id]).toBe(80);
    expect(netOf(s, p)).toBe(-70);
    s = gameReducer(s, { type: 'setEndMode', mode: 'net' });
    expect(s.finals[p.id]).toBe(-70);
  });

  it('computes the pot', () => {
    const s = add(add(started, 'א', 0, 100), 'ב', 1, 200);
    expect(potTotal(s.players)).toBe(300);
  });

  it('closes seat gaps in old saved games', () => {
    const s = normalizeState({ players: [{ id: 'x', name: 'x', seat: 7, color: 0, buyIns: [100] }], view: 'table' });
    expect(s.players[0].seat).toBe(0);
    expect(s.finals).toEqual({});
    expect(s.endMode).toBe('net');
    expect(s.started).toBe(true); // old save with players = mid-game
    expect(normalizeState({ players: [] }).started).toBe(false);
    expect(normalizeState({ players: [], finals: { x: 300 } }).endMode).toBe('chips');
  });
});

describe('initials', () => {
  it('takes the first letter of up to two words', () => {
    expect(initials('עידו כהן')).toBe('עכ');
    expect(initials('שקד')).toBe('ש');
    expect(initials('  ')).toBe('?');
  });
});

describe('chip value ("שווי צ׳יפ")', () => {
  it('converts chip counts to whole shekels and back', () => {
    expect(chipsToShekels(1500, 0.5)).toBe(750);
    expect(chipsToShekels(1500, 0.1)).toBe(150);
    expect(chipsToShekels(1501, 0.5)).toBe(751);
    expect(chipsToShekels(300)).toBe(300);
    expect(shekelsToChips(750, 0.5)).toBe(1500);
    expect(shekelsToChips(150, 0.1)).toBe(1500);
  });

  it('accepts 0.01 to 1000 with two decimals, else 1', () => {
    expect(cleanChipValue(0.5)).toBe(0.5);
    expect(cleanChipValue('0.25')).toBe(0.25);
    expect(cleanChipValue(0.333)).toBe(0.33);
    expect(cleanChipValue(0)).toBe(1);
    expect(cleanChipValue(-2)).toBe(1);
    expect(cleanChipValue('x')).toBe(1);
    expect(cleanChipValue(5000)).toBe(1);
  });

  it('is a table setting (default 1 ₪); the table opens in chips mode when it differs', () => {
    expect(DEFAULT_SETTINGS.chipValue).toBe(1);
    expect(gameReducer(initialState, { type: 'openTable', settings: DEFAULT_SETTINGS }).endMode).toBe('net');
    let s = gameReducer(initialState, { type: 'openTable', settings: { ...DEFAULT_SETTINGS, chipValue: 0.5 } });
    expect(s.settings.chipValue).toBe(0.5);
    expect(s.endMode).toBe('chips');
    // Saves from before the setting: 1 ₪.
    expect(normalizeState({ players: [], settings: { initialBuyIn: 50, rebuyAmounts: [50, 100] } }).settings.chipValue).toBe(1);
    s = gameReducer(s, { type: 'setChipValue', value: 0.25 });
    expect(s.settings.chipValue).toBe(0.25);
    // Buy-ins and the other settings stay as they are.
    expect(s.settings.initialBuyIn).toBe(DEFAULT_SETTINGS.initialBuyIn);
  });

  it('1,500 chips × 0.5 = 750 ₪: the result is in ₪, buy-ins stay in ₪', () => {
    let s = gameReducer(initialState, { type: 'openTable', settings: { ...DEFAULT_SETTINGS, chipValue: 0.5 } });
    s = gameReducer(s, { type: 'seatPlayer', seat: 0, name: 'תומר', amount: 500 });
    s = gameReducer(s, { type: 'startGame' });
    s = gameReducer(s, { type: 'setFinal', id: s.players[0].id, amount: chipsToShekels(1500, s.settings.chipValue) });
    expect(totalIn(s.players[0])).toBe(500);
    expect(netOf(s, s.players[0])).toBe(250);
  });
});

describe('absent players ("לא כאן")', () => {
  const table = () => {
    let s = gameReducer(initialState, { type: 'openTable', settings: DEFAULT_SETTINGS });
    s = gameReducer(s, { type: 'seatPlayer', seat: 0, name: 'עידו', amount: 50 });
    s = gameReducer(s, { type: 'seatPlayer', seat: 1, name: 'תומר', amount: 50 });
    return gameReducer(s, { type: 'startGame' });
  };

  it('a player who left mid-game is absent automatically', () => {
    let s = table();
    expect(s.players.map(isAbsent)).toEqual([false, false]);
    s = gameReducer(s, { type: 'markOut', id: s.players[1].id, kind: 'even' });
    expect(s.players.map(isAbsent)).toEqual([false, true]);
    s = gameReducer(s, { type: 'markBack', id: s.players[1].id });
    expect(s.players.map(isAbsent)).toEqual([false, false]);
  });

  it('the manager can mark anyone absent, or present again', () => {
    let s = table();
    s = gameReducer(s, { type: 'setAbsent', id: s.players[0].id, absent: true });
    expect(s.players.map(isAbsent)).toEqual([true, false]);
    // Left mid-game but stayed to watch: marked present by hand.
    s = gameReducer(s, { type: 'markOut', id: s.players[1].id, kind: 'lost_all' });
    s = gameReducer(s, { type: 'setAbsent', id: s.players[1].id, absent: false });
    expect(s.players.map(isAbsent)).toEqual([true, false]);
  });
});

describe('cash paid during the night', () => {
  const table = () => {
    let s = gameReducer(initialState, { type: 'openTable', settings: DEFAULT_SETTINGS });
    s = gameReducer(seat(seat(seat(s, 'נדב'), 'תומר'), 'עומר'), { type: 'startGame' });
    return s;
  };
  const id = (s, name) => s.players.find((p) => p.name === name).id;

  it('records and removes cash', () => {
    let s = table();
    s = gameReducer(s, { type: 'addCash', from: id(s, 'נדב'), amount: 200 });
    expect(s.cash).toEqual([{ id: expect.any(String), from: id(s, 'נדב'), amount: 200 }]);
    s = gameReducer(s, { type: 'removeCash', id: s.cash[0].id });
    expect(s.cash).toEqual([]);
  });

  it('rejects cash from strangers or of no amount', () => {
    const s = table();
    for (const bad of [
      { from: 'nobody', amount: 50 },
      { from: id(s, 'נדב'), amount: 0 },
      { from: id(s, 'נדב'), amount: 2.5 },
    ]) {
      expect(gameReducer(s, { type: 'addCash', ...bad })).toBe(s);
    }
  });

  it('removing a player drops their cash entries', () => {
    let s = table();
    s = gameReducer(s, { type: 'addCash', from: id(s, 'נדב'), amount: 200 });
    s = gameReducer(s, { type: 'addCash', from: id(s, 'עומר'), amount: 20 });
    s = gameReducer(s, { type: 'removePlayer', id: id(s, 'נדב') });
    expect(s.cash.map((c) => c.amount)).toEqual([20]);
    expect(normalizeState({ players: [] }).cash).toEqual([]);
  });
});

describe('one source of truth per player (the last action wins)', () => {
  // Three players, 100 each, game on; net mode unless said otherwise.
  const game = (endMode = 'net') => ({ ...add(add(add(started, 'א', 0, 100), 'ב', 1, 100), 'ג', 2, 100), endMode });
  const b = (s) => s.players[1];
  const set = (s, amount) => gameReducer(s, { type: 'setFinal', id: b(s).id, amount });
  const out = (s, kind, chips) => gameReducer(s, { type: 'markOut', id: b(s).id, kind, chips });
  const back = (s) => gameReducer(s, { type: 'markBack', id: b(s).id });

  it('end-game value, back to the table, then he leaves: the exit wins', () => {
    let s = set(game(), 50); // +50 typed at the end
    s = out(s, 'even');
    expect(netOf(s, b(s))).toBe(0);
    expect(b(s).id in s.finals).toBe(false);
  });

  it('he left, then the end-game value changes: the exit follows it (strip and "על השולחן" too)', () => {
    let s = out(game(), 'amount', 100);
    s = set(s, 60); // +60 at the end
    expect(b(s).out).toEqual({ kind: 'amount', chips: 160 });
    expect(netOf(s, b(s))).toBe(60);
    expect(onTableTotal(s.players)).toBe(300 - 160);
    expect(b(s).id in s.finals).toBe(false);
    // 0 at the end = "הפסיד הכל"; his buy-ins = "מאוזן".
    s = set(s, -100);
    expect(b(s).out).toEqual({ kind: 'lost_all', chips: 0 });
    s = set(s, 0);
    expect(b(s).out).toEqual({ kind: 'even', chips: 100 });
  });

  it('in chips mode the end-game value is what he left with', () => {
    let s = out(game('chips'), 'lost_all');
    s = set(s, 250);
    expect(b(s).out).toEqual({ kind: 'amount', chips: 250 });
    expect(netOf(s, b(s))).toBe(150);
  });

  it('clearing the field of a player who left keeps his exit; a loss above his buy-ins is ignored', () => {
    let s = out(game(), 'amount', 40);
    expect(set(s, null)).toBe(s);
    expect(set(s, -150)).toBe(s);
    expect(netOf(s, b(s))).toBe(-60);
  });

  it('"חזר לשחק" clears everything: no exit, no result', () => {
    let s = set(out(game(), 'amount', 40), 20);
    s = back(s);
    expect(b(s).out).toBeNull();
    expect(netOf(s, b(s))).toBeNull();
    // A new end-game value counts normally afterwards.
    s = set(s, -30);
    expect(netOf(s, b(s))).toBe(-30);
  });

  it('end-game → back to the table → a re-buy: the typed result stays as typed', () => {
    let s = set(game(), -30); // net mode: "מינוס 30"
    s = gameReducer(s, { type: 'addBuyIn', id: b(s).id, amount: 50 });
    expect(netOf(s, b(s))).toBe(-30);
    let c = set(game('chips'), 70); // chips mode: "left with 70"
    c = gameReducer(c, { type: 'addBuyIn', id: b(c).id, amount: 50 });
    expect(netOf(c, b(c))).toBe(70 - 150);
  });

  it('adding and removing players after results were typed', () => {
    let s = set(game(), 20);
    s = add(s, 'ד', 3, 100);
    expect(netOf(s, s.players[3])).toBeNull(); // the newcomer has no result yet
    s = gameReducer(s, { type: 'removePlayer', id: b(s).id });
    expect(Object.keys(s.finals)).toEqual([]);
  });

  it('old saves with two different values for a leaver keep the end-game one', () => {
    const s = normalizeState({
      started: true,
      tableOpen: true,
      endMode: 'net',
      finals: { b: 40 },
      players: [
        { id: 'a', name: 'א', seat: 0, color: 0, buyIns: [100] },
        { id: 'b', name: 'ב', seat: 1, color: 1, buyIns: [100], out: { kind: 'amount', chips: 90 } },
      ],
    });
    expect(s.players[1].out).toEqual({ kind: 'amount', chips: 140 });
    expect(s.finals).toEqual({});
  });
});

describe('leaving mid-game frees the seat', () => {
  const full = () => {
    let s = started;
    for (let i = 0; i < MAX_PLAYERS; i++) s = add(s, 'p' + i, i, 50);
    return s;
  };
  const named = (s, name) => s.players.find((p) => p.name === name);

  it('a full table gets room for a new player when someone leaves', () => {
    let s = full();
    expect(add(s, 'חדש', 3, 50).players).toHaveLength(MAX_PLAYERS); // full: refused
    s = gameReducer(s, { type: 'markOut', id: named(s, 'p3').id, kind: 'lost_all' });
    expect(seatedPlayers(s.players)).toHaveLength(MAX_PLAYERS - 1);
    s = add(s, 'חדש', 3, 50);
    expect(s.players).toHaveLength(MAX_PLAYERS + 1);
    // Seated players hold seats 0..8 with no gaps; the one who left has none and stays in the game.
    expect(seatedPlayers(s.players).map((p) => p.seat).sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
    expect(named(s, 'p3').seat).toBeNull();
    expect(netOf(s, named(s, 'p3'))).toBe(-50);
  });

  it('"חזר לשחק" needs a free seat', () => {
    let s = full();
    const p3 = named(s, 'p3').id;
    s = gameReducer(s, { type: 'markOut', id: p3, kind: 'even' });
    s = add(s, 'חדש', 0, 50);
    expect(gameReducer(s, { type: 'markBack', id: p3 })).toBe(s); // table full: nothing happens
    s = gameReducer(s, { type: 'markOut', id: named(s, 'חדש').id, kind: 'lost_all' });
    s = gameReducer(s, { type: 'markBack', id: p3 });
    expect(s.players.find((p) => p.id === p3)).toMatchObject({ out: null, seat: MAX_PLAYERS - 1 });
  });

  it('old saves: players who left give up their seat and the rest close the gap', () => {
    const s = normalizeState({
      started: true,
      tableOpen: true,
      players: [
        { id: 'a', name: 'א', seat: 0, color: 0, buyIns: [50] },
        { id: 'b', name: 'ב', seat: 1, color: 1, buyIns: [50], out: { kind: 'lost_all', chips: 0 } },
        { id: 'c', name: 'ג', seat: 2, color: 2, buyIns: [50] },
      ],
    });
    expect(s.players.map((p) => p.seat)).toEqual([0, null, 1]);
  });

  it('"על השולחן" is the pot minus what players who left took; "חזר לשחק" puts it back', () => {
    let s = add(add(add(started, 'א', 0, 150), 'ב', 1, 150), 'ג', 2, 150);
    expect(potTotal(s.players)).toBe(450);
    expect(onTableTotal(s.players)).toBe(450);
    const b = s.players[1].id;
    s = gameReducer(s, { type: 'markOut', id: b, kind: 'amount', chips: 100 });
    expect(onTableTotal(s.players)).toBe(350);
    expect(potTotal(s.players)).toBe(450);
    s = gameReducer(s, { type: 'markBack', id: b });
    expect(onTableTotal(s.players)).toBe(450);
    // Lost everything: nothing leaves the table.
    s = gameReducer(s, { type: 'markOut', id: b, kind: 'lost_all' });
    expect(onTableTotal(s.players)).toBe(450);
  });

  it('a player who already left can have their exit changed directly', () => {
    let s = add(add(add(started, 'א', 0, 100), 'ב', 1, 100), 'ג', 2, 100);
    const b = s.players[1].id;
    s = gameReducer(s, { type: 'markOut', id: b, kind: 'amount', chips: 250 });
    expect(s.players.map((p) => p.seat)).toEqual([0, null, 1]);
    s = gameReducer(s, { type: 'markOut', id: b, kind: 'lost_all' });
    // Still seatless, nobody else moved, the result follows the new exit.
    expect(s.players.map((p) => p.seat)).toEqual([0, null, 1]);
    expect(s.players[1].out).toEqual({ kind: 'lost_all', chips: 0 });
    expect(netOf(s, s.players[1])).toBe(-100);
    s = gameReducer(s, { type: 'markOut', id: b, kind: 'amount', chips: 40 });
    expect(netOf(s, s.players[1])).toBe(-60);
  });

  it('removing a player who left moves nobody', () => {
    let s = add(add(add(started, 'א', 0, 100), 'ב', 1, 100), 'ג', 2, 100);
    s = gameReducer(s, { type: 'markOut', id: s.players[0].id, kind: 'lost_all' });
    expect(s.players.map((p) => p.seat)).toEqual([null, 0, 1]);
    s = gameReducer(s, { type: 'removePlayer', id: s.players[0].id });
    expect(s.players.map((p) => p.seat)).toEqual([0, 1]);
  });

  it('the exit with an amount shows a door', () => {
    expect(EXITS.amount.icon).toBe('🚪');
  });
});

describe('leaving mid-game', () => {
  const game = (mode = 'net') => {
    let s = { ...add(add(started, 'א', 0, 100), 'ב', 1, 50), endMode: mode };
    s = gameReducer(s, { type: 'addBuyIn', id: s.players[0].id, amount: 100 });
    return s;
  };
  const out = (s, kind, chips) => gameReducer(s, { type: 'markOut', id: s.players[0].id, kind, chips });

  it('"הפסיד הכל" leaves with 0 and prefills the result', () => {
    const s = out(game(), 'lost_all');
    expect(s.players[0].out).toEqual({ kind: 'lost_all', chips: 0 });
    expect(netOf(s, s.players[0])).toBe(-200);
  });

  it('"מאוזן" leaves with what they put in', () => {
    const s = out(game('chips'), 'even');
    expect(s.players[0].out).toEqual({ kind: 'even', chips: 200 });
    expect(s.players[0].out.chips).toBe(200); // the exit is the result (no copy in finals)
    expect(netOf(s, s.players[0])).toBe(0);
  });

  it('"יצא עם סכום" keeps the typed amount, in either end mode', () => {
    const s = out(game(), 'amount', 260);
    expect(netOf(s, s.players[0])).toBe(60);
    expect(netOf(gameReducer(s, { type: 'setEndMode', mode: 'chips' }), s.players[0])).toBe(60);
  });

  it('frees the seat, gets no buy-ins while out, and "חזר לשחק" undoes it', () => {
    let s = out(game(), 'lost_all');
    // The seat is free and the player after him moved up.
    expect(s.players[0].seat).toBeNull();
    expect(s.players[1].seat).toBe(0);
    s = gameReducer(s, { type: 'addBuyIn', id: s.players[0].id, amount: 50 });
    expect(totalIn(s.players[0])).toBe(200);
    s = gameReducer(s, { type: 'markBack', id: s.players[0].id });
    expect(s.players[0].out).toBeNull();
    // Back at the end of the table.
    expect(s.players[0].seat).toBe(1);
    expect(s.finals).toEqual({});
    s = gameReducer(s, { type: 'addBuyIn', id: s.players[0].id, amount: 50 });
    expect(totalIn(s.players[0])).toBe(250);
  });

  it('ignores an unknown exit kind', () => {
    const s = game();
    expect(out(s, 'flew', 5)).toBe(s);
  });
});

describe('boxCount', () => {
  const players = [
    { id: 'a', buyIns: [100, 100] },
    { id: 'b', buyIns: [100] },
    { id: 'c', buyIns: [100, 50], out: { kind: 'amount', chips: 80 } },
  ];

  it('compares the counted chips to what should be on the table (minus what leavers took)', () => {
    expect(boxCount(players, 370)).toEqual({ expected: 370, counted: 370, gap: 0 });
  });

  it('shows money missing or extra', () => {
    expect(boxCount(players, 320).gap).toBe(-50);
    expect(boxCount(players, 420).gap).toBe(50);
  });
});
