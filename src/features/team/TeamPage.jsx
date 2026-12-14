import { useCallback, useEffect, useState } from "react";
import { Copy, MoreHorizontal, RotateCcw, UserPlus, X } from "lucide-react";
import { useAuth } from "../auth/authContext";
import { supabase } from "../../lib/supabase";
import {
  inviteTeamMember, listTeamInvitations, listTeamMembers, removeTeamMember,
  resendTeamInvitation, revokeTeamInvitation, updateMemberRole,
} from "./teamApi";

const roleLabels = {
  owner: "Owner",
  admin: "Admin",
  recruiter: "Recruiter",
  hiring_manager: "Hiring Manager",
  technical_reviewer: "Technical Reviewer",
};
const inviteRoles = ["admin", "recruiter", "hiring_manager", "technical_reviewer"];
const roleDescriptions = [
  ["Owner", "Full organization access, team management, and all hiring actions."],
  ["Admin", "Manage team members and settings; create and manage hiring records."],
  ["Recruiter", "Create and manage jobs, candidates, assessments, and invitations."],
  ["Hiring Manager", "Review evaluations, provide feedback, and manage hiring decisions."],
  ["Technical Reviewer", "Review candidate evaluations and provide technical feedback."],
];
const initialsOf = name => (name || "?").split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0].toUpperCase()).join("");
const dateLabel = value => value ? new Date(value).toLocaleDateString() : "—";

function InviteModal({ close, organizationId, invitedBy, onInvited }) {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("recruiter");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [link, setLink] = useState("");
  const [emailFailed, setEmailFailed] = useState(false);

  useEffect(() => {
    const handleKeyDown = event => {
      if (event.key === "Escape") close();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [close]);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const result = await inviteTeamMember(supabase, { organizationId, email, role, invitedBy });
      setLink(result.link);
      setEmailFailed(Boolean(result.emailError));
      onInvited();
    } catch (issue) {
      setError(issue.message || "Unable to invite this person.");
    } finally {
      setBusy(false);
    }
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(link);
      setError("");
    } catch {
      setError("Copying was blocked. Select and copy the invitation link below.");
    }
  }

  return (
    <div className="modal-backdrop" onMouseDown={close}>
      <form className="team-modal panel" role="dialog" aria-modal="true" aria-labelledby="team-invite-heading" onSubmit={submit} onMouseDown={event => event.stopPropagation()}>
        <div className="team-modal-heading"><div><h2 id="team-invite-heading">Invite a team member</h2><p>They’ll join with the email address you enter.</p></div><button type="button" className="icon-button" aria-label="Close invite dialog" onClick={close}><X size={18}/></button></div>
        {link ? (
          <div className="team-invite-result">
            <p>{emailFailed ? "The invitation was created, but the email could not be sent. Copy and share this link instead." : "Invitation sent. You can also copy the link to share it directly."}</p>
            <label>Invitation link<input readOnly value={link} onFocus={event => event.target.select()}/></label>
            <button type="button" className="secondary-button" onClick={copyLink}><Copy size={15}/>Copy invite link</button>
            {error && <div className="d-banner error" role="alert">{error}</div>}
            <button type="button" className="primary-button" onClick={close}>Done</button>
          </div>
        ) : (
          <>
            <label>Email address<input required type="email" autoComplete="email" value={email} onChange={event => setEmail(event.target.value)} /></label>
            <label>Role<select value={role} onChange={event => setRole(event.target.value)}>{inviteRoles.map(value => <option key={value} value={value}>{roleLabels[value]}</option>)}</select></label>
            {error && <div className="d-banner error" role="alert">{error}</div>}
            <div className="team-modal-actions"><button type="button" className="secondary-button" onClick={close}>Cancel</button><button className="primary-button" disabled={busy}>{busy ? "Sending…" : "Send invitation"}</button></div>
          </>
        )}
      </form>
    </div>
  );
}

