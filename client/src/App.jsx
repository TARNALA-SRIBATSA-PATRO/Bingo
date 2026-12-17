import { lazy, Suspense, useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { SocketProvider } from './context/SocketContext';
import { GameProvider } from './context/GameContext';
import { AudioProvider } from './context/AudioContext';
import Notification from './components/Notification';
import GlobalModals from './components/GlobalModals';
import InstallPwaButton from './components/InstallPwaButton';
import PushNotificationPrompt from './components/PushNotificationPrompt';
import FriendsLayer from './components/FriendsLayer';
import { LastRoomTracker } from './components/Rematch';
import ProgressLayer from './components/ProgressLayer';
import TutorialLayer from './components/TutorialLayer';
import UpdateManager from './components/UpdateManager';
import BackNavigationHandler from './components/BackNavigationHandler';
import Footer from './components/Footer';
import ErrorBoundary from './components/ErrorBoundary';
import LandingPage from './pages/LandingPage';
import HowToPlay from './pages/HowToPlay';
import Lobby from './pages/Lobby';
import BoardSetup from './pages/BoardSetup';
import GamePage from './pages/GamePage';
import RouteLoading from './components/RouteLoading';
import { loadWatchPage, loadLegalPage, loadAdminDashboard, prefetchLazyScreens } from './utils/prefetch';
import { initAnalytics } from './services/analytics';
import './App.css';
import AnnouncementBanner from './components/AnnouncementBanner';
import EventBanner from './components/EventBanner';
import './utils/cardTheme'; // applies the saved card theme (html.card-theme-*)

// Rarely used screens load on demand; the playing screens above stay in the main bundle so a bot
// game works offline from the first visit.
const WatchPage = lazy(loadWatchPage);
const LegalPage = lazy(loadLegalPage);
const AdminDashboard = lazy(loadAdminDashboard);

function App() {
  useEffect(() => {
    const cleanup = initAnalytics();
    // Admin visits skip it: the dashboard is all they need.
    if (!window.location.pathname.startsWith('/sys-admin')) prefetchLazyScreens();
    return cleanup;
  }, []);

  return (
    <BrowserRouter>
      <AudioProvider>
        <SocketProvider>
          <GameProvider>
            <div className="app-wrapper">
              <BackNavigationHandler />
              <UpdateManager />
              <Notification />
              <GlobalModals />
              <InstallPwaButton />
              <PushNotificationPrompt />
              <FriendsLayer />
              <LastRoomTracker />
              <ProgressLayer />
              <ErrorBoundary>
              <Routes>
                <Route path="/" element={<LandingPage />} />
                <Route path="/how-to-play" element={<HowToPlay />} />
                <Route path="/lobby" element={<Lobby />} />
                <Route path="/board-setup" element={<BoardSetup />} />
                <Route path="/game" element={<GamePage />} />
                <Route path="/watch" element={<Suspense fallback={<RouteLoading />}><WatchPage /></Suspense>} />
                <Route path="/legal" element={<Suspense fallback={<RouteLoading />}><LegalPage /></Suspense>} />
                <Route path="/sys-admin-panel-92f7" element={<Suspense fallback={<RouteLoading />}><AdminDashboard /></Suspense>} />
                <Route path="/admin" element={<Navigate to="/" replace />} />
                <Route path="/dashboard" element={<Navigate to="/" replace />} />
                <Route path="/cpanel" element={<Navigate to="/" replace />} />
              </Routes>
              </ErrorBoundary>
              <Footer />
              <EventBanner />
              <AnnouncementBanner />
              <TutorialLayer />
            </div>
          </GameProvider>
        </SocketProvider>
      </AudioProvider>
    </BrowserRouter>
  );
}

export default App;
