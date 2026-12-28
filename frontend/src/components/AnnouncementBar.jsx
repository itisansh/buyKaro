import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { X } from "lucide-react";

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
    <div className="relative flex items-center justify-center gap-4 bg-[#292923] px-10 py-2 text-center text-[11px] tracking-wide text-[#ffffef] dark:border-b dark:border-[var(--border)]">
      <span>
        Everyday essentials, extraordinary little finds.{" "}
        <Link to="/shop" className="ml-4 hidden underline underline-offset-4 text-[#ecd0fc] sm:inline">
          Explore the collection ↗
        </Link>
      </span>
      <button
        type="button"
        onClick={dismiss}
        aria-label="Dismiss announcement"
        className="absolute right-3 top-1/2 -translate-y-1/2 rounded p-1 text-[#ffffef]/80 hover:text-[#ffffef]"
      >
        <X className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </div>
  );
}
