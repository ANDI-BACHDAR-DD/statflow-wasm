"use client";

import { useActionState } from "react";
import { openDataset } from "@/app/dashboard/actions";
import { FormMessage } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import type { FormState } from "@/lib/form";

export function OpenDataset({ slug, title }: { slug: string; title: string }) {
  const [state, action] = useActionState<FormState, FormData>(openDataset, {});
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="slug" value={slug} />
      <SubmitButton pendingText="Opening" variant="outline" size="sm" aria-label={`Use the dataset ${title}`}>Use this dataset</SubmitButton>
      <FormMessage>{state.error}</FormMessage>
    </form>
  );
}
