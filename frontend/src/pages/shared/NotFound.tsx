import { Link, useLocation } from 'react-router-dom';
import { Page } from '../../components/ui/kit';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { useAuth } from '../../context/AuthContext';
import { homeForRole } from '../../components/layout/RoleGuard';

/** An unknown address: say so, and offer the places the visitor most likely wanted. */
export default function NotFound() {
  useDocumentTitle('Page not found');
  const { pathname } = useLocation();
  const { user, role } = useAuth();

  return (
    <Page narrow title="There is no page here" lead={<>Nothing lives at <span className="break-all font-semibold text-ink">{pathname}</span>. The link may be old or mistyped.</>}>
      <div className="flex flex-wrap gap-3">
        <Link to={user ? homeForRole(role) : '/'} className="btn btn-main">{user ? 'Go to my first page' : 'Go to the home page'}</Link>
        <Link to="/public-map" className="btn">See the city map</Link>
        <Link to="/support" className="btn">Get help</Link>
      </div>
    </Page>
  );
}
