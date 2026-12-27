import React from 'react';
import { Button } from './Button';

export interface EmptyStateProps {
  title: string;
  message: string;
  action?: { label: string; onClick: () => void; variant?: 'primary' | 'secondary' | 'outline' };
  className?: string;
}

export const EmptyState: React.FC<EmptyStateProps> = ({ title, message, action, className = '' }) => (
  <div className={`flex flex-col items-center px-8 py-14 text-center ${className}`} role="status" aria-label={title}>
    {/* The site's own mark, with its dot still to rise. */}
    <svg width="72" height="50" viewBox="0 0 34 26" aria-hidden="true" className="mb-5">
      <path d="M3 23A15 15 0 0 1 31 23" fill="none" stroke="#9db79a" strokeWidth="1.5" />
      <circle cx="17" cy="19" r="3" fill="#f2709c" />
    </svg>
    <h3 className="font-display text-2xl">{title}</h3>
    <p className="mt-2 max-w-sm text-muted">{message}</p>
    {action && <Button onClick={action.onClick} variant={action.variant ?? 'primary'} className="mt-6">{action.label}</Button>}
  </div>
);
