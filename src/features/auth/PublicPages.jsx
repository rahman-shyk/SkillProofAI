import { Link, useParams } from "react-router-dom";

function PublicPage({ title, children }) {
  return <main className="auth-wrap"><section className="auth-card">
    <div className="brand-mark auth-mark" />
    <h1>{title}</h1>
    {children}
    <Link className="text-button" to="/login">Sign in</Link>
  </section></main>;
}

export function TermsPage() {
  return <PublicPage title="Terms of Service">
    <p>By using SkillProof AI, you agree to use the service lawfully and provide accurate account information. Keep your credentials secure and use the platform respectfully.</p>
    <p>Organizations are responsible for their hiring decisions and for complying with applicable employment and privacy laws.</p>
  </PublicPage>;
}

export function PrivacyPage() {
  return <PublicPage title="Privacy Policy">
    <p>SkillProof AI uses account details and assessment activity to provide the hiring and candidate services you request. Access is limited according to account type and organization permissions.</p>
    <p>AI-generated evaluations are decision support only. A human makes every hiring decision.</p>
  </PublicPage>;
}

export function LegalPageNotFound() {
  return <PublicPage title="Legal information">
    <p>This legal document is not available.</p>
  </PublicPage>;
}

export function InvitationPage({ joining = false }) {
  const { token } = useParams();
  const path = `${joining ? "/join" : "/invite"}/${encodeURIComponent(token || "")}`;
  const loginUrl = `/login?role=candidate&next=${encodeURIComponent(path)}`;
  return <PublicPage title={joining ? "Team invitation" : "Assessment invitation"}>
    <p>Sign in or create an account to continue with your invitation.</p>
    <Link className="primary-button" to={loginUrl}>{joining ? "Continue to team invitation" : "Continue to assessment"}</Link>
  </PublicPage>;
}

export function CandidateHome() {
  return <div className="candidate-home">
    <header className="candidate-header"><strong>SkillProof <span>AI</span></strong><Link to="/login">Account</Link></header>
    <main className="candidate-content">
      <section className="d-card"><small>Candidate portal</small><h1>Your assessments</h1>
        <p>Your assessment invitations and released feedback will appear here.</p>
        <p className="d-ai">AI evaluations are decision support only. A human makes every hiring decision.</p>
      </section>
    </main>
  </div>;
}
