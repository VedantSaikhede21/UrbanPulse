import { Link, useLocation } from 'react-router-dom';

/** A resident's account is two pages under one title. */
export const AccountTabs = () => {
  const { pathname } = useLocation();
  return (
    <nav aria-label="Account" className="segmented">
      {[['/citizen/profile', 'Profile'], ['/settings', 'Settings']].map(([to, label]) => (
        <Link key={to} to={to} aria-current={pathname === to ? 'page' : undefined}>{label}</Link>
      ))}
    </nav>
  );
};
