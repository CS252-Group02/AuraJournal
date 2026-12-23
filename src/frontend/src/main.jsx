import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import JournalPage from './pages/JournalPage.jsx';
import JournalEditorPage from './pages/JournalEditorPage.jsx';
import LoginPage from './pages/LoginPage.jsx';
import RegisterPage from './pages/RegisterPage.jsx';
import RecordPage from './pages/RecordPage.jsx';
import HistoryPage from './pages/HistoryPage.jsx';
import EntryPage from './pages/EntryPage.jsx';
import ReflectionChatPage from './pages/ReflectionChatPage.jsx';
import ReflectionPage from './pages/ReflectionPage.jsx';
import DashboardPage from './pages/DashboardPage.jsx';
import DayPage from './pages/DayPage.jsx';
import SettingsPage from './pages/SettingsPage.jsx';
import LandingPage from './pages/LandingPage.jsx';
import AnnualRecapPage from './pages/AnnualRecapPage.jsx';
import LivingMemoirPage from './pages/LivingMemoirPage.jsx';
import ScenicRecordPage from './pages/ScenicRecordPage.jsx';
import { CookieNoticePage, PrivacyPolicyPage, TermsOfServicePage } from './features/privacy/PolicyPages.jsx';
import AppShell from './components/layout/AppShell.jsx';
import './styles/index.css';
import { AuthProvider, GuestPage, PrivatePage, useAuth } from './auth/Auth.jsx';
import { ThemeProvider } from './theme/ThemeProvider.jsx';
import { applyMotion } from './features/settings/preferences.js';

applyMotion();

function DashboardRedirect() {
  const location=useLocation(),params=new URLSearchParams(location.search),next=new URLSearchParams();
  if(params.has('month'))next.set('month',params.get('month'));
  if(params.has('date'))return <Navigate to={`/journal/day/${params.get('date')}`} replace />;
  next.set('view','calendar');return <Navigate to={`/history?${next}`} replace />;
}
function MemoriesRedirect() {
  const location = useLocation(), previous = new URLSearchParams(location.search), params = new URLSearchParams();
  // Keep the integrated weekly implementation and existing /memories deep links.
  if (previous.has('week')) params.set('week', previous.get('week'));
  params.set('section', 'pixels');
  return <Navigate to={`/reflection?${params}#pixel-memories-heading`} replace state={location.state} />;
}
function RootOrShell() {
  const { user } = useAuth();
  const location = useLocation();
  if (!user && location.pathname === '/') return <LandingPage />;
  return <PrivatePage><AppShell /></PrivatePage>;
}

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ThemeProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/welcome" element={<LandingPage />} />
          <Route path="/privacy" element={<PrivacyPolicyPage />} />
          <Route path="/terms" element={<TermsOfServicePage />} />
          <Route path="/cookies" element={<CookieNoticePage />} />
          <Route element={<AuthProvider><Outlet /></AuthProvider>}>
            <Route element={<RootOrShell />}>
              <Route index element={<JournalPage />} />
              <Route path="/dashboard" element={<DashboardRedirect />} />
              <Route path="/memories" element={<MemoriesRedirect />} />
              <Route path="/history" element={<HistoryPage />} />
              <Route path="/journal/new" element={<JournalEditorPage />} />
              <Route path="/journal/day/:date" element={<DayPage />} />
              <Route path="/journal/:id" element={<EntryPage />} />
              <Route path="/reflection-chat" element={<ReflectionChatPage />} />
              <Route path="/reflection-chat/:chatId" element={<ReflectionChatPage />} />
              <Route path="/reflection" element={<ReflectionPage />} />
              <Route path="/record" element={<RecordPage />} />
              <Route path="/settings" element={<SettingsPage />} />
            </Route>
            <Route path="/record/scenic" element={<PrivatePage><ScenicRecordPage /></PrivatePage>} />
            <Route path="/recap" element={<PrivatePage><Navigate to={`/recap/${new Date().getFullYear()}`} state={{ fromJourney: true }} replace /></PrivatePage>} />
            <Route path="/recap/:year" element={<PrivatePage><AnnualRecapPage /></PrivatePage>} />
            <Route path="/memoir" element={<PrivatePage><Navigate to={`/memoir/${new Date().getFullYear()}`} replace /></PrivatePage>} />
            <Route path="/memoir/:year" element={<PrivatePage><LivingMemoirPage /></PrivatePage>} />
            <Route path="/login" element={<GuestPage><LoginPage /></GuestPage>} />
            <Route path="/register" element={<GuestPage><RegisterPage /></GuestPage>} />
          </Route>
        </Routes>
      </BrowserRouter>
    </ThemeProvider>
  </React.StrictMode>,
);
