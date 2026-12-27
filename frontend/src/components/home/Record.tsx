import React from 'react';

const ENTRIES = [
  ['8:44 AM', 'AI set the priority to High', 'Reason: the light is out beside a crossing.', 'Explained', 'Each automatic step says what it decided and why.'],
  ['9:02 AM', 'Reported became Assigned', 'Sent to an officer on the electrical team.', 'Open', 'Each report keeps the history of its status.'],
  ['9:10 AM', 'A supervisor gave it to another officer', 'Saved with the time and the staff account.', 'Checked', 'Staff actions go into an audit log.'],
  ['Deadline', 'Late reports move up to a supervisor', 'The clock starts the moment the report arrives.', 'Answered for', 'Deadlines are public on the map.'],
];

/** What one report leaves behind, and why that makes the AI accountable. */
export const Record: React.FC = () => (
  <section className="hm-record">
    <div className="hm-head">
      <h2>Nothing is decided in secret.</h2>
      <p>AI is a tool here, not a black box. This is the record one example report leaves behind.</p>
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
