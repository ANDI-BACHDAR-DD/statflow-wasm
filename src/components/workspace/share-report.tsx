"use client";

import { ExternalLink, Link2, LoaderCircle } from "lucide-react";
import { useId, useState, useTransition } from "react";
import { closeLink, shareReport } from "@/app/dashboard/results";
import { Button } from "@/components/ui/button";
import { FormMessage } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { CopyButton } from "./copy-button";

export type SharedLink = { id: string; url: string; /** Written out on the server, so that both sides show the same text. */ status: string; works: boolean };

/** Links that open the saved results without an account, for an advisor or a co-author. */
export function ShareReport({ workspaceId, links }: { workspaceId: string; links: SharedLink[] }) {
  const id = useId();
  const [days, setDays] = useState("30");
  const [error, setError] = useState<string>();
  const [busy, start] = useTransition();
  const act = (work: () => Promise<{ ok: true } | { ok: false; error: string }>) => start(async () => {
    setError(undefined);
    const done = await work().catch(() => ({ ok: false as const, error: "That did not work. Check your connection, then try again." }));
    if (!done.ok) setError(done.error);
  });
  return (
    <section aria-labelledby={`${id}-title`} className="mt-4 rounded border p-5 sm:p-6">
      <h2 id={`${id}-title`} className="text-xl font-bold">Share with your advisor</h2>
      <p className="mt-1 max-w-3xl text-muted">A link opens all results of this workspace, with your name, the cleaning steps and the codebook. It needs no account, changes nothing, and never holds your data. Results that you save later appear there too.</p>
      <div className="mt-4 flex flex-wrap items-end gap-3">
        <div className="space-y-1.5">
          <label htmlFor={`${id}-days`} className="block text-sm font-medium">Works for</label>
          <Select id={`${id}-days`} className="w-52" value={days} onChange={(e) => setDays(e.target.value)}><option value="7">7 days</option><option value="30">30 days</option><option value="90">90 days</option><option value="">Until I delete it</option></Select>
        </div>
        <Button type="button" disabled={busy} onClick={() => act(() => shareReport(workspaceId, days ? Number(days) : null))}>{busy ? <LoaderCircle className="animate-spin" aria-hidden /> : <Link2 aria-hidden />}Make a link</Button>
      </div>
      <div className="mt-3"><FormMessage>{error}</FormMessage></div>
      {links.length > 0 && (
        <ul className="mt-4 divide-y border-y" aria-label="Links">
          {links.map((l) => (
            <li key={l.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
              <div className="min-w-0 flex-1 basis-64"><p className="truncate font-medium" title={l.url}>{l.url.replace(/^https?:\/\//, "")}</p><p className={l.works ? "text-sm text-muted" : "text-sm font-medium text-warn"}>{l.status}</p></div>
              <div className="flex flex-wrap gap-2">
                {l.works && <><CopyButton text={l.url} label="Copy the link" /><Button asChild variant="outline" size="sm"><a href={l.url} target="_blank" rel="noopener"><ExternalLink aria-hidden />Open</a></Button></>}
                <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => act(() => closeLink(l.id))}>Delete link</Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
