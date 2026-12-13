import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  Check, Clipboard, FileText, GitCompareArrows, Printer, RotateCw, Sparkles, ThumbsUp, TriangleAlert,
} from "lucide-react";
import Notice from "../../components/ui/Notice";
import PageHeader from "../../components/ui/PageHeader";
import RowMenu from "../../components/ui/RowMenu";
import { supabase } from "../../lib/supabase";
import { useAuth } from "../auth/authContext";
import FeedbackPanel from "../feedback/FeedbackPanel";
import {
  addNote,
  approveEvaluation,
  getReport,
  overrideEvaluation,
  rerunEvaluation,
  setStage,
  updateSummary,
} from "./evaluationsApi";

const REVIEWER_ROLES = ["owner", "admin", "recruiter", "hiring_manager", "technical_reviewer"];
const STAGE_ORDER = ["applied", "invited", "in_progress", "submitted", "evaluated", "shortlisted", "interview", "offer", "hired"];
const STAGE_LABELS = {
  applied: "Applied", invited: "Invited", in_progress: "In progress", submitted: "Submitted",
  evaluated: "Evaluated", shortlisted: "Shortlisted", interview: "Interview", offer: "Offer",
  hired: "Hired", rejected: "Rejected", withdrawn: "Withdrawn",
};
const STAGE_CLASSES = {
  applied: "pending", invited: "pending", in_progress: "in-review", submitted: "completed",
  evaluated: "evaluated", shortlisted: "shortlisted", interview: "shortlisted", offer: "shortlisted",
  hired: "completed", rejected: "rejected", withdrawn: "rejected",
};
const DECISION_LABELS = {
  shortlisted: "Shortlist", interview: "Move to interview", offer: "Make offer", hired: "Mark hired", rejected: "Reject",
};

function formatDate(value, options = { dateStyle: "medium", timeStyle: "short" }) {
  if (!value) return "—";
  return new Date(value).toLocaleString(undefined, options);
}

function formatDuration(seconds) {
  const total = Math.max(0, Math.floor(Number(seconds) || 0));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const remainder = total % 60;
  return hours ? `${hours}h ${minutes}m` : `${minutes}m ${remainder}s`;
}

