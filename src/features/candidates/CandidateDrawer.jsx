import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Mail, ShieldAlert, X } from "lucide-react";
import { supabase } from "../../lib/supabase";
import { useAuth } from "../auth/authContext";
import InviteWizard from "../invitations/InviteWizard";
import {
  addNote, anonymizeCandidate, getCandidate, listCandidateApplications,
  listCandidateInvitations, listNotes, listStageHistory, updateCandidate,
} from "./candidatesApi";

const WRITERS = ["owner", "admin", "recruiter"];
const STAGE_LABELS = {
  applied: "Applied", invited: "Invited", in_progress: "In progress", submitted: "Submitted",
  evaluated: "Evaluated", shortlisted: "Shortlisted", interview: "Interview", offer: "Offer",
  hired: "Hired", rejected: "Rejected", withdrawn: "Withdrawn",
};
const STAGE_PILLS = {
  applied: "pending", invited: "pending", in_progress: "in-review", submitted: "completed",
  evaluated: "evaluated", shortlisted: "shortlisted", interview: "shortlisted", offer: "shortlisted",
  hired: "completed", rejected: "rejected", withdrawn: "rejected",
};
const initialsOf = name => String(name || "?").trim().split(/\s+/).slice(0, 2).map(part => part[0]?.toUpperCase()).join("") || "?";
const dateLabel = value => value ? new Date(value).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "—";

function invitationStatus(invitation) {
  return ["pending", "opened", "started"].includes(invitation.status) && new Date(invitation.expires_at) < new Date()
    ? "expired"
    : invitation.status;
}

