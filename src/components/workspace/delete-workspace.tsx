"use client";

import { removeWorkspace } from "@/app/dashboard/actions";
import { SubmitButton } from "@/components/ui/submit-button";
import { forgetWorkspace } from "@/lib/engine/store";

export function DeleteWorkspace({ id }: { id: string }) {
  return (
    <details className="border-t py-5">
      <summary className="w-fit text-muted underline underline-offset-4 hover:text-ink">Delete this workspace</summary>
      <form action={async (form) => { await forgetWorkspace(id); await removeWorkspace(form); }} className="mt-4 flex flex-wrap items-center gap-4">
        <input type="hidden" name="id" value={id} />
        <p>This deletes its cleaning steps, its results and this browser’s copy of the data. Your own file is not touched.</p>
        <SubmitButton pendingText="Deleting" variant="outline" size="sm">Delete workspace</SubmitButton>
      </form>
    </details>
  );
}
