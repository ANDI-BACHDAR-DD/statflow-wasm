"use client";

import { Tabs as Radix } from "radix-ui";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export const Tabs = Radix.Root;
export const TabsContent = Radix.Content;
export const TabsList = ({ className, ...props }: ComponentProps<typeof Radix.List>) => <Radix.List className={cn("flex flex-wrap gap-x-5 border-b", className)} {...props} />;
export const TabsTrigger = ({ className, ...props }: ComponentProps<typeof Radix.Trigger>) => (
  <Radix.Trigger className={cn("-mb-px border-b-2 border-transparent py-2 font-medium text-muted hover:text-ink data-[state=active]:border-brand data-[state=active]:text-ink", className)} {...props} />
);