function Dialog({ title, onClose, children }) {
  useEffect(() => {
    const handleKeyDown = event => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  return <div className="eval-dialog-backdrop" onMouseDown={event => {
    if (event.target === event.currentTarget) onClose();
  }}>
    <section className="eval-dialog" role="dialog" aria-modal="true" aria-labelledby="eval-dialog-title">
      <h2 id="eval-dialog-title">{title}</h2>
      {children}
    </section>
  </div>;
}

function ScoreRing({ value }) {
  const score = Math.max(0, Math.min(100, Number(value) || 0));
  const circumference = 2 * Math.PI * 48;
  return <div className="eval-score-ring" role="img" aria-label={`Final score ${score.toFixed(2)} percent`}>
    <svg viewBox="0 0 120 120" aria-hidden="true">
      <circle className="eval-score-ring-track" cx="60" cy="60" r="48"/>
      <circle className="eval-score-ring-value" cx="60" cy="60" r="48"
        strokeDasharray={`${circumference} ${circumference}`}
        strokeDashoffset={circumference * (1 - score / 100)}/>
    </svg>
    <div><strong>{Math.round(score)}%</strong><span>Final score</span></div>
  </div>;
}

function AnswerDisplay({ task, answer, onCopy, copied }) {
  if (!answer || (!answer.answer_text && !answer.answer_code && !answer.selected_options?.length && !answer.files?.length && !answer.repo_url)) {
    return <p className="eval-muted">No answer recorded for this task.</p>;
  }
  const optionIds = Array.isArray(answer.selected_options) ? answer.selected_options : [];
  const options = Array.isArray(task?.options) ? task.options : [];
  const selectedLabels = optionIds.map(id => options.find(option => option.id === id)?.text ?? id);
  return <div className="eval-answer">
    {answer.answer_code && <section>
      <div className="eval-answer-heading"><strong>Code response</strong>
        <button className="secondary-button eval-copy-button" type="button" onClick={() => onCopy(answer.answer_code, task?.title)}>
          {copied ? <Check size={15}/> : <Clipboard size={15}/>} {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <pre className="eval-code"><code>{answer.answer_code}</code></pre>
    </section>}
    {answer.answer_text && <section><strong>Written response</strong><pre className="eval-text-answer">{answer.answer_text}</pre></section>}
    {selectedLabels.length > 0 && <section><strong>Selected option{selectedLabels.length === 1 ? "" : "s"}</strong>
      <ul className="eval-selected-options">{selectedLabels.map((label, index) => <li key={`${label}-${index}`}>{label}</li>)}</ul>
    </section>}
    {answer.repo_url && <p><strong>Repository: </strong><a href={answer.repo_url} target="_blank" rel="noreferrer">{answer.repo_url}</a></p>}
    {answer.files?.length > 0 && <section><strong>Uploaded files</strong><ul className="eval-file-list">
      {answer.files.map(file => <li key={file.id}>
        {file.signed_url
          ? <a href={file.signed_url} target="_blank" rel="noreferrer">{file.file_name}</a>
          : <span>{file.file_name} <small>(download unavailable)</small></span>}
        <small>{file.mime_type || "File"} · {Math.ceil(Number(file.size_bytes || 0) / 1024)} KB</small>
      </li>)}
    </ul></section>}
  </div>;
}

function TaskCard({ task, index, copied, onCopy }) {
  const taskInfo = task.task ?? {};
  const checks = Array.isArray(task.details?.check_results) ? task.details.check_results : [];
  return <details className="eval-task">
    <summary>
      <span className="eval-task-number">{String(index + 1).padStart(2, "0")}</span>
      <span className="eval-task-title"><strong>{taskInfo.title || `Task ${index + 1}`}</strong><small>{taskInfo.task_type?.replaceAll("_", " ") || "Assessment task"}</small></span>
      <span className="eval-task-score"><strong>{Number(task.score).toFixed(2)} / {Number(task.max_score).toFixed(2)}</strong><small>Auto {Number(task.auto_score || 0).toFixed(2)} · AI {Number(task.ai_score || 0).toFixed(2)}</small></span>
      <span className="ui-chip">{task.checks_passed ?? 0}/{task.checks_total ?? 0} checks</span>
    </summary>
    <div className="eval-task-body">
      {taskInfo.prompt && <section className="eval-task-prompt"><h4>Task prompt</h4><p>{taskInfo.prompt}</p></section>}
      {task.feedback && <p className="eval-task-feedback">{task.feedback}</p>}
      {task.criteria?.length > 0 && <section><h4>Rubric criteria</h4><div className="eval-criteria-list">
        {task.criteria.map(criterion => <article key={criterion.criterion_id}>
          <div><strong>{criterion.name}</strong><span>{Number(criterion.score).toFixed(2)} / {criterion.max_points == null ? "—" : Number(criterion.max_points).toFixed(2)}</span></div>
          {criterion.rationale && <p>{criterion.rationale}</p>}
        </article>)}
      </div></section>}
      {checks.length > 0 && <section><h4>Checks</h4><ul className="eval-check-list">
        {checks.map((check, checkIndex) => <li key={`${check.name}-${checkIndex}`}>
          <span className={check.passed ? "eval-check-pass" : "eval-check-fail"}>{check.passed ? "Passed" : "Not passed"}</span>
          <strong>{check.name}</strong>
          {!check.verified && <span className="eval-unverified" title="Judged by AI, not executed">Judged by AI, not executed</span>}
          {check.reason && <small>{check.reason}</small>}
        </li>)}
      </ul></section>}
      <section><h4>Candidate answer</h4><AnswerDisplay task={taskInfo} answer={task.answer} onCopy={onCopy} copied={copied === task.id}/></section>
    </div>
  </details>;
}

export default function ReportPage({ toast }) {
  const { applicationId } = useParams();
  const navigate = useNavigate();
  const { org, role, session } = useAuth();
  const canReview = REVIEWER_ROLES.includes(role);
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const [saving, setSaving] = useState(false);
  const [savingSummary, setSavingSummary] = useState(false);
  const [summaryEdit, setSummaryEdit] = useState({ evaluationId: null, value: "" });
  const [noteDraft, setNoteDraft] = useState("");
  const [noteError, setNoteError] = useState("");
  const [overrideOpen, setOverrideOpen] = useState(false);
  const [overrideScore, setOverrideScore] = useState("");
  const [overrideReason, setOverrideReason] = useState("");
  const [overrideError, setOverrideError] = useState("");
  const [decisionStage, setDecisionStage] = useState("");
  const [decisionNote, setDecisionNote] = useState("");
  const [decisionError, setDecisionError] = useState("");
  const [copiedTaskId, setCopiedTaskId] = useState("");

  useEffect(() => {
    if (!org?.id || !applicationId || !supabase) return undefined;
    let stale = false;
    getReport(supabase, org.id, applicationId)
      .then(data => {
        if (!stale) {
          setReport(data);
          setError("");
        }
      })
      .catch(reason => { if (!stale) setError(reason.message || "Could not load this report."); })
      .finally(() => { if (!stale) setLoading(false); });
    return () => { stale = true; };
  }, [org?.id, applicationId, reload]);

  const canShortlist = useMemo(() => {
    const currentStage = STAGE_ORDER.indexOf(report?.overview.stage);
    return currentStage >= STAGE_ORDER.indexOf("evaluated");
  }, [report?.overview.stage]);

  async function approve() {
    if (!canReview || !report) return;
    setSaving(true);
    setError("");
    try {
      const result = await approveEvaluation(supabase, report.evaluation.id);
      toast(result.unchanged ? "This evaluation is already reviewed" : "Evaluation approved");
      setLoading(true);
      setReload(value => value + 1);
    } catch (reason) {
      setError(reason.message || "Could not approve this evaluation.");
    } finally {
      setSaving(false);
    }
  }

  async function saveOverride(event) {
    event.preventDefault();
    setOverrideError("");
    setSaving(true);
    try {
      await overrideEvaluation(supabase, report.evaluation.id, overrideScore, overrideReason);
      setOverrideOpen(false);
      toast("Final score updated");
      setLoading(true);
      setReload(value => value + 1);
    } catch (reason) {
      setOverrideError(reason.message || "Could not save the override.");
    } finally {
      setSaving(false);
    }
  }

  async function saveSummary(event) {
    event.preventDefault();
    setSavingSummary(true);
    setError("");
    try {
      await updateSummary(supabase, report.evaluation.id, summaryDraft);
      toast("Summary saved");
      setLoading(true);
      setReload(value => value + 1);
    } catch (reason) {
      setError(reason.message || "Could not save the summary.");
    } finally {
      setSavingSummary(false);
    }
  }

  async function submitDecision(event) {
    event.preventDefault();
    setDecisionError("");
    setSaving(true);
    try {
      await setStage(supabase, applicationId, decisionStage, decisionNote);
      setDecisionStage("");
      setDecisionNote("");
      toast(`Candidate moved to ${STAGE_LABELS[decisionStage]}`);
      setLoading(true);
      setReload(value => value + 1);
    } catch (reason) {
      setDecisionError(reason.message || "Could not update the candidate stage.");
    } finally {
      setSaving(false);
    }
  }

  async function submitNote(event) {
    event.preventDefault();
    setNoteError("");
    if (!session?.user?.id) {
      setNoteError("Sign in again before adding a note.");
      return;
    }
    try {
      await addNote(supabase, applicationId, session.user.id, noteDraft);
      setNoteDraft("");
      toast("Note added");
      setLoading(true);
      setReload(value => value + 1);
    } catch (reason) {
      setNoteError(reason.message || "Could not add this note.");
    }
  }

  async function rerun() {
    if (!report?.evaluation?.submission_id || !canReview) return;
    setSaving(true);
    setError("");
    try {
      const result = await rerunEvaluation(supabase, report.evaluation.submission_id);
      toast(result?.status === "evaluating" ? "Evaluation is already in progress" : "Re-evaluation started");
      setLoading(true);
      setReload(value => value + 1);
    } catch (reason) {
      setError(reason.message || "Could not rerun this evaluation.");
    } finally {
      setSaving(false);
    }
  }

  async function copyAnswer(text, taskId) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedTaskId(taskId);
      window.setTimeout(() => setCopiedTaskId(""), 1600);
    } catch {
      toast("Could not copy the code from this browser.");
    }
  }

  if (!org?.id || !supabase) return <main className="ui-page eval-page">
    <div className="d-banner error" role="alert">An organization workspace is required to view this report.</div>
  </main>;
  if (loading) return <main className="ui-page is-loading eval-page"><div className="d-card eval-loading" role="status">Loading report…</div></main>;
  if (error || !report) return <main className="ui-page eval-page">
    <div className="d-banner error" role="alert">{error || "Report not found."}</div>
    <button className="secondary-button" type="button" onClick={() => navigate("/evaluations")}>Back to Evaluation Center</button>
  </main>;

  const { overview, evaluation, versions, tasks, skills, insights, submission, assessment, history, notes } = report;
  const summaryDraft = summaryEdit.evaluationId === evaluation.id ? summaryEdit.value : evaluation.summary ?? "";
  const score = Number(evaluation.final_percentage ?? evaluation.percentage ?? overview.score ?? 0);
  const aiScore = Number(evaluation.percentage ?? 0);
  const confidence = Math.round(Number(evaluation.confidence ?? 0) * 100);
  const secondsSpent = submission.time_spent_seconds ?? (
    submission.submitted_at && submission.started_at
      ? (new Date(submission.submitted_at) - new Date(submission.started_at)) / 1000
      : 0
  );
  const decisionMenuItems = [
    { label: "Interview", onClick: () => setDecisionStage("interview"), disabled: !canReview || !canShortlist },
    { label: "Offer", onClick: () => setDecisionStage("offer"), disabled: !canReview || !canShortlist },
    { label: "Hired", onClick: () => setDecisionStage("hired"), disabled: !canReview || !canShortlist },
    { label: saving ? "Re-running…" : "Re-run evaluation", icon: RotateCw, onClick: rerun, disabled: !canReview || saving },
    { label: "Print report", icon: Printer, onClick: () => window.print() },
  ];

  return <main className="ui-page eval-page eval-report">
    <PageHeader
      eyebrow="Performance report"
      title={overview.full_name}
      description={`${overview.job_title} · ${overview.email}${overview.years_experience == null ? "" : ` · ${Number(overview.years_experience)} years' experience`}`}
      actions={<>
        <button className="secondary-button" type="button" onClick={() => window.print()}><Printer size={16}/>Print</button>
        <Link className="secondary-button" to={`/comparison?job=${encodeURIComponent(overview.job_id)}&apps=${encodeURIComponent(overview.application_id)}`}>
          <GitCompareArrows size={16}/>Compare with others
        </Link>
        {canReview && <button className="secondary-button" type="button" disabled={saving || evaluation.review_status === "approved" || evaluation.review_status === "overridden"} onClick={approve}>
          <Check size={16}/>{saving ? "Saving…" : "Approve"}
        </button>}
        {canReview && <button className="secondary-button" type="button" onClick={() => {
          setOverrideScore(String(evaluation.override_percentage ?? evaluation.percentage ?? 0));
          setOverrideReason(evaluation.override_reason ?? "");
          setOverrideError("");
          setOverrideOpen(true);
        }}>Override score</button>}
        {canReview && <button className="primary-button" type="button" disabled={!canShortlist} onClick={() => setDecisionStage("shortlisted")}>Shortlist</button>}
        {canReview && <button className="secondary-button eval-reject-button" type="button" onClick={() => setDecisionStage("rejected")}>Reject</button>}
        <RowMenu label="More report actions" items={decisionMenuItems}/>
      </>}
    />
    <Notice icon={Sparkles}>AI-assisted evaluation. Decision support only; the hiring decision is yours.</Notice>
    {error && <div className="d-banner error" role="alert">{error}</div>}

    <section className="eval-report-hero">
      <article className="d-card eval-score-card">
        <ScoreRing value={score}/>
        <div className="eval-score-details">
          <span className={`ui-chip eval-band eval-band--${evaluation.advisory_band || "mixed"}`}>{evaluation.advisory_band || "No band"} advisory band</span>
          <p><strong>AI score</strong><span>{aiScore.toFixed(2)}%</span></p>
          {evaluation.override_percentage != null && <p><strong>Final score</strong><span>{Number(evaluation.final_percentage).toFixed(2)}%</span></p>}
          <p className="eval-decision-support">AI scores are decision support only.</p>
        </div>
      </article>
      <article className="d-card eval-meta-card">
        <div className="eval-meta-top">
          <span className={`status status-${STAGE_CLASSES[overview.stage] || "pending"}`}>{STAGE_LABELS[overview.stage] || overview.stage}</span>
          <span className={`status status-${evaluation.review_status === "approved" ? "completed" : evaluation.review_status === "overridden" ? "evaluated" : "pending"}`}>{evaluation.review_status.replaceAll("_", " ")}</span>
        </div>
        <div><small>Confidence</small><div className="eval-confidence eval-confidence-large"><span><i style={{ width: `${confidence}%` }}/></span><strong>{confidence}%</strong></div></div>
        <div><small>Evaluated</small><strong>{formatDate(evaluation.created_at)}</strong></div>
        {evaluation.review_status === "overridden" && <div><small>Overridden by</small><strong>{evaluation.reviewed_by_name || "Reviewer"}</strong></div>}
        <div><small>Evaluation version</small><strong>v{evaluation.version}</strong></div>
      </article>
    </section>

    <section className="d-card eval-summary-card">
      <div className="eval-section-heading"><div><h2>AI-generated summary</h2><p>Observations from the submitted work</p></div><span className="eval-decision-support">Decision support only</span></div>
      {canReview ? <form onSubmit={saveSummary}>
        <label className="eval-sr-label" htmlFor="report-summary">Evaluation summary</label>
        <textarea id="report-summary" value={summaryDraft} onChange={event => setSummaryEdit({ evaluationId: evaluation.id, value: event.target.value })} rows={4} maxLength={5000}/>
        <div className="eval-form-footer"><small>AI-generated; edit only to clarify the work observations.</small>
          <button className="primary-button" type="submit" disabled={savingSummary || summaryDraft.trim() === (evaluation.summary ?? "")}>
            {savingSummary ? "Saving…" : "Save summary"}
          </button>
        </div>
      </form> : <p className="eval-summary-text">{evaluation.summary || "No summary was recorded."}</p>}
    </section>

    <section className="d-card">
      <div className="eval-section-heading"><div><h2>Skill breakdown</h2><p>Candidate performance compared with the job benchmark</p></div></div>
      {skills.length ? <div className="eval-skill-list">{skills.map(skill => {
        const value = Number(skill.score) || 0;
        const target = skill.target_score == null ? null : Number(skill.target_score);
        return <article className="eval-skill" key={skill.skill_id}>
          <div className="eval-skill-head"><strong>{skill.name}</strong><span>{value.toFixed(1)}{target == null ? "" : ` / target ${target.toFixed(0)}`}</span></div>
          <div className="eval-skill-track" aria-label={`${skill.name}: ${value.toFixed(1)} percent`}>
            <i className={target != null && value < target ? "below" : ""} style={{ width: `${Math.min(100, Math.max(0, value))}%` }}/>
            {target != null && <u style={{ left: `${Math.min(100, Math.max(0, target))}%` }} title={`Job target ${target}%`}/>}
          </div>
          {skill.evidence && <small>{skill.evidence}</small>}
        </article>;
      })}</div> : <p className="eval-muted">No skill scores recorded.</p>}
      <div className="eval-skill-legend"><span><i/>Candidate score</span><span><u/>Job target · below target is amber</span></div>
    </section>

    <section className="eval-insights-grid">
      {[
        ["strength", "Strengths", ThumbsUp],
        ["improvement", "Improvements", FileText],
        ["risk", "Risks", TriangleAlert],
      ].map(([kind, title, Icon]) => {
        const entries = insights.filter(item => item.kind === kind);
        return <article className={`d-card eval-insight eval-insight--${kind}`} key={kind}>
          <div className="eval-section-heading"><div><h2><Icon size={17}/>{title}</h2></div></div>
          {entries.length ? <ul>{entries.map(item => <li key={item.id}>{item.body}</li>)}</ul>
            : <p className="eval-muted">No {title.toLowerCase()} recorded.</p>}
        </article>;
      })}
    </section>

    <section className="d-card eval-tasks-card">
      <div className="eval-section-heading"><div><h2>Task breakdown</h2><p>Scores, rubric evidence, checks, and candidate answers</p></div><span className="ui-badge">{tasks.length}</span></div>
      {tasks.length ? tasks.map((task, index) => <TaskCard
        key={task.id}
        task={task}
        index={index}
        copied={copiedTaskId}
        onCopy={text => copyAnswer(text, task.id)}
      />) : <p className="eval-muted">No task details are available for this evaluation.</p>}
    </section>

    <section className="eval-process-grid">
      <article className="d-card">
        <div className="eval-section-heading"><div><h2>Process information</h2></div></div>
        <dl className="eval-process-list">
          <div><dt>Time spent</dt><dd>{formatDuration(secondsSpent)} / {assessment.duration_minutes} min</dd></div>
          <div><dt>Submitted</dt><dd>{formatDate(submission.submitted_at)}</dd></div>
          <div><dt>Auto-submitted</dt><dd>{submission.auto_submitted ? "Yes" : "No"}</dd></div>
          <div><dt>Integrity signals</dt><dd>{submission.integrity && Object.keys(submission.integrity).length
            ? <pre>{JSON.stringify(submission.integrity, null, 2)}</pre> : "None recorded"}</dd></div>
        </dl>
      </article>
      <article className="d-card">
        <div className="eval-section-heading"><div><h2>Timeline</h2></div></div>
        {history.length ? <ol className="eval-timeline">{history.map(item => <li key={item.id}>
          <span className="eval-timeline-dot"/>
          <div><strong>{STAGE_LABELS[item.to_stage] || item.to_stage}</strong>
            <small>{formatDate(item.changed_at)} · {item.changed_by_name}</small>
            {item.reason && <p>{item.reason}</p>}
          </div>
        </li>)}</ol> : <p className="eval-muted">No stage history recorded.</p>}
      </article>
    </section>

    <section className="eval-notes-grid">
      <article className="d-card">
        <div className="eval-section-heading"><div><h2>Team notes</h2><p>Internal notes for this application</p></div></div>
        {canReview && <form className="eval-note-form" onSubmit={submitNote}>
          <label className="eval-sr-label" htmlFor="report-note">Add a note</label>
          <textarea id="report-note" value={noteDraft} onChange={event => setNoteDraft(event.target.value)} rows={3} maxLength={5000} required placeholder="Add context for the hiring team…"/>
          {noteError && <p className="d-banner error" role="alert">{noteError}</p>}
          <button className="secondary-button" type="submit" disabled={!noteDraft.trim()}>Add note</button>
        </form>}
        {notes.length ? <ul className="eval-notes-list">{notes.map(note => <li key={note.id}>
          <p>{note.body}</p><small>{note.author_name} · {formatDate(note.created_at)}</small>
        </li>)}</ul> : <p className="eval-muted">No team notes yet.</p>}
      </article>
      <FeedbackPanel
        key={evaluation.id}
        evaluationId={evaluation.id}
        canEdit={canReview}
        jobTitle={overview.job_title}
        assessmentTitle={assessment.title}
        submittedAt={submission.submitted_at}
      />
    </section>

    <details className="d-card eval-history">
      <summary>Evaluation history <span className="ui-badge">{versions.filter(version => !version.is_current).length}</span></summary>
      <div className="eval-history-list">{versions.filter(version => !version.is_current).map(version => <div key={version.id}>
        <strong>Version {version.version}</strong>
        <span>{Number(version.final_percentage ?? version.percentage).toFixed(2)}%</span>
        <span>{version.review_status.replaceAll("_", " ")}</span>
        <small>{formatDate(version.created_at)}{version.reviewed_by_name ? ` · ${version.reviewed_by_name}` : ""}</small>
      </div>)}
        {!versions.some(version => !version.is_current) && <p className="eval-muted">No older versions.</p>}
      </div>
    </details>

    {overrideOpen && <Dialog title="Override evaluation score" onClose={() => setOverrideOpen(false)}>
      <form className="eval-dialog-form" onSubmit={saveOverride}>
        <p>AI score {aiScore.toFixed(2)}% → Final {Number(overrideScore || 0).toFixed(2)}%</p>
        <label>Final score
          <input type="number" min="0" max="100" step="0.01" value={overrideScore} onChange={event => setOverrideScore(event.target.value)} required/>
        </label>
        <label>Reason for override
          <textarea value={overrideReason} onChange={event => setOverrideReason(event.target.value)} minLength={10} maxLength={2000} rows={4} required/>
        </label>
        {overrideError && <p className="d-banner error" role="alert">{overrideError}</p>}
        <div className="eval-dialog-actions">
          <button className="secondary-button" type="button" onClick={() => setOverrideOpen(false)}>Cancel</button>
          <button className="primary-button" type="submit" disabled={saving || overrideReason.trim().length < 10}>{saving ? "Saving…" : "Save override"}</button>
        </div>
      </form>
    </Dialog>}

    {decisionStage && <Dialog title={decisionStage === "rejected" ? "Reject this candidate?" : DECISION_LABELS[decisionStage]} onClose={() => setDecisionStage("")}>
      <form className="eval-dialog-form" onSubmit={submitDecision}>
        <p>{decisionStage === "rejected"
          ? "This records a rejection decision for this application."
          : `Move ${overview.full_name} to ${STAGE_LABELS[decisionStage]}.`}</p>
        <label>Note (optional)
          <textarea value={decisionNote} onChange={event => setDecisionNote(event.target.value)} rows={3} maxLength={2000}/>
        </label>
        {decisionError && <p className="d-banner error" role="alert">{decisionError}</p>}
        <div className="eval-dialog-actions">
          <button className="secondary-button" type="button" onClick={() => setDecisionStage("")}>Cancel</button>
          <button className={decisionStage === "rejected" ? "eval-danger-button" : "primary-button"} type="submit" disabled={saving || (decisionStage === "shortlisted" && !canShortlist)}>
            {saving ? "Saving…" : decisionStage === "rejected" ? "Confirm rejection" : DECISION_LABELS[decisionStage]}
          </button>
        </div>
      </form>
    </Dialog>}
  </main>;
}
