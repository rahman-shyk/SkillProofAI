import { Link, useLocation } from "react-router-dom";
import ActivityPage from "../activity/ActivityPage";
import SettingsPage from "../settings/SettingsPage";
import TeamPage from "../team/TeamPage";

export default function ManagementPages({ toast }) {
  const { pathname } = useLocation();

  if (pathname === "/team") return <TeamPage toast={toast} />;
  if (pathname === "/activity") return <ActivityPage />;
  if (pathname === "/settings") return <SettingsPage toast={toast} />;

  return (
    <section className="d-empty">
      <h1>Page not found</h1>
      <p>The page you’re looking for doesn’t exist.</p>
      <Link className="text-button" to="/">Back to dashboard</Link>
    </section>
  );
}
