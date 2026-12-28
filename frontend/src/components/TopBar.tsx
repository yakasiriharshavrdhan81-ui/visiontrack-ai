import React from 'react';
import { Menu, Moon, Sparkles, Sun } from 'lucide-react';
import type { NavPage } from '../types';

interface TopBarProps {
  activePage: NavPage;
  backendOnline: boolean;
  demoMode: boolean;
  onToggleDemo: () => void;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  onOpenMobileMenu: () => void;
}

const PAGE_LABELS: Record<NavPage, string> = {
  dashboard: 'Dashboard',
  live: 'Live Camera',
  upload: 'Upload Video',
  analytics: 'Analytics',
  history: 'History',
  settings: 'Settings',
};

export function TopBar({
  activePage,
  backendOnline,
  demoMode,
  onToggleDemo,
  theme,
  onToggleTheme,
  onOpenMobileMenu,
}: TopBarProps) {
  return (
    <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-slate-200/80 dark:border-slate-800/80 bg-white/75 dark:bg-navy-950/75 backdrop-blur-xl px-4 sm:px-6 lg:px-8">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="lg:hidden inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-300/60 dark:border-slate-700/70 hover:bg-slate-500/10"
        >
          <Menu className="h-5 w-5" />
        </button>

        <div className="flex items-center gap-2 text-sm truncate">
          <span className="text-slate-500 dark:text-slate-400 hidden sm:inline">
            Computer Vision
          </span>
          <span className="text-slate-400 dark:text-slate-600 hidden sm:inline">/</span>
          <span className="font-semibold text-slate-900 dark:text-slate-100">
            {PAGE_LABELS[activePage]}
          </span>
        </div>
      </div>

      <div className="flex items-center gap-2.5 sm:gap-3">
        {/* Demo Mode toggle button */}
        <button
          type="button"
          onClick={onToggleDemo}
          title="Toggle sample Demo Mode"
          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold border transition-all ${
            demoMode
              ? 'bg-violetx-500/15 border-violetx-500/40 text-violetx-600 dark:text-violetx-300 shadow-glow-violet'
              : 'bg-slate-500/5 border-slate-300/70 dark:border-slate-700/70 text-slate-600 dark:text-slate-300 hover:bg-slate-500/15'
          }`}
        >
          <Sparkles className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">{demoMode ? 'Demo Active' : 'Demo Mode'}</span>
        </button>

        {/* Connection status pill */}
        <div
          className={`inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-semibold border ${
            backendOnline
              ? 'bg-emerald-500/12 border-emerald-500/35 text-emerald-700 dark:text-emerald-300'
              : 'bg-amber-500/12 border-amber-500/35 text-amber-700 dark:text-amber-300'
          }`}
        >
          <span
            className={`h-2 w-2 rounded-full ${
              backendOnline ? 'bg-emerald-400 animate-pulse-soft' : 'bg-amber-400'
            }`}
          />
          <span>{backendOnline ? 'Connected' : 'Local Demo'}</span>
        </div>

        {/* Theme toggle */}
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
          className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-300/70 dark:border-slate-700/70 bg-slate-500/5 hover:bg-slate-500/15 transition-colors"
        >
          {theme === 'dark' ? (
            <Sun className="h-4 w-4 text-amber-300" />
          ) : (
            <Moon className="h-4 w-4 text-slate-700" />
          )}
        </button>
      </div>
    </header>
  );
}
