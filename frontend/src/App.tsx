import React, { useCallback, useEffect, useState } from 'react';
import { api } from './api';
import { Sidebar } from './components/Sidebar';
import { ToastProvider, useToast } from './components/ToastProvider';
import { TopBar } from './components/TopBar';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { DashboardPage } from './pages/DashboardPage';
import { HistoryPage } from './pages/HistoryPage';
import { LiveCameraPage } from './pages/LiveCameraPage';
import { SettingsPage } from './pages/SettingsPage';
import { UploadVideoPage } from './pages/UploadVideoPage';
import type { AppSettings, DetectorStatus, NavPage, ZoneDefinition } from './types';

const DEFAULT_SETTINGS: AppSettings = {
  model_name: 'yolov8n.pt',
  confidence_threshold: 0.45,
  iou_threshold: 0.5,
  tracker_type: 'bytetrack',
  enabled_classes: [
    'person', 'bicycle', 'car', 'motorcycle', 'bus', 'truck',
    'traffic light', 'stop sign', 'dog', 'cat', 'bird',
    'backpack', 'handbag', 'bottle', 'cup', 'chair', 'laptop', 'cell phone',
  ],
  show_boxes: true,
  show_labels: true,
  show_confidence: true,
  show_trails: true,
  trail_length: 24,
  show_heatmap: false,
  heatmap_opacity: 0.45,
  privacy_mode: false,
  theme: 'dark',
  max_det: 50,
  imgsz: 640,
};

const DEFAULT_ZONES: ZoneDefinition[] = [
  {
    id: 'zone-crosswalk',
    name: 'Crosswalk Zone',
    points: [[0.18, 0.45], [0.82, 0.45], [0.92, 0.88], [0.08, 0.88]],
    color: '#38bdf8',
    enabled: true,
  },
];

function VisionTrackShell() {
  const { notify } = useToast();
  const [activePage, setActivePage] = useState<NavPage>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [backendOnline, setBackendOnline] = useState(false);
  const [detectorStatus, setDetectorStatus] = useState<DetectorStatus | null>(null);
  const [demoMode, setDemoMode] = useState(true);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [zones, setZones] = useState<ZoneDefinition[]>(DEFAULT_ZONES);

  // Apply dark/light class to <html>
  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [settings.theme]);

  // Reset scroll position when switching pages
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, [activePage]);

  const refreshHealth = useCallback(async () => {
    try {
      const h = await api.health();
      setBackendOnline(true);
      setDetectorStatus(h.detector);
    } catch {
      setBackendOnline(false);
      setDetectorStatus(null);
    }
  }, []);

  const refreshZones = useCallback(async () => {
    try {
      const list = await api.listZones();
      setZones(list);
    } catch {
      // keep existing zones
    }
  }, []);

  // Initial load & periodic health polling
  useEffect(() => {
    refreshHealth();
    api
      .getSettings()
      .then((s) => setSettings((prev) => ({ ...prev, ...s })))
      .catch(() => {});
    refreshZones();

    const timer = window.setInterval(refreshHealth, 12000);
    return () => window.clearInterval(timer);
  }, [refreshHealth, refreshZones]);

  // Keyboard shortcuts (Alt+1..6 for quick navigation)
  useEffect(() => {
    const pages: NavPage[] = ['dashboard', 'live', 'upload', 'analytics', 'history', 'settings'];
    const handler = (e: KeyboardEvent) => {
      if (e.altKey && e.key >= '1' && e.key <= '6') {
        e.preventDefault();
        setActivePage(pages[parseInt(e.key, 10) - 1]);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  const handleUpdateSettings = useCallback(
    (patch: Partial<AppSettings>) => {
      setSettings((prev) => {
        const next = { ...prev, ...patch };
        if (backendOnline) {
          api.updateSettings(patch).catch(() => {});
        }
        return next;
      });
    },
    [backendOnline],
  );

  const handleResetSettings = useCallback(async () => {
    if (backendOnline) {
      try {
        const reset = await api.resetSettings();
        setSettings({ ...DEFAULT_SETTINGS, ...reset });
        return;
      } catch {
        // fallback locally
      }
    }
    setSettings(DEFAULT_SETTINGS);
  }, [backendOnline]);

  const handleToggleDemo = () => {
    const next = !demoMode;
    setDemoMode(next);
    if (next) {
      setActivePage('dashboard');
      notify('Demo Mode enabled — showing labeled sample street feed.', 'info');
    } else {
      setActivePage('live');
      notify('Switched to Live Camera mode.', 'info');
    }
  };

  return (
    <div className="min-h-screen flex bg-[var(--bg-app)] text-[var(--text-primary)]">
      <Sidebar
        activePage={activePage}
        onNavigate={setActivePage}
        backendOnline={backendOnline}
        detectorStatus={detectorStatus}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 flex flex-col min-w-0">
        <TopBar
          activePage={activePage}
          backendOnline={backendOnline}
          demoMode={demoMode}
          onToggleDemo={handleToggleDemo}
          theme={settings.theme}
          onToggleTheme={() => handleUpdateSettings({ theme: settings.theme === 'dark' ? 'light' : 'dark' })}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
        />

        <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6">
          {activePage === 'dashboard' && (
            <DashboardPage
              settings={settings}
              onUpdateSettings={handleUpdateSettings}
              zones={zones}
              onRefreshZones={refreshZones}
              onNavigate={setActivePage}
              backendOnline={backendOnline}
              demoMode={demoMode}
              onSetDemoMode={setDemoMode}
            />
          )}
          {activePage === 'live' && (
            <LiveCameraPage
              settings={settings}
              onUpdateSettings={handleUpdateSettings}
              zones={zones}
              onRefreshZones={refreshZones}
              backendOnline={backendOnline}
            />
          )}
          {activePage === 'upload' && (
            <UploadVideoPage
              settings={settings}
              onUpdateSettings={handleUpdateSettings}
              zones={zones}
              backendOnline={backendOnline}
            />
          )}
          {activePage === 'analytics' && <AnalyticsPage backendOnline={backendOnline} />}
          {activePage === 'history' && <HistoryPage backendOnline={backendOnline} />}
          {activePage === 'settings' && (
            <SettingsPage
              settings={settings}
              onUpdateSettings={handleUpdateSettings}
              onResetSettings={handleResetSettings}
              backendOnline={backendOnline}
            />
          )}
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <VisionTrackShell />
    </ToastProvider>
  );
}
