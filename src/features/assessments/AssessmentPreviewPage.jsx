import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { supabase } from "../../lib/supabase";
import { useAuth } from "../auth/authContext";
import { getAssessmentPreview, isAssessmentId } from "./assessmentsApi";
import AssessmentRunner from "../candidate-portal/AssessmentRunner";
import SafeMarkdown from "../candidate-portal/SafeMarkdown";

export default function AssessmentPreviewPage() {
  const { assessmentId } = useParams();
  const { org } = useAuth();
  const navigate = useNavigate();
  const [result, setResult] = useState(null);
  const validAssessmentId = isAssessmentId(assessmentId);

  useEffect(() => {
    if (!assessmentId || !org?.id || !validAssessmentId) return undefined;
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
    {assessment.instructions && <section className="d-card assessment-preview-instructions">
      <h2>Instructions</h2><SafeMarkdown>{assessment.instructions}</SafeMarkdown>
    </section>}
    <AssessmentRunner mode="preview" assessment={assessment} tasks={assessment.assessment_tasks}
      onExitPreview={() => navigate(`/assessments/${assessmentId}`)}/>
  </div>;
}
