import { cn } from "@/lib/utils";

/** Text with *stars* around statistical symbols, which become italics. A symbol, its sign and its value stay on one line. */
export const Markup = ({ children }: { children: string }) => <>{children.replace(/ ([=<>]) /g, "\u00a0$1\u00a0").replaceAll("95% CI ", "95%\u00a0CI\u00a0").split("*").map((part, i) => (i % 2 === 1 ? <i key={i} className="font-stat">{part}</i> : part))}</>;

/** A statistic or a paragraph of results, in the typeface of a journal. */
export const Stat = ({ children, className }: { children: string; className?: string }) => <span className={cn("stat", className)}><Markup>{children}</Markup></span>;
