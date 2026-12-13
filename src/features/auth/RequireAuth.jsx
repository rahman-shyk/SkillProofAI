<<<<<<< HEAD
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
=======
import { Link, Navigate, useLocation } from "react-router-dom";
import { useAuth } from "./authContext";

export function FullPageSpinner() {
  return <div className="auth-loading" role="status" aria-label="Loading"><span /></div>;
}

export default function RequireAuth({ accountType, roles, children }) {
  const { session, loading, profile, org, role } = useAuth();
  const location = useLocation();

  if (loading) return <FullPageSpinner />;
  if (!session) {
    const path = `${location.pathname}${location.search}${location.hash}`;
    return <Navigate to={`/login?next=${encodeURIComponent(path)}`} replace />;
  }
  if (accountType && profile?.account_type !== accountType) {
    return <Navigate to={profile?.account_type === "candidate" ? "/candidate" : "/"} replace />;
  }
  if (accountType === "company_user" && !org && location.pathname !== "/") {
    return <Navigate to="/" replace />;
  }
  if (roles && !roles.includes(role)) {
    return <main className="access-denied">
      <section className="d-card">
        <h1>You don't have access to this page</h1>
        <p>Your account role doesn't have permission to view this area.</p>
        <Link className="primary-button" to={accountType === "candidate" ? "/candidate" : "/"}>Back to your home</Link>
      </section>
    </main>;
>>>>>>> origin/main
  }
  return children;
}
