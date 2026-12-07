import { AlertTriangle } from "lucide-react";
import { cn } from "@/lib/utils";

type ServiceUnavailableBannerProps = {
  className?: string;
  compact?: boolean;
};

/** Shown when the ITDMS API cannot be reached — does not expose protected data. */
export function ServiceUnavailableBanner({ className, compact }: ServiceUnavailableBannerProps) {
  return (
    <div
      role="alert"
      className={cn(
        "flex items-start gap-3 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive",
        className,
      )}
    >
      <AlertTriangle className={cn("shrink-0", compact ? "h-4 w-4 mt-0.5" : "h-5 w-5 mt-0.5")} />
      <div>
        <p className="font-medium">ITDMS service unavailable</p>
        <p className={cn("mt-0.5 opacity-90", compact ? "text-xs" : "text-sm")}>
          Unable to connect to ITDMS. Check your connection and refresh the page. If the problem continues, contact your administrator.
        </p>
      </div>
    </div>
  );
}
