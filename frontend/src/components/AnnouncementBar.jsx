import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { X, ArrowUpRight } from "lucide-react";

const STORAGE_KEY = "buykaro-announcement-dismissed";

export function AnnouncementBar() {
  const [visible, setVisible] = useState(() => {
    try {
      return !sessionStorage.getItem(STORAGE_KEY);
    } catch {
      return true;
    }
  });

  const dismiss = () => {
    try {
      sessionStorage.setItem(STORAGE_KEY, "1");
    } catch {}
    setVisible(false);
  };

  useEffect(() => {
    if (!visible) return;
    const timer = setTimeout(dismiss, 4500);
    return () => clearTimeout(timer);
  }, [visible]);

  if (!visible) return null;

  return (
    <div className="relative flex items-center justify-center gap-4 bg-[#292923] px-10 py-2 text-center text-[11px] leading-none tracking-wide text-[#ffffef] dark:border-b dark:border-[var(--border)]">
      <span className="inline-flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
        <span>Everyday essentials, extraordinary little finds.</span>
        <Link
          to="/shop"
          className="hidden items-center gap-1 leading-none text-[#ecd0fc] underline underline-offset-4 sm:inline-flex"
        >
          <span>Explore the collection</span>
          <ArrowUpRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        </Link>
      </span>
      <button
        type="button"
        onClick={dismiss}
        aria-label="Dismiss announcement"
        className="absolute right-3 top-1/2 inline-flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded text-[#ffffef]/80 hover:text-[#ffffef]"
      >
        <X className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </div>
  );
}
