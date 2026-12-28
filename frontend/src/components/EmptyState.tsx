import React from 'react';

interface EmptyStateProps {
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}

export function EmptyState({ icon, title, description, action }: EmptyStateProps) {
  return (
    <div className="glass-card rounded-2xl p-10 flex flex-col items-center justify-center text-center">
      <div className="h-14 w-14 rounded-2xl bg-gradient-to-br from-electric-500/15 to-violetx-500/15 border border-electric-500/25 flex items-center justify-center text-electric-400 mb-4">
        {icon}
      </div>
      <h3 className="text-base font-bold">{title}</h3>
      <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mt-1.5 leading-relaxed">
        {description}
      </p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
