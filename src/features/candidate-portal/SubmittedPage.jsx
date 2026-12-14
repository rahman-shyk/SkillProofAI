import { CheckCircle2 } from "lucide-react";
import { Link, useParams } from "react-router-dom";

export default function SubmittedPage() {
  const { submissionId } = useParams();
  return <section className="portal-card portal-submitted">
    <div className="portal-submitted-icon"><CheckCircle2 size={30}/></div>
    <small>SUBMISSION RECEIVED</small>
    <h1>Thank you for completing your assessment</h1>
    <p>The company will review your work. You may receive feedback here when it is available.</p>
    <Link className="secondary-button" to="/candidate/results">Go to results</Link>
    <span className="portal-submission-reference">Submission {submissionId}</span>
  </section>;
}
