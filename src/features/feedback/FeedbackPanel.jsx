import { useEffect, useState } from "react";
import { Eye, EyeOff, WandSparkles } from "lucide-react";
import Notice from "../../components/ui/Notice";
import SafeMarkdown from "../candidate-portal/SafeMarkdown";
import CandidateFeedbackCard from "../candidate-portal/CandidateFeedbackCard";
import { supabase } from "../../lib/supabase";
import {
  getFeedback,
  regenerateFeedback,
  releaseFeedback,
  saveFeedbackDraft,
  unreleaseFeedback,
} from "./feedbackApi";
import { checkFeedback, feedbackWordCount, validateFeedbackDraft } from "./feedbackValidation";

function formatDate(value) {
  if (!value) return "—";
  return new Date(value).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

function Dialog({ onClose, warnings, children }) {
  useEffect(() => {
    const handleKeyDown = event => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  return <div className="feedback-dialog-backdrop" onMouseDown={event => {
    if (event.target === event.currentTarget) onClose();
  }}>
    <section className="feedback-dialog" role="dialog" aria-modal="true" aria-labelledby="feedback-release-title">
      <h2 id="feedback-release-title">Release candidate feedback?</h2>
      <p>The candidate will see this text. They will not see scores.</p>
      {warnings.length > 0 && <div className="feedback-guardrails" role="status">
        <strong>Review these guardrail warnings before releasing:</strong>
        <ul>{warnings.map(warning => <li key={warning}>{warning}</li>)}</ul>
        <small>These warnings do not block release, but please review the text.</small>
      </div>}
      {children}
    </section>
  </div>;
}

export default function FeedbackPanel({
  evaluationId,
  canEdit,
  jobTitle,
  assessmentTitle,
  submittedAt,
}) {
  const [feedback, setFeedback] = useState(null);
  const [draftText, setDraftText] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState("");
  const [previewOpen, setPreviewOpen] = useState(false);
  const [releaseOpen, setReleaseOpen] = useState(false);

  useEffect(() => {
    let active = true;
    getFeedback(supabase, evaluationId)
      .then(data => {
        if (!active) return;
        setFeedback(data);
        setDraftText(data?.body ?? "");
      })
      .catch(reason => {
        if (active) setError(reason.message || "Could not load candidate feedback.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [evaluationId]);

  async function createDraft() {
    setSaving(true);
    setError("");
    try {
      const saved = await saveFeedbackDraft(supabase, evaluationId, "");
      setFeedback(saved);
      setDraftText(saved.body);
    } catch (reason) {
      setError(reason.message || "Could not create a feedback draft.");
    } finally {
      setSaving(false);
    }
  }

  async function saveDraft(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const saved = await saveFeedbackDraft(
        supabase,
        evaluationId,
        validateFeedbackDraft(draftText),
      );
      setFeedback(saved);
      setDraftText(saved.body);
    } catch (reason) {
      setError(reason.message || "Could not save this feedback draft.");
    } finally {
      setSaving(false);
    }
  }

  async function regenerate() {
    if (draftText !== (feedback?.body ?? "")
      && !window.confirm("Replace your unsaved edits with a new AI draft?")) return;
    setGenerating(true);
    setError("");
    try {
      const generated = await regenerateFeedback(supabase, evaluationId);
      setDraftText(generated);
      setPreviewOpen(false);
    } catch (reason) {
      setError(reason.message || "Could not generate feedback.");
    } finally {
      setGenerating(false);
    }
  }

  async function confirmRelease() {
    setSaving(true);
    setError("");
    try {
      const body = validateFeedbackDraft(draftText);
      const saved = await saveFeedbackDraft(supabase, evaluationId, body);
      const released = await releaseFeedback(supabase, saved.id);
      const current = await getFeedback(supabase, evaluationId);
      setFeedback(current ?? released);
      setDraftText(body);
      setReleaseOpen(false);
      setPreviewOpen(false);
    } catch (reason) {
      setError(reason.message || "Could not release candidate feedback.");
    } finally {
      setSaving(false);
    }
  }

  async function unrelease() {
    if (!feedback?.id || !window.confirm("Unrelease this feedback? The candidate will no longer be able to see it.")) return;
    setSaving(true);
    setError("");
    try {
      const draft = await unreleaseFeedback(supabase, feedback.id);
      setFeedback(draft);
      setDraftText(draft.body);
    } catch (reason) {
      setError(reason.message || "Could not unrelease this feedback.");
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <article className="d-card feedback-panel is-loading" role="status">Loading candidate feedback…</article>;

  return <article className="d-card feedback-panel">
    <div className="eval-section-heading">
      <div><h2>Candidate feedback</h2><p>Constructive feedback the candidate may see</p></div>
      {feedback && <span className={`status status-${feedback.status === "released" ? "completed" : "pending"}`}>
        {feedback.status === "released" ? "Released" : "Draft"}
      </span>}
    </div>
    {error && <div className="d-banner error" role="alert">{error}</div>}
    {!feedback ? error ? <div className="feedback-empty">
      <p className="eval-muted">Candidate feedback could not be loaded.</p>
    </div> : <div className="feedback-empty">
      <p className="eval-muted">No feedback yet.</p>
      {canEdit
        ? <button className="primary-button" type="button" onClick={createDraft} disabled={saving}>
          {saving ? "Creating…" : "Create draft"}
        </button>
        : <small>Feedback has not been drafted for this evaluation.</small>}
    </div> : feedback.status === "released" ? <>
      <div className="feedback-release-meta">
        <span>Released {formatDate(feedback.released_at)}</span>
        <span>By {feedback.released_by_name || "Reviewer"}</span>
      </div>
      <div className="feedback-candidate-preview">
        <SafeMarkdown>{feedback.body}</SafeMarkdown>
      </div>
      {canEdit && <button className="secondary-button" type="button" onClick={unrelease} disabled={saving}>
        {saving ? "Updating…" : "Unrelease"}
      </button>}
    </> : canEdit ? <form className="feedback-editor" onSubmit={saveDraft}>
      <label className="eval-sr-label" htmlFor={`feedback-body-${evaluationId}`}>Candidate feedback draft</label>
      <textarea
        id={`feedback-body-${evaluationId}`}
        value={draftText}
        onChange={event => setDraftText(event.target.value)}
        rows={7}
        maxLength={5000}
      />
      <div className="feedback-counter" aria-live="polite">
        <span>{draftText.length} characters</span>
        <strong className={feedbackWordCount(draftText) < 80 || feedbackWordCount(draftText) > 180 ? "is-outside-target" : ""}>
          {feedbackWordCount(draftText)} words · target 80–180
        </strong>
      </div>
      <Notice>AI-generated drafts are suggestions. Review for accuracy before sharing; do not include scores or hiring decisions.</Notice>
      <div className="feedback-actions">
        <button className="secondary-button" type="button" onClick={regenerate} disabled={generating || saving}>
          <WandSparkles size={16}/>{generating ? "Generating…" : "Regenerate with AI"}
        </button>
        <button className="secondary-button" type="button" onClick={() => setPreviewOpen(value => !value)} aria-expanded={previewOpen}>
          {previewOpen ? <EyeOff size={16}/> : <Eye size={16}/>}
          {previewOpen ? "Hide preview" : "Preview as candidate"}
        </button>
        <button className="secondary-button" type="submit" disabled={saving || generating || draftText === feedback.body}>
          {saving ? "Saving…" : "Save draft"}
        </button>
        <button className="primary-button" type="button" onClick={() => {
          setError("");
          try {
            validateFeedbackDraft(draftText);
            setReleaseOpen(true);
          } catch (reason) {
            setError(reason.message);
          }
        }} disabled={saving || generating}>
          Release to candidate
        </button>
      </div>
      {previewOpen && <section className="feedback-preview" aria-label="Candidate preview">
        <CandidateFeedbackCard item={{
          job_title: jobTitle,
          assessment_title: assessmentTitle,
          submitted_at: submittedAt,
          released_at: new Date().toISOString(),
          body: draftText,
        }}/>
        <small className="feedback-preview-footer">This feedback reflects the assessment only. The company makes its own hiring decisions.</small>
      </section>}
    </form> : <div className="feedback-candidate-preview">
      <SafeMarkdown>{feedback.body}</SafeMarkdown>
      <small>This draft is not yet visible to the candidate.</small>
    </div>}
    {feedback?.status === "released" && submittedAt && <p className="feedback-submitted-date">Assessment submitted {formatDate(submittedAt)}</p>}
    {releaseOpen && <Dialog
      warnings={checkFeedback(draftText)}
      onClose={() => setReleaseOpen(false)}
    >
      <div className="feedback-dialog-actions">
        <button type="button" className="secondary-button" onClick={() => setReleaseOpen(false)}>Cancel</button>
        <button type="button" className="primary-button" onClick={confirmRelease} disabled={saving}>
          {saving ? "Releasing…" : "Confirm release"}
        </button>
      </div>
    </Dialog>}
  </article>;
}
