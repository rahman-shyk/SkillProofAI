import { useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "./authContext";

export default function ForgotPassword() {
  const { configured, requestPasswordReset } = useAuth();
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await requestPasswordReset(email);
      setMessage("If an account exists for that email, you'll receive a password reset link shortly.");
    } catch (reason) {
      setError(reason.message || "Could not send the reset email. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return <div className="auth-wrap"><form className="auth-card" onSubmit={submit}>
    <div className="brand-mark auth-mark" />
    <h1>Reset your password</h1>
    <p>Enter the email address on your account and we’ll send a reset link.</p>
    {!configured && <div className="auth-note">Supabase isn’t configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY to .env.local.</div>}
    <label>Email address<input required type="email" autoComplete="email" value={email} onChange={event => setEmail(event.target.value)} /></label>
    {message && <div className="auth-note ok" role="status">{message}</div>}
    {error && <div className="auth-note" role="alert">{error}</div>}
    <button className="primary-button" disabled={busy || !configured}>{busy ? "Please wait…" : "Send reset link"}</button>
    <Link className="text-button" to="/login">Back to sign in</Link>
  </form></div>;
}
