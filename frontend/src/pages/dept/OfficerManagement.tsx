import React from 'react';
import { Page } from '../../components/ui/kit';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { StaffDirectory } from './StaffDirectory';

export const OfficerManagement: React.FC = () => {
  useDocumentTitle('Team');
  return (
    <Page title="Who is on the team" lead="Staff accounts, their departments and how much each person is carrying.">
      <StaffDirectory />
    </Page>
  );
};
