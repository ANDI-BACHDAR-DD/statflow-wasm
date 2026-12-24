import type { Summary } from "@/lib/datasets/types";
import { cn } from "@/lib/utils";

/** The shape of a variable at a glance. The numbers beside it say the same in words. */
export function Spark({ summary: s, className }: { summary: Summary; className?: string }) {
  const values = s.histogram?.counts ?? s.counts?.map(([, n]) => n) ?? [];
  if (values.length < 2) return null;
  const top = Math.max(...values, 1);
  const width = 120 / values.length;
  return (
    <svg viewBox="0 0 120 30" preserveAspectRatio="none" className={cn("h-7.5 w-30", className)} aria-hidden>
      {values.map((v, i) => <rect key={i} x={i * width + (s.histogram ? 0 : 1)} width={Math.max(width - (s.histogram ? 0.5 : 2), 1)} y={30 - (v / top) * 29} height={(v / top) * 29} fill="var(--color-group-b)" />)}
    </svg>
  );
}
