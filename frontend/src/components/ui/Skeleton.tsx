import React from 'react';

export const Skeleton: React.FC<{ className?: string }> = ({ className = '' }) => (
  <div className={`skeleton ${className}`} aria-hidden="true" />
);

/** Placeholder rows for a list that is still loading. */
export const SkeletonRows: React.FC<{ rows?: number; className?: string }> = ({ rows = 5, className = 'h-16' }) => (
  <div role="status" aria-label="Loading" className="space-y-3">
    {Array.from({ length: rows }, (_, i) => <Skeleton key={i} className={className} />)}
  </div>
);
