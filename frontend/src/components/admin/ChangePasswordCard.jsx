import { useState } from "react";
import { AlertTriangle } from "lucide-react";
import { useAuth } from "../../context/AuthContext.jsx";
import { useToast } from "../../context/ToastContext.jsx";

export function ChangePasswordCard() {
  const { changePassword } = useAuth();
  const { showToast } = useToast();

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (busy) return;
    setError("");

    if (!currentPassword) return setError("Enter your current password.");
    if (newPassword.length < 8) return setError("New password must be at least 8 characters.");
    if (currentPassword === newPassword) {
      return setError("New password must be different from your current password.");
    }

    setBusy(true);
    const res = await changePassword(currentPassword, newPassword);
    setBusy(false);

    if (!res.ok) {
      setError(res.message || "Could not update password.");
      return;
    }

    setCurrentPassword("");
    setNewPassword("");
    showToast("Admin password updated.", "success");
  };

  const inputClass =
    "h-11 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3.5 text-sm text-[var(--text)]";

  return (
    <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6">
      <h2 className="mb-5 text-2xl text-[var(--text)]">Change Admin Password</h2>

      {error && (
        <div className="mb-4 flex items-center gap-2 rounded-lg border border-[var(--danger-border)] bg-[var(--danger-bg)] px-3.5 py-2.5 text-xs text-[var(--danger-text)]">
          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate className="grid gap-4 md:grid-cols-2">
        <div>
          <label htmlFor="current-password" className="mb-1.5 block text-xs font-medium text-[var(--text-muted)]">
            Current password
          </label>
          <input
            id="current-password"
            type="password"
            autoComplete="current-password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            className={inputClass}
          />
        </div>

        <div>
          <label htmlFor="new-password" className="mb-1.5 block text-xs font-medium text-[var(--text-muted)]">
            New password (min 8 characters)
          </label>
          <input
            id="new-password"
            type="password"
            autoComplete="new-password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            className={inputClass}
          />
        </div>

        <div className="md:col-span-2">
          <button
            type="submit"
            disabled={busy}
            className="rounded-md border border-[#292923] bg-[#eacbf9] px-6 py-2.5 text-sm font-semibold text-[#292923] hover:bg-[#dfb4f3] disabled:opacity-50"
          >
            {busy ? "Updating..." : "Update Password"}
          </button>
        </div>
      </form>
    </section>
  );
}
