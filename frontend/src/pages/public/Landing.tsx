import React from 'react';
import { AgentLine } from '../../components/home/AgentLine';
import { CityNow } from '../../components/home/CityNow';
import { Morning } from '../../components/home/Morning';
import { Record } from '../../components/home/Record';
import { StreetEndings } from '../../components/home/StreetEndings';
import { StraightDown } from '../../components/story/StraightDown';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import '../../components/home/home.css';

export const Landing: React.FC = () => {
  useDocumentTitle('AI-Powered Civic Triage');
  return (
    <>
      {/* Outside .hm: its overflow rule would break the story's sticky stage. */}
      <StraightDown />
      <div className="hm">
        <StreetEndings />
        <AgentLine />
        <CityNow />
        <Record />
        <Morning />
      </div>
    </>
  );
};
