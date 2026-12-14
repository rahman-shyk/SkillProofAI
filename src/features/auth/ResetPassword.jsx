import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "./authContext";

export default function ResetPassword() {
  const { authEvent, configured, signOut, updatePassword } = useAuth();
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);
  const [updated, setUpdated] = useState(false);
  const [error, setError] = useState("");
  const location = useLocation();
  const navigate = useNavigate();
  const invalidLink = new URLSearchParams(location.search).has("error")
    || new URLSearchParams(location.search).has("error_code");

  const ready = authEvent === "PASSWORD_RECOVERY";

  async function submit(event) {
    event.preventDefault();
    setError("");
    if (password.length < 8) { setError("Password must be at least 8 characters."); return; }
    if (password !== confirmation) { setError("Passwords do not match."); return; }
    setBusy(true);
    try {
      await updatePassword(password);
      await signOut();
      setUpdated(true);
      window.setTimeout(() => navigate("/login?passwordUpdated=1", { replace: true }), 1200);
    } catch (reason) {
      setError(reason.message || "The reset link may have expired. Request a new one to continue.");
    } finally {
      setBusy(false);
    }
  }

  return <div className="auth-wrap"><form className="auth-card" onSubmit={submit}>
    <div className="brand-mark auth-mark" />
    <h1>Choose a new password</h1>
    <p>Use at least 8 characters for your new password.</p>
    {!configured && <div className="auth-note">Supabase isn’t configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY to .env.local.</div>}
    {(invalidLink || (!ready && configured)) && <div className="auth-note" role="alert">
      This password reset link is invalid or has expired. <Link to="/forgot-password">Request a new link</Link>.
    </div>}
    {ready && !updated && <>
      <label>New password<input required type="password" minLength={8} autoComplete="new-password" value={password} onChange={event => setPassword(event.target.value)} /></label>
      <label>Confirm new password<input required type="password" minLength={8} autoComplete="new-password" value={confirmation} onChange={event => setConfirmation(event.target.value)} /></label>
      {error && <div className="auth-note" role="alert">{error}</div>}
      <button className="primary-button" disabled={busy || !configured}>{busy ? "Updating…" : "Update password"}</button>
    </>}
    {updated && <div className="auth-note ok" role="status">Password updated. Redirecting you to sign in…</div>}
    <Link className="text-button" to="/forgot-password">Request a new link</Link>
  </form></div>;
}
