import React from 'react';

const ENTRIES = [
  ['8:44 AM', 'AI set the priority to High', 'Reason: the light is out beside a crossing.', 'Reasons', 'The AI gives a reason for each step.'],
  ['9:02 AM', 'Reported became Assigned', 'Sent to an officer on the electrical team.', 'History', 'Each report keeps the history of its status.'],
  ['9:10 AM', 'A supervisor gave it to another officer', 'Saved with the time and the staff account.', 'Audit log', 'Staff changes are saved too.'],
  ['Deadline', 'Late reports move up to a supervisor', 'The clock starts the moment the report arrives.', 'Deadlines', 'Late reports are marked on the public map.'],
];

/** What one report leaves behind, and why that makes the AI accountable. */
export const Record: React.FC = () => (
  <section className="hm-record">
    <div className="hm-head">
      <h2>Every decision is logged</h2>
      <p>You can see what the AI decided, what staff changed, and when. This is the log of an example report.</p>
    </div>
    <ul>
      {ENTRIES.map(([when, what, detail, promise, meaning]) => (
        <li key={what}>
          <span>{when}</span>
          <div><b>{what}</b><p>{detail}</p></div>
          <div><h3>{promise}</h3><p>{meaning}</p></div>
        </li>
      ))}
    </ul>
  </section>
);
