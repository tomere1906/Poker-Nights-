// "🃏 יומן ידיים": recording one hand, step by step. Pure functions, no UI.
//
// A hand is its setup plus a list of events; everything else (whose turn it
// is, the pot, which street, what's allowed) is derived by replaying the
// events, so "חזור צעד" is just dropping the last event.
//
//   setup:  { blinds: { sb, bb }, players: [{ id, name, color }] in seat order
//           (clockwise, everyone at the table), inHand: [ids] who played the
//           hand (the others are out from the start, but still post a blind),
//           dealer: id (anyone at the table), me: id | null,
//           myStack: my chips at the start of the hand, or null }
//   events: { t: 'mine', cards: ['As','Kd'] }            my two cards
//           { t: 'act', player, kind, to?, covers? }     an action
//              kind: fold | check | call | bet | raise | allin
//              to: for bet / raise / allin, the player's total bet on this
//                  street after the action ("raise to 300"), in chips
//              covers: on an opponent's all-in: true = their stack covers
//                  mine ("מכסה אותי"), false = it doesn't, null = unknown
//           { t: 'board', cards: [...] }                 flop (3), turn (1), river (1)
//           { t: 'shown', player, cards: [..2] }         a player's cards (shown, or known; any time)
//           { t: 'won', winners: [ids] }                 who took the pot (2+ = split)
//           { t: 'runs', count }                         everyone's all-in: run it 1-3 times
//           { t: 'board', run: k, cards }                run k's own cards (what was still missing)
//           { t: 'won', run: k, winners }                who took run k (each run is pot / runs)
// No side pots: an all-in is recorded as is, the winners are picked by hand.

export const RANKS = ['A', 'K', 'Q', 'J', 'T', '9', '8', '7', '6', '5', '4', '3', '2'];
export const SUITS = ['s', 'h', 'd', 'c'];
export const SUIT_SYMBOL = { s: '♠', h: '♥', d: '♦', c: '♣' };
export const RED_SUITS = new Set(['h', 'd']);
export const STREETS = ['preflop', 'flop', 'turn', 'river'];
export const STREET_NAMES = { preflop: 'פרי־פלופ', flop: 'פלופ', turn: 'טרן', river: 'ריבר' };

export function isCard(card) {
  return typeof card === 'string' && card.length === 2 && RANKS.includes(card[0]) && SUITS.includes(card[1]);
}

// "A♠", "T♥" shown as "10♥".
export function cardLabel(card) {
  if (!isCard(card)) return '?';
  return (card[0] === 'T' ? '10' : card[0]) + SUIT_SYMBOL[card[1]];
}

// Every card already used in the hand (so the picker can't pick it twice).
export function usedCards(events) {
  const used = new Set();
  for (const e of events) for (const c of e.cards ?? []) used.add(c);
  return used;
}

// Small blind, big blind and who acts first, from the dealer. Heads-up: the
// dealer is the small blind, acts first before the flop and last after it.
export function positions(setup) {
  const ids = setup.players.map((p) => p.id);
  const n = ids.length;
  const d = Math.max(0, ids.indexOf(setup.dealer));
  const at = (k) => ids[(d + k) % n];
  if (n === 2) return { sb: at(0), bb: at(1), firstPreflop: at(0), firstPostflop: at(1) };
  return { sb: at(1), bb: at(2), firstPreflop: at(3 % n), firstPostflop: at(1) };
}

