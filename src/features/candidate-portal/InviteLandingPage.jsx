import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useAuth } from "../auth/authContext";
import { FullPageSpinner } from "../auth/RequireAuth";
import { claimInvitation } from "./portalApi";
import { supabase } from "../../lib/supabase";

export default function InviteLandingPage() {
  const { token } = useParams();
  const navigate = useNavigate();
  const { loading, session, profile, signOut } = useAuth();
  const [claimState, setClaimState] = useState({ loading: false, error: "" });
  const [signOutError, setSignOutError] = useState("");
  const claimed = useRef("");
  const encodedNext = encodeURIComponent(`/invite/${token}`);
  const loginUrl = `/login?next=${encodedNext}&role=candidate`;
  const signupUrl = `${loginUrl}&mode=signup`;

  useEffect(() => {
    if (loading || !session || profile?.account_type !== "candidate" || claimed.current === token) return;
    claimed.current = token;
    let active = true;
    setClaimState({ loading: true, error: "" });
    claimInvitation(supabase, token)
      .then(invitationId => {
        if (active) navigate(`/candidate/assessments/${invitationId}`, { replace: true });
      })
      .catch(() => {
        if (active) setClaimState({
          loading: false,
          error: "This link is invalid, expired, or belongs to another email address.",
        });
      });
    return () => { active = false; };
  }, [loading, session, profile?.account_type, token, navigate]);

  async function handleSignOut() {
    setSignOutError("");
    try {
      await signOut();
      claimed.current = "";
    } catch (error) {
      setSignOutError(error.message || "Could not sign out. Please try again.");
    }
  }

  if (loading) return <FullPageSpinner />;

  return <main className="portal-public-page">
    <section className="portal-card portal-invite-landing">
      <div className="portal-brand"><span className="portal-brand-mark">S</span><strong>SkillProof AI</strong></div>
      <h1>You've been invited to complete a skills assessment</h1>
      {!session && <>
        <p>Sign in or create a candidate account using the same email address the invitation was sent to. Confirm your email before opening the invitation.</p>
        <div className="portal-landing-actions">
          <Link className="primary-button" to={loginUrl}>Sign in</Link>
          <Link className="secondary-button" to={signupUrl}>Create account</Link>
        </div>
      </>}
      {session && profile?.account_type === "company_user" && <>
        <p>This invitation link is for a candidate account. Sign out, then open it with the email address the invitation was sent to.</p>
        {signOutError && <div className="d-banner error" role="alert">{signOutError}</div>}
        <button className="primary-button" onClick={handleSignOut}>Sign out</button>
      </>}
      {session && profile?.account_type === "candidate" && <>
        {claimState.loading && <div className="portal-loading" role="status">Verifying invitation…</div>}
        {claimState.error && <>
          <div className="d-banner error" role="alert">{claimState.error}</div>
          {signOutError && <div className="d-banner error" role="alert">{signOutError}</div>}
          <button className="secondary-button" onClick={handleSignOut}>Sign out</button>
        </>}
      </>}
    </section>
  </main>;
}
