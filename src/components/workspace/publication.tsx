"use client";

import { Download } from "lucide-react";
import { Stat } from "@/components/markup";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { download, fileName } from "@/lib/download";
import type { Run } from "@/lib/stats/types";
import { AiReviewer } from "./ai-reviewer";
import { CopyButton } from "./copy-button";

const Code = ({ text, label, file }: { text: string; label: string; file: string }) => (
  <div>
    <div className="mb-2 flex flex-wrap gap-2">
      <CopyButton text={text} label={`Copy the ${label}`} />
      <Button type="button" variant="outline" size="sm" aria-label={`Download the ${label}`} onClick={() => download(text, file)}><Download aria-hidden />Download</Button>
    </div>
    <pre tabIndex={0} aria-label={label} className="max-h-96 overflow-auto rounded bg-ground p-4 text-[0.82rem] leading-relaxed"><code>{text}</code></pre>
  </div>
);
export const Narrative = ({ text, lang }: { text: string; lang: "en" | "id" }) => (
  <div lang={lang} className="space-y-3">
    <p className="max-w-3xl text-[1.08rem] leading-relaxed wrap-anywhere"><Stat>{text}</Stat></p>
    <CopyButton text={text.replaceAll("*", "")} label="Copy the paragraph" />
  </div>
);

/** Whether the reviewer is offered, and whether this site has a key for it. */
export type Ai = "on" | "off" | "hidden";

/** One result in the forms people need it in: a paragraph for a thesis, a table for a manuscript, code to repeat it, and a critic. */
export function Publication({ run, ai }: { run: Run; ai: Ai }) {
  return (
    <section aria-label="For your manuscript" className="mt-10 print:hidden">
      <h3 className="mb-3 text-lg font-bold">For your manuscript</h3>
      <Tabs defaultValue="en">
        <TabsList aria-label="Output">
          <TabsTrigger value="en">APA paragraph</TabsTrigger>
          <TabsTrigger value="id">In Indonesian</TabsTrigger>
          <TabsTrigger value="latex">LaTeX table</TabsTrigger>
          <TabsTrigger value="python">Python</TabsTrigger>
          <TabsTrigger value="r">R</TabsTrigger>
          {ai !== "hidden" && <TabsTrigger value="ai">AI reviewer</TabsTrigger>}
        </TabsList>
        <TabsContent value="en" className="pt-5"><Narrative text={run.apaNarrativeEn} lang="en" /></TabsContent>
        <TabsContent value="id" className="pt-5"><Narrative text={run.apaNarrativeId} lang="id" /></TabsContent>
        <TabsContent value="latex" className="pt-5"><Code text={run.latexTable} label="LaTeX table" file={fileName(run.title, "tex")} /></TabsContent>
        <TabsContent value="python" className="pt-5"><Code text={run.reproduciblePython} label="Python script" file={fileName(run.title, "py")} /></TabsContent>
        <TabsContent value="r" className="pt-5"><Code text={run.reproducibleR} label="R script" file={fileName(run.title, "R")} /></TabsContent>
        {/* Kept while another tab is open, so that an answer does not have to be asked for twice. */}
        {ai !== "hidden" && <TabsContent value="ai" forceMount className="pt-5 data-[state=inactive]:hidden"><AiReviewer run={run} on={ai === "on"} /></TabsContent>}
      </Tabs>
    </section>
  );
}
