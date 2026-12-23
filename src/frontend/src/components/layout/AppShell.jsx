import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import Sidebar from './Sidebar.jsx';
import FloatingRecordButton from './FloatingRecordButton.jsx';
import NavigationIcon from './NavigationIcon.jsx';
import Book from './Book.jsx';
import LumiTutorial from '../lumi/LumiTutorial.jsx';
import LumiCompanionWidget from '../lumi/LumiCompanionWidget.jsx';
import { LumiContext } from '../lumi/lumiContext.js';
import StreakCelebrationModal from '../../features/streak/StreakCelebrationModal.jsx';
import { usePreferences } from '../../features/settings/usePreferences.js';
import { CREATION_PAGES, turnDirection } from './bookPages.js';
import { suggestScenicTheme } from '../../features/scenic-record/scenicThemes.js';
import { SPREAD_QUERY } from './pageTurn.js';
import { activeDestination, navigationMode, shouldGuardLink } from './navigation.js';
import { usePageDirection } from '../../lib/motion.js';
import { useAuth } from '../../auth/AuthContext.js';
import { useNavigationScroll } from './useNavigationScroll.js';
import { MusicProvider } from '../../features/music/MusicContext.jsx';
import MusicWidget from '../../features/music/MusicWidget.jsx';
import { LUMI_MOOD_DURATION_MS } from '../../features/music/musicCatalog.js';

