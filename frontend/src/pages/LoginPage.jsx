import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "motion/react";
import { LogIn, AlertTriangle, Loader2 } from "lucide-react";
import { useAuth } from "../context/AuthContext.jsx";
import { getSafeNextPath } from "../lib/utils.js";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { SplitHeadline } from "@/components/motion/SplitHeadline.jsx";
import { SPRING_POP } from "@/animations/motionTokens.js";
import { useDeviceCapabilities } from "@/animations/useDeviceCapabilities.js";

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const { prefersReducedMotion } = useDeviceCapabilities();
  const nextPath = getSafeNextPath(location.search, "/home");

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [errorKey, setErrorKey] = useState(0);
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
    setErrorKey((k) => k + 1);
  };

  const signupHref = nextPath !== "/home" ? `/signup?next=${encodeURIComponent(nextPath)}` : "/signup";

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
              <LogIn className="h-5 w-5" aria-hidden="true" />
            </motion.div>

            <SplitHeadline
              as="h1"
              className="text-4xl text-foreground"
              triggerOnScroll={false}
              delay={0.03}
              duration={0.32}
              stagger={0.04}
            >
              Welcome back
            </SplitHeadline>

            <motion.p
              initial={{ opacity: 0, y: prefersReducedMotion ? 0 : 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.26, delay: prefersReducedMotion ? 0 : 0.08, ease: [0.22, 1, 0.36, 1] }}
              className="mt-2 text-sm text-muted-foreground"
            >
              Log in to continue shopping on buyKaro.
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
                <Label htmlFor="login-email">Username or Email</Label>
                <Input
                  id="login-email"
                  type="text"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete="username"
                  required
                  className="h-12 transition-[border-color,box-shadow,background-color] duration-200 focus-visible:border-[#ac6bd1] focus-visible:ring-[#ac6bd1]/30"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="login-password">Password</Label>
                <Input
                  id="login-password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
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
                      <span>Logging in...</span>
                    </motion.span>
                  ) : (
                    <motion.span
                      key="idle"
                      initial={{ opacity: 0, y: prefersReducedMotion ? 0 : 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: prefersReducedMotion ? 0 : -4 }}
                      transition={{ duration: 0.16 }}
                    >
                      Login
                    </motion.span>
                  )}
                </AnimatePresence>
              </Button>
            </motion.div>

            <p className="mt-5 text-center text-xs text-muted-foreground">
              New to buyKaro?{" "}
              <Link to={signupHref} className="font-medium text-foreground underline underline-offset-4">
                Create an account
              </Link>
            </p>
          </form>
        </Card>
      </motion.div>
    </div>
  );
}
