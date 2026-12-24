import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";
import { controlStyles } from "./field";

/** The browser's own select: it works with every keyboard and on every phone. */
export const Select = ({ className, ...props }: ComponentProps<"select">) => <select className={cn(controlStyles, "h-11 pr-8", className)} {...props} />;
