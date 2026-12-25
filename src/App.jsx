import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { DEFAULT_SETTINGS, cleanSettings, gameReducer, isAbsent, isLegacyGame, netOf, normalizeState } from './lib/game.js';
import { loadSettings, loadState, saveSettings, saveState } from './lib/storage.js';
import { useAuth } from './lib/auth.js';
import { createOnlineTable } from './lib/onlineTable.js';
import { captureInviteFromUrl, pendingInvite } from './lib/invite.js';
import { initialScreen, rememberScreen } from './lib/screen.js';
import TableScreen from './components/TableScreen.jsx';
import OnlineTable from './components/OnlineTable.jsx';
import EndGame from './components/EndGame.jsx';
import Settlement, { NewGameButton } from './components/Settlement.jsx';
import Confetti from './components/Confetti.jsx';
import Toast from './components/Toast.jsx';
import HomeScreen from './components/HomeScreen.jsx';
import TableSetup from './components/TableSetup.jsx';
import NameSetup from './components/NameSetup.jsx';
import ProfileScreen from './components/ProfileScreen.jsx';
import JoinScreen from './components/JoinScreen.jsx';
import StatsScreen from './components/StatsScreen.jsx';
import LocalSettingsSheet from './components/LocalSettingsSheet.jsx';
import SaveToStats from './components/SaveToStats.jsx';
import { GuideHelpButton } from './components/GuideHub.jsx';
import { CardsIcon } from './components/Icons.jsx';
import { friendlyError } from './lib/errors.js';

// Matches the page background (html/body in index.css and the theme-color meta).
const THEME_COLOR = '#0b1120';

