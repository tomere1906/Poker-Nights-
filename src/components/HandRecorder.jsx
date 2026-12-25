import { useMemo, useState } from 'react';
import Avatar from './Avatar.jsx';
import PlayerName from './PlayerName.jsx';
import CardPicker, { PlayingCard } from './CardPicker.jsx';
import { STREET_NAMES, actionProblem, cardLabel, handState, handStory, legalActions, nextStep, usedCards } from '../lib/hand.js';
import { lastBlinds, rememberBlinds, rememberMeName } from '../lib/handStore.js';

const ACTION_LABELS = { fold: 'פולד', check: 'צ׳ק', call: 'קול', bet: 'הימור', raise: 'רייז', allin: 'אול־אין' };
const ACTION_STYLES = {
  fold: 'bg-slate-800 text-slate-300',
  check: 'bg-slate-700 text-slate-100',
  call: 'bg-sky-500/20 text-sky-100 ring-1 ring-sky-400/40',
  bet: 'bg-amber-300 text-slate-900',
  raise: 'bg-amber-300 text-slate-900',
  allin: 'bg-rose-500 text-white',
};

function Chip({ active, onClick, children }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`flex max-w-full items-center gap-2 rounded-2xl px-3 py-2 text-sm font-bold transition active:scale-95 ${
        active ? 'bg-amber-300 text-slate-900' : 'bg-slate-800 text-slate-200'
      }`}
    >
      {children}
    </button>
  );
}

// Step 1: blinds, who was in the hand, the dealer, and which one is me.
function HandSetup({ players, meId, onStart, onClose }) {
  const [blinds, setBlinds] = useState(lastBlinds);
  // Nobody is marked at first (only me, when known): mark who was in.
  const [inHand, setInHand] = useState(() => (meId && players.some((p) => p.id === meId) ? [meId] : []));
  const [dealer, setDealer] = useState(null);
  const [me, setMe] = useState(meId);
  const [stack, setStack] = useState('');
  const chosen = players.filter((p) => inHand.includes(p.id));
  const ready = chosen.length >= 2 && dealer && blinds.sb > 0 && blinds.bb >= blinds.sb;

  const toggle = (id) => setInHand((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]));
  const amount = (key) => (
    <input
      type="text"
      inputMode="numeric"
      autoComplete="off"
      value={blinds[key] || ''}
      onChange={(e) => setBlinds({ ...blinds, [key]: Number(e.target.value.replace(/\D/g, '')) || 0 })}
      className="w-full rounded-2xl bg-slate-800 px-4 py-3 text-center text-lg font-bold outline-none ring-1 ring-white/10 focus:ring-amber-300/60"
    />
  );

  return (
    <div className="space-y-5">
      <section>
        <p className="mb-2 font-bold">בליינדים (בצ׳יפים)</p>
        <div className="flex items-center gap-2" dir="ltr">
          {amount('sb')}
          <span className="text-slate-500">/</span>
          {amount('bb')}
        </div>
      </section>
      <section>
        <p className="mb-2 font-bold">מי היה ביד?</p>
        <div className="flex flex-wrap gap-2">
          {players.map((p) => (
            <Chip key={p.id} active={inHand.includes(p.id)} onClick={() => toggle(p.id)}>
              <Avatar player={{ ...p, out: null }} size="h-7 w-7 text-xs" />
              <PlayerName name={p.name} />
            </Chip>
          ))}
        </div>
      </section>
      <section>
        <p className="font-bold">מי הדילר? 🔘</p>
        <p className="mb-2 text-xs text-slate-500">גם אם הוא לא היה ביד: לפיו יודעים מי מדבר ראשון</p>
        <div className="flex flex-wrap gap-2">
          {players.map((p) => (
            <Chip key={p.id} active={dealer === p.id} onClick={() => setDealer(p.id)}>
              <PlayerName name={p.name} />
            </Chip>
          ))}
        </div>
      </section>
      <section>
        <p className="mb-2 font-bold">מי אתה?</p>
        <div className="flex flex-wrap gap-2">
          {chosen.map((p) => (
            <Chip key={p.id} active={me === p.id} onClick={() => setMe(p.id)}>
              <PlayerName name={p.name} />
            </Chip>
          ))}
          <Chip active={!me || !inHand.includes(me)} onClick={() => setMe(null)}>
            לא הייתי ביד
          </Chip>
        </div>
      </section>
      {me && inHand.includes(me) && (
        <section>
          <p className="font-bold">הסטאק שלי בתחילת היד</p>
          <p className="mb-2 text-xs text-slate-500">לא חובה. עם זה סכום האול־אין מתמלא לבד</p>
          <input
            type="text"
            inputMode="numeric"
            autoComplete="off"
            value={stack}
            onChange={(e) => setStack(e.target.value.replace(/\D/g, ''))}
            className="w-full rounded-2xl bg-slate-800 px-4 py-3 text-center text-lg font-bold outline-none ring-1 ring-white/10 focus:ring-amber-300/60"
          />
        </section>
      )}
      <button
        type="button"
        disabled={!ready}
        onClick={() => {
          rememberBlinds(blinds);
          const mine = me && inHand.includes(me) ? me : null;
          if (mine) rememberMeName(players.find((p) => p.id === mine)?.name);
          onStart({ blinds, players, inHand: chosen.map((p) => p.id), dealer, me: mine, myStack: mine ? Number(stack) || null : null });
        }}
        className="w-full rounded-2xl bg-emerald-400 py-4 text-lg font-extrabold text-slate-900 transition active:scale-[0.98] disabled:opacity-40"
      >
        {ready ? 'התחל לרשום ▶' : chosen.length < 2 ? 'בחר לפחות שני שחקנים' : 'בחר דילר'}
      </button>
      <button type="button" onClick={onClose} className="w-full py-2 text-sm text-slate-400">
        ביטול
      </button>
    </div>
  );
}

