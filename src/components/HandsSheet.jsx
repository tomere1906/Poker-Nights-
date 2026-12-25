import { useState } from 'react';
import BottomSheet from './BottomSheet.jsx';
import HandRecorder from './HandRecorder.jsx';
import { PlayingCard } from './CardPicker.jsx';
import { handState, handStory } from '../lib/hand.js';
import { deleteHand, lastMeName, loadHands, saveHand } from '../lib/handStore.js';
import { formatTime } from '../lib/format.js';

// "🃏 יומן ידיים" of this table (prototype: kept on this phone only).
// players: the seated players [{ id, name, color }]; meId: my seat, if any.
export default function HandsSheet({ tableKey, players, meId, onClose, showToast }) {
  const [hands, setHands] = useState(() => loadHands(tableKey));
  const [recording, setRecording] = useState(null); // null | 'new' | hand
  const [open, setOpen] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(null);
  const reload = () => setHands(loadHands(tableKey));

  if (recording) {
    return (
      <HandRecorder
        players={players}
        meId={meId ?? players.find((p) => p.name === lastMeName())?.id ?? null}
        hand={recording === 'new' ? null : recording}
        onClose={() => setRecording(null)}
        onSave={(hand) => {
          saveHand(tableKey, hand);
          reload();
          setRecording(null);
          setOpen(hand.id);
          showToast?.('היד נשמרה 🃏');
        }}
      />
    );
  }

  return (
    <BottomSheet onClose={onClose} title={<h2 className="mb-1 text-xl font-bold">🃏 יומן ידיים</h2>}>
      <div className="-mx-1 max-h-[65dvh] space-y-3 overflow-y-auto px-1 py-1">
        <p className="text-xs text-slate-500">בינתיים הידיים נשמרות רק בטלפון הזה</p>
        <button
          type="button"
          onClick={() => setRecording('new')}
          className="w-full rounded-2xl bg-emerald-400 py-4 text-lg font-extrabold text-slate-900 shadow-lg shadow-emerald-400/20 active:scale-[0.98]"
        >
          + רשום יד
        </button>
        {hands.length === 0 && <p className="rounded-3xl bg-slate-800/70 p-6 text-center text-slate-400">עוד לא נרשמה יד בשולחן הזה</p>}
        {hands.map((h) => {
          const s = handState(h.setup, h.events);
          const story = handStory(h.setup, h.events);
          const isOpen = open === h.id;
          return (
            <div key={h.id} className="rounded-3xl bg-slate-800/70 p-3 ring-1 ring-white/5">
              <button type="button" onClick={() => setOpen(isOpen ? null : h.id)} className="flex w-full items-center gap-3 text-start">
                <span className="flex gap-1" dir="ltr">
                  {(s.mine ?? [null, null]).map((c, i) => (
                    <PlayingCard key={i} card={c} size="sm" />
                  ))}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-bold">{story[story.length - 1]}</span>
                  <span className="text-xs text-slate-400">
                    {formatTime(h.at)} · קופה {s.pot}
                    {!s.done && ' · לא הושלמה'}
                  </span>
                </span>
              </button>
              {isOpen && (
                <div className="mt-3 space-y-3 border-t border-white/5 pt-3">
                  <div className="flex justify-center gap-1.5" dir="ltr">
                    {Array.from({ length: 5 }, (_, i) => (
                      <PlayingCard key={i} card={s.board[i] ?? null} size="sm" />
                    ))}
                  </div>
                  <div className="space-y-1 text-sm leading-relaxed text-slate-300">
                    {story.map((line, i) => (
                      <p key={i}>{line}</p>
                    ))}
                  </div>
                  <div className="flex gap-2">
                    <button type="button" onClick={() => setRecording(h)} className="flex-1 rounded-xl bg-slate-900/60 py-2 text-sm font-bold">
                      ✏️ המשך / תקן
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (confirmDelete !== h.id) {
                          setConfirmDelete(h.id);
                          return;
                        }
                        deleteHand(tableKey, h.id);
                        setConfirmDelete(null);
                        reload();
                      }}
                      className={`flex-1 rounded-xl py-2 text-sm font-bold ${confirmDelete === h.id ? 'bg-rose-500 text-white' : 'bg-slate-900/60 text-rose-300'}`}
                    >
                      {confirmDelete === h.id ? 'למחוק? הקש שוב' : '🗑️ מחק'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </BottomSheet>
  );
}
