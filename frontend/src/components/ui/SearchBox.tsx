import React from 'react';
import { Search } from 'lucide-react';

/** The search field above a list. The "/" shortcut lands here. */
export const SearchBox: React.FC<{ label: string; placeholder: string; value: string; onChange: (value: string) => void }> = ({
  label, placeholder, value, onChange,
}) => (
  <div className="relative min-w-[15rem] flex-1">
    <Search size={17} aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
    <input data-search-input type="search" aria-label={label} placeholder={placeholder} value={value}
      onChange={e => onChange(e.target.value)} className="field !pl-10" />
  </div>
);
