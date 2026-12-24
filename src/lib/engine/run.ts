import type { Summary, Variable } from "@/lib/datasets/types";
import type { RecipeStep } from "@/lib/recipe";
import { compile, describeEffect, script, type Column, type CompiledStep } from "./compile";
import { checkHealth, type Finding } from "./health";
import { summarize } from "./profile";
import type { Sql } from "./sql";

export type StepReport = Pick<CompiledStep, "step" | "problem"> & { effect?: string };
export type Cleaned = {
  rowCount: number;
  variables: (Column & { summary: Summary })[];
  steps: StepReport[];
  findings: Finding[];
  sql: string;
};

/** Runs the recipe over "raw" and leaves the result in the table "cleaned", with "_at" as its position for the grid. */
export async function clean(db: Sql, variables: Column[], recipe: RecipeStep[]): Promise<Cleaned> {
  const compiled = compile(variables, recipe);
  await db.run(compiled.coded);
  const steps: StepReport[] = [];
  for (const { step, problem, sql, effect } of compiled.steps) {
    if (!sql || !effect) {
      steps.push(problem ? { step, problem } : { step });
      continue;
    }
    await db.run(sql);
    const [counted] = await db.rows(effect);
    steps.push({ step, effect: describeEffect(step, Number(counted?.n ?? 0)) });
  }
  // The views are only a description. The grid and the statistics read this table, so scrolling does not repeat the recipe.
  await db.run(`create or replace table cleaned as select cast(row_number() over (order by _row) - 1 as bigint) as _at, * from ${compiled.last} order by _row`);
  const [{ n } = { n: 0 }] = await db.rows(`select count(*) as n from cleaned`);
  const rowCount = Number(n);
  const summaries = await summarize(db, "cleaned", compiled.columns);
  const checked = compiled.columns.map((column, i) => ({ column, summary: summaries[i]! }));
  const findings = rowCount ? await checkHealth(db, "cleaned", checked, rowCount) : [];
  return { rowCount, variables: checked.map(({ column, summary }) => ({ ...column, summary })), steps, findings, sql: script(compiled) };
}

/** The codebook of the file itself: missing codes applied, no cleaning step. This is what a workspace saves. */
export async function describeRaw(db: Sql, variables: Column[]): Promise<Variable[]> {
  // A view of its own: a recipe may be running at the same time, and "coded" belongs to it.
  await db.run(compile(variables, []).coded.replace("view coded", "view codebook"));
  const summaries = await summarize(db, "codebook", variables);
  return variables.map((v, i) => ({ ...v, summary: summaries[i]! }));
}
