import { useState } from 'react';
import { RANKS, RED_SUITS, SUITS, SUIT_SYMBOL, cardLabel } from '../lib/hand.js';

// One playing card (white, rank + suit). card: 'As' or null (an empty slot).
// back: a face-down card (hidden cards of a shared hand).
export function PlayingCard({ card, size = 'md', back = false }) {
  const box = size === 'sm' ? 'h-10 w-7 text-sm' : 'h-14 w-10 text-lg';
  if (back) return <span className={`${box} inline-block rounded-lg bg-gradient-to-br from-rose-700 to-rose-900 shadow ring-2 ring-inset ring-white/70`} />;
  if (!card) return <span className={`${box} inline-block rounded-lg border-2 border-dashed border-white/15`} />;
  const red = RED_SUITS.has(card[1]);
  return (
    <span
      dir="ltr"
      className={`${box} inline-flex items-center justify-center rounded-lg bg-white font-extrabold shadow ${red ? 'text-rose-600' : 'text-slate-900'}`}
    >
      {cardLabel(card)}
    </span>
  );
}

// Pick `count` cards: tap a rank, then its suit (cards already in the hand are
// off). Calls onDone(cards) as soon as enough are picked.
export default function CardPicker({ count, used, onDone }) {
  const [picked, setPicked] = useState([]);
  const [rank, setRank] = useState(null);
  const taken = (card) => used.has(card) || picked.includes(card);
  const rankFull = (r) => SUITS.every((s) => taken(r + s));

  function pick(card) {
    const next = [...picked, card];
    setRank(null);
    if (next.length >= count) {
      setPicked([]);
      onDone(next);
    } else setPicked(next);
  }

  return (
    <div className="space-y-3">
      <div className="flex min-h-14 items-center justify-center gap-2" dir="ltr">
        {Array.from({ length: count }, (_, i) => (
          <button
            key={i}
            type="button"
            disabled={!picked[i]}
            onClick={() => setPicked(picked.filter((_, k) => k !== i))}
            aria-label={picked[i] ? `הסר ${cardLabel(picked[i])}` : 'מקום פנוי'}
          >
            <PlayingCard card={picked[i] ?? null} />
          </button>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1.5" dir="ltr">
        {RANKS.map((r) => (
          <button
            key={r}
            type="button"
            disabled={rankFull(r)}
            onClick={() => setRank(rank === r ? null : r)}
            className={`h-12 rounded-xl text-lg font-extrabold transition active:scale-95 disabled:opacity-25 ${
              rank === r ? 'bg-amber-300 text-slate-900' : 'bg-slate-800 text-slate-100'
            }`}
          >
            {r === 'T' ? '10' : r}
          </button>
        ))}
      </div>
      {rank && (
        <div className="grid grid-cols-4 gap-2" dir="ltr">
          {SUITS.map((s) => (
            <button
              key={s}
              type="button"
              disabled={taken(rank + s)}
              onClick={() => pick(rank + s)}
              className={`h-14 rounded-xl bg-white text-3xl font-bold transition active:scale-95 disabled:opacity-25 ${
                RED_SUITS.has(s) ? 'text-rose-600' : 'text-slate-900'
              }`}
              aria-label={cardLabel(rank + s)}
            >
              {SUIT_SYMBOL[s]}
            </button>
          ))}
        </div>
      )}
      <p className="text-center text-xs text-slate-500">{rank ? 'בחר צורה' : 'בחר מספר, ואז צורה'}</p>
    </div>
  );
}
