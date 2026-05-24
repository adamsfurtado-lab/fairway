import React from 'react';

interface EmptyStateProps {
  icon?: string;
  title: string;
  body?: string;
  action?: React.ReactNode;
}

export function EmptyState({ icon, title, body, action }: EmptyStateProps) {
  return (
    <div className="bg-navy-2/30 rounded-card border border-paper/10 p-10 text-center flex flex-col items-center gap-4">
      {icon && <span className="text-4xl">{icon}</span>}
      <p className="display text-paper">{title}</p>
      {body && <p className="text-paper/50 text-sm">{body}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}
