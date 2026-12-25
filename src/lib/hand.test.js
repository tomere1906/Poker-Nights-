import { describe, expect, it } from 'vitest';
import { actionProblem, cardLabel, handState, handStory, isCard, legalActions, nextStep, positions, usedCards } from './hand.js';

const players = [
  { id: 'a', name: 'דניאל' },
  { id: 'b', name: 'נועה' },
  { id: 'c', name: 'רון' },
  { id: 'd', name: 'מאיה' },
];
const setup = { blinds: { sb: 50, bb: 100 }, players, dealer: 'a', me: 'b' };
const act = (player, kind, to) => ({ t: 'act', player, kind, ...(to ? { to } : {}) });

describe('hand recording', () => {
  it('knows the blinds and who acts first from the dealer', () => {
    expect(positions(setup)).toEqual({ sb: 'b', bb: 'c', firstPreflop: 'd', firstPostflop: 'b' });
    // Heads-up: the dealer is the small blind.
    expect(positions({ ...setup, players: players.slice(0, 2) })).toEqual({ sb: 'a', bb: 'b', firstPreflop: 'a', firstPostflop: 'b' });
  });

  it('starts with my cards, then the player after the big blind', () => {
    expect(nextStep(setup, [])).toBe('mine');
    const s = handState(setup, [{ t: 'mine', cards: ['As', 'Kd'] }]);
    expect(s.pot).toBe(150);
    expect(s.toAct).toBe('d');
    expect(s.toCall).toBe(100);
    expect(legalActions(s)).toEqual(['fold', 'call', 'raise', 'allin']);
  });

  it('plays a whole hand: raise, calls, flop, bet, fold, showdown', () => {
    const ev = [
      { t: 'mine', cards: ['As', 'Kd'] },
      act('d', 'raise', 300), act('a', 'fold'), act('b', 'call'), act('c', 'call'),
    ];
    let s = handState(setup, ev);
    expect(s.pot).toBe(900);
    expect(s.toAct).toBe(null);
    expect(nextStep(setup, ev)).toBe('board');
    expect(s.nextBoard).toBe(3);

    ev.push({ t: 'board', cards: ['Ah', '7c', '2d'] });
    s = handState(setup, ev);
    expect(s.street).toBe('flop');
    expect(s.toAct).toBe('b'); // first after the dealer who's still in
    expect(legalActions(s)).toEqual(['check', 'bet', 'allin']);

    ev.push(act('b', 'bet', 400), act('c', 'fold'), act('d', 'call'));
    ev.push({ t: 'board', cards: ['9s'] }, act('b', 'check'), act('d', 'check'));
    ev.push({ t: 'board', cards: ['Qh'] }, act('b', 'check'), act('d', 'check'));
    s = handState(setup, ev);
    expect(s.showdown).toBe(true);
    expect(nextStep(setup, ev)).toBe('won');
    expect(s.pot).toBe(1700);

    ev.push({ t: 'shown', player: 'd', cards: ['Kc', 'Kh'] }, { t: 'won', winners: ['b'] });
    expect(nextStep(setup, ev)).toBe('done');
    const story = handStory(setup, ev).join('\n').replace(/[\u2066-\u2069]/g, '');
    expect(story).toContain('הקלפים שלי: A♠ K♦');
    expect(story).toContain('מאיה רייז ל־300');
    expect(story).toContain('אני הימר 400');
    expect(story).toContain('מאיה הראה K♣ K♥');
    expect(story).toContain('🏆 לקחתי קופה של 1700');
  });

  it('gives the big blind the option when everyone just calls', () => {
    const s = handState(setup, [{ t: 'mine', cards: ['2s', '2d'] }, act('d', 'call'), act('a', 'call'), act('b', 'call')]);
    expect(s.toAct).toBe('c');
    expect(legalActions(s)).toEqual(['check', 'raise', 'allin']);
  });

  it('ends the hand when everyone else folds', () => {
    const ev = [{ t: 'mine', cards: ['As', 'Ad'] }, act('d', 'fold'), act('a', 'fold'), act('b', 'raise', 300), act('c', 'fold')];
    const s = handState(setup, ev);
    expect(s.handOver).toBe(true);
    expect(nextStep(setup, ev)).toBe('won');
  });

  it('an all-in re-opens the betting; once all-in, no more actions, just the board', () => {
    const ev = [{ t: 'mine', cards: ['Qs', 'Qd'] }, act('d', 'fold'), act('a', 'fold'), act('b', 'raise', 300), { t: 'act', player: 'c', kind: 'allin', to: 1200, covers: true }];
    let s = handState(setup, ev);
    expect(s.toAct).toBe('b');
    expect(legalActions(s)).toContain('call');
    ev.push(act('b', 'call'));
    s = handState(setup, ev);
    expect(s.toAct).toBe(null);
    expect(s.pot).toBe(2400);
    expect(s.nextBoard).toBe(3);
    ev.push({ t: 'board', cards: ['2c', '3c', '4c'] });
    expect(handState(setup, ev).toAct).toBe(null); // nobody left to bet against
    expect(handStory(setup, ev).join(' ').replace(/[\u2066-\u2069]/g, '')).toContain('רון אול־אין 1200 (מכסה אותי)');
  });

  it('"חזור צעד" is dropping the last event', () => {
    const ev = [{ t: 'mine', cards: ['As', 'Kd'] }, act('d', 'raise', 300)];
    expect(handState(setup, ev.slice(0, -1)).toAct).toBe('d');
  });

  it('refuses impossible actions, in Hebrew', () => {
    const s = handState(setup, [{ t: 'mine', cards: ['As', 'Kd'] }]);
    expect(actionProblem(s, { player: 'a', kind: 'call' })).toBe('זה לא התור של השחקן הזה');
    expect(actionProblem(s, { player: 'd', kind: 'check' })).toBe('הפעולה הזו לא אפשרית עכשיו');
    expect(actionProblem(s, { player: 'd', kind: 'raise', to: 100 })).toBe('הסכום צריך להיות יותר מ־100');
    expect(actionProblem(s, { player: 'd', kind: 'raise', to: 300 })).toBeNull();
  });

  it('cards: labels, validity, no card twice', () => {
    expect(cardLabel('Th')).toBe('10♥');
    expect(isCard('Xs')).toBe(false);
    expect([...usedCards([{ t: 'mine', cards: ['As', 'Kd'] }, { t: 'board', cards: ['2c', '3c', '4c'] }])]).toEqual(['As', 'Kd', '2c', '3c', '4c']);
  });

  it('the dealer (and the blinds) can be players who weren\'t in the hand', () => {
    // 5 at the table, the dealer and the small blind sat it out.
    const five = [...players, { id: 'e', name: 'שירה' }];
    const s = handState({ blinds: { sb: 50, bb: 100 }, players: five, inHand: ['c', 'd', 'e'], dealer: 'a', me: 'd' }, [{ t: 'mine', cards: ['9s', '9d'] }]);
    expect(s.pot).toBe(150); // the small blind's 50 stays in the pot
    expect(s.toAct).toBe('d'); // after the big blind (c)
    expect(s.live).toEqual(['c', 'd', 'e']);
  });

  it('knows how much I have left when I gave my stack', () => {
    const s = handState({ ...setup, myStack: 1000 }, [{ t: 'mine', cards: ['As', 'Kd'] }, act('d', 'raise', 300), act('a', 'fold'), act('b', 'call')]);
    expect(s.myLeft).toBe(700);
    expect(handState(setup, []).myLeft).toBeNull();
  });
});

