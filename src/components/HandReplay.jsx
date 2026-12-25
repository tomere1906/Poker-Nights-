import { useEffect, useMemo, useState } from 'react';
import Avatar from './Avatar.jsx';
import { PlayingCard } from './CardPicker.jsx';
import { STREET_NAMES, handState, winText } from '../lib/hand.js';

const ACTION_WORDS = { fold: 'פולד', check: 'צ׳ק', call: 'קול', bet: 'הימור', raise: 'רייז', allin: 'אול־אין' };

// Where each seat sits around the oval (percent of the box), the first one at
// the bottom, then clockwise.
function seatSpot(k, n) {
  const angle = Math.PI / 2 + (2 * Math.PI * k) / n;
  return { left: 50 + 40 * Math.cos(angle), top: 50 + 38 * Math.sin(angle) };
}

// "▶ ריפליי": the hand step by step on a small felt table. Each step is one
// recorded event (cards, an action, the board, the winners).
// asOther: someone else's shared hand (the author is named, not "אני").
export default function HandReplay({ hand, asOther = false, onClose }) {
  const { setup, events } = hand;
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(true);
  const state = useMemo(() => handState(setup, events.slice(0, step)), [setup, events, step]);
  const last = step > 0 ? events[step - 1] : null;

  useEffect(() => {
    if (!playing) return undefined;
    if (step >= events.length) {
      setPlaying(false);
      return undefined;
    }
    const timer = setTimeout(() => setStep((s) => s + 1), step === 0 ? 700 : 1300);
    return () => clearTimeout(timer);
  }, [playing, step, events.length]);

  // The players in the hand, rotated so I sit at the bottom.
  const seats = useMemo(() => {
    const inHand = setup.players.filter((p) => !setup.inHand || setup.inHand.includes(p.id));
    const mine = inHand.findIndex((p) => p.id === setup.me);
    return mine > 0 ? [...inHand.slice(mine), ...inHand.slice(0, mine)] : inHand;
  }, [setup]);
  const me = asOther ? null : setup.me;
  const name = (id) => (id === me ? 'אני' : setup.players.find((p) => p.id === id)?.name ?? 'שחקן');
  const winners = new Set([...(state.winners ?? []), ...state.runWinners.flat().filter(Boolean)]);
  const share = Math.floor(state.pot / state.runs);

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-[#0b1120]">
      <div className="mx-auto flex min-h-dvh max-w-md flex-col px-4 pt-[calc(env(safe-area-inset-top)+1rem)] pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <div className="mb-3 flex items-center gap-3">
          <button
            type="button"
            onClick={onClose}
            aria-label="סגור"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-slate-800 text-xl active:scale-90"
          >
            ✕
          </button>
          <h2 className="flex-1 text-2xl font-extrabold">▶ ריפליי</h2>
          <span className="text-sm text-slate-400">
            {step}/{events.length}
          </span>
        </div>

        <div className="relative mx-auto aspect-[3/4] w-full max-w-sm">
          <div className="absolute inset-[12%] rounded-[50%] border-[10px] border-amber-900 bg-emerald-700 shadow-2xl" />
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2">
            <span className="text-xs font-bold text-emerald-100/80">{STREET_NAMES[state.street]}</span>
            {state.runs > 1 && state.runBoards.some(Boolean) ? (
              state.runBoards.map((cards, k) =>
                cards ? (
                  <div key={k} className="flex items-center gap-1" dir="ltr">
                    {[...state.board, ...cards].map((c, i) => (
                      <PlayingCard key={i} card={c} size="sm" />
                    ))}
                    <span className="ms-0.5 text-[10px] font-bold text-emerald-100/80">{k + 1}</span>
                  </div>
                ) : null,
              )
            ) : (
              <div className="flex gap-1" dir="ltr">
                {Array.from({ length: 5 }, (_, i) => (
                  <PlayingCard key={i} card={state.board[i] ?? null} size="sm" />
                ))}
              </div>
            )}
            {state.runs > 1 && <span className="text-xs font-bold text-emerald-100/80">רצים {state.runs} פעמים</span>}
            <span className="rounded-full bg-black/30 px-3 py-1 text-sm font-extrabold text-amber-200">קופה {state.pot}</span>
          </div>

          {seats.map((p, k) => {
            const spot = seatSpot(k, seats.length);
            const out = state.folded.has(p.id);
            const acted = last?.t === 'act' && last.player === p.id;
            const cards = p.id === setup.me ? (state.mineHidden ? [null, null] : state.mine) : state.shown[p.id];
            const bet = state.committed[p.id] ?? 0;
            return (
              <div
                key={p.id}
                className={`absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-0.5 transition-opacity ${out ? 'opacity-35' : ''}`}
                style={{ left: `${spot.left}%`, top: `${spot.top}%` }}
              >
                {acted && (
                  <span className="animate-pop-in rounded-full bg-amber-300 px-2 py-0.5 text-xs font-extrabold text-slate-900 shadow">
                    {ACTION_WORDS[last.kind]}
                    {last.to ? ` ${last.to}` : ''}
                  </span>
                )}
                <div className={`relative rounded-full ${winners.has(p.id) ? 'ring-4 ring-amber-300' : ''} ${state.toAct === p.id ? 'ring-2 ring-white/70' : ''}`}>
                  <Avatar player={{ ...p, out: null }} size="h-11 w-11 text-sm" />
                  {setup.dealer === p.id && (
                    <span className="absolute -end-1 -top-1 flex h-5 w-5 items-center justify-center rounded-full bg-white text-[10px] font-extrabold text-slate-900">
                      D
                    </span>
                  )}
                </div>
                <span className="max-w-20 truncate rounded-full bg-black/50 px-2 text-xs font-bold">{name(p.id)}</span>
                {cards && (
                  <span className="flex gap-0.5" dir="ltr">
                    {cards.map((c, i) => (c ? <PlayingCard key={c} card={c} size="sm" /> : <PlayingCard key={i} back size="sm" />))}
                  </span>
                )}
                {bet > 0 && !out && <span className="rounded-full bg-amber-300/20 px-2 text-xs font-bold text-amber-200 ring-1 ring-amber-300/40">{bet}</span>}
              </div>
            );
          })}
        </div>

        {state.runs > 1
          ? state.runWinners.map((w, k) =>
              w?.length ? (
                <p key={k} className="mt-1 text-center font-extrabold text-amber-200">
                  🏆 ריצה {k + 1}: {winText(w, share, name, me)}
                </p>
              ) : null,
            )
          : state.winners && <p className="mt-2 text-center text-lg font-extrabold text-amber-200">🏆 {winText(state.winners, state.pot, name, me)}</p>}

        <div className="mt-auto flex items-center justify-center gap-2 pt-6" dir="ltr">
          <button type="button" onClick={() => { setPlaying(false); setStep(0); }} className="h-12 w-12 rounded-2xl bg-slate-800 text-lg" aria-label="להתחלה">
            ⏮
          </button>
          <button type="button" onClick={() => { setPlaying(false); setStep((s) => Math.max(0, s - 1)); }} className="h-12 w-12 rounded-2xl bg-slate-800 text-lg" aria-label="צעד אחורה">
            ◀
          </button>
          <button
            type="button"
            onClick={() => {
              if (step >= events.length) setStep(0);
              setPlaying(!playing || step >= events.length);
            }}
            className="h-12 flex-1 rounded-2xl bg-emerald-400 text-lg font-extrabold text-slate-900"
          >
            {playing ? '⏸' : step >= events.length ? '↻' : '▶'}
          </button>
          <button type="button" onClick={() => { setPlaying(false); setStep((s) => Math.min(events.length, s + 1)); }} className="h-12 w-12 rounded-2xl bg-slate-800 text-lg" aria-label="צעד קדימה">
            ▶
          </button>
          <button type="button" onClick={() => { setPlaying(false); setStep(events.length); }} className="h-12 w-12 rounded-2xl bg-slate-800 text-lg" aria-label="לסוף">
            ⏭
          </button>
        </div>
      </div>
    </div>
  );
}