export default function AppShell() {
  const auth = useAuth();
  useNavigationScroll(auth?.user?.id);
  const location = useLocation(), navigate = useNavigate(), mode = navigationMode(location.pathname);
  const direction = usePageDirection(location.pathname);
  const [spread, setSpread] = useState(() => Boolean(globalThis.matchMedia?.(SPREAD_QUERY).matches));
  const [open, setOpen] = useState(false);
  const [preferences] = usePreferences();
  const [lumiSignal, setLumiSignalState] = useState({});
  const [tourOpen, setTourOpen] = useState(false);
  const [lumiMood, setLumiMood] = useState(null);
  const [streakModal, setStreakModal] = useState(null);
  const [scenicIndex, setScenicIndex] = useState(0);
  const dialog = useRef(null), opener = useRef(null), guard = useRef(null), restoreFocus = useRef(true);
  const handledStreakKeys = useRef(new Set());
  const moodTimerRef = useRef(null);
  const currentPathRef = useRef(location.pathname);
  currentPathRef.current = location.pathname;
  const drawerMode = !spread;
  const setSignal = useCallback(next => {
    setLumiSignalState(prev => ({ ...prev, ...(next || {}) }));
  }, []);
  const clearMood = useCallback(() => {
    if (moodTimerRef.current) {
      clearTimeout(moodTimerRef.current);
      moodTimerRef.current = null;
    }
    setLumiMood(null);
  }, []);
  const triggerMood = useCallback((level, durationMs = LUMI_MOOD_DURATION_MS) => {
    const numeric = Number(level);
    if (!Number.isInteger(numeric) || numeric < 1 || numeric > 5) return;
    if (moodTimerRef.current) clearTimeout(moodTimerRef.current);
    setLumiMood({ level: numeric, expiresAt: Date.now() + durationMs });
    moodTimerRef.current = setTimeout(() => {
      moodTimerRef.current = null;
      setLumiMood(null);
    }, durationMs);
  }, []);
  useEffect(() => clearMood, [auth?.user?.id, clearMood]);
  const celebrateStreak = useCallback((event, options = {}) => {
    if (!event) return;
    if (options.key) {
      if (handledStreakKeys.current.has(options.key)) return;
      handledStreakKeys.current.add(options.key);
    }
    if (options.force || (event.extended_today && preferences.showStreak)) {
      setStreakModal({ event, pathname: currentPathRef.current });
    }
  }, [preferences.showStreak]);
  useEffect(() => {
    if (streakModal && streakModal.pathname !== location.pathname) {
      setStreakModal(null);
    }
  }, [streakModal, location.pathname]);
  const lumiValue = useMemo(() => ({
    setSignal,
    celebrateStreak,
    triggerMood,
    clearMood,
  }), [setSignal, celebrateStreak, triggerMood, clearMood]);
  const registerNavigationGuard = useCallback(callback => {
    guard.current = callback;
    return () => { if (guard.current === callback) guard.current = null; };
  }, []);
  const confirmNavigation = useCallback(() => !guard.current || guard.current(), []);
  const navigateBook = useCallback(destination => {
    const current = location.pathname.replace(/\/+$/, '') || '/';
    const keepState = CREATION_PAGES.includes(current) && CREATION_PAGES.includes(destination);
    navigate(destination, keepState ? { state: location.state } : undefined);
  }, [location.pathname, location.state, navigate]);
  const openSidebar = useCallback(event => {
    opener.current = event?.currentTarget || document.activeElement; restoreFocus.current = true; setOpen(true);
  }, []);
  const closeSidebar = useCallback((restore = true) => { restoreFocus.current = restore; setOpen(false); }, []);
  useEffect(() => {
    const query = window.matchMedia(SPREAD_QUERY);
    const resize = () => { setSpread(query.matches); closeSidebar(); };
    query.addEventListener('change', resize);
    return () => query.removeEventListener('change', resize);
  }, [closeSidebar]);
  useEffect(() => { closeSidebar(false); }, [location.key, closeSidebar]);
  useLayoutEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (open && drawerMode) {
      if (!element.open) element.showModal();
      element.querySelector('.sidebar-close')?.focus({ preventScroll: true });
      const overflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      return () => {
        if (element.open) element.close();
        document.body.style.overflow = overflow;
        if (restoreFocus.current && opener.current?.isConnected) opener.current.focus({ preventScroll: true });
      };
    }
  }, [open, drawerMode]);
  const pageKey = /^\/reflection-chat(?:\/|$)/.test(location.pathname) ? '/reflection-chat' : location.pathname;
  const previousTurnRef = useRef({ path: location.pathname, turnKey: pageKey, dir: 'none' });
  const computedTurnDir = previousTurnRef.current.turnKey === pageKey
    ? previousTurnRef.current.dir
    : turnDirection(previousTurnRef.current.path, location.pathname);
  useEffect(() => {
    previousTurnRef.current = { path: location.pathname, turnKey: pageKey, dir: computedTurnDir };
  }, [location.pathname, pageKey, computedTurnDir]);
  const isRecordPage = (location.pathname.replace(/\/+$/, '') || '/') === '/record';
  const suggestedTheme = suggestScenicTheme(scenicIndex);
  const page = <div key={pageKey} className="page-move" data-direction={direction}>
    <Outlet context={{ openSidebar, sidebarOpen: open, registerNavigationGuard, confirmNavigation }} />
  </div>;
  function protectNavigation(event) {
    const link = event.target.closest?.('a[href]');
    if (shouldGuardLink(event, link, window.location) && !confirmNavigation()) event.preventDefault();
  }
  const menu = drawerMode ? <button className="shell-mobile-toggle" type="button" onClick={openSidebar}
    aria-label="Open navigation" aria-expanded={open} aria-controls="app-navigation-drawer"><NavigationIcon name="menu" /></button> : null;
  const year = new Date().getFullYear();
  function visitTourPage(path) {
    if (location.pathname !== path) {
      if (!confirmNavigation()) return;
      navigate(path);
    }
    setTourOpen(true);
  }
  function closeTour() {
    setTourOpen(false);
    requestAnimationFrame(() => document.querySelector('.lumi-mascot-btn')?.focus({ preventScroll: true }));
  }
  const companion = tourOpen ? null : <LumiCompanionWidget
    onStartTutorial={() => visitTourPage('/')}
    currentPath={location.pathname}
    turnKey={pageKey}
    turnDirection={computedTurnDir}
    isRecordPage={isRecordPage}
    suggestedTheme={suggestedTheme}
    onAcceptScenicTheme={id => navigate(`/record/scenic?theme=${encodeURIComponent(id)}`, { state: location.state })}
    onCycleScenicTheme={() => setScenicIndex(i => i + 1)}
    isRecording={Boolean(lumiSignal.isRecording)}
    isWriting={Boolean(lumiSignal.isWriting)}
    isReflecting={Boolean(lumiSignal.isReflecting)}
    streakDays={lumiSignal.streakDays ?? 0}
    hasEntryToday={Boolean(lumiSignal.hasEntryToday)}
    hasRecapData={Boolean(lumiSignal.hasRecapData)}
    moodLevel={lumiMood?.level ?? null}
    onStartEntry={() => navigate(preferences.startWith === 'writing' ? '/journal/new' : '/record')}
    onOpenRecap={() => navigate(`/recap/${year}`, { state: { fromJourney: true } })}
  />;
  return <LumiContext.Provider value={lumiValue}>
    <MusicProvider userId={auth?.user?.id} isRecording={Boolean(lumiSignal.isRecording)}>
    <div className={`app-shell${mode.floatingRecord ? ' has-floating-record' : ''}`}
      onClickCapture={protectNavigation}>
      <a className="shell-skip" href="#app-content">Skip to content</a>
      {drawerMode && <dialog ref={dialog} id="app-navigation-drawer" className="shell-navigation-dialog" aria-label="Journal navigation"
        onCancel={event => { event.preventDefault(); closeSidebar(); }} onClose={() => setOpen(false)}
        onKeyDown={event => {
          if (event.key === 'Escape') { event.preventDefault(); closeSidebar(); return; }
          if (event.key !== 'Tab') return;
          const controls = [...event.currentTarget.querySelectorAll('a[href], button:not(:disabled)')]
            .filter(control => control.getClientRects().length > 0);
          const first = controls[0], last = controls.at(-1);
          if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
          else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
        }}
        onClick={event => { if (event.target === event.currentTarget) closeSidebar(); }}>
        <Sidebar onClose={() => closeSidebar()} onNavigate={() => closeSidebar(false)} />
      </dialog>}
      <MusicWidget />
      <div className="shell-content" id="app-content" tabIndex={-1}>
        <Book location={location} path={location.pathname} turnKey={pageKey} active={activeDestination(location)} menu={menu} spread={spread}
          onNavigate={navigateBook} confirmNavigation={confirmNavigation} companion={companion}
          action={mode.floatingRecord ? <FloatingRecordButton /> : null}>{page}</Book>
      </div>
      {tourOpen && !open && !streakModal && <LumiTutorial key={location.pathname}
        location={location} visit={visitTourPage} onClose={closeTour} />}
      <StreakCelebrationModal
        open={Boolean(streakModal?.event)}
        previousStreak={streakModal?.event?.previous_streak ?? 0}
        currentStreak={streakModal?.event?.current_streak ?? 1}
        weekDays={streakModal?.event?.week_days}
        todayIndex={streakModal?.event?.today_index}
        mascotMode="svg"
        reducedMotion={preferences.motion === 'reduced'}
        onClose={() => setStreakModal(null)}
      />
    </div>
    </MusicProvider>
  </LumiContext.Provider>;
}
