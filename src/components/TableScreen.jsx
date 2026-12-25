import HandsSheet from './HandsSheet.jsx';
import { useState } from 'react';
import { MAX_PLAYERS, onTableTotal, potTotal, seatedPlayers } from '../lib/game.js';
import { formatShekel } from '../lib/format.js';
import PokerTable from './PokerTable.jsx';
import AddPlayerSheet from './AddPlayerSheet.jsx';
import PlayerSheet from './PlayerSheet.jsx';
import BottomSheet from './BottomSheet.jsx';
import LeftPlayers from './LeftPlayers.jsx';
import { friendlyError } from '../lib/errors.js';

const PRIMARY =
  'flex-1 rounded-2xl bg-emerald-400 py-4 text-lg font-extrabold text-slate-900 shadow-lg shadow-emerald-400/20 transition active:scale-[0.98] disabled:bg-slate-800 disabled:text-slate-500 disabled:shadow-none';

// The table, its bottom bar and the add/player sheets. Shared by the local
// table (reducer actions) and the online table (Supabase actions). Handlers
// may be async; failures are shown as a toast.
export default function TableScreen({
  players,
  started,
  settings,
  canManage = true,
  canSelfAdd = () => false,
  people = [],
  onAdd,
  onBuyIn,
  onUndo,
  onRemove,
  onMove,
  onStart,
  onEnd,
  onEditIdentity,
  onSeatSelf,
  onMarkOut,
  onMarkBack,
  tableName = null,
  cash = [],
  showToast,
  // "🃏 יומן ידיים": where this table's hands are kept, and my seat (if any).
  handsKey = null,
  meId = null,
  // Online: hands are kept online; userId = me, people = [{ userId, name }] at the table.
  handsOnline = false,
  userId = null,
  handsPeople = [],
}) {
  // { type: 'add', seat | position } | { type: 'player', id } | { type: 'seat-self', seat }
  const [sheet, setSheet] = useState(null);
  const [placing, setPlacing] = useState(false);
  const [hands, setHands] = useState(false);
  const close = () => setSheet(null);
  // Players who left mid-game gave up their seat: they wait next to the table.
  const seated = seatedPlayers(players);
  const left = players.filter((p) => p.out);
  const full = seated.length >= MAX_PLAYERS;
  const activePlayer = sheet?.type === 'player' && players.find((p) => p.id === sheet.id);

  // Players whose buy-in is still being saved: their buttons wait, so a slow
  // connection never turns one tap into two buy-ins.
  const [saving, setSaving] = useState({});
  const markSaving = (id, d) => setSaving((m) => ({ ...m, [id]: Math.max(0, (m[id] ?? 0) + d) }));

  async function act(fn, success) {
    try {
      await fn();
      if (success) showToast(success);
    } catch (e) {
      showToast(friendlyError(e));
    }
  }

  function startAdd() {
    // Setup: next free seat. Game on with fewer than two players: nowhere "between" to choose.
    if (!started) setSheet({ type: 'add', seat: null });
    else if (seated.length < 2) setSheet({ type: 'add', position: seated.length });
    else setPlacing(true);
  }

  return (
    <>
      <main className="flex flex-1 items-center">
        <PokerTable
          players={seated}
          leftCount={left.length}
          pot={potTotal(players)}
          onTable={onTableTotal(players)}
          started={started}
          name={tableName}
          placing={placing}
          onPlace={(position) => {
            setPlacing(false);
            setSheet({ type: 'add', position });
          }}
          onEmptySeat={
            canManage
              ? (seat) => setSheet({ type: 'add', seat })
              : onSeatSelf
                ? (seat) => setSheet({ type: 'seat-self', seat })
                : undefined
          }
          onPlayerTap={(p) => setSheet({ type: 'player', id: p.id })}
          onMove={canManage ? (id, seat) => act(() => onMove(id, seat)) : undefined}
        />
      </main>

      <LeftPlayers players={left} onTap={(p) => setSheet({ type: 'player', id: p.id })} />

      {handsKey && started && seated.length >= 2 && (
        <button
          type="button"
          onClick={() => setHands(true)}
          className="mb-3 w-full rounded-2xl bg-slate-800/80 py-3 text-sm font-bold text-slate-100 ring-1 ring-white/5 active:scale-[0.98]"
        >
          🃏 יומן ידיים
        </button>
      )}
      {hands && (
        <HandsSheet
          tableKey={handsKey}
          players={[...seated].sort((a, b) => a.seat - b.seat).map((p) => ({ id: p.id, name: p.name, color: p.color }))}
          meId={meId}
          online={handsOnline}
          userId={userId}
          people={handsPeople}
          onClose={() => setHands(false)}
          showToast={showToast}
        />
      )}

      {placing ? (
        <button
          type="button"
          onClick={() => setPlacing(false)}
          className="w-full rounded-2xl bg-slate-800 py-4 text-lg font-bold text-slate-200 active:scale-[0.98]"
        >
          ביטול
        </button>
      ) : canManage ? (
        <>
          {players.length > 0 && (
            <p className="mb-2 text-center text-xs text-slate-500">
              {started ? 'הקש על שחקן לקנייה חוזרת' : 'הקש על שחקן לעריכה'} · גרור כדי להחליף מקום
            </p>
          )}
          <div className="flex gap-2">
            {started ? (
              <button type="button" disabled={players.length < 2 || !onEnd} onClick={onEnd} className={PRIMARY}>
                {onEnd ? 'סיום משחק 🏁' : 'סיום משחק – בשלב הבא'}
              </button>
            ) : (
              <button
                type="button"
                disabled={players.length < 2}
                onClick={() => act(onStart, 'המשחק התחיל – בהצלחה! 🍀')}
                className={PRIMARY}
              >
                המשחק התחיל 🎲
              </button>
            )}
            {!full && (
              <button
                type="button"
                onClick={startAdd}
                className={`flex items-center gap-1 rounded-2xl bg-amber-300 font-extrabold text-slate-900 shadow-lg shadow-amber-300/20 transition active:scale-95 ${
                  started ? 'px-4' : 'justify-center px-4 text-base'
                }`}
              >
                <span className="text-2xl leading-none">+</span>
                {started ? 'שחקן' : 'הוסף שחקן'}
              </button>
            )}
          </div>
        </>
      ) : onSeatSelf ? (
        started ? (
          <button type="button" onClick={() => setSheet({ type: 'seat-self', seat: null })} className={PRIMARY}>
            שב לשולחן 🪑
          </button>
        ) : (
          <p className="rounded-2xl bg-emerald-400/15 py-3 text-center font-bold text-emerald-200">
            הקש על + ליד כיסא פנוי כדי לשבת
          </p>
        )
      ) : (
        <p className="rounded-2xl bg-slate-800/60 py-3 text-center text-sm text-slate-400">
          צפייה בשולחן · רק המנהלים מעדכנים
        </p>
      )}

      {sheet?.type === 'seat-self' && (
        <BottomSheet
          onClose={close}
          title={
            <h2 className="mb-2 text-xl font-bold">
              {sheet.seat === null ? 'להצטרף לשולחן?' : `לשבת בכיסא ${sheet.seat + 1}?`}
            </h2>
          }
        >
          <p className="mb-4 text-sm text-slate-400">
            {sheet.seat === null ? 'תשב בסוף השולחן. ' : ''}מנהל השולחן יכול להעביר אותך מקום אחר כך.
          </p>
          <button
            type="button"
            onClick={() => {
              close();
              act(() => onSeatSelf(sheet.seat), 'התיישבת! בהצלחה 🍀');
            }}
            className="w-full rounded-2xl bg-emerald-400 py-4 text-lg font-extrabold text-slate-900 active:scale-[0.98]"
          >
            שב כאן 🪑
          </button>
        </BottomSheet>
      )}

      {sheet?.type === 'add' && (
        <AddPlayerSheet
          settings={settings}
          people={people}
          usedColors={players.map((p) => p.color)}
          colorOwners={Object.fromEntries(players.map((p) => [p.color, p.name]))}
          onClose={close}
          onAdd={({ name, amount, color, userId }) => {
            close();
            act(
              () => onAdd({ seat: sheet.seat, position: sheet.position, name, amount, color, userId }),
              `${name} הצטרף/ה לשולחן 🎉`
            );
          }}
        />
      )}

      {activePlayer && (
        <PlayerSheet
          key={activePlayer.id}
          player={activePlayer}
          players={players}
          cashLeft={cash.filter((c) => c.from === activePlayer.id)}
          rebuyAmounts={settings.rebuyAmounts}
          chipValue={settings.chipValue}
          canManage={canManage}
          canSelfAdd={canSelfAdd(activePlayer)}
          onClose={close}
          saving={(saving[activePlayer.id] ?? 0) > 0}
          onBuyIn={async (amount) => {
            const player = activePlayer;
            close();
            showToast(`שומר קנייה של ${formatShekel(amount)}…`);
            markSaving(player.id, 1);
            await act(() => onBuyIn(player, amount), `${player.name}: קנייה ${formatShekel(amount)} ✓`);
            markSaving(player.id, -1);
          }}
          onUndo={async () => {
            const player = activePlayer;
            markSaving(player.id, 1);
            await act(() => onUndo(player), `בוטלה קנייה של ${formatShekel(player.buyIns[player.buyIns.length - 1])}`);
            markSaving(player.id, -1);
          }}
          onRemove={() => {
            close();
            act(() => onRemove(activePlayer));
          }}
          // Leaving mid-game only makes sense once the game is on.
          onMarkOut={
            started && onMarkOut
              ? (kind, amount, cashLeft) => {
                  close();
                  act(() => onMarkOut(activePlayer, kind, amount, cashLeft), `${activePlayer.name} יצא מהמשחק`);
                }
              : undefined
          }
          onMarkBack={
            onMarkBack &&
            // The sheet stays open: a re-buy usually comes right after.
            (() =>
              full
                ? showToast('אין כיסא פנוי – מישהו צריך לפנות מקום קודם')
                : act(() => onMarkBack(activePlayer), `${activePlayer.name} חזר לשחק 🎉`))
          }
          onEditIdentity={
            onEditIdentity &&
            ((identity) => {
              close();
              act(() => onEditIdentity(activePlayer, identity), 'השם והצבע עודכנו ✓');
            })
          }
        />
      )}
    </>
  );
}
