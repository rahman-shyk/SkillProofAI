import { useEffect, useState } from "react";
import { ArrowLeft, Clock3, ListChecks } from "lucide-react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useAuth } from "../auth/authContext";
import { supabase } from "../../lib/supabase";
import { getAssessmentForRun, startAssessment } from "./portalApi";
import SafeMarkdown from "./SafeMarkdown";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function AssessmentIntroPage() {
  const { invitationId } = useParams();
  const { session } = useAuth();
  const navigate = useNavigate();
  const [result, setResult] = useState(null);
  const [understood, setUnderstood] = useState(false);
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState("");
  const [now, setNow] = useState(null);
  const userId = session?.user?.id;
  const resultKey = `${userId || ""}:${invitationId || ""}`;
  const currentResult = result?.key === resultKey ? result : null;

  useEffect(() => {
    if (!invitationId || !UUID_PATTERN.test(invitationId) || !userId) return undefined;
    let active = true;
    getAssessmentForRun(supabase, invitationId)
      .then(data => { if (active) setResult({ key: resultKey, data, error: data ? "" : "This assessment could not be found." }); })
      .catch(error => { if (active) setResult({ key: resultKey, error: error.message || "Could not load this assessment." }); });
    return () => { active = false; };
  }, [invitationId, resultKey, userId]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  async function handleStart() {
    if (!result?.data || !understood || starting) return;
    setStarting(true);
    setStartError("");
    try {
      const submissionId = await startAssessment(supabase, invitationId);
      navigate(`/candidate/take/${submissionId}`, { replace: true });
    } catch (error) {
      setStartError(error.message || "Could not start the assessment. Please try again.");
      setStarting(false);
    }
  }

  if (!UUID_PATTERN.test(invitationId || "")) return <div className="d-banner error" role="alert">This assessment link is invalid. <Link to="/candidate">Back to assessments</Link></div>;
  if (!currentResult) return <section className="portal-card is-loading" role="status">Loading assessment…</section>;
  if (currentResult.error) return <div className="d-banner error" role="alert">{currentResult.error} <Link to="/candidate">Back to assessments</Link></div>;

  const { invitation, assessment, tasks, job } = currentResult.data;
  if (invitation.status === "completed") return <section className="portal-card portal-intro">
    <small>ASSESSMENT SUBMITTED</small><h1>Already submitted</h1>
    <p>Your work has already been submitted. The company will review it and may release feedback here.</p>
    <Link className="primary-button" to="/candidate/results">Go to results</Link>
  </section>;
  if (invitation.status === "expired" || (now !== null && new Date(invitation.expires_at).getTime() < now)) {
    return <section className="portal-card portal-intro"><small>ASSESSMENT</small><h1>Invitation expired</h1>
      <p>This invitation has expired. Contact the company if you need more time.</p><Link className="secondary-button" to="/candidate">Back to assessments</Link></section>;
  }
  if (invitation.status === "revoked") return <section className="portal-card portal-intro">
    <small>ASSESSMENT</small><h1>Invitation unavailable</h1>
    <p>This invitation has been revoked. Contact the company if you think this is a mistake.</p>
    <Link className="secondary-button" to="/candidate">Back to assessments</Link>
  </section>;

  return <div className="portal-intro-wrap">
    <Link to="/candidate" className="portal-back-link"><ArrowLeft size={16}/>All assessments</Link>
    <article className="portal-card portal-intro">
      <small>{job?.title || "SKILLS ASSESSMENT"}</small>
      <h1>{assessment.title}</h1>
      {assessment.description && <p className="portal-intro-description">{assessment.description}</p>}
      <div className="portal-assessment-facts">
        <span><Clock3 size={17}/>{assessment.duration_minutes} minutes</span>
        <span><ListChecks size={17}/>{tasks.length} {tasks.length === 1 ? "task" : "tasks"}</span>
      </div>
      {assessment.instructions && <section className="portal-instructions">
        <h2>Instructions</h2><SafeMarkdown>{assessment.instructions}</SafeMarkdown>
      </section>}
      <section className="portal-rules">
        <h2>Before you begin</h2>
        <ul><li>The timer starts when you press Start and cannot be paused.</li>
          <li>Your answers autosave as you work.</li><li>You can submit only once.</li></ul>
      </section>
      {startError && <div className="d-banner error" role="alert">{startError}</div>}
      <label className="portal-understood"><input type="checkbox" checked={understood} onChange={event => setUnderstood(event.target.checked)}/>
        <span>I understand the instructions and rules.</span></label>
      <button className="primary-button portal-start-button" disabled={!understood || starting || !tasks.length || now === null} onClick={handleStart}>
        {starting ? "Starting…" : "Start assessment"}
      </button>
      {!tasks.length && <p className="portal-form-error">This assessment has no tasks yet. Contact the company for help.</p>}
    </article>
  </div>;
}
