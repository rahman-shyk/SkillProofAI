import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, Clock3 } from "lucide-react";
import { supabase } from "../../lib/supabase";
import { useAuth } from "../auth/authContext";
import { getAssessmentPreview, isAssessmentId } from "./assessmentsApi";

export default function AssessmentPreviewPage() {
  const { assessmentId } = useParams();
  const { org } = useAuth();
  const [result, setResult] = useState(null);
  const validAssessmentId = isAssessmentId(assessmentId);

  useEffect(() => {
    if (!org?.id || !validAssessmentId) return;
    let active = true;
    getAssessmentPreview(supabase, org.id, assessmentId)
      .then(data => { if (active) setResult(data ? { data } : { error: "This assessment could not be found." }); })
      .catch(error => { if (active) setResult({ error: error.message || "Could not load the candidate preview." }); });
    return () => { active = false; };
  }, [org?.id, assessmentId, validAssessmentId]);

  if (!validAssessmentId) return <div className="d-banner error" role="alert">
    Assessment ID is missing or invalid. <Link to="/assessments">Back to assessments</Link>
  </div>;
  if (!result) return <div className="d-card is-loading jobs-form-loading" role="status">Loading preview…</div>;
  if (result.error) return <div className="d-banner error" role="alert">{result.error} <Link to={`/assessments/${assessmentId}`}>Back to editor</Link></div>;
  const assessment = result.data;
  return <div className="assessment-candidate-preview">
    <header className="d-head"><div><small>CANDIDATE PREVIEW · {assessment.job?.title ?? "ASSESSMENT"}</small>
      <h1>{assessment.title}</h1><p>{assessment.description}</p></div>
      <Link className="secondary-button" to={`/assessments/${assessmentId}`}><ArrowLeft size={16}/>Back to editor</Link>
    </header>
    <div className="assessment-preview-meta"><span><Clock3 size={17}/>{assessment.duration_minutes} minutes</span><strong>Preview mode · answers are not saved</strong></div>
    {assessment.instructions && <section className="d-card assessment-preview-instructions"><h2>Instructions</h2><p>{assessment.instructions}</p></section>}
    {assessment.assessment_tasks.length ? assessment.assessment_tasks.map((task, index) => <article className="d-card assessment-preview-question" key={task.id}>
      <div className="assessment-preview-question-heading"><div><small>QUESTION {index + 1} · {task.task_type.replaceAll("_", " ")}</small><h2>{task.title}</h2></div><b>{task.max_points} pts</b></div>
      <p className="assessment-preview-prompt">{task.prompt}</p>
      {task.starter_code && <pre className="assessment-code">{task.starter_code}</pre>}
      {task.task_type === "multiple_choice" && <div className="assessment-preview-options">
        {(task.options ?? []).map(option => <label key={option.id}><input type="radio" name={`preview-${task.id}`}/>{option.text}</label>)}
      </div>}
      {task.task_type !== "multiple_choice" && <label className="assessment-preview-answer">Your response
        <textarea rows={task.task_type === "coding" || task.task_type === "frontend_build" ? 9 : 5} placeholder="Candidate answer field (preview only)" readOnly/>
      </label>}
    </article>) : <div className="d-card d-empty">This assessment has no tasks yet.</div>}
  </div>;
}
