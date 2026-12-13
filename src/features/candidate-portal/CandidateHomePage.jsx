import { useEffect, useState } from "react";
import { ArrowRight, Clock3, Inbox } from "lucide-react";
import { Link } from "react-router-dom";
import { useAuth } from "../auth/authContext";
import { EmptyState } from "../../components/ui";
import { supabase } from "../../lib/supabase";
import { listMyInvitations } from "./portalApi";

function Countdown({ expiresAt }) {
  const [now, setNow] = useState(null);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  if (now === null) return <span>Checking deadline…</span>;
  const remaining = Math.max(0, new Date(expiresAt).getTime() - now);
  if (!remaining) return <span>Deadline passed</span>;
  const days = Math.floor(remaining / 86400000);
  const hours = Math.floor((remaining % 86400000) / 3600000);
  const minutes = Math.floor((remaining % 3600000) / 60000);
  const seconds = Math.floor((remaining % 60000) / 1000);
  return <span>{days ? `${days}d ${hours}h` : `${hours}h ${minutes}m ${seconds}s`} remaining</span>;
}

function invitationAction(invitation) {
  if (invitation.display_status === "completed") {
    return invitation.submission?.id
      ? { label: "View", to: `/candidate/submitted/${invitation.submission.id}` }
      : { label: "View", to: "/candidate/results" };
  }
  if (invitation.submission?.status === "in_progress") {
    return { label: "Continue", to: `/candidate/take/${invitation.submission.id}` };
  }
  if (invitation.display_status === "opened" || invitation.display_status === "started") {
    return { label: "Continue", to: `/candidate/assessments/${invitation.id}` };
  }
  return null;
}

export default function CandidateHomePage() {
  const { session } = useAuth();
  const [result, setResult] = useState(null);
  const userId = session?.user?.id;
  const currentResult = result?.key === userId ? result : null;

  useEffect(() => {
    if (!userId) return undefined;
    let active = true;
    listMyInvitations(supabase)
      .then(invitations => { if (active) setResult({ key: userId, invitations }); })
      .catch(error => { if (active) setResult({ key: userId, error: error.message || "Could not load your invitations." }); });
    return () => { active = false; };
  }, [userId]);

  if (!currentResult) return <section className="portal-card is-loading" role="status">Loading your assessments…</section>;
  if (currentResult.error) return <div className="d-banner error" role="alert">{currentResult.error}</div>;

  return <div className="portal-home">
    <header className="portal-page-heading">
      <div><small>YOUR CANDIDATE PORTAL</small><h1>Assessments</h1>
        <p>Complete the assessments you've been invited to take.</p></div>
    </header>
    {currentResult.invitations.length === 0
      ? <section className="portal-card"><EmptyState icon={Inbox} title="No invitations yet"
        description="Assessment invitations arrive by email. Open the link in your invitation to get started." /></section>
      : <div className="portal-invitation-grid">{currentResult.invitations.map(invitation => {
        const action = invitationAction(invitation);
        const status = invitation.display_status;
        const title = invitation.assessment?.title || "Assessment invitation";
        return <article className="portal-card portal-invitation-card" key={invitation.id}>
          <div className="portal-card-topline">
            <span className={`status status-${status === "completed" ? "completed" : status === "expired" || status === "revoked" ? "rejected" : status === "started" || status === "opened" ? "active" : "pending"}`}>
              {status.replaceAll("_", " ")}
            </span>
            {invitation.assessment?.duration_minutes && <span className="portal-duration"><Clock3 size={15}/>{invitation.assessment.duration_minutes} min</span>}
          </div>
          <h2>{title}</h2>
          <p className="portal-job-title">{invitation.job?.title || (invitation.assessment ? "Position" : "Open the link in your email to start")}</p>
          {invitation.expires_at && status !== "completed" && status !== "revoked" && <div className="portal-deadline"><Clock3 size={15}/><Countdown expiresAt={invitation.expires_at}/></div>}
          {action && <Link className="primary-button portal-card-action" to={action.to}>{action.label}<ArrowRight size={16}/></Link>}
        </article>;
      })}</div>}
  </div>;
}
