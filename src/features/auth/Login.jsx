import { useState } from "react";
import { Link, Navigate, useLocation } from "react-router-dom";
import { useAuth } from "./authContext";
import { FullPageSpinner } from "./RequireAuth";

function safeNext(value) {
  return value?.startsWith("/") && !value.startsWith("//") && !value.startsWith("/\\")
    ? value
    : "/";
}

export default function Login() {
  const { configured, session, profile, loading, signIn, signUp } = useAuth();
  const location = useLocation();
  const params = new URLSearchParams(location.search);
  const emailParam = params.get("email") || "";
  const next = safeNext(params.get("next"));
  const [mode, setMode] = useState(params.get("mode") === "signup" ? "signup" : "signin");
  const [accountType, setAccountType] = useState(
    params.get("role") === "candidate" ? "candidate" : "company_user"
  );
  const [form, setForm] = useState({ fullName: "", email: emailParam, password: "" });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(params.has("passwordUpdated")
    ? { ok: true, text: "Your password was updated. Sign in with your new password." }
    : null);
  const set = key => event => setForm(current => ({ ...current, [key]: event.target.value }));

  if (session) {
    if (loading) return <FullPageSpinner />;

    const candidateNext = next === "/candidate" || next.startsWith("/candidate/") || next.startsWith("/invite/")
      ? next
      : "/candidate";
    const destination = profile?.account_type === "candidate" ? candidateNext : next;
    return <Navigate to={destination} replace />;
  }

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      if (mode === "signin") {
        await signIn(form.email, form.password);
      } else {
        const needsConfirm = await signUp({ ...form, accountType });
        if (needsConfirm) {
          setMessage({ ok: true, text: "Check your inbox to confirm your email, then sign in." });
        }
      }
    } catch {
      setMessage({
        ok: false,
        text: mode === "signin"
          ? "Invalid email or password."
          : "Could not create your account. Please check your details and try again.",
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-wrap">
      <form className="auth-card" onSubmit={submit}>
        <div className="brand-mark auth-mark" />
        <h1>
          {mode === "signin"
            ? "Welcome back"
            : accountType === "candidate"
              ? "Create your candidate account"
              : "Create your company account"}
        </h1>
        <p>
          {mode === "signin"
            ? "Sign in to continue to SkillProof AI."
            : "Create an account to get started."}
        </p>
        {!configured && (
          <div className="auth-note">
            Supabase isn’t configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY to .env.local.
          </div>
        )}
        {mode === "signup" && (
          <>
            <div className="account-type-switch" role="group" aria-label="Account type">
              <button
                type="button"
                className={accountType === "company_user" ? "active" : ""}
                aria-pressed={accountType === "company_user"}
                onClick={() => setAccountType("company_user")}
              >
                I’m hiring
              </button>
              <button
                type="button"
                className={accountType === "candidate" ? "active" : ""}
                aria-pressed={accountType === "candidate"}
                onClick={() => setAccountType("candidate")}
              >
                I’m a candidate
              </button>
            </div>
            <label>
              Your name
              <input required value={form.fullName} onChange={set("fullName")} autoComplete="name" />
            </label>
          </>
        )}
        <label>
          Email address
          <input
            required
            type="email"
            value={form.email}
            onChange={set("email")}
            autoComplete="email"
            readOnly={Boolean(emailParam)}
          />
        </label>
        <label>
          Password
          <input
            required
            type="password"
            minLength={8}
            value={form.password}
            onChange={set("password")}
            autoComplete={mode === "signin" ? "current-password" : "new-password"}
          />
        </label>
        {mode === "signin" && (
          <Link className="text-button forgot-link" to="/forgot-password">
            Forgot password?
          </Link>
        )}
        {message && (
          <div
            className={`auth-note ${message.ok ? "ok" : ""}`}
            role={message.ok ? "status" : "alert"}
          >
            {message.text}
          </div>
        )}
        <button className="primary-button" disabled={busy || !configured}>
          {busy ? "Please wait…" : mode === "signin" ? "Sign in" : "Create account"}
        </button>
        <button
          type="button"
          className="text-button"
          onClick={() => {
            setMode(mode === "signin" ? "signup" : "signin");
            setMessage(null);
          }}
        >
          {mode === "signin" ? "New here? Create an account" : "Already have an account? Sign in"}
        </button>
        <button type="button" className="text-button" onClick={() => window.location.assign("/")}>
          Continue with demo data
        </button>
      </form>
    </div>
  );
}
