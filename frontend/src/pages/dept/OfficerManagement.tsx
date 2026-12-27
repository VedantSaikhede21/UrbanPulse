import React from 'react';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { StaffDirectory } from './StaffDirectory';

export const OfficerManagement: React.FC = () => {
  useDocumentTitle('Officer Management');
  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6 min-h-screen">
      <div className="border-b border-panel-border pb-6">
        <h1 className="text-2xl font-serif italic font-bold">Officer Management</h1>
        <p className="text-text-tertiary text-xs mt-1">Staff accounts, their departments and their current workload.</p>
      </div>
      <StaffDirectory />
    </div>
  );
};
