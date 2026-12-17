import React, { useState, useEffect } from 'react';
import { useAuth } from './contexts/AuthContext';
import { useWebSocket } from './contexts/WebSocketContext';
import { AuthPage } from './pages/AuthPage';
import { Sidebar, NavigationTab } from './components/layout/Sidebar';
import { Header } from './components/layout/Header';
import { ToastContainer } from './components/common/ToastContainer';
import { ErrorMessage } from './components/common/ErrorMessage';
import { DashboardPage } from './pages/DashboardPage';
import { DevicesPage } from './pages/DevicesPage';
import { TelemetryPage } from './pages/TelemetryPage';
import { RulesPage } from './pages/RulesPage';
import { AlertsPage } from './pages/AlertsPage';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { SimulatorPage } from './pages/SimulatorPage';
import { TelemetryDashboard } from './dashboard/TelemetryDashboard';
import { api } from './services/api';
import { Activity, GitBranch, LayoutGrid, LineChart as LineChartIcon } from 'lucide-react';

export const AppContent: React.FC = () => {
  const { isAuthenticated, isLoading } = useAuth();
  const [currentTab, setCurrentTab] = useState<NavigationTab>('dashboard');
  const [telemetryView, setTelemetryView] = useState<'dashboard' | 'studio'>('dashboard');
  const [focusedTelemetryDeviceId, setFocusedTelemetryDeviceId] = useState<string>('all');
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isSimRunning, setIsSimRunning] = useState(true);
  const [dismissedGlobalError, setDismissedGlobalError] = useState<string | null>(null);
  const [alertStats, setAlertStats] = useState({ active_total: 0, critical: 0, warning: 0, info: 0 });

  const {
    subscribeAlerts,
    graphStatuses,
    isConnected,
    connectionStatus,
    lastError,
    reconnect,
  } = useWebSocket();
  const activePipelineCount = Object.values(graphStatuses).filter(
    (g) => g.status === 'active'
  ).length;

  useEffect(() => {
    const handleNavigateTelemetry = (evt: Event) => {
      const customEvt = evt as CustomEvent<{ deviceId?: string }>;
      if (customEvt.detail?.deviceId) {
        setFocusedTelemetryDeviceId(customEvt.detail.deviceId);
      }
      setTelemetryView('dashboard');
      setCurrentTab('telemetry');
    };
    window.addEventListener('nexusflow:navigate-telemetry', handleNavigateTelemetry);
    return () => {
      window.removeEventListener('nexusflow:navigate-telemetry', handleNavigateTelemetry);
    };
  }, []);

  // Load simulator state and alert stats
  useEffect(() => {
    if (isAuthenticated) {
      api.getSimulatorStatus().then(s => setIsSimRunning(s.is_running)).catch(() => {});
      api.getAlertStats().then(s => setAlertStats(s)).catch(() => {});
    }
  }, [isAuthenticated, currentTab]);

  // Real-time alert counter update
  useEffect(() => {
    const unsub = subscribeAlerts(() => {
      setAlertStats(prev => ({
        ...prev,
        active_total: prev.active_total + 1,
      }));
    });
    return () => unsub();
  }, [subscribeAlerts]);

  const handleToggleSimulator = async () => {
    try {
      if (isSimRunning) {
        await api.stopSimulator();
        setIsSimRunning(false);
      } else {
        await api.startSimulator();
        setIsSimRunning(true);
      }
    } catch (err) {
      console.error('Error toggling simulator:', err);
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-nexus-bg flex flex-col items-center justify-center">
        <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-cyan-600 to-blue-600 flex items-center justify-center glow-cyan mb-4 animate-bounce">
          <Activity className="w-6 h-6 text-white" />
        </div>
        <p className="text-sm font-semibold text-slate-300">Initializing NexusFlow Engine...</p>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <AuthPage />;
  }

  const renderActiveTab = () => {
    switch (currentTab) {
      case 'dashboard':
        return <DashboardPage onNavigateTab={setCurrentTab} />;
      case 'devices':
        return <DevicesPage />;
      case 'telemetry':
        return (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-900 border border-slate-800">
                <button
                  type="button"
                  onClick={() => setTelemetryView('dashboard')}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                    telemetryView === 'dashboard'
                      ? 'bg-gradient-to-r from-cyan-600 to-blue-600 text-white shadow-md glow-cyan'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                  <span>Live Sensor Dashboard</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTelemetryView('studio')}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                    telemetryView === 'studio'
                      ? 'bg-gradient-to-r from-cyan-600 to-blue-600 text-white shadow-md glow-cyan'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <LineChartIcon className="w-3.5 h-3.5" />
                  <span>Telemetry Studio</span>
                </button>
              </div>

              <div className="flex items-center gap-2 text-xs">
                <span
                  className={`px-2.5 py-1 rounded-full border font-medium ${
                    isConnected
                      ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                      : 'bg-amber-500/10 text-amber-300 border-amber-500/30'
                  }`}
                >
                  {activePipelineCount > 0
                    ? `${activePipelineCount} Pipeline${activePipelineCount > 1 ? 's' : ''} Active`
                    : isConnected
                    ? 'Stream Ready'
                    : 'Stream Offline'}
                </span>
                <button
                  type="button"
                  onClick={() => setCurrentTab('rules')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-cyan-300 border border-slate-700 font-semibold transition-colors"
                >
                  <GitBranch className="w-3.5 h-3.5" />
                  <span>Open Flow Studio</span>
                </button>
              </div>
            </div>
            {telemetryView === 'dashboard' ? (
              <TelemetryDashboard
                initialDeviceId={focusedTelemetryDeviceId}
                onDeviceFilterChange={setFocusedTelemetryDeviceId}
                onNavigateToRules={() => setCurrentTab('rules')}
              />
            ) : (
              <TelemetryPage />
            )}
          </div>
        );
      case 'rules':
        return <RulesPage />;
      case 'alerts':
        return <AlertsPage />;
      case 'analytics':
        return <AnalyticsPage />;
      case 'simulator':
        return <SimulatorPage />;
      default:
        return <DashboardPage onNavigateTab={setCurrentTab} />;
    }
  };

  return (
    <div className="min-h-screen bg-nexus-bg text-slate-100 flex">
      <a
        href="#nexusflow-main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:px-4 focus:py-2 focus:rounded-lg focus:bg-cyan-600 focus:text-white focus:text-xs focus:font-bold"
      >
        Skip to main content
      </a>

      {/* Toast Notification Container */}
      <ToastContainer />

      {/* Sidebar for Desktop */}
      <div className="hidden md:block">
        <Sidebar
          currentTab={currentTab}
          onSelectTab={setCurrentTab}
          isCollapsed={isSidebarCollapsed}
          onToggleCollapse={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
          alertCount={alertStats.active_total}
        />
      </div>

      {/* Mobile Drawer */}
      {isMobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div 
            className="fixed inset-0 bg-black/70 backdrop-blur-sm"
            onClick={() => setIsMobileMenuOpen(false)}
          />
          <div className="relative z-10 w-64">
            <Sidebar
              currentTab={currentTab}
              onSelectTab={(tab) => {
                setCurrentTab(tab);
                setIsMobileMenuOpen(false);
              }}
              isCollapsed={false}
              onToggleCollapse={() => setIsMobileMenuOpen(false)}
              alertCount={alertStats.active_total}
            />
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div
        className={`flex-1 flex flex-col min-h-screen transition-all duration-300 ${
          isSidebarCollapsed ? 'md:ml-20' : 'md:ml-64'
        }`}
      >
        <Header
          currentTab={currentTab}
          onSelectTab={setCurrentTab}
          onMobileMenuToggle={() => setIsMobileMenuOpen(true)}
          isSimRunning={isSimRunning}
          onToggleSim={handleToggleSimulator}
        />

        <main
          id="nexusflow-main-content"
          tabIndex={-1}
          className="flex-1 p-3 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto space-y-4 focus:outline-none"
        >
          {/* Mobile Quick Navigation Bar */}
          <nav
            aria-label="Quick mobile navigation"
            className="flex md:hidden items-center gap-1.5 overflow-x-auto pb-1"
          >
            {(
              [
                { id: 'dashboard', label: 'Dashboard' },
                { id: 'telemetry', label: 'Telemetry' },
                { id: 'rules', label: 'Flow Studio' },
                { id: 'alerts', label: 'Alerts' },
                { id: 'devices', label: 'Devices' },
              ] as { id: NavigationTab; label: string }[]
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setCurrentTab(item.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap border transition-colors ${
                  currentTab === item.id
                    ? 'bg-cyan-600/20 text-cyan-300 border-cyan-500/40'
                    : 'bg-slate-900 text-slate-400 border-slate-800'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          {connectionStatus === 'error' &&
            lastError &&
            lastError !== dismissedGlobalError && (
              <ErrorMessage
                compact
                severity="error"
                source="WebSocket Stream"
                title="Real-time Stream Interrupted"
                message={lastError}
                onRetry={reconnect}
                retryLabel="Reconnect"
                onDismiss={() => setDismissedGlobalError(lastError)}
              />
            )}
          {renderActiveTab()}
        </main>
      </div>
    </div>
  );
};

export const App: React.FC = () => {
  return <AppContent />;
};

export default App;
