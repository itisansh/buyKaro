import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export function EmptyState({ icon: Icon, message, action = null, className = "" }) {
  return (
    <Card
      className={cn(
        "flex flex-col items-center justify-center gap-4 border-dashed px-6 py-14 text-center text-muted-foreground",
        className,
      )}
    >
      {Icon && <Icon className="h-9 w-9 shrink-0 opacity-60" strokeWidth={1.5} aria-hidden="true" />}
      <p className="max-w-sm text-sm">{message}</p>
      {action}
    </Card>
  );
}