export default function App() {
  // The save as stored (no defaults merged in): normalizeState fills in what an
  // older version didn't have.
  const [saved] = useState(() => loadState({}));
  const [state, dispatch] = useReducer(gameReducer, saved, normalizeState);
  // The app opens on the start screen, unless a table was open (refresh or
  // reopening the home-screen app returns to it). The local game lives in
  // `state`; online tables live in Supabase.
  // 'home' | 'profile' | 'stats' | 'setup-local' | 'setup-online' | 'game' (local) | 'online'
  const [start] = useState(() => initialScreen(state.tableOpen, window.location.href, isLegacyGame(saved)));
  const [screen, setScreen] = useState(start.screen);
  const [onlineTableId, setOnlineTableId] = useState(start.tableId);
  // An invite link opened now (or before a Google sign-in redirect).
  const [invite, setInvite] = useState(() => {
    captureInviteFromUrl();
    return pendingInvite();
  });
  const auth = useAuth();
  // First sign-in: confirm a display name (and pick a color) before anything else.
  // Dev only: ?setup=1 shows the first sign-in again for an account that already did it (to test it).
  const [previewSetup, setPreviewSetup] = useState(() => import.meta.env.DEV && new URLSearchParams(location.search).has('setup'));
  const needsName = Boolean(auth.session && auth.profile && (!auth.profile.name_confirmed_at || previewSetup));
  const [confetti, setConfetti] = useState(0);
  const [toast, setToast] = useState(null);
  const [localSettings, setLocalSettings] = useState(false);
  const toastTimer = useRef();

  useEffect(() => saveState(state), [state]);

  useEffect(() => rememberScreen(screen, onlineTableId), [screen, onlineTableId]);

  // Back at an online table after a refresh (or in stats), but signed out: go home.
  useEffect(() => {
    if ((screen === 'online' || screen === 'stats') && !auth.loading && !auth.session) setScreen('home');
  }, [screen, auth.loading, auth.session]);

  // Every screen uses the same dark background; re-assert the theme color on
  // each screen change so the browser toolbar never keeps a stale tint.
  useEffect(() => {
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_COLOR);
  }, [screen, state.view]);

  const endConfetti = useCallback(() => setConfetti(0), []);
  const celebrate = useCallback(() => setConfetti((n) => n + 1), []);

  // ms: how long it stays (longer for a message the player has to read).
  const showToast = useCallback((text, ms = 1800) => {
    clearTimeout(toastTimer.current);
    setToast({ text, key: Date.now() });
    toastTimer.current = setTimeout(() => setToast(null), ms);
  }, []);

  const setView = (view) => dispatch({ type: 'setView', view });
  const { players, view, started, settings } = state;
  const localNets = useMemo(() => players.map((p) => ({ id: p.id, net: netOf(state, p) ?? 0 })), [state]);
  // "לא כאן": cash is handed only to winners who are present.
  const localAbsent = useMemo(() => players.filter(isAbsent).map((p) => p.id), [players]);
  const goHome = () => setScreen('home');
  const openOnline = (id) => {
    setOnlineTableId(id);
    setScreen('online');
  };

  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col px-4 pt-[calc(env(safe-area-inset-top)+1rem)] pb-[max(1rem,env(safe-area-inset-bottom))]">
      {/* The status bar is see-through (black-translucent): a strip in the page color
          behind the clock, so a page scrolled up (e.g. by the keyboard) slides under it
          instead of mixing with the clock and battery. Sheets and toasts sit above it. */}
      <div aria-hidden className="pointer-events-none fixed inset-x-0 top-0 z-30 h-[env(safe-area-inset-top)] bg-[#0b1120]" />
      {needsName && (
        <NameSetup
          profile={auth.profile}
          onSaved={(profile) => {
            setPreviewSetup(false);
            auth.setProfile(profile);
          }}
        />
      )}

      {!needsName && invite && !auth.loading && (
        <JoinScreen
          invite={invite}
          auth={auth}
          onJoined={(tableId) => {
            setInvite(null);
            openOnline(tableId);
            showToast('הצטרפת לשולחן! בחר כיסא 🪑');
          }}
          onCancel={() => {
            setInvite(null);
            goHome();
          }}
        />
      )}

      {!needsName && !invite && screen === 'home' && (
        <HomeScreen
          state={state}
          auth={auth}
          onOpenProfile={() => setScreen('profile')}
          onContinueLocal={() => setScreen('game')}
          onNewLocal={() => setScreen('setup-local')}
          onContinueOnline={openOnline}
          onNewOnline={() => setScreen('setup-online')}
          onOpenStats={() => setScreen('stats')}
        />
      )}

      {!needsName && !invite && screen === 'stats' && auth.session && (
        <StatsScreen userId={auth.session.user.id} profile={auth.profile} onBack={goHome} onOpenTable={openOnline} showToast={showToast} />
      )}

      {!needsName && !invite && screen === 'profile' && auth.profile && (
        <ProfileScreen
          profile={auth.profile}
          onBack={goHome}
          onSaved={(profile) => {
            auth.setProfile(profile);
            goHome();
            showToast('הפרופיל נשמר ✓');
          }}
        />
      )}

      {!needsName && !invite && (screen === 'setup-local' || screen === 'setup-online') && (
        <TableSetup
          online={screen === 'setup-online'}
          defaults={cleanSettings(loadSettings(DEFAULT_SETTINGS))}
          onBack={goHome}
          onOpen={async (newSettings, buyInMode, tableName) => {
            saveSettings(newSettings);
            if (screen === 'setup-online') {
              try {
                openOnline(await createOnlineTable(newSettings, buyInMode, tableName));
                showToast('השולחן האונליין נפתח 🎉');
              } catch (e) {
                showToast(`לא הצלחנו לפתוח שולחן: ${friendlyError(e)}`);
              }
              return;
            }
            dispatch({ type: 'openTable', settings: newSettings });
            setScreen('game');
            showToast('השולחן נפתח – הושיבו שחקנים 🎉');
          }}
        />
      )}

      {!needsName && !invite && screen === 'online' && auth.loading && (
        <p className="flex flex-1 items-center justify-center text-slate-400">טוען את השולחן…</p>
      )}

      {!needsName && !invite && screen === 'online' && onlineTableId && auth.session && (
        <OnlineTable
          key={onlineTableId}
          tableId={onlineTableId}
          userId={auth.session.user.id}
          onHome={goHome}
          showToast={showToast}
          onCelebrate={celebrate}
        />
      )}

      {!needsName && !invite && screen === 'game' && (
        <header className="mb-2 flex items-center gap-2">
          <button type="button" onClick={goHome} aria-label="מסך הבית" className="flex items-center gap-2 rounded-2xl active:scale-95">
            <CardsIcon className="h-9 w-9 drop-shadow" />
            <h1 className="text-2xl font-extrabold tracking-tight">Poker Nights</h1>
          </button>
          <span className="rounded-full bg-slate-700/60 px-2 py-0.5 text-xs font-bold text-slate-300">📱 מקומי</span>
          <GuideHelpButton
            topic={view === 'settle' ? 'settle' : view === 'end' ? 'end' : started ? 'buyins' : 'seats'}
            className="ms-auto h-9 w-9 rounded-xl bg-slate-800 text-base font-extrabold text-slate-200 active:scale-95"
          />
          <button
            type="button"
            onClick={() => setLocalSettings(true)}
            aria-label="הגדרות השולחן"
            className="rounded-xl bg-slate-800 px-3 py-2 text-sm font-bold text-slate-200 active:scale-95"
          >
            ⚙️
          </button>
        </header>
      )}

      {!needsName && !invite && screen === 'game' && view === 'table' && (
        <TableScreen
          handsKey="local"
          players={players}
          started={started}
          settings={settings}
          onAdd={({ seat, position, name, amount, color }) =>
            dispatch(
              started
                ? { type: 'addPlayer', position, name, amount, color, at: Date.now() }
                : { type: 'seatPlayer', seat, name, amount, color, at: Date.now() }
            )
          }
          onBuyIn={(player, amount) => dispatch({ type: 'addBuyIn', id: player.id, amount, at: Date.now() })}
          onUndo={(player) => dispatch({ type: 'undoBuyIn', id: player.id })}
          onRemove={(player) => dispatch({ type: 'removePlayer', id: player.id })}
          onMove={(id, seat) => dispatch({ type: 'moveSeat', id, seat })}
          cash={state.cash}
          onMarkOut={(player, kind, chips, cash) => {
            dispatch({ type: 'markOut', id: player.id, kind, chips });
            for (const amount of cash?.bills ?? []) dispatch({ type: 'addCash', from: cash.from, amount });
          }}
          onMarkBack={(player) => dispatch({ type: 'markBack', id: player.id })}
          onStart={() => dispatch({ type: 'startGame' })}
          onEnd={() => setView('end')}
          showToast={showToast}
        />
      )}

      {!needsName && !invite && screen === 'game' && view === 'end' && (
        <EndGame
          state={state}
          onMode={(mode) => dispatch({ type: 'setEndMode', mode })}
          onFinal={(id, amount) => dispatch({ type: 'setFinal', id, amount })}
          onAddCash={(cash) => cash.bills.forEach((amount) => dispatch({ type: 'addCash', from: cash.from, amount }))}
          onRemoveCash={(id) => dispatch({ type: 'removeCash', id })}
          onBack={() => setView('table')}
          onSettle={() => {
            setView('settle');
            celebrate();
          }}
        />
      )}

      {!needsName && !invite && screen === 'game' && view === 'settle' && (
        <Settlement
          showPodium
          players={players}
          entries={localNets}
          rounding={settings.rounding}
          cash={state.cash}
          absent={localAbsent}
          onAbsentChange={(id, absent) => dispatch({ type: 'setAbsent', id, absent })}
          onRoundingChange={(unit) => dispatch({ type: 'setRounding', unit })}
          adjust={state.adjust}
          onAdjustChange={(adjust) => dispatch({ type: 'setAdjust', adjust })}
          waivers={state.waivers}
          onWaiversChange={(waivers) => dispatch({ type: 'setWaivers', waivers })}
          onBack={() => setView('end')}
        >
          {auth.session && (
            <SaveToStats
              state={state}
              userId={auth.session.user.id}
              savedId={state.savedTableId}
              onSaved={(tableId) => dispatch({ type: 'markSaved', tableId })}
              onOpen={openOnline}
              showToast={showToast}
            />
          )}
          <NewGameButton
            onNewGame={() => {
              dispatch({ type: 'newGame' });
              goHome();
            }}
          />
        </Settlement>
      )}

      {!needsName && !invite && screen === 'game' && localSettings && (
        <LocalSettingsSheet
          settings={settings}
          onRounding={(unit) => dispatch({ type: 'setRounding', unit })}
          onChipValue={(value) => dispatch({ type: 'setChipValue', value })}
          onAmounts={(amounts) => {
            dispatch({ type: 'setAmounts', ...amounts });
            showToast('הסכומים עודכנו');
          }}
          onClose={() => setLocalSettings(false)}
        />
      )}

      {confetti > 0 && <Confetti key={confetti} onDone={endConfetti} />}
      <Toast toast={toast} />
    </div>
  );
}
