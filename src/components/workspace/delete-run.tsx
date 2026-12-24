"use client";

import { Trash2 } from "lucide-react";
import { useState, useTransition } from "react";
import { removeResult } from "@/app/dashboard/results";
import { Button } from "@/components/ui/button";

/** Asks once more in the same place, because a deleted result cannot be brought back. */
export function DeleteRun({ id, title }: { id: string; title: string }) {
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string>();
  const [busy, start] = useTransition();
  const remove = () => start(async () => {
    const done = await removeResult(id).catch(() => ({ ok: false as const, error: "It could not be deleted. Check your connection." }));
    if (!done.ok) setError(done.error);
  });
  if (error) return <p role="alert" className="text-sm font-medium text-danger">{error}</p>;
  if (!asking) return <Button type="button" variant="ghost" size="icon" className="text-muted print:hidden" aria-label={`Delete ${title}`} title="Delete" onClick={() => setAsking(true)}><Trash2 /></Button>;
  return (
    <div role="group" aria-label={`Delete ${title}?`} className="flex items-center gap-2 print:hidden">
      <span className="text-sm">Delete this result?</span>
      <Button type="button" variant="outline" size="sm" autoFocus disabled={busy} onClick={remove}>{busy ? "Deleting" : "Delete"}</Button>
      <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => setAsking(false)}>Keep it</Button>
    </div>
  );
}
