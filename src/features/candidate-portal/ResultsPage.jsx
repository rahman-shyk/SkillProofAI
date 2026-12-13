import { useEffect, useState } from "react";
import { supabase } from "../../lib/supabase";
import CandidateFeedbackCard from "./CandidateFeedbackCard";
import { listMyFeedback } from "./portalApi";

export default function ResultsPage() {
  const [feedback, setFeedback] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    listMyFeedback(supabase)
      .then(rows => {
        if (active) setFeedback([...rows].sort(
          (left, right) => new Date(right.released_at).getTime() - new Date(left.released_at).getTime(),
        ));
      })
      .catch(reason => {
        if (active) setError(reason.message || "Could not load your feedback.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  return <section className="portal-results">
    <header className="portal-page-heading">
      <div><small>RESULTS</small><h1>Your feedback</h1>
        <p>Constructive feedback shared with you after an assessment review.</p></div>
    </header>
    {error && <div className="d-banner error" role="alert">{error}</div>}
    {loading ? <div className="portal-loading is-loading" role="status">Loading your feedback…</div>
      : feedback.length ? <div className="portal-feedback-list">
        {feedback.map(item => <CandidateFeedbackCard key={item.feedback_id} item={item}/>)}
      </div> : !error && <div className="portal-card portal-results-empty">
        <h2>Feedback appears here after a company reviews your work.</h2>
        <p>When a company shares feedback, it will be available on this page.</p>
      </div>}
    <p className="portal-results-note">This feedback reflects the assessment only. The company makes its own hiring decisions.</p>
  </section>;
}
