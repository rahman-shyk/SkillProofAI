import { useState } from "react";
import { Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "./authContext";

export default function Login() {
  const { configured, session, signIn, signUp } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const next = searchParams.get("next");
  const [mode, setMode] = useState(searchParams.get("mode") === "signup" ? "signup" : "signin");
  const [form, setForm] = useState({ fullName: "", email: "", password: "" });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);
  const set = key => event => setForm({ ...form, [key]: event.target.value });

  const destination = next && next.startsWith("/") && !next.startsWith("//") ? next : "/";
  if (session) return <Navigate to={destination} replace />;

  async function submit(event) {
    event.preventDefault();
    setBusy(true); setMessage(null);
    try {
      if (mode === "signin") {
        await signIn(form.email, form.password);
        navigate(destination, { replace: true });
      } else {
        const needsConfirm = await signUp(form);
        if (needsConfirm) setMessage({ ok: true, text: "Check your inbox to confirm your email, then sign in." });
        else navigate(destination, { replace: true });
      }
    } catch (error) {
      setMessage({ ok: false, text: error.message });
    } finally { setBusy(false); }
  }

  return (
    <div className="auth-wrap">
      <form className="auth-card" onSubmit={submit}>
        <div className="brand-mark auth-mark" />
        <h1>{mode === "signin" ? "Welcome back" : "Create your company account"}</h1>
        <p>{mode === "signin" ? "Sign in to see your live hiring pipeline." : "Start evaluating candidates on real skills."}</p>
        {!configured && <div className="auth-note">Supabase isn’t configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY to .env.local.</div>}
        {mode === "signup" && <label>Your name<input required value={form.fullName} onChange={set("fullName")} autoComplete="name" /></label>}
        <label>Work email<input required type="email" value={form.email} onChange={set("email")} autoComplete="email" /></label>
        <label>Password<input required type="password" minLength={8} value={form.password} onChange={set("password")}
          autoComplete={mode === "signin" ? "current-password" : "new-password"} /></label>
        {message && <div className={`auth-note ${message.ok ? "ok" : ""}`}>{message.text}</div>}
        <button className="primary-button" disabled={busy || !configured}>{busy ? "Please wait…" : mode === "signin" ? "Sign in" : "Create account"}</button>
        <button type="button" className="text-button" onClick={() => { setMode(mode === "signin" ? "signup" : "signin"); setMessage(null); }}>
          {mode === "signin" ? "New company? Create an account" : "Already have an account? Sign in"}
        </button>
        <button type="button" className="text-button" onClick={() => navigate("/")}>Continue with demo data</button>
      </form>
    </div>
  );
}