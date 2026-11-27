import { useAuthActions } from "@convex-dev/auth/react";
import { useConvexAuth } from "convex/react";
import { useState, type FormEvent } from "react";
import { Link, Navigate, useSearchParams } from "react-router-dom";
import { message } from "../lib/errors";
import { Envelope } from "../ui/Envelope";
import { Logo } from "../ui/icons";
import { Pet } from "../ui/Pet";
import { ThemeToggle } from "../ui/ThemeToggle";

export function SignIn() {
  const { isLoading, isAuthenticated } = useConvexAuth();
  const { signIn } = useAuthActions();
  const [params] = useSearchParams();
  const [creating, setCreating] = useState(params.has("new"));
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!isLoading && isAuthenticated) return <Navigate to="/app" replace />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (creating && password.length < 8) { setError("Use a password of at least 8 characters."); return; }
    setBusy(true);
    try {
      await signIn("password", { email: email.trim(), password, flow: creating ? "signUp" : "signIn" });
    } catch (err) {
      setError(creating ? message(err) : "That email and password don't match.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth">
      <div className="auth-side" aria-hidden>
        <div className="envelopes">
          <Envelope kind="bills" cents={51300} />
          <Envelope kind="essentials" cents={42000} />
          <Envelope kind="owed" cents={25000} />
          <Envelope kind="emergency" cents={15000} />
        </div>
        <Pet mood="happy" size={96} />
        <p>Every paycheque gets a plan before it's spent.</p>
      </div>
      <main className="auth-main">
        <div className="auth-box">
          <div className="auth-top"><Link to="/" className="brand" style={{ padding: 0 }}><Logo />Loonie</Link><ThemeToggle /></div>
          <h1>{creating ? "Create your account" : "Sign in"}</h1>
          <div className="switch" role="group" aria-label="Sign in or create an account">
            <button type="button" aria-pressed={!creating} onClick={() => { setCreating(false); setError(null); }}>Sign in</button>
            <button type="button" aria-pressed={creating} onClick={() => { setCreating(true); setError(null); }}>Create account</button>
          </div>
          <form className="form" onSubmit={submit}>
            <label className="field"><span>Email</span>
              <input className="input" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
            </label>
            <label className="field"><span>Password</span>
              <input className="input" type="password" autoComplete={creating ? "new-password" : "current-password"} required minLength={creating ? 8 : undefined} value={password} onChange={(e) => setPassword(e.target.value)} />
              {creating && <small>At least 8 characters.</small>}
            </label>
            {error && <p className="form-error" role="alert">{error}</p>}
            <button className="btn wide" disabled={busy}>{busy ? "One moment" : creating ? "Create account" : "Sign in"}</button>
          </form>
          <p className="muted small">Just looking? <Link to="/demo">Open the demo</Link> with sample data, no account needed.</p>
        </div>
      </main>
    </div>
  );
}