// Replays the events: the state of the hand right now.
export function handState(setup, events) {
  const ids = setup.players.map((p) => p.id);
  const pos = positions(setup);
  const total = Object.fromEntries(ids.map((id) => [id, 0]));
  const folded = new Set(setup.inHand ? ids.filter((id) => !setup.inHand.includes(id)) : []);
  const allIn = new Set();
  const board = [];
  const shown = {};
  let mine = null;
  let winners = null;
  let mineHidden = false;
  let runs = null;
  const runBoards = [];
  const runWinners = [];
  let street = 'preflop';
  let committed = {};
  let currentBet = 0;
  let pending = new Set();
  let lastActor = null;
  const lines = { preflop: [], flop: [], turn: [], river: [] };

  const live = () => ids.filter((id) => !folded.has(id));
  const canAct = () => ids.filter((id) => !folded.has(id) && !allIn.has(id));
  const put = (id, to) => {
    const add = Math.max(0, to - (committed[id] ?? 0));
    committed[id] = to;
    total[id] += add;
  };
  function startStreet(name) {
    street = name;
    committed = Object.fromEntries(ids.map((id) => [id, 0]));
    currentBet = 0;
    lastActor = null;
    if (name === 'preflop') {
      put(pos.sb, setup.blinds.sb);
      put(pos.bb, setup.blinds.bb);
      currentBet = setup.blinds.bb;
    }
    pending = new Set(canAct());
  }
  startStreet('preflop');

  for (const e of events) {
    if (e.t === 'mine') {
      mine = e.cards ?? null;
      mineHidden = Boolean(e.hidden);
    }
    else if (e.t === 'shown') shown[e.player] = e.cards;
    else if (e.t === 'runs') runs = e.count;
    else if (e.t === 'won' && e.run != null) runWinners[e.run] = e.winners;
    else if (e.t === 'won') winners = e.winners;
    else if (e.t === 'board' && e.run != null) runBoards[e.run] = e.cards;
    else if (e.t === 'board') {
      board.push(...e.cards);
      startStreet(board.length >= 5 ? 'river' : board.length === 4 ? 'turn' : 'flop');
    } else if (e.t === 'act') {
      const id = e.player;
      lines[street].push(e);
      lastActor = id;
      if (e.kind === 'fold') {
        folded.add(id);
        pending.delete(id);
      } else if (e.kind === 'check') {
        pending.delete(id);
      } else if (e.kind === 'call') {
        put(id, currentBet);
        pending.delete(id);
      } else {
        // bet / raise / allin: the player's street total becomes `to`.
        put(id, e.to);
        if (e.kind === 'allin') allIn.add(id);
        if (e.to > currentBet) {
          currentBet = e.to;
          pending = new Set(canAct().filter((p) => p !== id));
        } else pending.delete(id);
      }
    }
  }

  // Whose turn: the next player (in seat order) still to act on this street.
  let toAct = null;
  const stillIn = live();
  const handOver = stillIn.length <= 1;
  if (!handOver && pending.size > 0 && !(canAct().length === 1 && (committed[canAct()[0]] ?? 0) >= currentBet)) {
    const start = lastActor ?? (street === 'preflop' ? prevOf(ids, pos.firstPreflop) : prevOf(ids, pos.firstPostflop));
    const from = ids.indexOf(start);
    for (let k = 1; k <= ids.length; k++) {
      const id = ids[(from + k) % ids.length];
      if (pending.has(id)) {
        toAct = id;
        break;
      }
    }
  }
  const bettingDone = toAct === null;
  const nextBoard = !handOver && bettingDone && board.length < 5 ? (board.length === 0 ? 3 : 1) : 0;
  // Everyone left is all-in (at most one can still act and nobody has to):
  // the rest of the board can be run more than once.
  const runout = !handOver && bettingDone && board.length < 5 && allIn.size > 0 && canAct().length <= 1;
  const multi = runs > 1;
  const pendingRunBoard = multi ? Array.from({ length: runs }, (_, k) => k).find((k) => !runBoards[k]) ?? null : null;
  const pendingRunWin = multi && pendingRunBoard === null ? Array.from({ length: runs }, (_, k) => k).find((k) => !runWinners[k]) ?? null : null;

  return {
    street,
    board,
    mine,
    shown,
    mineHidden, // shared without the cards: mine are face down
    winners,
    folded,
    allIn,
    pot: Object.values(total).reduce((s, v) => s + v, 0),
    total,
    committed,
    currentBet,
    toAct,
    toCall: toAct ? currentBet - (committed[toAct] ?? 0) : 0,
    // My chips still behind (when I gave my stack), else null.
    myLeft: setup.me && setup.myStack > 0 ? Math.max(0, setup.myStack - total[setup.me]) : null,
    live: stillIn,
    handOver,
    nextBoard, // how many board cards to pick next (0 = none)
    showdown: !handOver && bettingDone && board.length === 5,
    done: multi ? pendingRunBoard === null && pendingRunWin === null : winners !== null,
    runout,
    runs: runs ?? 1,
    runBoards,
    runWinners,
    pendingRunBoard, // the run whose cards are picked next (null = none)
    pendingRunWin, // the run whose winner is picked next (null = none)
    lines,
    positions: pos,
  };
}

function prevOf(ids, id) {
  const i = ids.indexOf(id);
  return ids[(i - 1 + ids.length) % ids.length];
}

// What the player to act may do now.
export function legalActions(state) {
  if (!state.toAct) return [];
  if (state.toCall > 0) return ['fold', 'call', 'raise', 'allin'];
  // The big blind's option before the flop: there's already a bet, so it's a raise.
  return ['check', state.currentBet > 0 ? 'raise' : 'bet', 'allin'];
}

// The next step of the recording: 'mine' (my cards), 'act', 'board', 'won', 'done'.
export function nextStep(setup, events) {
  const s = handState(setup, events);
  if (s.done) return 'done';
  if (setup.me && !s.mine && !events.some((e) => e.t === 'mine')) return 'mine';
  if (s.toAct) return 'act';
  if (s.runout && !events.some((e) => e.t === 'runs')) return 'runs';
  if (s.runs > 1) return s.pendingRunBoard !== null ? 'runboard' : 'won';
  if (s.nextBoard) return 'board';
  return 'won';
}

