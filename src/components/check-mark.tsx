import { Check, TriangleAlert, X } from "lucide-react";
import type { AssumptionCheck } from "@/lib/stats/types";
import { cn } from "@/lib/utils";

const STYLES = {
  MET: { icon: Check, text: "Met", className: "bg-ok-soft text-ok" },
  WARNING: { icon: TriangleAlert, text: "Take care", className: "bg-warn-soft text-warn" },
  VIOLATED: { icon: X, text: "Violated", className: "bg-danger-soft text-danger" },
} as const;

/** Whether an assumption holds, in an icon and in words, never by colour alone. */
export function CheckMark({ status, className }: { status: AssumptionCheck["status"]; className?: string }) {
  const { icon: Icon, text, className: tone } = STYLES[status];
  return <span className={cn("inline-flex items-center gap-1 rounded-sm px-1.5 py-0.5 text-sm font-semibold whitespace-nowrap", tone, className)}><Icon className="size-3.5" strokeWidth={3} aria-hidden />{text}</span>;
}