describe('split pots and running it more than once', () => {
  const two = [{ t: 'mine', cards: ['As', 'Kd'] }, act('d', 'fold'), act('a', 'fold'), { t: 'act', player: 'b', kind: 'allin', to: 300 }, act('c', 'call')];
  const strip = (lines) => lines.join('\n').replace(/[\u2066-\u2069]/g, '');

  it('a split pot names everyone and each share', () => {
    const ev = [...two, { t: 'board', cards: ['2c', '3c', '4c'] }, { t: 'board', cards: ['5d'] }, { t: 'board', cards: ['9h'] }, { t: 'won', winners: ['c', 'b'] }];
    expect(strip(handStory(setup, ev))).toContain('רון ואני חילקנו קופה של 600 · 300 לכל אחד');
    const ev2 = [...ev.slice(0, -1), { t: 'won', winners: ['c', 'd'] }];
    expect(strip(handStory(setup, ev2))).toContain('רון ומאיה חילקו קופה של 600');
  });

  it('when everyone is all-in, asks how many times to run it', () => {
    expect(nextStep(setup, two)).toBe('runs');
    // Once: the usual board.
    expect(nextStep(setup, [...two, { t: 'runs', count: 1 }])).toBe('board');
  });

  it('runs it three times from before the flop: three full boards, a winner each', () => {
    const ev = [...two, { t: 'runs', count: 3 }];
    let s = handState(setup, ev);
    expect(nextStep(setup, ev)).toBe('runboard');
    expect(s.pendingRunBoard).toBe(0);
    ev.push({ t: 'board', run: 0, cards: ['2c', '3c', '4c', '5c', '6c'] });
    ev.push({ t: 'board', run: 1, cards: ['2d', '3d', '4d', '5d', '6d'] });
    ev.push({ t: 'board', run: 2, cards: ['2h', '3h', '4h', '5h', '6h'] });
    s = handState(setup, ev);
    expect(nextStep(setup, ev)).toBe('won');
    expect(s.pendingRunWin).toBe(0);
    ev.push({ t: 'won', run: 0, winners: ['b'] }, { t: 'won', run: 1, winners: ['c'] }, { t: 'won', run: 2, winners: ['b'] });
    expect(nextStep(setup, ev)).toBe('done');
    const story = strip(handStory(setup, ev));
    expect(story).toContain('רצנו 3 פעמים (200 כל ריצה)');
    expect(story).toContain('ריצה 2 (2♦ 3♦ 4♦ 5♦ 6♦): רון לקח קופה של 200');
  });

  it('runs it twice from the flop: the flop stays, only the turn and river run', () => {
    const ev = [{ t: 'mine', cards: ['As', 'Kd'] }, act('d', 'fold'), act('a', 'fold'), act('b', 'call'), act('c', 'check'), { t: 'board', cards: ['2c', '3c', '4c'] }];
    ev.push({ t: 'act', player: 'b', kind: 'allin', to: 500 }, act('c', 'call'), { t: 'runs', count: 2 });
    const s = handState(setup, ev);
    expect(s.board).toEqual(['2c', '3c', '4c']);
    expect(s.pendingRunBoard).toBe(0);
    expect(5 - s.board.length).toBe(2);
  });
});

