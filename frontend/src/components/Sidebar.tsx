import React from 'react';
import {
  BarChart3,
  Camera,
  Eye,
  History,
  LayoutGrid,
  Settings,
  Upload,
  X,
} from 'lucide-react';
import type { DetectorStatus, NavPage } from '../types';

interface SidebarProps {
  activePage: NavPage;
  onNavigate: (page: NavPage) => void;
  backendOnline: boolean;
  detectorStatus: DetectorStatus | null;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: Array<{ id: NavPage; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutGrid },
  { id: 'live', label: 'Live Camera', icon: Camera },
  { id: 'upload', label: 'Upload Video', icon: Upload },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'history', label: 'History', icon: History },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export function Sidebar({
  activePage,
  onNavigate,
  backendOnline,
  detectorStatus,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const modelReady = Boolean(detectorStatus?.model_loaded);
  const modelLoading = Boolean(detectorStatus?.model_loading);
  const statusTitle = !backendOnline
    ? 'Backend offline'
    : modelReady
    ? 'System online'
    : modelLoading
    ? 'Loading model…'
    : 'API connected';
  const statusSubtitle = !backendOnline
    ? 'Demo Mode active'
    : modelReady
    ? `${detectorStatus?.model_name || 'YOLO'} ready`
    : detectorStatus?.ultralytics_available
    ? 'Initializing YOLO'
    : 'Demo detector ready';

  const content = (
    <div className="flex h-full flex-col justify-between px-4 py-5 select-none">
      <div>
        {/* Brand */}
        <div className="flex items-center justify-between px-2 mb-8">
          <button
            type="button"
            onClick={() => {
              onNavigate('dashboard');
              onCloseMobile();
            }}
            className="flex items-center gap-3 text-left group focus:outline-none"
          >
            <div className="relative h-10 w-10 rounded-xl bg-gradient-to-br from-sky-400 via-electric-500 to-violetx-600 flex items-center justify-center shadow-glow transition-transform duration-200 group-hover:scale-105">
              <Eye className="h-5 w-5 text-white" />
            </div>
            <div>
              <div className="text-[17px] font-bold tracking-tight leading-none">
                VisionTrack
              </div>
              <div className="text-[10px] font-semibold tracking-[0.2em] uppercase text-electric-400 mt-1">
                AI Platform
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close navigation menu"
            className="lg:hidden p-1.5 rounded-lg hover:bg-slate-500/15"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Navigation section */}
        <div className="px-2 mb-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400 dark:text-slate-500">
          Workspace
        </div>

        <nav aria-label="Main navigation" className="space-y-1.5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onNavigate(item.id);
                  onCloseMobile();
                }}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-electric-500 ${
                  active
                    ? 'bg-electric-500/15 text-electric-500 dark:text-sky-300 border border-electric-500/30 shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-500/10 hover:text-slate-900 dark:hover:text-white border border-transparent'
                }`}
              >
                <Icon
                  className={`h-[18px] w-[18px] transition-colors ${
                    active ? 'text-electric-500 dark:text-sky-400' : 'opacity-75'
                  }`}
                />
                <span>{item.label}</span>
                {active && (
                  <span className="ml-auto h-1.5 w-1.5 rounded-full bg-gradient-to-r from-sky-400 to-violetx-400 shadow-glow" />
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Bottom System Status Card */}
      <div className="rounded-2xl border border-slate-500/20 bg-slate-500/5 dark:bg-navy-800/70 p-3.5 mt-6">
        <div className="flex items-center gap-2.5">
          <span className="relative flex h-2.5 w-2.5 shrink-0">
            <span
              className={`absolute inline-flex h-full w-full rounded-full opacity-75 ${
                backendOnline ? 'bg-emerald-400 animate-ping' : 'bg-amber-400'
              }`}
            />
            <span
              className={`relative inline-flex rounded-full h-2.5 w-2.5 ${
                backendOnline ? 'bg-emerald-400' : 'bg-amber-400'
              }`}
            />
          </span>
          <div className="min-w-0">
            <div className="text-xs font-semibold truncate">{statusTitle}</div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
              {statusSubtitle}
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop persistent sidebar */}
      <aside className="hidden lg:flex lg:w-[244px] lg:shrink-0 lg:flex-col border-r border-slate-200/80 dark:border-slate-800/80 bg-white/85 dark:bg-navy-900/90 backdrop-blur-xl sticky top-0 h-screen z-30">
        {content}
      </aside>

      {/* Mobile overlay drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/70 backdrop-blur-sm"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative w-64 max-w-[82vw] h-full border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-navy-900 shadow-2xl animate-fade-in">
            {content}
          </aside>
        </div>
      )}
    </>
  );
}
