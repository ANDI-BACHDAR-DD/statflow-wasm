"use client";

import { Stat } from "@/components/markup";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CopyButton } from "./copy-button";

const Code = ({ text, label }: { text: string; label: string }) => (
  <div className="relative">
    <div className="absolute top-2 right-2"><CopyButton text={text} label={`Copy the ${label}`} /></div>
    <pre tabIndex={0} aria-label={label} className="max-h-96 overflow-auto rounded bg-ground p-4 pt-14 text-[0.82rem] leading-relaxed sm:pt-4"><code>{text}</code></pre>
  </div>
);
const Narrative = ({ text, lang }: { text: string; lang: "en" | "id" }) => (
  <div lang={lang} className="space-y-3">
    <p className="max-w-3xl text-[1.08rem] leading-relaxed"><Stat>{text}</Stat></p>
    <CopyButton text={text.replaceAll("*", "")} label="Copy the paragraph" />
  </div>
);

/** One result in the forms people need it in: a paragraph for a thesis, a table for a manuscript, and code to repeat it. */
export function Publication({ en, id, latex, python, r }: { en: string; id: string; latex: string; python: string; r: string }) {
  return (
    <Tabs defaultValue="en">
      <TabsList aria-label="Output">
        <TabsTrigger value="en">APA paragraph</TabsTrigger>
        <TabsTrigger value="id">In Indonesian</TabsTrigger>
        <TabsTrigger value="latex">LaTeX table</TabsTrigger>
        <TabsTrigger value="python">Python</TabsTrigger>
        <TabsTrigger value="r">R</TabsTrigger>
      </TabsList>
      <TabsContent value="en" className="pt-5"><Narrative text={en} lang="en" /></TabsContent>
      <TabsContent value="id" className="pt-5"><Narrative text={id} lang="id" /></TabsContent>
      <TabsContent value="latex" className="pt-5"><Code text={latex} label="LaTeX table" /></TabsContent>
      <TabsContent value="python" className="pt-5"><Code text={python} label="Python script" /></TabsContent>
      <TabsContent value="r" className="pt-5"><Code text={r} label="R script" /></TabsContent>
    </Tabs>
  );
}
