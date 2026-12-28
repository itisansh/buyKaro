export function Pagination({ page, totalPages, onPageChange }) {
  if (!totalPages || totalPages <= 0) return null;

  const btnClass =
    "rounded-full border border-[var(--border)] bg-[var(--surface)] px-4 py-2 text-xs font-medium text-[var(--text)] transition-colors hover:bg-[var(--surface-hover)] disabled:cursor-not-allowed disabled:opacity-45";

  return (
    <div className="mt-10 flex items-center justify-center gap-4">
      <button type="button" disabled={page <= 1} onClick={() => onPageChange(page - 1)} className={btnClass}>
        ← Previous
      </button>
      <span className="text-xs font-medium text-[var(--text-muted)]">
        Page {page} of {totalPages}
      </span>
      <button type="button" disabled={page >= totalPages} onClick={() => onPageChange(page + 1)} className={btnClass}>
        Next →
      </button>
    </div>
  );
}
