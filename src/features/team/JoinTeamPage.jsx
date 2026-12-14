import { useEffect, useState } from "react";
import { Navigate, useNavigate, useParams } from "react-router-dom";
import { useAuth } from "../auth/authContext";
import { supabase } from "../../lib/supabase";
import { acceptTeamInvitation } from "./teamApi";

export default function JoinTeamPage() {
  const { token } = useParams();
  const navigate = useNavigate();
  const { session, loading, refreshAccount } = useAuth();
  const [state, setState] = useState({ loading: true, error: "" });

  useEffect(() => {
    if (loading || !session) return;
    let active = true;
    (async () => {
      try {
        await acceptTeamInvitation(supabase, token);
        await refreshAccount();
        if (active) {
          setState({ loading: false, error: "" });
          navigate("/", { replace: true });
        }
      } catch (issue) {
        if (active) setState({ loading: false, error: issue.message || "This invitation is invalid or has expired." });
      }
    })();
    return () => { active = false; };
  }, [loading, session, token, refreshAccount, navigate]);

  if (!loading && !session) {
    const next = `/join/${token}`;
    return <Navigate to={`/login?next=${encodeURIComponent(next)}&role=company`} replace />;
  }

  return <div className="auth-wrap"><section className="auth-card">
    <div className="brand-mark auth-mark"/>
    {state.loading ? <><h1>Joining your team…</h1><p>We’re confirming your invitation.</p></> :
      <><h1>Unable to join</h1><p className="auth-note" role="alert">{state.error}</p><button className="primary-button" onClick={() => navigate("/login")}>Sign in to another account</button></>}
  </section></div>;
}
