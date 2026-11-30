import { useEffect } from 'react';
import type { ReactNode } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AppFrame, ButtonLink, EmptyState, LoadingScreen, Page } from './ui';
import { useAuth } from './lib/auth';
import { WelcomePage, AuthLinkPage, AuthRecoveryPage, AuthResetPage } from './pages/AuthPages';
import { HomePage } from './pages/HomePage';
import { DictionaryDetailPage, DictionaryPage, WordPage } from './pages/DictionaryPages';
import { PlanPage, ResultPage, ReviewPage, StatsPage, StudyPage } from './pages/StudyPages';
import { AiPage } from './pages/AiPage';
import { CommunityPage, RoomPage } from './pages/CommunityPages';
import { CustomDetailPage, CustomPage, HiddenPage, NotesPage } from './pages/NotesPages';
import {
  NotificationsPage,
  OverviewPage,
  ProfilePage,
  SettingsPage,
  StatusPage,
} from './pages/AccountPages';

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [pathname]);
  return null;
}

function RequireAuth({ children }: { children: ReactNode }) {
  const { session, loading } = useAuth();
  const location = useLocation();
  if (loading) return <LoadingScreen />;
  if (!session) return <Navigate to="/welcome" replace state={{ from: location.pathname + location.search }} />;
  return children;
}

function RootRedirect() {
  const { session, loading } = useAuth();
  if (loading) return <LoadingScreen />;
  return <Navigate to={session ? '/home' : '/welcome'} replace />;
}

function NotFoundPage() {
  return (
    <Page width="narrow">
      <EmptyState
        icon="compass"
        title="页面不存在"
        hint="地址可能已变更，或内容已被移除。回到首页继续今天的学习。"
        action={
          <ButtonLink to="/home" variant="primary">
            回到首页
          </ButtonLink>
        }
      />
    </Page>
  );
}

export default function App() {
  return (
    <>
      <ScrollToTop />
      <Routes>
        <Route path="/" element={<RootRedirect />} />
        <Route path="/welcome" element={<WelcomePage />} />
        <Route path="/auth/link" element={<AuthLinkPage />} />
        <Route path="/auth/recovery" element={<AuthRecoveryPage />} />
        <Route path="/auth/reset" element={<AuthResetPage />} />

        <Route
          element={
            <RequireAuth>
              <AppFrame />
            </RequireAuth>
          }
        >
          <Route path="/home" element={<HomePage />} />
          <Route path="/study" element={<StudyPage />} />
          <Route path="/review" element={<ReviewPage />} />
          <Route path="/plan" element={<PlanPage />} />
          <Route path="/stats" element={<StatsPage />} />
          <Route path="/result/:id" element={<ResultPage />} />
          <Route path="/dictionary" element={<DictionaryPage />} />
          <Route path="/dictionary/:dictId" element={<DictionaryDetailPage />} />
          <Route path="/word/:wordId" element={<WordPage />} />
          <Route path="/ai" element={<AiPage />} />
          <Route path="/community" element={<CommunityPage />} />
          <Route path="/community/:roomId" element={<RoomPage />} />
          <Route path="/notifications" element={<NotificationsPage />} />
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/notes" element={<NotesPage />} />
          <Route path="/custom" element={<CustomPage />} />
          <Route path="/extras/:id" element={<CustomDetailPage />} />
          <Route path="/hidden" element={<HiddenPage />} />
          <Route path="/overview" element={<OverviewPage />} />
          <Route path="/status" element={<StatusPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
    </>
  );
}