export default function CandidateDrawer({ candidateId, orgId, role, toast, onClose, onChanged }) {
  const { session } = useAuth();
  const [reload, setReload] = useState(0);
  const [result, setResult] = useState(null);
  const [noteValues, setNoteValues] = useState({});
  const [noteBusy, setNoteBusy] = useState("");
  const [editOpen, setEditOpen] = useState(false);
  const [editValues, setEditValues] = useState(null);
  const [editBusy, setEditBusy] = useState(false);
  const [actionError, setActionError] = useState("");
  const [wizardOpen, setWizardOpen] = useState(false);
  const [anonymizing, setAnonymizing] = useState(false);
  const canWrite = WRITERS.includes(role);
  const canAddNotes = Boolean(role);
  const canAnonymize = role === "owner" || role === "admin";
  const key = `${orgId}:${candidateId}:${reload}`;
  const current = result?.key === key ? result : null;

  useEffect(() => {
    if (!orgId || !candidateId) return;
    let active = true;
    (async () => {
      const candidate = await getCandidate(supabase, orgId, candidateId);
      if (!candidate) throw new Error("This candidate could not be found.");
      const [applications, invitations] = await Promise.all([
        listCandidateApplications(supabase, orgId, candidateId),
        listCandidateInvitations(supabase, orgId, candidateId),
      ]);
      const [history, notesByApplication] = await Promise.all([
        listStageHistory(supabase, applications.map(application => application.id)),
        Promise.all(applications.map(async application => ({
          applicationId: application.id,
          notes: await listNotes(supabase, application.id),
        }))),
      ]);
      if (active) setResult({
        key,
        candidate,
        applications,
        invitations,
        history,
        notes: new Map(notesByApplication.map(item => [item.applicationId, item.notes])),
      });
    })().catch(error => {
      if (active) setResult({ key, error: error.message || "Could not load the candidate profile." });
    });
    return () => { active = false; };
  }, [orgId, candidateId, reload, key]);

  useEffect(() => {
    if (wizardOpen) return undefined;
    const handleKeyDown = event => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [wizardOpen, onClose]);

  function startEditing() {
    setEditValues({
        full_name: current.candidate.full_name,
        email: current.candidate.email,
        phone: current.candidate.phone ?? "",
        location: current.candidate.location ?? "",
        years_experience: current.candidate.years_experience ?? "",
        github_url: current.candidate.github_url ?? "",
        portfolio_url: current.candidate.portfolio_url ?? "",
      });
    setEditOpen(true);
  }

  async function saveProfile(event) {
    event.preventDefault();
    setEditBusy(true);
    setActionError("");
    try {
      await updateCandidate(supabase, orgId, candidateId, editValues);
      setEditOpen(false);
      setReload(value => value + 1);
      onChanged();
      toast("Candidate profile updated");
    } catch (error) {
      setActionError(error.message || "Could not update this candidate.");
    } finally {
      setEditBusy(false);
    }
  }

  async function saveNote(applicationId) {
    setNoteBusy(applicationId);
    setActionError("");
    try {
      const note = await addNote(supabase, applicationId, session.user.id, noteValues[applicationId]);
      setResult(value => ({
        ...value,
        notes: new Map(value.notes).set(applicationId, [note, ...(value.notes.get(applicationId) ?? [])]),
      }));
      setNoteValues(value => ({ ...value, [applicationId]: "" }));
      toast("Note added");
    } catch (error) {
      setActionError(error.message || "Could not add this note.");
    } finally {
      setNoteBusy("");
    }
  }

  async function eraseCandidate() {
    if (!window.confirm(`Permanently anonymize ${current.candidate.full_name}? This is irreversible. Personal details and application notes will be erased; anonymized assessment scores will remain for aggregate analytics.`)) return;
    setAnonymizing(true);
    setActionError("");
    try {
      await anonymizeCandidate(supabase, candidateId);
      toast("Candidate anonymized");
      onChanged();
      onClose();
    } catch (error) {
      setActionError(error.message || "Could not anonymize this candidate.");
    } finally {
      setAnonymizing(false);
    }
  }

  if (!current || current.error) return <div className="candidate-drawer-backdrop" onMouseDown={event => {
    if (event.target === event.currentTarget && !wizardOpen) onClose();
  }}>
    <aside className="candidate-drawer" role="dialog" aria-modal="true" aria-label="Candidate profile">
      <header className="candidate-drawer-header"><h2>Candidate profile</h2>
        <button className="icon-button" aria-label="Close candidate profile" onClick={onClose}><X size={20}/></button></header>
      {current?.error ? <div className="d-banner error" role="alert">{current.error}</div>
        : <div className="d-card is-loading jobs-form-loading" role="status">Loading candidate…</div>}
    </aside>
  </div>;

  const { candidate, applications, invitations, history, notes } = current;
  const historyByApplication = new Map(applications.map(application => [application.id, application]));

  return <div className="candidate-drawer-backdrop" onMouseDown={event => {
    if (event.target === event.currentTarget && !wizardOpen) onClose();
  }}>
    <aside className="candidate-drawer" role="dialog" aria-modal="true" aria-labelledby="candidate-drawer-title">
      <header className="candidate-drawer-header"><div><small>CANDIDATE PROFILE</small><h2 id="candidate-drawer-title">{candidate.full_name}</h2></div>
        <button className="icon-button" aria-label="Close candidate profile" onClick={onClose}><X size={20}/></button></header>
      <div className="candidate-drawer-body">
        <section className="d-card candidate-profile-card">
          <div className="candidate-profile-heading"><span className="avatar">{initialsOf(candidate.full_name)}</span>
            <div><h3>{candidate.full_name}</h3><a href={`mailto:${candidate.email}`}><Mail size={14}/>{candidate.email}</a></div>
          </div>
          <dl className="candidate-profile-facts">
            <div><dt>Phone</dt><dd>{candidate.phone || "—"}</dd></div>
            <div><dt>Location</dt><dd>{candidate.location || "—"}</dd></div>
            <div><dt>Experience</dt><dd>{candidate.years_experience == null ? "—" : `${Number(candidate.years_experience)} years`}</dd></div>
            {candidate.github_url && <div><dt>GitHub</dt><dd><a href={candidate.github_url} target="_blank" rel="noreferrer">View profile</a></dd></div>}
            {candidate.portfolio_url && <div><dt>Portfolio</dt><dd><a href={candidate.portfolio_url} target="_blank" rel="noreferrer">View portfolio</a></dd></div>}
          </dl>
          {canWrite && <div className="candidate-profile-actions">
            <button className="secondary-button" onClick={() => editOpen ? setEditOpen(false) : startEditing()}>
              {editOpen ? "Cancel edit" : "Edit profile"}
            </button>
            <button className="primary-button" onClick={() => setWizardOpen(true)}>Invite to assessment</button>
          </div>}
          {canAnonymize && <button className="candidate-anonymize-button" disabled={anonymizing} onClick={eraseCandidate}>
            <ShieldAlert size={15}/>{anonymizing ? "Anonymizing…" : "Anonymize candidate"}
          </button>}
          {editOpen && editValues && <form className="candidate-edit-form" onSubmit={saveProfile}>
            <label>Full name<input required value={editValues.full_name} onChange={event => setEditValues(value => ({ ...value, full_name: event.target.value }))}/></label>
            <label>Email<input type="email" required readOnly value={editValues.email}/></label>
            <label>Phone<input value={editValues.phone} onChange={event => setEditValues(value => ({ ...value, phone: event.target.value }))}/></label>
            <label>Location<input value={editValues.location} onChange={event => setEditValues(value => ({ ...value, location: event.target.value }))}/></label>
            <label>Years of experience<input type="number" min="0" max="60" step="0.5" value={editValues.years_experience}
              onChange={event => setEditValues(value => ({ ...value, years_experience: event.target.value }))}/></label>
            <label>GitHub URL<input type="url" value={editValues.github_url} onChange={event => setEditValues(value => ({ ...value, github_url: event.target.value }))}/></label>
            <label>Portfolio URL<input type="url" value={editValues.portfolio_url} onChange={event => setEditValues(value => ({ ...value, portfolio_url: event.target.value }))}/></label>
            <button className="primary-button" disabled={editBusy}>{editBusy ? "Saving…" : "Save profile"}</button>
          </form>}
        </section>
        {actionError && <div className="d-banner error" role="alert">{actionError}</div>}

        <section className="candidate-drawer-section">
          <div className="candidate-section-heading"><h3>Applications</h3><span className="ui-badge">{applications.length}</span></div>
          <div className="d-ai">AI scores and summaries are decision support only. A human makes every hiring decision.</div>
          {applications.length ? applications.map(application => <article className="d-card candidate-application-card" key={application.id}>
            <div className="candidate-application-head"><div><strong>{application.jobs?.title ?? "Job"}</strong>
              <small>Applied {dateLabel(application.created_at)}</small></div>
              <span className={`status status-${STAGE_PILLS[application.stage] ?? "pending"}`}>{STAGE_LABELS[application.stage] ?? application.stage}</span>
            </div>
            <div className="candidate-application-meta">
              <span>Score</span><strong>{application.overview?.score == null ? "Not evaluated" : `${Number(application.overview.score).toFixed(1)}%`}</strong>
              {application.overview?.evaluated_at && <Link to={`/reports/${application.id}`} onClick={onClose}>View report</Link>}
            </div>
            <details className="candidate-notes">
              <summary>Notes ({notes.get(application.id)?.length ?? 0})</summary>
              <div className="candidate-note-list">
                {(notes.get(application.id) ?? []).map(note => <article key={note.id}>
                  <p>{note.body}</p><small>{note.profiles?.full_name ?? "Team member"} · {dateLabel(note.created_at)}</small>
                </article>)}
                {!notes.get(application.id)?.length && <p className="candidate-muted">No notes yet.</p>}
              </div>
              {canAddNotes && <form onSubmit={event => { event.preventDefault(); saveNote(application.id); }}>
                <label className="sr-only" htmlFor={`note-${application.id}`}>Add a note for {application.jobs?.title ?? "this application"}</label>
                <textarea id={`note-${application.id}`} required maxLength={5000} rows={3}
                  value={noteValues[application.id] ?? ""}
                  onChange={event => setNoteValues(value => ({ ...value, [application.id]: event.target.value }))}
                  placeholder="Add a note about this application…"/>
                <button className="secondary-button" disabled={noteBusy === application.id || !noteValues[application.id]?.trim()}>
                  {noteBusy === application.id ? "Saving…" : "Add note"}
                </button>
              </form>}
            </details>
          </article>) : <div className="d-card d-empty">No applications for this candidate yet.</div>}
        </section>

        <section className="candidate-drawer-section">
          <div className="candidate-section-heading"><h3>Timeline</h3><span className="ui-badge">{history.length}</span></div>
          {history.length ? <ol className="candidate-timeline">{history.map(item => {
            const application = historyByApplication.get(item.application_id);
            return <li key={item.id}><span className="candidate-timeline-dot"/>
              <div><strong>{item.from_stage ? `${STAGE_LABELS[item.from_stage] ?? item.from_stage} → ` : ""}{STAGE_LABELS[item.to_stage] ?? item.to_stage}</strong>
                <small>{application?.jobs?.title ?? "Application"} · {dateLabel(item.changed_at)}</small>
                {item.reason && <p>{item.reason}</p>}</div>
            </li>;
          })}</ol> : <div className="d-card d-empty">Stage changes will appear here.</div>}
        </section>

        <section className="candidate-drawer-section">
          <div className="candidate-section-heading"><h3>Invitations</h3><span className="ui-badge">{invitations.length}</span></div>
          {invitations.length ? <div className="table-wrap candidate-invitation-table"><table>
            <thead><tr><th>Assessment</th><th>Job</th><th>Status</th><th>Expires</th></tr></thead>
            <tbody>{invitations.map(invitation => <tr key={invitation.id}>
              <td>{invitation.assessment_title}</td><td>{invitation.job_title}</td>
              <td><span className={`status status-${invitationStatus(invitation)}`}>{invitationStatus(invitation).replace(/_/g, " ")}</span></td>
              <td>{dateLabel(invitation.expires_at)}</td>
            </tr>)}</tbody>
          </table></div> : <div className="d-card d-empty">No assessment invitations yet.</div>}
        </section>
      </div>
    </aside>
    {wizardOpen && <InviteWizard orgId={orgId} initialCandidate={{
      candidateId: candidate.id, name: candidate.full_name, email: candidate.email,
    }}
      close={() => setWizardOpen(false)} onComplete={() => { setReload(value => value + 1); onChanged(); }} toast={toast}/>}
  </div>;
}