export default function TeamPage({ toast }) {
  const { org, profile, role: currentRole, userId } = useAuth();
  const canManage = currentRole === "owner" || currentRole === "admin";
  const [members, setMembers] = useState([]);
  const [invitations, setInvitations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [busyId, setBusyId] = useState("");
  const [fallbackLink, setFallbackLink] = useState(null);

  const load = useCallback(async () => {
    if (!supabase || !org?.id) return { memberRows: [], invitationRows: [] };
    const [memberRows, invitationRows] = await Promise.all([
      listTeamMembers(supabase, org.id),
      canManage ? listTeamInvitations(supabase, org.id) : Promise.resolve([]),
    ]);
    return { memberRows, invitationRows };
  }, [org, canManage]);

  useEffect(() => {
    let active = true;
    load().then(({ memberRows, invitationRows }) => {
      if (!active) return;
      setMembers(memberRows);
      setInvitations(invitationRows);
      setError("");
    }).catch(issue => {
      if (active) setError(issue.message || "Unable to load team information.");
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [load]);

  async function reload() {
    setLoading(true);
    setError("");
    try {
      const { memberRows, invitationRows } = await load();
      setMembers(memberRows);
      setInvitations(invitationRows);
    } catch (issue) {
      setError(issue.message || "Unable to load team information.");
    } finally {
      setLoading(false);
    }
  }

  async function runAction(id, action) {
    setBusyId(id);
    setLoading(true);
    setError("");
    try {
      await action();
      await reload();
    } catch (issue) {
      const message = issue.message || "Unable to complete this action.";
      setError(message.includes("last owner") ? "An organization must keep at least one owner." : message);
    } finally {
      setBusyId("");
    }
  }

  return (
    <>
      <section className="page-header">
        <div><p className="eyebrow">{org?.name || "WORKSPACE"}</p><h1>Team members</h1><p>Manage access to your hiring workspace.</p></div>
        {canManage && <button className="primary-button" onClick={() => setModalOpen(true)}><UserPlus size={16}/>Invite member</button>}
      </section>
      {error && <div className="d-banner error" role="alert">{error}</div>}
      <article className={`panel team-panel ${loading ? "is-loading" : ""}`}>
        <div className="panel-heading"><div><h2>Members</h2><p>People with access to this organization</p></div><span className="chip">{members.length} members</span></div>
        {loading ? <div className="d-empty">Loading team members…</div> : members.length === 0 ? <div className="d-empty">No team members found.</div> : (
          <div className="table-wrap"><table><thead><tr><th>Member</th><th>Email</th><th>Role</th><th>Joined</th>{canManage && <th>Actions</th>}</tr></thead>
            <tbody>{members.map(member => {
              const person = member.profiles || {};
              const isOwner = member.role === "owner";
              const isSelf = member.profile_id === userId;
              const canChangeThis = canManage && (!isOwner || currentRole === "owner");
              return <tr key={member.profile_id}>
                <td><div className="candidate-cell"><span className="avatar">{initialsOf(person.full_name)}</span><strong>{person.full_name || "Member"}</strong>{isSelf && <small>You</small>}</div></td>
                <td>{person.email || "—"}</td>
                <td>{canChangeThis ? <select aria-label={`Role for ${person.full_name || person.email}`} value={member.role} disabled={busyId === member.profile_id}
                  onChange={event => runAction(member.profile_id, () => updateMemberRole(supabase, org.id, member.profile_id, event.target.value))}>
                  {(currentRole === "owner" ? ["owner", "admin", "recruiter", "hiring_manager", "technical_reviewer"] : ["admin", "recruiter", "hiring_manager", "technical_reviewer"]).map(value => <option key={value} value={value}>{roleLabels[value]}</option>)}
                </select> : <span className="status status-blue">{roleLabels[member.role] || member.role}</span>}</td>
                <td>{dateLabel(member.joined_at)}</td>
                {canManage && <td>{canChangeThis && <button className="table-menu" disabled={busyId === member.profile_id} aria-label={`${isSelf ? "Leave organization" : "Remove"} ${person.full_name || "member"}`}
                  onClick={() => {
                    if (window.confirm(isSelf ? "Leave this organization?" : `Remove ${person.full_name || "this member"}?`))
                      runAction(member.profile_id, () => removeTeamMember(supabase, org.id, member.profile_id));
                  }}><MoreHorizontal size={16}/></button>}</td>}
              </tr>;
            })}</tbody>
          </table></div>
        )}
      </article>
      <article className="panel role-guide">
        <div className="panel-heading"><div><h2>Role permissions</h2><p>Access follows each person’s assigned role.</p></div></div>
        <div className="role-guide-grid">{roleDescriptions.map(([name, description]) => <section key={name}><strong>{name}</strong><p>{description}</p></section>)}</div>
      </article>
      {canManage && <article className={`panel team-panel ${loading ? "is-loading" : ""}`}>
        <div className="panel-heading"><div><h2>Pending invitations</h2><p>Invitations awaiting acceptance</p></div><span className="chip">{invitations.length} pending</span></div>
        {loading ? <div className="d-empty">Loading invitations…</div> : invitations.length === 0 ? <div className="d-empty">No pending invitations. Invite a teammate to get started.</div> : (
          <div className="table-wrap"><table><thead><tr><th>Email</th><th>Role</th><th>Expires</th><th>Actions</th></tr></thead><tbody>
            {invitations.map(invitation => <tr key={invitation.id}><td>{invitation.email}</td><td><span className="status status-pending">{roleLabels[invitation.role] || invitation.role}</span></td><td>{dateLabel(invitation.expires_at)}</td><td><div className="row-actions">
              <button title="Copy fresh invite link" aria-label={`Create a fresh link for ${invitation.email}`} disabled={busyId === invitation.id} onClick={() => runAction(invitation.id, async () => {
                const result = await resendTeamInvitation(supabase, org.id, invitation.id);
                setFallbackLink({ id: invitation.id, value: result.link });
                try {
                  await navigator.clipboard.writeText(result.link);
                  toast(result.emailError ? "Fresh invite link copied. Email delivery failed." : "Fresh invite link copied.");
                } catch {
                  toast("Select and copy the fresh invite link shown below.");
                }
              })}><Copy size={15}/></button>
              <button title="Resend invitation" aria-label={`Resend invitation to ${invitation.email}`} disabled={busyId === invitation.id} onClick={() => runAction(invitation.id, async () => {
                const result = await resendTeamInvitation(supabase, org.id, invitation.id);
                if (result.emailError) toast("Invitation link renewed, but email delivery failed.");
                else toast("Invitation email resent.");
              })}><RotateCcw size={15}/></button>
              <button title="Revoke invitation" aria-label={`Revoke invitation for ${invitation.email}`} disabled={busyId === invitation.id} onClick={() => {
                if (window.confirm(`Revoke the invitation for ${invitation.email}?`))
                  runAction(invitation.id, () => revokeTeamInvitation(supabase, org.id, invitation.id));
              }}><X size={15}/></button>
            </div>{fallbackLink?.id === invitation.id && <label className="team-row-link">Fresh link<input readOnly value={fallbackLink.value} onFocus={event => event.target.select()}/></label>}</td></tr>)}
          </tbody></table></div>
        )}
      </article>}
      {modalOpen && <InviteModal close={() => setModalOpen(false)} organizationId={org?.id} invitedBy={userId} onInvited={() => { reload(); toast("Team invitation created."); }}/>}
      {!profile && <div className="d-banner">Your profile is still loading.</div>}
    </>
  );
}
