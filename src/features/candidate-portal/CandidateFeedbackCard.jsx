import SafeMarkdown from "./SafeMarkdown";

function formatDate(value) {
  if (!value) return "—";
  return new Date(value).toLocaleDateString(undefined, { dateStyle: "medium" });
}

export default function CandidateFeedbackCard({ item }) {
  return <article className="portal-card portal-feedback-card">
    <div className="portal-feedback-heading">
      <div><h2>{item.job_title || "Deleted role"}</h2><p>{item.assessment_title || "Assessment"}</p></div>
      <span className="portal-feedback-released">Released {formatDate(item.released_at)}</span>
    </div>
    <dl className="portal-feedback-dates">
      <div><dt>Submitted</dt><dd>{formatDate(item.submitted_at)}</dd></div>
    </dl>
    <div className="portal-feedback-body"><SafeMarkdown>{item.body}</SafeMarkdown></div>
  </article>;
}
