import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "./authContext";

export default function RequireAuth({ children, roles }) {
  const { session, loading, role } = useAuth();
  const location = useLocation();

  if (loading) return <div className="portal-loading">Loading your workspace…</div>;
  if (!session) {
    const next = `${location.pathname}${location.search}`;
    return <Navigate to={`/login?next=${encodeURIComponent(next)}&role=company`} replace />;
  }
  if (roles && !roles.includes(role)) {
    return <div className="access-denied d-card"><h2>No access</h2><p>You don’t have permission to view this page.</p></div>;
  }
  return children;
}
