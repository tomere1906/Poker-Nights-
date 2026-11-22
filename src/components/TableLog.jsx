import { useMemo, useState } from 'react';
import { describeLog } from '../lib/logText.js';
import { formatShekel, formatTime } from '../lib/format.js';
import { moneyLog, moneySummary, moneyText } from '../lib/moneyLog.js';
import Avatar from './Avatar.jsx';
import PlayerName from './PlayerName.jsx';

const TONE = {
  in: 'text-amber-200',
  removed: 'text-rose-300 line-through decoration-rose-300/60',
  changed: 'text-sky-200',
  back: 'text-emerald-200',
};
const countLabel = (n) => (n === 1 ? 'כניסה אחת' : `${n} כניסות`);
const netTone = (net) => (net > 0 ? 'text-emerald-300' : net < 0 ? 'text-rose-300' : 'text-slate-200');

function Tab({ on, onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      className={`flex-1 rounded-xl py-2.5 text-sm font-bold transition active:scale-[0.98] ${
        on ? 'bg-slate-200 text-slate-900' : 'text-slate-300'
      }`}
    >
      {children}
    </button>
  );
}

// "💰 כניסות ויציאות": every buy-in and exit, newest first, with the player's
// running total and who recorded it. Filter by player when someone asks
// "how many times did I buy in?".
function MoneyLog({ entries, players }) {
  const lines = useMemo(() => moneyLog(entries), [entries]);
  const [only, setOnly] = useState(null);
  // Players in seat order, then anyone in the log who's no longer at the table.
  const people = useMemo(() => {
    const seen = new Map(
      [...players].sort((a, b) => (a.seat ?? 99) - (b.seat ?? 99)).map((p) => [p.id, p])
    );
    for (const l of lines) if (!seen.has(l.playerId)) seen.set(l.playerId, { id: l.playerId, name: l.name, color: 0 });
    return [...seen.values()].filter((p) => lines.some((l) => l.playerId === p.id));
  }, [players, lines]);
  const personOf = (id) => people.find((p) => p.id === id);
  const shown = only ? lines.filter((l) => l.playerId === only) : lines;
  const picked = only && personOf(only);
  const summary = only && moneySummary(lines, only);

  if (lines.length === 0) {
    return <p className="rounded-3xl bg-slate-800/70 p-6 text-center text-slate-400">עוד אין כניסות</p>;
  }

  return (
    <>
      <div className="-mx-4 mb-3 flex gap-2 overflow-x-auto px-4 pb-1">
        <button
          type="button"
          onClick={() => setOnly(null)}
          className={`shrink-0 rounded-full px-4 py-2 text-sm font-bold ${only ? 'bg-slate-800 text-slate-300' : 'bg-amber-300 text-slate-900'}`}
        >
          כולם
        </button>
        {people.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={(e) => {
              setOnly(only === p.id ? null : p.id);
              e.currentTarget.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
            }}
            aria-pressed={only === p.id}
            className={`flex shrink-0 items-center gap-1.5 rounded-full py-1 pe-3.5 ps-1 text-sm font-bold ${
              only === p.id ? 'bg-amber-300 text-slate-900' : 'bg-slate-800 text-slate-200'
            }`}
          >
            <Avatar player={{ ...p, out: null }} size="h-7 w-7 text-[11px]" />
            {p.name}
          </button>
        ))}
      </div>

      {picked && (
        <div className="mb-3 flex items-center gap-3 rounded-3xl bg-amber-300/10 p-3 ring-1 ring-amber-300/20">
          <Avatar player={{ ...picked, out: null }} size="h-11 w-11 text-base" />
          <div className="min-w-0 flex-1">
            <PlayerName name={picked.name} className="font-bold" />
            <p className="text-sm text-amber-100">
              {countLabel(summary.count)} · סה״כ {formatShekel(summary.total)}
            </p>
          </div>
        </div>
      )}

      <ol className="divide-y divide-white/5 rounded-3xl bg-slate-800/70 px-4">
        {shown.map((l) => {
          const person = personOf(l.playerId);
          const tone = l.net !== undefined ? netTone(l.net) : TONE[l.kind];
          return (
            <li key={l.id} className="flex items-center gap-3 py-3">
              {!only && <Avatar player={{ ...(person ?? { name: l.name, color: 0 }), out: null }} size="h-9 w-9 text-sm" />}
              <div className="min-w-0 flex-1 leading-snug">
                <p>
                  {!only && <b>{person?.name ?? l.name} </b>}
                  <span className={`font-bold ${tone}`}>{moneyText(l)}</span>
                </p>
                <p className="text-xs text-slate-400">
                  {l.kind !== 'result' && l.kind !== 'out' && <>סה״כ {formatShekel(l.total)}</>}
                  {(l.kind === 'result' || l.kind === 'out') && <>נכנס {formatShekel(l.total)} · יצא עם {formatShekel(l.amount)}</>}
                  {l.who && <> · רשם: {l.who}</>}
                </p>
              </div>
              <span className="shrink-0 text-sm tabular-nums text-slate-400">{formatTime(Date.parse(l.at))}</span>
            </li>
          );
        })}
      </ol>
    </>
  );
}

// The table's log. Opens on "כניסות ויציאות"; "כל השינויים" keeps the full
// record (seats, names, settings…) that the database writes for every change.
export default function TableLog({ entries, money = [], players = [], tableName = null, onBack }) {
  const [tab, setTab] = useState('money');
  return (
    <div className="flex flex-1 flex-col">
      <div className="mb-4 flex items-center gap-3">
        <button
          type="button"
          onClick={onBack}
          aria-label="חזרה לשולחן"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-slate-800 text-xl active:scale-90"
        >
          →
        </button>
        <div>
          <h2 className="text-2xl font-extrabold">יומן השולחן 📜</h2>
          <p className="text-sm text-slate-400">
            {tableName ? `${tableName} · ` : ''}כולם בשולחן רואים · אי אפשר למחוק או לשנות
          </p>
        </div>
      </div>

      <div className="mb-3 flex gap-1 rounded-2xl bg-slate-800/70 p-1">
        <Tab on={tab === 'money'} onClick={() => setTab('money')}>
          💰 כניסות ויציאות
        </Tab>
        <Tab on={tab === 'all'} onClick={() => setTab('all')}>
          כל השינויים
        </Tab>
      </div>

      {tab === 'money' ? (
        <MoneyLog entries={money} players={players} />
      ) : entries.length === 0 ? (
        <p className="rounded-3xl bg-slate-800/70 p-6 text-center text-slate-400">עוד לא קרה כלום בשולחן</p>
      ) : (
        <ol className="divide-y divide-white/5 rounded-3xl bg-slate-800/70 px-4">
          {entries.map((e) => (
            <li key={e.id} className="flex items-baseline gap-3 py-3">
              <span className="flex-1 leading-snug">{describeLog(e)}</span>
              <span className="shrink-0 text-sm tabular-nums text-slate-400">{formatTime(Date.parse(e.created_at))}</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
