import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Copy, Eye, Mail, MailPlus, RotateCcw, ShieldOff } from "lucide-react";
import { supabase } from "../../lib/supabase";
import { useAuth } from "../auth/authContext";
import { useDashboard } from "../dashboard/dashboardContext";
import { EmptyState, PageHeader, RowMenu, StatusTabs } from "../../components/ui";
import InviteWizard from "./InviteWizard";
import {
  INVITATION_PAGE_SIZE, INVITATION_STATUSES, extendInvitation,
  listInvitations, resendInvitation, revokeInvitation,
} from "./invitationsApi";

const WRITERS = ["owner", "admin", "recruiter"];
const STATUS_LABELS = {
  all: "All", pending: "Pending", opened: "Opened", started: "Started",
  completed: "Completed", expired: "Expired", revoked: "Revoked",
};
const dateLabel = value => value ? new Date(value).toLocaleDateString(undefined, { month: "short", day: "numeric" }) : "—";

export default function InvitationsPage({ toast }) {
  const navigate = useNavigate();
  const { org, role } = useAuth();
  const { refresh: refreshDashboard } = useDashboard();
  const canWrite = WRITERS.includes(role);
  const orgId = org?.id ?? "";
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [refresh, setRefresh] = useState(0);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState("");
  const [inviteOpen, setInviteOpen] = useState(false);
  const [recentLinks, setRecentLinks] = useState({});
  const requestKey = `${orgId}:${status}:${page}:${refresh}`;
  const current = result?.key === requestKey ? result : null;

  useEffect(() => {
    if (!orgId) return;
    let active = true;
    listInvitations(supabase, orgId, { status, page })
      .then(data => { if (active) setResult({ key: requestKey, ...data }); })
      .catch(reason => { if (active) setResult({ key: requestKey, error: reason.message || "Could not load invitations." }); });
    return () => { active = false; };
  }, [orgId, status, page, refresh, requestKey]);

  function reload() {
    setRefresh(value => value + 1);
    refreshDashboard();
  }

  async function copyLink(id) {
    const link = recentLinks[id];
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      toast("Invitation link copied");
    } catch {
      setError("Could not copy the invitation link.");
    }
  }

  async function resend(invitation) {
    const confirmed = window.confirm("Resending creates a new link. The previous invitation link will stop working. Continue?");
    if (!confirmed) return;
    setBusyId(invitation.id);
    setError("");
    try {
      const result = await resendInvitation(supabase, orgId, invitation.id);
      setRecentLinks(currentLinks => ({ ...currentLinks, [invitation.id]: result.link }));
      toast(result.emailSent ? "Invitation resent" : "New invitation link created; email failed");
      if (!result.emailSent && result.error) setError(result.error);
      reload();
    } catch (reason) {
      setError(reason.message || "Could not resend this invitation.");
    } finally {
      setBusyId("");
    }
  }

  async function extend(invitation) {
    setBusyId(invitation.id);
    setError("");
    try {
      await extendInvitation(supabase, orgId, invitation.id);
      toast("Invitation expiry extended by 7 days");
      reload();
    } catch (reason) {
      setError(reason.message || "Could not extend this invitation.");
    } finally {
      setBusyId("");
    }
  }

  async function revoke(invitation) {
    if (!window.confirm(`Revoke the invitation for ${invitation.candidate_name}? Its link will no longer work.`)) return;
    setBusyId(invitation.id);
    setError("");
    try {
      await revokeInvitation(supabase, orgId, invitation.id);
      setRecentLinks(currentLinks => {
        const next = { ...currentLinks };
        delete next[invitation.id];
        return next;
      });
      toast("Invitation revoked");
      reload();
    } catch (reason) {
      setError(reason.message || "Could not revoke this invitation.");
    } finally {
      setBusyId("");
    }
  }

  const pages = Math.max(1, Math.ceil((current?.count ?? 0) / INVITATION_PAGE_SIZE));

  const tabs = ["", ...INVITATION_STATUSES].map(value => ({
    key: value,
    label: STATUS_LABELS[value],
    count: current?.counts?.[value || "all"] ?? "—",
  }));

  return <div className="ui-page">
    <PageHeader eyebrow="Recruitment" title="Invitations" description="Send assessment links and follow candidate progress."
      actions={canWrite && <button className="primary-button" onClick={() => setInviteOpen(true)}><MailPlus size={17}/>Invite candidates</button>}/>
    <StatusTabs tabs={tabs} value={status} onChange={value => { setStatus(value); setPage(1); }}/>
    {error && <div className="d-banner error" role="alert">{error}</div>}
    {!current ? <div className="ui-card is-loading" role="status">Loading invitations…</div>
      : current.error ? <div className="d-banner error" role="alert">{current.error}</div>
        : current.invitations.length === 0 ? <section className="ui-card">
          <EmptyState
            icon={Mail}
            title={status ? `No ${STATUS_LABELS[status].toLowerCase()} invitations` : "No invitations yet"}
            description="Invite candidates to an assessment to see their progress here."
            action={canWrite && !status ? { label: "Invite candidates", icon: MailPlus, onClick: () => setInviteOpen(true) } : undefined}
          />
        </section> : <section className="ui-card">
          <div className="ui-table-wrap"><table className="ui-table">
            <thead><tr><th>Candidate</th><th>Role &amp; assessment</th><th>Status</th><th>Sent / Expires</th><th>Reminders</th><th><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>{current.invitations.map(invitation => {
              const isFinished = ["completed", "revoked"].includes(invitation.status);
              const isExpired = invitation.display_status === "expired";
              const isActive = ["pending", "opened", "started"].includes(invitation.status);
              const busy = busyId === invitation.id;
              return <tr key={invitation.id}>
                <td><Link className="ui-cell ui-cell-link" to={`/candidates/${invitation.candidate_id}`}>
                  <strong>{invitation.candidate_name}</strong><small>{invitation.email}</small>
                </Link></td>
                <td><div className="ui-cell"><strong>{invitation.job_title}</strong><small>{invitation.assessment_title}</small></div></td>
                <td><span className={`status status-${invitation.display_status}`}>{STATUS_LABELS[invitation.display_status]}</span></td>
                <td><div className="ui-cell"><small>Sent {dateLabel(invitation.sent_at)}</small><small>Expires {dateLabel(invitation.expires_at)}</small></div></td>
                <td>{invitation.reminder_count
                  ? <div className="ui-cell"><span className="ui-chip">{invitation.reminder_count} sent</span>
                    {invitation.last_reminder_at && <small className="ui-muted">Last: {dateLabel(invitation.last_reminder_at)}</small>}</div>
                  : <span className="ui-muted">None</span>}</td>
                <td className="ui-end"><RowMenu label={`Actions for ${invitation.candidate_name}`} items={canWrite ? [
                  { label: "Resend", icon: RotateCcw, disabled: busy || isFinished || !isActive || isExpired, onClick: () => resend(invitation) },
                  { label: "Copy link", icon: Copy, disabled: busy || isFinished || isExpired || !recentLinks[invitation.id], onClick: () => copyLink(invitation.id) },
                  { label: "Extend expiry", disabled: busy || isFinished, onClick: () => extend(invitation) },
                  { label: "Revoke", icon: ShieldOff, danger: true, disabled: busy || isFinished, onClick: () => revoke(invitation) },
                ] : [{ label: "View candidate", icon: Eye, onClick: () => navigate(`/candidates/${invitation.candidate_id}`) }]}/></td>
              </tr>;
            })}</tbody>
          </table></div>
          <div className="ui-pager"><span>{current.count} invitation{current.count === 1 ? "" : "s"}</span>
            <div><button className="secondary-button" disabled={page <= 1} onClick={() => setPage(value => value - 1)}>Previous</button>
              <span>Page {page} of {pages}</span>
              <button className="secondary-button" disabled={page >= pages} onClick={() => setPage(value => value + 1)}>Next</button></div>
          </div>
        </section>}
    {inviteOpen && <InviteWizard orgId={orgId} close={() => setInviteOpen(false)}
      onComplete={results => {
        setRecentLinks(currentLinks => ({
          ...currentLinks,
          ...Object.fromEntries(results.filter(item => item.ok && item.inviteId && item.link).map(item => [item.inviteId, item.link])),
        }));
        reload();
      }} toast={toast}/>}
  </div>;
}
