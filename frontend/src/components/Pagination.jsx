import { ArrowLeft, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";

export function Pagination({ page, totalPages, onPageChange }) {
  if (!totalPages || totalPages <= 1) return null;

  return (
    <nav
      aria-label="Pagination"
      className="mt-10 flex items-center justify-center gap-2 sm:gap-4"
    >
      <Button
        type="button"
        variant="secondary"
        size="pill"
        disabled={page <= 1}
        data-cursor="button"
        onClick={() => onPageChange(page - 1)}
        className="h-9 whitespace-nowrap bg-card px-3 transition-transform duration-150 active:scale-[0.96] sm:px-4 [&_svg]:size-3.5"
      >
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Previous</span>
      </Button>
      <span className="whitespace-nowrap text-xs font-medium leading-none tabular-nums text-muted-foreground">
        Page {page} of {totalPages}
      </span>
      <Button
        type="button"
        variant="secondary"
        size="pill"
        disabled={page >= totalPages}
        data-cursor="button"
        onClick={() => onPageChange(page + 1)}
        className="h-9 whitespace-nowrap bg-card px-3 transition-transform duration-150 active:scale-[0.96] sm:px-4 [&_svg]:size-3.5"
      >
        <span>Next</span>
        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
      </Button>
    </nav>
  );
}
