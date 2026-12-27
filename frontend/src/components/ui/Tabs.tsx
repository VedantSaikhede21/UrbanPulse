import React, { createContext, useContext, useId, useState } from 'react';

interface TabsContextValue {
  activeTab: string;
  setActiveTab: (id: string) => void;
  tabsId: string;
}

const TabsContext = createContext<TabsContextValue | null>(null);

const useTabsContext = () => {
  const ctx = useContext(TabsContext);
  if (!ctx) throw new Error('Tabs components must be used within a Tabs provider');
  return ctx;
};

export interface TabsProps {
  defaultValue: string;
  /** Pass to control the open tab from outside, e.g. from the URL. */
  value?: string;
  onChange?: (value: string) => void;
  children: React.ReactNode;
  className?: string;
}

export function Tabs({ defaultValue, value: controlled, onChange, children, className = '' }: TabsProps) {
  const [ownTab, setOwnTab] = useState(defaultValue);
  const tabsId = useId();
  const setActiveTab = (value: string) => {
    setOwnTab(value);
    onChange?.(value);
  };

  return (
    <TabsContext.Provider value={{ activeTab: controlled ?? ownTab, setActiveTab, tabsId }}>
      <div className={className}>{children}</div>
    </TabsContext.Provider>
  );
}

// Arrow keys move between tabs; only the open tab is in the Tab order.
function moveFocus(e: React.KeyboardEvent<HTMLDivElement>) {
  const tabs = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]:not([disabled])'));
  const i = tabs.indexOf(document.activeElement as HTMLButtonElement);
  if (i < 0) return;
  const next = e.key === 'ArrowRight' ? (i + 1) % tabs.length
    : e.key === 'ArrowLeft' ? (i - 1 + tabs.length) % tabs.length
    : e.key === 'Home' ? 0
    : e.key === 'End' ? tabs.length - 1
    : -1;
  if (next < 0) return;
  e.preventDefault();
  tabs[next].focus();
  tabs[next].click();
}

export const TabList: React.FC<{ children: React.ReactNode; className?: string }> = ({ children, className = '' }) => (
  <div role="tablist" aria-orientation="horizontal" onKeyDown={moveFocus} className={`segmented max-w-full overflow-x-auto scrollbar-thin ${className}`}>
    {children}
  </div>
);

export const Tab: React.FC<{ value: string; children: React.ReactNode; disabled?: boolean }> = ({ value, children, disabled }) => {
  const { activeTab, setActiveTab, tabsId } = useTabsContext();
  const active = value === activeTab;
  return (
    <button
      type="button"
      role="tab"
      id={`${tabsId}-tab-${value}`}
      aria-selected={active}
      aria-controls={`${tabsId}-panel-${value}`}
      tabIndex={active ? 0 : -1}
      disabled={disabled}
      onClick={() => setActiveTab(value)}
    >
      {children}
    </button>
  );
};

export const TabPanel: React.FC<{ value: string; children: React.ReactNode; className?: string }> = ({ value, children, className = '' }) => {
  const { activeTab, tabsId } = useTabsContext();
  if (value !== activeTab) return null;
  return (
    <div role="tabpanel" id={`${tabsId}-panel-${value}`} aria-labelledby={`${tabsId}-tab-${value}`} tabIndex={0} className={`mt-8 animate-fade-in ${className}`}>
      {children}
    </div>
  );
};