// An amount for bet / raise / all-in, with quick buttons.
function AmountPad({ kind, state, onConfirm, onCancel, askCovers, me }) {
  // What I can put in at most this street (when my stack is known).
  const myMax = me && state.myLeft !== null ? (state.committed[me] ?? 0) + state.myLeft : null;
  const [value, setValue] = useState(kind === 'allin' && state.toAct === me && myMax ? String(myMax) : '');
  const [covers, setCovers] = useState(null);
  const to = Number(value) || 0;
  const base = Math.max(state.currentBet, 1);
  const quick =
    kind === 'allin'
      ? []
      : kind === 'bet'
        ? [Math.round(state.pot / 2), Math.round((state.pot * 2) / 3), state.pot]
        : [base * 2, base * 3, base + state.pot];
  const problem = actionProblem(state, { player: state.toAct, kind, to });
  return (
    <div className="space-y-3 rounded-3xl bg-slate-800/70 p-3">
      <p className="text-sm font-bold">
        {kind === 'allin' ? 'אול־אין: כמה בסך הכל ברחוב הזה?' : kind === 'bet' ? 'הימור של כמה?' : 'רייז ל־כמה? (הסכום הכולל)'}
      </p>
      <input
        type="text"
        inputMode="numeric"
        autoComplete="off"
        autoFocus
        value={value}
        onChange={(e) => setValue(e.target.value.replace(/\D/g, ''))}
        className="w-full rounded-2xl bg-slate-950/60 px-4 py-3 text-center text-2xl font-extrabold outline-none ring-1 ring-white/10 focus:ring-amber-300/60"
      />
      {quick.length > 0 && (
        <div className="flex gap-2">
          {quick
            .filter((q) => q > state.currentBet)
            .map((q, i) => (
              <button key={i} type="button" onClick={() => setValue(String(q))} className="flex-1 rounded-xl bg-slate-950/60 py-2 text-sm font-bold">
                {kind === 'bet' ? ['½ קופה', '⅔ קופה', 'קופה'][i] : ['×2', '×3', 'קופה'][i]} · {q}
              </button>
            ))}
        </div>
      )}
      {askCovers && (
        <div className="flex gap-2">
          {[
            [true, 'מכסה אותי'],
            [false, 'לא מכסה אותי'],
          ].map(([v, label]) => (
            <button
              key={label}
              type="button"
              aria-pressed={covers === v}
              onClick={() => {
                setCovers(covers === v ? null : v);
                // Their all-in covers me: what matters is what I have.
                if (v && covers !== v && myMax) setValue(String(myMax));
              }}
              className={`flex-1 rounded-xl py-2 text-sm font-bold ${covers === v ? 'bg-rose-400 text-slate-900' : 'bg-slate-950/60 text-slate-200'}`}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      <div className="flex gap-2">
        <button type="button" onClick={onCancel} className="rounded-2xl bg-slate-950/60 px-4 py-3 font-bold text-slate-300">
          ביטול
        </button>
        <button
          type="button"
          disabled={Boolean(problem)}
          onClick={() => onConfirm(to, askCovers ? covers : undefined)}
          className="flex-1 rounded-2xl bg-emerald-400 py-3 font-extrabold text-slate-900 disabled:opacity-40"
        >
          {problem && to > 0 ? problem : `${ACTION_LABELS[kind]} ✓`}
        </button>
      </div>
    </div>
  );
}

// Recording a hand, step by step: my cards → actions → board → … → who took it.
// "↩ חזור צעד" drops the last step; "סיים ושמור" saves whatever is there.
export default function HandRecorder({ players, meId, hand: existing = null, onSave, onClose }) {
  const [setup, setSetup] = useState(existing?.setup ?? null);
  const [events, setEvents] = useState(existing?.events ?? []);
  const [pad, setPad] = useState(null); // 'bet' | 'raise' | 'allin'
  const [winners, setWinners] = useState([]);
  const [showFor, setShowFor] = useState(null);
  const [knownOpen, setKnownOpen] = useState(false);
  const [id] = useState(() => existing?.id ?? `h-${Date.now()}`);
  const [at] = useState(() => existing?.at ?? Date.now());

  const state = useMemo(() => (setup ? handState(setup, events) : null), [setup, events]);
  const step = setup ? nextStep(setup, events) : null;
  const used = useMemo(() => usedCards(events), [events]);
  const byId = useMemo(() => new Map((setup?.players ?? players).map((p) => [p.id, p])), [setup, players]);
  const nameOf = (pid) => (pid === setup?.me ? 'אני' : byId.get(pid)?.name ?? 'שחקן');
  const add = (e) => {
    setEvents((list) => [...list, e]);
    setPad(null);
  };
  const save = (list = events) => onSave({ id, at, setup, events: list });

  return (
    <div className="fixed inset-0 z-40 overflow-y-auto bg-[#0b1120]">
      <div className="mx-auto max-w-md px-4 pt-[calc(env(safe-area-inset-top)+1rem)] pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <div className="mb-4 flex items-center gap-3">
          <button
            type="button"
            onClick={onClose}
            aria-label="סגור"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-slate-800 text-xl active:scale-90"
          >
            ✕
          </button>
          <h2 className="flex-1 text-2xl font-extrabold">🃏 רישום יד</h2>
          {state && <span className="rounded-full bg-amber-300/15 px-3 py-1 text-sm font-bold text-amber-200">קופה {state.pot}</span>}
        </div>

        {!setup ? (
          <HandSetup players={players} meId={meId} onStart={setSetup} onClose={onClose} />
        ) : (
          <div className="space-y-4">
            <div className="rounded-3xl bg-emerald-900/40 p-3 ring-1 ring-emerald-400/20">
              <div className="mb-2 flex items-center justify-between text-sm">
                <span className="font-bold text-emerald-200">{STREET_NAMES[state.street]}</span>
                {state.mine && (
                  <span className="flex items-center gap-1 text-slate-300" dir="ltr">
                    {state.mine.map((c) => (
                      <PlayingCard key={c} card={c} size="sm" />
                    ))}
                    <span className="ms-1">:אני</span>
                  </span>
                )}
              </div>
              <div className={`flex justify-center gap-1.5 ${state.runs > 1 && state.runBoards.some(Boolean) ? 'hidden' : ''}`} dir="ltr">
                {Array.from({ length: 5 }, (_, i) => (
                  <PlayingCard key={i} card={state.board[i] ?? null} />
                ))}
              </div>
              {state.runs > 1 &&
                state.runBoards.map((cards, k) =>
                  cards ? (
                    <div key={k} className="mt-2 flex items-center justify-center gap-1" dir="ltr">
                      {[...state.board, ...cards].map((c, i) => (
                        <PlayingCard key={i} card={c} size="sm" />
                      ))}
                      <span className="ms-1 text-xs font-bold text-emerald-200">{k + 1} ריצה</span>
                    </div>
                  ) : null,
                )}
              {Object.keys(state.shown).length > 0 && (
                <div className="mt-2 flex flex-wrap justify-center gap-x-3 gap-y-1 text-xs text-slate-300">
                  {Object.entries(state.shown).map(([pid, cards]) => (
                    <span key={pid} className={state.folded.has(pid) ? 'opacity-60' : ''}>
                      {nameOf(pid)}: <bdi dir="ltr">{cards.map(cardLabel).join(' ')}</bdi>
                    </span>
                  ))}
                </div>
              )}
            </div>

            {step === 'mine' && (
              <section>
                <p className="mb-2 text-center font-bold">הקלפים שלי</p>
                <CardPicker count={2} used={used} onDone={(cards) => add({ t: 'mine', cards })} />
              </section>
            )}

            {step === 'act' && (
              <section className="space-y-3">
                <div className="flex items-center justify-center gap-2 text-lg font-bold">
                  <Avatar player={{ ...byId.get(state.toAct), out: null }} size="h-9 w-9 text-sm" />
                  <span>{nameOf(state.toAct)} בתור</span>
                  {state.toCall > 0 && <span className="text-sm text-slate-400">· לקול {state.toCall}</span>}
                </div>
                {pad ? (
                  <AmountPad
                    key={pad}
                    kind={pad}
                    state={state}
                    askCovers={pad === 'allin' && setup.me && state.toAct !== setup.me && state.live.includes(setup.me)}
                    me={setup.me}
                    onCancel={() => setPad(null)}
                    onConfirm={(to, covers) => add({ t: 'act', player: state.toAct, kind: pad, to, ...(covers !== undefined ? { covers } : {}) })}
                  />
                ) : (
                  <div className="grid grid-cols-3 gap-2">
                    {legalActions(state).map((kind) => (
                      <button
                        key={kind}
                        type="button"
                        onClick={() => (['bet', 'raise', 'allin'].includes(kind) ? setPad(kind) : add({ t: 'act', player: state.toAct, kind }))}
                        className={`rounded-2xl py-4 text-base font-extrabold transition active:scale-95 ${ACTION_STYLES[kind]}`}
                      >
                        {ACTION_LABELS[kind]}
                        {kind === 'call' && <span className="block text-xs font-bold opacity-80">{state.toCall}</span>}
                      </button>
                    ))}
                  </div>
                )}
              </section>
            )}

            {step === 'runs' && (
              <section className="space-y-3">
                <p className="text-center font-bold">כולם באול־אין. רצים כמה פעמים?</p>
                <div className="grid grid-cols-3 gap-2">
                  {[1, 2, 3].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => add({ t: 'runs', count: n })}
                      className="rounded-2xl bg-slate-800 py-4 text-base font-extrabold text-slate-100 transition active:scale-95"
                    >
                      {n === 1 ? 'פעם אחת' : n === 2 ? 'פעמיים' : '3 פעמים'}
                    </button>
                  ))}
                </div>
              </section>
            )}

            {step === 'runboard' && (
              <section>
                <p className="mb-2 text-center font-bold">
                  ריצה {state.pendingRunBoard + 1}: {5 - state.board.length === 5 ? 'כל הבורד' : 5 - state.board.length === 1 ? 'הריבר' : `${5 - state.board.length} קלפים`}
                </p>
                <CardPicker
                  key={`run-${state.pendingRunBoard}`}
                  count={5 - state.board.length}
                  used={used}
                  onDone={(cards) => add({ t: 'board', run: state.pendingRunBoard, cards })}
                />
              </section>
            )}

            {step === 'board' && (
              <section>
                <p className="mb-2 text-center font-bold">
                  {state.nextBoard === 3 ? 'הפלופ: 3 קלפים' : state.board.length === 3 ? 'הטרן' : 'הריבר'}
                </p>
                <CardPicker count={state.nextBoard} used={used} onDone={(cards) => add({ t: 'board', cards })} />
              </section>
            )}

            {step === 'won' && (
              <section className="space-y-3">
                <p className="font-bold">
                  {state.runs > 1 ? `מי לקח את ריצה ${state.pendingRunWin + 1}? (${Math.floor(state.pot / state.runs)})` : 'מי לקח את הקופה?'}
                </p>
                {state.runs <= 1 && <p className="-mt-2 text-xs text-slate-500">כמה שחקנים = חילקו את הקופה</p>}
                <div className="flex flex-wrap gap-2">
                  {state.live.map((pid) => (
                    <Chip
                      key={pid}
                      active={winners.includes(pid)}
                      onClick={() => setWinners((w) => (w.includes(pid) ? w.filter((x) => x !== pid) : [...w, pid]))}
                    >
                      <PlayerName name={nameOf(pid)} />
                    </Chip>
                  ))}
                </div>
                {(() => {
                  const run = state.runs > 1 ? state.pendingRunWin : null;
                  const lastRun = run === null || run === state.runs - 1;
                  return (
                    <button
                      type="button"
                      disabled={winners.length === 0}
                      onClick={() => {
                        const list = [...events, run === null ? { t: 'won', winners } : { t: 'won', run, winners }];
                        setEvents(list);
                        setWinners([]);
                        if (lastRun) save(list);
                      }}
                      className="w-full rounded-2xl bg-emerald-400 py-4 text-lg font-extrabold text-slate-900 disabled:opacity-40"
                    >
                      {lastRun ? 'שמור את היד ✓' : 'לריצה הבאה ▶'}
                    </button>
                  );
                })()}
              </section>
            )}

            {step !== 'done' && (() => {
              // Anyone's cards, when known: shown at the end, or told about (also after a fold).
              const unknown = setup.inHand.filter((pid) => pid !== setup.me && !state.shown[pid]);
              if (unknown.length === 0) return null;
              const open = knownOpen || step === 'won' || showFor;
              return (
                <section className="space-y-2 rounded-3xl bg-slate-800/40 p-3">
                  {open ? (
                    <>
                      <p className="text-sm font-bold text-slate-300">קלפים של שחקנים (אם ידוע, לא חובה)</p>
                      <div className="flex flex-wrap gap-2">
                        {unknown.map((pid) => (
                          <button
                            key={pid}
                            type="button"
                            aria-pressed={showFor === pid}
                            onClick={() => setShowFor(showFor === pid ? null : pid)}
                            className={`rounded-xl px-3 py-2 text-sm font-bold ${showFor === pid ? 'bg-amber-300 text-slate-900' : 'bg-slate-800'}`}
                          >
                            🂠 {nameOf(pid)}
                          </button>
                        ))}
                      </div>
                      {showFor && (
                        <CardPicker
                          key={showFor}
                          count={2}
                          used={used}
                          onDone={(cards) => {
                            add({ t: 'shown', player: showFor, cards });
                            setShowFor(null);
                          }}
                        />
                      )}
                    </>
                  ) : (
                    <button type="button" onClick={() => setKnownOpen(true)} className="w-full text-sm font-bold text-slate-300">
                      🂠 יודע קלפים של מישהו? הוסף
                    </button>
                  )}
                </section>
              );
            })()}

            <div className="flex gap-2">
              <button
                type="button"
                disabled={events.length === 0}
                onClick={() => {
                  setEvents((list) => list.slice(0, -1));
                  setPad(null);
                  setShowFor(null);
                }}
                className="flex-1 rounded-2xl bg-slate-800 py-3 font-bold text-slate-100 transition active:scale-[0.98] disabled:opacity-40"
              >
                ↩ חזור צעד
              </button>
              {step !== 'won' && step !== 'done' && step !== 'runs' && (
                <button
                  type="button"
                  disabled={events.length === 0}
                  onClick={() => save()}
                  className="flex-1 rounded-2xl bg-slate-800 py-3 font-bold text-amber-200 transition active:scale-[0.98] disabled:opacity-40"
                >
                  סיים כאן ושמור
                </button>
              )}
            </div>

            <section className="rounded-3xl bg-slate-800/50 p-3 text-sm leading-relaxed text-slate-300">
              {handStory(setup, events).map((line, i) => (
                <p key={i}>{line}</p>
              ))}
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