describe('known cards', () => {
  it('a folded player\'s known cards read as held, a shown hand as shown', () => {
    const ev = [{ t: 'mine', cards: ['As', 'Kd'] }, { t: 'shown', player: 'd', cards: ['7c', '7h'] }, act('d', 'fold')];
    const story = handStory(setup, ev).join('\n').replace(/[\u2066-\u2069]/g, '');
    expect(story).toContain('מאיה החזיק 7♣ 7♥');
    expect(nextStep(setup, ev)).toBe('act');
  });
});

describe('sharing without the cards', () => {
  it('drops every card, keeps the actions, and names the author for others', async () => {
    const { withoutCards } = await import('./hand.js');
    const ev = [{ t: 'mine', cards: ['As', 'Kd'] }, { t: 'shown', player: 'd', cards: ['7c', '7h'] }, act('d', 'fold'), act('a', 'fold'), act('b', 'call'), act('c', 'check')];
    const hidden = withoutCards(ev);
    expect(JSON.stringify(hidden)).not.toMatch(/As|Kd|7c|7h/);
    expect(hidden.filter((e) => e.t === 'act')).toHaveLength(4);
    const s = handState(setup, hidden);
    expect(s.mine).toBeNull();
    expect(s.mineHidden).toBe(true);
    expect(nextStep(setup, hidden)).toBe('board');
    const story = handStory(setup, hidden, { mine: false }).join('\n');
    expect(story).toContain('הקלפים של נועה: מוסתרים');
    expect(story).not.toContain('אני');
  });
});
