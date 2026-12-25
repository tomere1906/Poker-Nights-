import { useCallback, useEffect, useState } from 'react';
import BottomSheet from './BottomSheet.jsx';
import HandRecorder from './HandRecorder.jsx';
import HandReplay from './HandReplay.jsx';
import { PlayingCard } from './CardPicker.jsx';
import { handState, handStory } from '../lib/hand.js';
import {
  deleteHand,
  deleteHandOnline,
  lastMeName,
  loadHands,
  loadHandsOnline,
  saveHand,
  saveHandOnline,
  setCardsHiddenOnline,
  shareHandOnline,
} from '../lib/handStore.js';
import { formatTime } from '../lib/format.js';
import { friendlyError } from '../lib/errors.js';

const SHARING = [
  { id: 'private', label: '🔒 רק אני' },
  { id: 'table', label: '👥 השולחן' },
  { id: 'hand', label: '🎯 מי שהיה ביד' },
  { id: 'person', label: '👤 אדם אחד' },
];

// Who sees a hand (online, the author only): only me / the table / one person.
// people: [{ userId, name }] at the table, me excluded.
function ShareRow({ hand, people, onShare, onHideCards }) {
  const [picking, setPicking] = useState(hand.visibility === 'person');
  const sharedName = people.find((p) => p.userId === hand.sharedWith)?.name;
  return (
    <div className="space-y-2">
      <p className="text-xs font-bold text-slate-400">מי רואה את היד?</p>
      <div className="grid grid-cols-2 gap-2">
        {SHARING.map((s) => (
          <button
            key={s.id}
            type="button"
            aria-pressed={hand.visibility === s.id}
            onClick={() => (s.id === 'person' ? setPicking(true) : (setPicking(false), onShare(s.id)))}
            className={`rounded-xl py-2 text-xs font-bold transition active:scale-95 ${
              hand.visibility === s.id ? 'bg-amber-300 text-slate-900' : 'bg-slate-900/60 text-slate-200'
            }`}
          >
            {s.id === 'person' && hand.visibility === 'person' && sharedName ? `👤 ${sharedName}` : s.label}
          </button>
        ))}
      </div>
      {hand.visibility === 'hand' && <p className="text-xs text-slate-500">רואים רק מי שהיה ביד ומחובר לאפליקציה (לא אורחים)</p>}
      {picking && (
        <div className="flex flex-wrap gap-2">
          {people.length === 0 ? (
            <p className="text-xs text-slate-500">אין עוד אנשים מחוברים בשולחן הזה</p>
          ) : (
            people.map((p) => (
              <button
                key={p.userId}
                type="button"
                aria-pressed={hand.sharedWith === p.userId}
                onClick={() => onShare('person', p.userId)}
                className={`rounded-xl px-3 py-1.5 text-xs font-bold ${
                  hand.sharedWith === p.userId ? 'bg-sky-400 text-slate-900' : 'bg-slate-900/60 text-slate-200'
                }`}
              >
                {p.name}
              </button>
            ))
          )}
        </div>
      )}
      {hand.visibility !== 'private' && (
        <div className="flex gap-2">
          {[
            [false, '🃏 עם הקלפים'],
            [true, '🙈 בלי הקלפים'],
          ].map(([hidden, label]) => (
            <button
              key={label}
              type="button"
              aria-pressed={Boolean(hand.cardsHidden) === hidden}
              onClick={() => Boolean(hand.cardsHidden) !== hidden && onHideCards(hidden)}
              className={`flex-1 rounded-xl py-2 text-xs font-bold transition active:scale-95 ${
                Boolean(hand.cardsHidden) === hidden ? 'bg-sky-400 text-slate-900' : 'bg-slate-900/60 text-slate-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      {hand.visibility !== 'private' && hand.cardsHidden && (
        <p className="text-xs text-slate-500">האחרים רואים את כל המהלכים בלי הקלפים שלך ובלי קלפים שידעת של אחרים</p>
      )}
    </div>
  );
}

// "🃏 יומן ידיים" of this table. A local table keeps its hands on this phone;
// an online table (online: true) keeps them online, where each hand's author
// chooses who sees it. players: the seated players [{ id, name, color }];
// meId: my seat, if any; userId: me (online); people: [{ userId, name }] at
// the table (to share with one person and to name the authors).
export default function HandsSheet({ tableKey, players, meId, online = false, userId = null, people = [], onClose, showToast }) {
  const [hands, setHands] = useState(() => (online ? null : loadHands(tableKey)));
  const [recording, setRecording] = useState(null); // null | 'new' | hand
  const [replay, setReplay] = useState(null);
  const [open, setOpen] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(null);
  const fail = (e) => showToast?.(friendlyError(e), 3000);

  const reload = useCallback(async () => {
    if (!online) {
      setHands(loadHands(tableKey));
      return;
    }
    try {
      setHands(await loadHandsOnline(tableKey));
    } catch (e) {
      setHands([]);
      fail(e);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [online, tableKey]);

  useEffect(() => {
    if (online) reload();
  }, [online, reload]);

  const mine = (h) => !online || h.authorId === userId;
  const authorName = (h) => people.find((p) => p.userId === h.authorId)?.name ?? 'מישהו';
  const others = people.filter((p) => p.userId !== userId);

  if (replay) return <HandReplay hand={replay} asOther={!mine(replay)} onClose={() => setReplay(null)} />;

  if (recording) {
    return (
      <HandRecorder
        players={players}
        meId={meId ?? players.find((p) => p.name === lastMeName())?.id ?? null}
        hand={recording === 'new' ? null : recording}
        onClose={() => setRecording(null)}
        onSave={async (hand) => {
          try {
            // A fixed hand keeps how it's shared (cards hidden included).
            const full = recording === 'new' ? hand : { ...recording, ...hand };
            const id = online ? await saveHandOnline(tableKey, full) : (saveHand(tableKey, hand), hand.id);
            await reload();
            setRecording(null);
            setOpen(id);
            showToast?.('היד נשמרה 🃏');
          } catch (e) {
            fail(e);
          }
        }}
      />
    );
  }

  return (
    <BottomSheet onClose={onClose} title={<h2 className="mb-1 text-xl font-bold">🃏 יומן ידיים</h2>}>
      <div className="-mx-1 max-h-[65dvh] space-y-3 overflow-y-auto px-1 py-1">
        {!online && <p className="text-xs text-slate-500">בשולחן מקומי הידיים נשמרות רק בטלפון הזה</p>}
        <button
          type="button"
          onClick={() => setRecording('new')}
          className="w-full rounded-2xl bg-emerald-400 py-4 text-lg font-extrabold text-slate-900 shadow-lg shadow-emerald-400/20 active:scale-[0.98]"
        >
          + רשום יד
        </button>
        {hands === null && <div className="mx-auto my-6 h-8 w-8 animate-spin rounded-full border-4 border-emerald-400 border-t-transparent" />}
        {hands?.length === 0 && <p className="rounded-3xl bg-slate-800/70 p-6 text-center text-slate-400">עוד לא נרשמה יד בשולחן הזה</p>}
        {hands?.map((h) => {
          const s = handState(h.setup, h.events);
          const story = handStory(h.setup, h.events, { mine: mine(h) });
          const isOpen = open === h.id;
          return (
            <div key={h.id} className="rounded-3xl bg-slate-800/70 p-3 ring-1 ring-white/5">
              <button type="button" onClick={() => setOpen(isOpen ? null : h.id)} className="flex w-full items-center gap-3 text-start">
                <span className="flex gap-1" dir="ltr">
                  {(s.mine ?? [null, null]).map((c, i) => (
                    <PlayingCard key={i} card={c} size="sm" back={!c && s.mineHidden} />
                  ))}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-bold">{story[story.length - 1]}</span>
                  <span className="text-xs text-slate-400">
                    {formatTime(h.at)} · קופה {s.pot}
                    {!s.done && ' · לא הושלמה'}
                    {online && !mine(h) && ` · של ${authorName(h)}`}
                    {online && mine(h) && h.visibility !== 'private' && ` · ${{ table: '👥', hand: '🎯', person: '👤' }[h.visibility]}${h.cardsHidden ? '🙈' : ''}`}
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
                  <button
                    type="button"
                    disabled={h.events.length === 0}
                    onClick={() => setReplay(h)}
                    className="w-full rounded-xl bg-emerald-400/15 py-2.5 font-bold text-emerald-200 ring-1 ring-emerald-400/30 active:scale-[0.98] disabled:opacity-40"
                  >
                    ▶ ריפליי
                  </button>
                  {online && mine(h) && (
                    <ShareRow
                      hand={h}
                      people={others}
                      onShare={async (visibility, sharedWith) => {
                        try {
                          await shareHandOnline(h.id, visibility, sharedWith);
                          await reload();
                        } catch (e) {
                          fail(e);
                        }
                      }}
                      onHideCards={async (hidden) => {
                        try {
                          await setCardsHiddenOnline(h, hidden);
                          await reload();
                        } catch (e) {
                          fail(e);
                        }
                      }}
                    />
                  )}
                  {mine(h) && (
                    <div className="flex gap-2">
                      <button type="button" onClick={() => setRecording(h)} className="flex-1 rounded-xl bg-slate-900/60 py-2 text-sm font-bold">
                        ✏️ המשך / תקן
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          if (confirmDelete !== h.id) {
                            setConfirmDelete(h.id);
                            return;
                          }
                          try {
                            if (online) await deleteHandOnline(h.id);
                            else deleteHand(tableKey, h.id);
                            setConfirmDelete(null);
                            await reload();
                          } catch (e) {
                            fail(e);
                          }
                        }}
                        className={`flex-1 rounded-xl py-2 text-sm font-bold ${confirmDelete === h.id ? 'bg-rose-500 text-white' : 'bg-slate-900/60 text-rose-300'}`}
                      >
                        {confirmDelete === h.id ? 'למחוק? הקש שוב' : '🗑️ מחק'}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </BottomSheet>
  );
}
