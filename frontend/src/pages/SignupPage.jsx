import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "motion/react";
import { UserPlus, AlertTriangle, Loader2 } from "lucide-react";
import { useAuth } from "../context/AuthContext.jsx";
import { useToast } from "../context/ToastContext.jsx";
import { getSafeNextPath } from "../lib/utils.js";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { SplitHeadline } from "@/components/motion/SplitHeadline.jsx";
import { SPRING_POP } from "@/animations/motionTokens.js";
import { useDeviceCapabilities } from "@/animations/useDeviceCapabilities.js";

export function SignupPage() {
  const { signup } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const { prefersReducedMotion } = useDeviceCapabilities();
  const nextPath = getSafeNextPath(location.search, "");

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [errorKey, setErrorKey] = useState(0);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    document.title = "Signup — buyKaro.";
  }, []);

  const showError = (msg) => {
    setError(msg);
    setErrorKey((k) => k + 1);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (busy) return;
    setError("");
    if (password.length < 8) {
      showError("Password must be at least 8 characters.");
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
    showError(res.message || "Signup failed.");
  };

  const loginHref = nextPath ? `/login?next=${encodeURIComponent(nextPath)}` : "/login";

  return (
    <div className="mx-auto max-w-[460px] py-6">
      <motion.div
        initial={prefersReducedMotion ? false : { opacity: 1, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={
          prefersReducedMotion
            ? { duration: 0.14 }
            : { duration: 0.28, ease: [0.22, 1, 0.36, 1] }
        }
      >
        <Card className="p-8 md:p-10">
          <form onSubmit={handleSubmit}>
            <motion.div
              initial={prefersReducedMotion ? { opacity: 1 } : { scale: 0.72, rotate: -8, opacity: 0 }}
              animate={{ scale: 1, rotate: 0, opacity: 1 }}
              transition={
                prefersReducedMotion
                  ? { duration: 0.14 }
                  : { duration: 0.28, delay: 0.04, ease: [0.22, 1, 0.36, 1] }
              }
              className="mb-5 inline-flex h-12 w-12 items-center justify-center rounded-xl bg-primary text-[#292923]"
            >
              <UserPlus className="h-5 w-5" aria-hidden="true" />
            </motion.div>

            <SplitHeadline
              as="h1"
              className="text-4xl text-foreground"
              triggerOnScroll={false}
              delay={0.03}
              duration={0.32}
              stagger={0.04}
            >
              Create your account
            </SplitHeadline>

            <motion.p
              initial={{ opacity: 0, y: prefersReducedMotion ? 0 : 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.26, delay: prefersReducedMotion ? 0 : 0.08, ease: [0.22, 1, 0.36, 1] }}
              className="mt-2 text-sm text-muted-foreground"
            >
              Start shopping in a few clicks.
            </motion.p>

            <AnimatePresence mode="wait" initial={false}>
              {error && (
                <motion.div
                  key={errorKey}
                  role="alert"
                  initial={
                    prefersReducedMotion
                      ? { opacity: 0 }
                      : { opacity: 0, y: -6, x: 0 }
                  }
                  animate={
                    prefersReducedMotion
                      ? { opacity: 1 }
                      : { opacity: 1, y: 0, x: [0, -7, 7, -4, 4, 0] }
                  }
                  exit={{ opacity: 0, y: prefersReducedMotion ? 0 : -4, transition: { duration: 0.16 } }}
                  transition={
                    prefersReducedMotion
                      ? { duration: 0.16 }
                      : {
                          opacity: { duration: 0.2 },
                          y: { duration: 0.22, ease: [0.22, 1, 0.36, 1] },
                          x: { duration: 0.35, ease: "easeInOut" },
                        }
                  }
                  className="mt-5 flex items-center gap-2 rounded-lg border border-[var(--danger-border)] bg-[var(--danger-bg)] px-3.5 py-2.5 text-xs leading-snug text-[var(--danger-text)]"
                >
                  <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{error}</span>
                </motion.div>
              )}
            </AnimatePresence>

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
                  className="h-12 transition-[border-color,box-shadow,background-color] duration-200 focus-visible:border-[#ac6bd1] focus-visible:ring-[#ac6bd1]/30"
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
                  className="h-12 transition-[border-color,box-shadow,background-color] duration-200 focus-visible:border-[#ac6bd1] focus-visible:ring-[#ac6bd1]/30"
                />
              </div>
            </div>

            <motion.div
              whileTap={prefersReducedMotion || busy ? undefined : { scale: 0.97 }}
              transition={SPRING_POP}
              className="mt-6"
            >
              <Button type="submit" size="lg" disabled={busy} className="w-full">
                <AnimatePresence mode="wait" initial={false}>
                  {busy ? (
                    <motion.span
                      key="busy"
                      initial={{ opacity: 0, y: prefersReducedMotion ? 0 : 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: prefersReducedMotion ? 0 : -4 }}
                      transition={{ duration: 0.16 }}
                      className="inline-flex items-center gap-2"
                    >
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      <span>Creating account...</span>
                    </motion.span>
                  ) : (
                    <motion.span
                      key="idle"
                      initial={{ opacity: 0, y: prefersReducedMotion ? 0 : 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: prefersReducedMotion ? 0 : -4 }}
                      transition={{ duration: 0.16 }}
                    >
                      Create Account
                    </motion.span>
                  )}
                </AnimatePresence>
              </Button>
            </motion.div>

            <p className="mt-5 text-center text-xs text-muted-foreground">
              Already have an account?{" "}
              <Link to={loginHref} className="font-medium text-foreground underline underline-offset-4">
                Log in
              </Link>
            </p>
          </form>
        </Card>
      </motion.div>
    </div>
  );
}
