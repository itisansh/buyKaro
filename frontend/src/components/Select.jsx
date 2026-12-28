import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";

export function CustomSelect({ value, options, placeholder, ariaLabel, onChange, className = "" }) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);
  const triggerRef = useRef(null);
  const optionRefs = useRef([]);

  const selected = options.find((opt) => opt.value === value) || { value: "", label: placeholder };

  useEffect(() => {
    const onDocClick = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener("click", onDocClick);
    return () => document.removeEventListener("click", onDocClick);
  }, []);

  const focusOption = (index) => {
    const safeIndex = (index + options.length) % options.length;
    optionRefs.current[safeIndex]?.focus();
  };

  const handleKeyDown = (e) => {
    if (e.key === "Escape") {
      setOpen(false);
      triggerRef.current?.focus();
      return;
    }
    if (!open) return;
    if (["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) {
      e.preventDefault();
      const activeIdx = optionRefs.current.indexOf(document.activeElement);
      if (e.key === "Home") focusOption(0);
      else if (e.key === "End") focusOption(options.length - 1);
      else focusOption(activeIdx + (e.key === "ArrowDown" ? 1 : -1));
    }
  };

  return (
    <div ref={wrapRef} onKeyDown={handleKeyDown} className={`relative ${className}`}>
      <button
        ref={triggerRef}
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next) {
            requestAnimationFrame(() => {
              const idx = Math.max(0, options.findIndex((o) => o.value === value));
              optionRefs.current[idx]?.focus();
            });
          }
        }}
        className="flex h-11 w-full items-center justify-between gap-2 rounded-full border border-[var(--border)] bg-[var(--surface-alt)] px-4 text-left text-sm text-[var(--text)] transition-colors hover:bg-[var(--surface-hover)]"
      >
        <span className="truncate">{selected.label}</span>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-[var(--text-muted)] transition-transform ${open ? "rotate-180" : ""}`}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label={ariaLabel}
          className="absolute left-0 top-full z-40 mt-2 max-h-64 w-full min-w-[180px] overflow-y-auto rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1.5 shadow-lg"
        >
          {options.map((opt, idx) => {
            const isSelected = opt.value === value;
            return (
              <button
                key={opt.value || "__all"}
                ref={(el) => {
                  optionRefs.current[idx] = el;
                }}
                type="button"
                role="option"
                aria-selected={isSelected}
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                  triggerRef.current?.focus();
                }}
                className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm transition-colors ${
                  isSelected
                    ? "bg-[#eacbf9] font-medium text-[#292923]"
                    : "text-[var(--text)] hover:bg-[var(--surface-alt)]"
                }`}
              >
                <span className="truncate">{opt.label}</span>
                {isSelected && <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
