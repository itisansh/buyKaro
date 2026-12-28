export function EmptyState({ icon: Icon, message, action = null, className = "" }) {
  return (
    <div
      className={`flex flex-col items-center justify-center gap-4 rounded-xl border border-dashed border-[var(--border)] bg-[var(--surface)] px-6 py-14 text-center text-[var(--text-muted)] ${className}`}
    >
      {Icon && <Icon className="h-9 w-9 opacity-60" strokeWidth={1.5} aria-hidden="true" />}
      <p className="max-w-sm text-sm">{message}</p>
      {action}
    </div>
  );
}
