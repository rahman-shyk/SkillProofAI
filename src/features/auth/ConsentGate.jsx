import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "../../lib/supabase";
import { useAuth } from "./authContext";
import { fetchConsents, saveConsents } from "./authApi";
import { FullPageSpinner } from "./RequireAuth";

export const CONSENT_VERSION = "2026-12";

const CONSENT_COPY = {
  terms: { title: "Terms of Service", text: <>I agree to the <Link to="/legal/terms" target="_blank" rel="noreferrer">Terms of Service</Link>.</> },
  privacy: { title: "Privacy Policy", text: <>I have read the <Link to="/legal/privacy" target="_blank" rel="noreferrer">Privacy Policy</Link>.</> },
  assessment_data_use: { title: "Assessment data use", text: "I understand my assessment responses may be reviewed to help assess my skills." },
  ai_processing: { title: "AI-assisted evaluation", text: "AI helps evaluate your work, but people make the final hiring decision." },
};

export default function ConsentGate({ children }) {
  const { session, profile } = useAuth();
  const [consentResult, setConsentResult] = useState(null);
  const [checked, setChecked] = useState({});
  const [saveError, setSaveError] = useState("");
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(0);
  const requiredKinds = useMemo(() => profile?.account_type === "candidate"
    ? ["terms", "privacy", "assessment_data_use", "ai_processing"] : ["terms", "privacy"], [profile?.account_type]);
  const queryKey = `${session?.user?.id || ""}:${retry}`;
  const currentResult = consentResult?.key === queryKey ? consentResult : null;

  useEffect(() => {
    if (!session?.user?.id || !profile?.account_type) return;
    let active = true;
    fetchConsents(supabase, session.user.id, CONSENT_VERSION)
      .then(kinds => { if (active) setConsentResult({ key: queryKey, kinds, error: "" }); })
      .catch(reason => { if (active) setConsentResult({ key: queryKey, kinds: null, error: reason.message || "Could not load your consent records." }); });
    return () => { active = false; };
  }, [session?.user?.id, profile?.account_type, queryKey]);

  if (!session || !profile) return children;
  if (!currentResult) return <FullPageSpinner />;
  const acceptedKinds = currentResult.kinds;
  const error = currentResult.error || saveError;
  if (acceptedKinds === null && !error) return <FullPageSpinner />;
  const missingKinds = acceptedKinds ? requiredKinds.filter(kind => !acceptedKinds.includes(kind)) : [];
  if (missingKinds.length === 0) return children;

  async function accept() {
    setBusy(true);
    setSaveError("");
    try {
      await saveConsents(supabase, session.user.id, missingKinds, CONSENT_VERSION);
      setConsentResult(current => ({ ...current, kinds: [...(current?.kinds || []), ...missingKinds] }));
    } catch (reason) {
      setSaveError(reason.message || "Could not save your consent. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return <div className="consent-backdrop">
    <section className="consent-dialog" role="dialog" aria-modal="true" aria-labelledby="consent-title">
      <h1 id="consent-title">Review and accept to continue</h1>
      <p>These choices are recorded for your account so you can use SkillProof AI.</p>
      {error && <div className="auth-note" role="alert">{error}{acceptedKinds === null && <button className="text-button" onClick={() => setRetry(value => value + 1)}>Retry</button>}</div>}
      <div className="consent-options">
        {missingKinds.map(kind => <label key={kind}>
          <input type="checkbox" checked={Boolean(checked[kind])}
            onChange={event => setChecked(current => ({ ...current, [kind]: event.target.checked }))} />
          <span><strong>{CONSENT_COPY[kind].title}</strong><span>{CONSENT_COPY[kind].text}</span></span>
        </label>)}
      </div>
      {acceptedKinds !== null && <button className="primary-button" disabled={busy || missingKinds.some(kind => !checked[kind])} onClick={accept}>
        {busy ? "Saving…" : "Accept and continue"}
      </button>}
    </section>
  </div>;
}
