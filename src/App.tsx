import { useEffect } from 'react';
import type { ReactNode } from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom';
import { AppShell } from './layouts/AppShell';
import { useAuth } from './lib/auth';
import { Button, Empty, Spinner } from './ds';
import { WelcomePage, AuthLinkPage, AuthRecoveryPage, AuthResetPage } from './pages/AuthPages';
import { HomePage } from './pages/HomePage';
import { DictionaryDetailPage, DictionaryPage, WordPage } from './pages/DictionaryPages';
import { PlanPage, ResultPage, ReviewPage, StudyPage } from './pages/StudyPages';
import { AiPage } from './pages/AiPage';
import { CustomDetailPage, CustomPage, HiddenPage, NotesPage } from './pages/NotesPages';
import { NotificationsPage, OverviewPage, ProfilePage, SettingsPage, StatusPage } from './pages/AccountPages';

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, [pathname]);
  return null;
}

function LoadingScreen() {
  return (
    <div className="app-loading">
      <Spinner />
      <span>正在准备你的学习空间…</span>
    </div>
  );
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

function CommunityRedirect() {
  return <Navigate to="/ai?tab=rooms" replace />;
}

function CommunityRoomRedirect() {
  const { roomId = '' } = useParams();
  return <Navigate to={`/ai?tab=rooms&room=${encodeURIComponent(roomId)}`} replace />;
}

function ProfileRedirect() {
  return <Navigate to="/profile" replace />;
}

function NotFoundPage() {
  const navigate = useNavigate();
  return (
    <div className="page page--narrow">
      <Empty
        icon="info"
        title="页面不存在"
        action={
          <Button variant="primary" onClick={() => navigate('/home')}>
            回到首页
          </Button>
        }
      >
        地址可能已变更，或内容已被移除。
      </Empty>
    </div>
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
              <AppShell />
            </RequireAuth>
          }
        >
          <Route path="/home" element={<HomePage />} />
          <Route path="/study" element={<StudyPage />} />
          <Route path="/review" element={<ReviewPage />} />
          <Route path="/plan" element={<PlanPage />} />
          <Route path="/result/:id" element={<ResultPage />} />
          <Route path="/dictionary" element={<DictionaryPage />} />
          <Route path="/dictionary/:dictId" element={<DictionaryDetailPage />} />
          <Route path="/word/:wordId" element={<WordPage />} />
          <Route path="/ai" element={<AiPage />} />
          <Route path="/community" element={<CommunityRedirect />} />
          <Route path="/community/:roomId" element={<CommunityRoomRedirect />} />
          <Route path="/stats" element={<ProfileRedirect />} />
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
