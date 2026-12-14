import { Navigate, useLocation } from 'react-router-dom';
import { getToken } from '../../utils/authStorage';

/**
 * UX-only route guard that checks for a stored auth token.
 * IMPORTANT: Client-side route checks can always be bypassed in the browser;
 * the Express backend (JWT verification + RBAC middleware) is the real security boundary.
 */
export default function ProtectedRoute({ children }) {
  const location = useLocation();
  const token = getToken();

  if (!token) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  return children;
}