// Checks an action before it's added; returns a Hebrew problem or null.
export function actionProblem(state, action) {
  if (action.player !== state.toAct) return 'זה לא התור של השחקן הזה';
  if (!legalActions(state).includes(action.kind)) return 'הפעולה הזו לא אפשרית עכשיו';
  if (['bet', 'raise'].includes(action.kind)) {
    if (!Number.isFinite(action.to) || action.to <= 0) return 'הקלד סכום';
    if (action.to <= state.currentBet) return `הסכום צריך להיות יותר מ־${state.currentBet}`;
  }
  if (action.kind === 'allin' && (!Number.isFinite(action.to) || action.to <= (state.committed[action.player] ?? 0))) {
    return 'הקלד את סכום האול־אין';
  }
  return null;
}

// The hand as a story, one line per street (Hebrew).
// Cards in a Hebrew sentence: kept left-to-right as a group ("A♠ K♦").
const cardsText = (cards) => '\u2066' + cards.map(cardLabel).join(' ') + '\u2069';

// mine: false when someone else reads it (a shared hand): the author is named.
export function handStory(setup, events, { mine = true } = {}) {
  const s = handState(setup, events);
  const me = mine ? setup.me : null;
  const name = (id) => (id === me ? 'אני' : setup.players.find((p) => p.id === id)?.name ?? 'שחקן');
  const myCards = me || !setup.me ? 'הקלפים שלי' : `הקלפים של ${name(setup.me)}`;
  const say = (e) => {
    const who = name(e.player);
    if (e.kind === 'fold') return `${who} פולד`;
    if (e.kind === 'check') return `${who} צ׳ק`;
    if (e.kind === 'call') return `${who} קול`;
    if (e.kind === 'bet') return `${who} הימר ${e.to}`;
    if (e.kind === 'raise') return `${who} רייז ל־${e.to}`;
    const cover = e.covers === true ? ' (מכסה אותי)' : e.covers === false ? ' (לא מכסה אותי)' : '';
    return `${who} אול־אין ${e.to}${cover}`;
  };
  const out = [];
  const dealer = name(setup.dealer);
  out.push(`בליינדים ${setup.blinds.sb}/${setup.blinds.bb} · דילר: ${dealer}`);
  if (s.mine) out.push(`${myCards}: ${cardsText(s.mine)}`);
  else if (s.mineHidden) out.push(`${myCards}: מוסתרים 🙈`);
  const boards = { flop: s.board.slice(0, 3), turn: s.board.slice(3, 4), river: s.board.slice(4, 5) };
  for (const st of STREETS) {
    const cards = st === 'preflop' || !boards[st].length ? '' : cardsText(boards[st]);
    if (st !== 'preflop' && !cards) continue;
    const acts = s.lines[st].map(say).join(', ');
    out.push(`${STREET_NAMES[st]}${cards ? ` (${cards})` : ''}: ${acts || 'בלי פעולות'}`);
  }
  for (const [id, cards] of Object.entries(s.shown)) out.push(`${name(id)} ${s.folded.has(id) ? 'החזיק' : 'הראה'} ${cardsText(cards)}`);
  if (s.runs > 1) {
    const share = Math.floor(s.pot / s.runs);
    out.push(`רצנו ${s.runs} פעמים (${share} כל ריצה)`);
    s.runBoards.forEach((cards, k) => {
      const who = s.runWinners[k];
      out.push(`ריצה ${k + 1}${cards ? ` (${cardsText(cards)})` : ''}${who?.length ? `: ${winText(who, share, name, me)}` : ''}`);
    });
  } else if (s.winners?.length) {
    out.push(`🏆 ${winText(s.winners, s.pot, name, me)}`);
  }
  return out;
}

// "לקחתי קופה של 600" / "עידו לקח…" / "עידו ואני חילקנו קופה של 600 · 300 לכל אחד".
export function winText(winners, pot, name, me) {
  if (winners.length === 1) return winners[0] === me ? `לקחתי קופה של ${pot}` : `${name(winners[0])} לקח קופה של ${pot}`;
  const withMe = winners.includes(me);
  const names = [...winners.filter((id) => id !== me).map(name), ...(withMe ? ['אני'] : [])];
  const list = names.slice(0, -1).join(', ') + ' ו' + names[names.length - 1];
  return `${list} ${withMe ? 'חילקנו' : 'חילקו'} קופה של ${pot} · ${Math.floor(pot / winners.length)} לכל אחד`;
}

// The steps to share "without the cards": my cards become face down, and the
// cards I knew of others are left out. The full steps stay with the author.
export function withoutCards(events) {
  return events.filter((e) => e.t !== 'shown').map((e) => (e.t === 'mine' ? { t: 'mine', hidden: true } : e));
}
