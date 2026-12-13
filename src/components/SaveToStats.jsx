import { useState } from 'react';
import BottomSheet from './BottomSheet.jsx';
import Avatar from './Avatar.jsx';
import PlayerName from './PlayerName.jsx';
import { LOCAL_TABLE_NAME, localGamePlan, saveLocalGame } from '../lib/saveLocal.js';
import { MAX_TABLE_NAME } from '../lib/onlineTable.js';
import { friendlyError } from '../lib/errors.js';

// "📊 שמור בסטטיסטיקה שלי" on the local settlement screen (signed-in users):
// pick which player you were, optionally name the night, and it's saved as a
// closed online table (the others as guests). savedId: already saved (then
// "✓ נשמר" with a way to open it). onSaved(tableId), onOpen(tableId).
export default function SaveToStats({ state, userId, savedId, onSaved, onOpen, showToast }) {
  const [open, setOpen] = useState(false);
  const [me, setMe] = useState(null);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  if (savedId) {
    return (
      <div className="flex items-center gap-2 rounded-2xl bg-emerald-400/10 px-4 py-3 text-sm ring-1 ring-emerald-400/20">
        <span className="flex-1 font-bold text-emerald-200">✓ נשמר בסטטיסטיקה שלך</span>
        <button type="button" onClick={() => onOpen(savedId)} className="rounded-xl bg-slate-800 px-3 py-1.5 font-bold text-slate-100 active:scale-95">
          פתח
        </button>
      </div>
    );
  }

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const plan = localGamePlan(state, me);
      const tableId = await saveLocalGame(plan, userId, name.trim());
      setOpen(false);
      onSaved(tableId);
      showToast('נשמר בסטטיסטיקה שלך 📊');
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="w-full rounded-2xl bg-sky-400/15 py-3.5 font-bold text-sky-100 ring-1 ring-sky-400/30 transition active:scale-[0.98]"
      >
        📊 שמור בסטטיסטיקה שלי
      </button>
      {open && (
        <BottomSheet onClose={() => !busy && setOpen(false)} title={<h2 className="mb-1 text-xl font-bold">שמור בסטטיסטיקה 📊</h2>}>
          <div className="-mx-1 max-h-[65dvh] space-y-4 overflow-y-auto px-1 py-1">
            <p className="text-sm text-slate-400">
              הערב יישמר כמשחק סגור בחשבון שלך ויופיע בסטטיסטיקה. שאר השחקנים יישמרו כאורחים (אפשר לחבר אותם לחברים אחר כך)
            </p>
            <section>
              <p className="mb-2 font-bold">מי מהשחקנים זה אתה?</p>
              <div className="flex flex-wrap gap-2">
                {state.players.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    aria-pressed={me === p.id}
                    onClick={() => setMe(p.id)}
                    className={`flex max-w-full items-center gap-2 rounded-2xl px-3 py-2 text-sm font-bold transition active:scale-95 ${
                      me === p.id ? 'bg-amber-300 text-slate-900' : 'bg-slate-800 text-slate-200'
                    }`}
                  >
                    <Avatar player={{ ...p, out: null }} size="h-7 w-7 text-xs" />
                    <PlayerName name={p.name} />
                  </button>
                ))}
              </div>
            </section>
            <section>
              <p className="mb-2 text-sm text-slate-400">שם הערב (לא חובה)</p>
              <input
                type="text"
                value={name}
                maxLength={MAX_TABLE_NAME}
                autoComplete="off"
                placeholder={LOCAL_TABLE_NAME}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-2xl bg-slate-800 px-4 py-3 text-base outline-none ring-1 ring-white/10 focus:ring-sky-400/50"
              />
            </section>
            {error && <p className="rounded-2xl bg-rose-500/15 px-4 py-2 text-sm text-rose-200">{error}</p>}
            <button
              type="button"
              disabled={!me || busy}
              onClick={save}
              className="w-full rounded-2xl bg-emerald-400 py-3.5 text-lg font-extrabold text-slate-900 transition active:scale-[0.98] disabled:opacity-40"
            >
              {busy ? 'שומר…' : me ? 'שמור 📊' : 'בחר קודם מי אתה'}
            </button>
          </div>
        </BottomSheet>
      )}
    </>
  );
}
