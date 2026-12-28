import { ArrowLeft, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";

export function Pagination({ page, totalPages, onPageChange }) {
  if (!totalPages || totalPages <= 0) return null;

  return (
    <div className="mt-10 flex items-center justify-center gap-4">
      <Button
        type="button"
        variant="secondary"
        size="pill"
        disabled={page <= 1}
        onClick={() => onPageChange(page - 1)}
        className="h-9 bg-card px-4 [&_svg]:size-3.5"
      >
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Previous</span>
      </Button>
      <span className="text-xs font-medium leading-none text-muted-foreground">
        Page {page} of {totalPages}
      </span>
      <Button
        type="button"
        variant="secondary"
        size="pill"
        disabled={page >= totalPages}
        onClick={() => onPageChange(page + 1)}
        className="h-9 bg-card px-4 [&_svg]:size-3.5"
      >
        <span>Next</span>
        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
      </Button>
    </div>
  );
}
