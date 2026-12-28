import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { LogIn, AlertTriangle } from "lucide-react";
import { useAuth } from "../context/AuthContext.jsx";
import { getSafeNextPath } from "../lib/utils.js";

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const nextPath = getSafeNextPath(location.search, "/home");

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    document.title = "Login — buyKaro.";
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (busy) return;
    setError("");
    setBusy(true);
    const res = await login(email.trim(), password);
    if (res.ok) {
      navigate(nextPath, { replace: true });
      return;
    }
    setBusy(false);
    setError(res.message || "Login failed.");
  };

  const signupHref = nextPath !== "/home" ? `/signup?next=${encodeURIComponent(nextPath)}` : "/signup";

  return (
    <div className="mx-auto max-w-[460px] py-6">
      <form
        onSubmit={handleSubmit}
        className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-8 md:p-10"
      >
        <div className="mb-5 inline-flex h-12 w-12 items-center justify-center rounded-xl bg-[#eacbf9] text-[#292923]">
          <LogIn className="h-5 w-5" aria-hidden="true" />
        </div>
        <h1 className="text-4xl text-[var(--text)]">Welcome back</h1>
        <p className="mt-2 text-sm text-[var(--text-muted)]">
          Log in to continue shopping on buyKaro.
        </p>

        {error && (
          <div className="mt-5 flex items-center gap-2 rounded-lg border border-[var(--danger-border)] bg-[var(--danger-bg)] px-3.5 py-2.5 text-xs text-[var(--danger-text)]">
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        <div className="mt-6 space-y-4">
          <div>
            <label htmlFor="login-email" className="mb-1.5 block text-xs font-medium text-[var(--text-muted)]">
              Username or Email
            </label>
            <input
              id="login-email"
              type="text"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="username"
              required
              className="h-12 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3.5 text-sm text-[var(--text)]"
            />
          </div>
          <div>
            <label htmlFor="login-password" className="mb-1.5 block text-xs font-medium text-[var(--text-muted)]">
              Password
            </label>
            <input
              id="login-password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              required
              className="h-12 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3.5 text-sm text-[var(--text)]"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={busy}
          className="mt-6 h-12 w-full rounded-md border border-[#292923] bg-[#eacbf9] text-sm font-semibold text-[#292923] transition-colors hover:bg-[#dfb4f3] disabled:opacity-55"
        >
          {busy ? "Logging in..." : "Login"}
        </button>

        <p className="mt-5 text-center text-xs text-[var(--text-muted)]">
          New to buyKaro?{" "}
          <Link to={signupHref} className="font-medium text-[var(--text)] underline underline-offset-4">
            Create an account
          </Link>
        </p>
      </form>
    </div>
  );
}
