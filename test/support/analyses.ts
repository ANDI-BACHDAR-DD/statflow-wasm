import { readFileSync } from "node:fs";
import { join } from "node:path";
import { compute } from "@/lib/analysis/compute";
import { findAnalysis, missing, type Active, type Answers } from "@/lib/analysis/define";
import { prepare } from "@/lib/analysis/prepare";
import { report, type TestName } from "@/lib/analysis/report";
import { DATASETS } from "@/lib/datasets";
import type { Column } from "@/lib/engine/compile";
import { delimiterOf } from "@/lib/engine/decode";
import { guessVariables, readCsv, tidy, type Source } from "@/lib/engine/load";
import { clean, type Cleaned } from "@/lib/engine/run";
import type { Origin } from "@/lib/publish/code";
import type { RecipeStep } from "@/lib/recipe";
import type { Kind } from "@/lib/stats/tests/types";
import { STARTING_RECIPES } from "@/lib/workspaces";
import type { TestDb } from "./duckdb";

export type Opened = { cleaned: Cleaned; variables: Active[]; origin: Origin; bytes: Uint8Array };

/** Opens a CSV file the way the studio does. `change` edits the codebook, and `recipe` cleans the data. */
export async function openCsv(db: TestDb, name: string, content: string | Uint8Array, { change = (v) => v, recipe = [] }: { change?: (v: Column) => Column; recipe?: RecipeStep[] } = {}): Promise<Opened> {
  const bytes = typeof content === "string" ? new TextEncoder().encode(content) : content;
  db.file("file.csv", bytes);
  const delimiter = delimiterOf(new TextDecoder().decode(bytes.subarray(0, 20_000)));
  const loaded = await tidy(db, await readCsv(db, "file.csv", delimiter));
  const columns = (await guessVariables(db, loaded)).map(change);
  const cleaned = await clean(db, columns, recipe);
  const source: Source = { name, format: "csv", delimiter, separators: loaded.separators, renamed: loaded.renamed };
  return { cleaned, variables: cleaned.variables, bytes, origin: { source, variables: columns, recipe: ran(cleaned) } };
}
const ran = (cleaned: Cleaned) => cleaned.steps.filter((s) => s.step.enabled && !s.problem).map((s) => s.step);

/** A built-in dataset, with the recipe its demo workspace starts with. */
export async function openDataset(db: TestDb, slug: string, recipe: RecipeStep[] = STARTING_RECIPES[slug] ?? []): Promise<Opened> {
  const known = new Map(DATASETS.find((d) => d.slug === slug)!.variables.map(({ summary: _, ...v }) => [v.name, v]));
  return openCsv(db, `${slug}.csv`, new Uint8Array(readFileSync(join(import.meta.dirname, `../../public/datasets/${slug}.csv`))), { change: (v) => known.get(v.name)!, recipe });
}

export async function analyse(db: TestDb, variables: Active[], kind: Kind, answers: Answers, asked?: TestName) {
  const problem = missing(findAnalysis(kind), answers);
  if (problem) throw new Error(problem);
  const prepared = await prepare(db, variables, kind, answers);
  const { values, extras, options } = compute(prepared.input);
  return { prepared, values, extras, options, report: report(prepared, values, extras, asked) };
}
