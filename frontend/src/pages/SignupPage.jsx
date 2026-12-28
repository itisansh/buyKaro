import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { UserPlus, AlertTriangle } from "lucide-react";
import { useAuth } from "../context/AuthContext.jsx";
import { useToast } from "../context/ToastContext.jsx";
import { getSafeNextPath } from "../lib/utils.js";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

export function SignupPage() {
  const { signup } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const nextPath = getSafeNextPath(location.search, "");

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    document.title = "Signup — buyKaro.";
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (busy) return;
    setError("");
    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }

    setBusy(true);
    const res = await signup(email.trim(), password);
    if (res.ok) {
      showToast("Account created! Please log in.", "success");
      const target = nextPath ? `/login?next=${encodeURIComponent(nextPath)}` : "/login";
      navigate(target, { replace: true });
      return;
    }
    setBusy(false);
    setError(res.message || "Signup failed.");
  };

  const loginHref = nextPath ? `/login?next=${encodeURIComponent(nextPath)}` : "/login";

  return (
    <div className="mx-auto max-w-[460px] py-6">
      <Card className="p-8 md:p-10">
        <form onSubmit={handleSubmit}>
          <div className="mb-5 inline-flex h-12 w-12 items-center justify-center rounded-xl bg-primary text-[#292923]">
            <UserPlus className="h-5 w-5" aria-hidden="true" />
          </div>
          <h1 className="text-4xl text-foreground">Create your account</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Start shopping in a few clicks.
          </p>

          {error && (
            <div className="mt-5 flex items-center gap-2 rounded-lg border border-[var(--danger-border)] bg-[var(--danger-bg)] px-3.5 py-2.5 text-xs leading-snug text-[var(--danger-text)]">
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          <div className="mt-6 space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="signup-email">Email address</Label>
              <Input
                id="signup-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="email"
                required
                className="h-12"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="signup-password">Password (min 8 characters)</Label>
              <Input
                id="signup-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                minLength={8}
                autoComplete="new-password"
                required
                className="h-12"
              />
            </div>
          </div>

          <Button type="submit" size="lg" disabled={busy} className="mt-6 w-full">
            {busy ? "Creating account..." : "Create Account"}
          </Button>

          <p className="mt-5 text-center text-xs text-muted-foreground">
            Already have an account?{" "}
            <Link to={loginHref} className="font-medium text-foreground underline underline-offset-4">
              Log in
            </Link>
          </p>
        </form>
      </Card>
    </div>
  );
}
