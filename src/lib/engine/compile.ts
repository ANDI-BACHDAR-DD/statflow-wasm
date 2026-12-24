import type { Variable } from "@/lib/datasets/types";
import { logName, type RecipeStep } from "@/lib/recipe";
import { ident, literal } from "./sql";

export type Column = Omit<Variable, "summary"> & { /** The step that made it, for a column that is not in the file. */ madeBy?: string };
export type CompiledStep = {
  step: RecipeStep;
  /** Why the step cannot run where it stands. Such a step is skipped, and the ones after it still run. */
  problem?: string;
  /** The view it reads and the view it makes, for a step that runs. */
  from?: string;
  view?: string;
  sql?: string;
  /** Counts what the step did, from the views before and after it. */
  effect?: string;
};
export type Compiled = { coded: string; steps: CompiledStep[]; last: string; columns: Column[] };

const numeric = (c: Column) => c.type !== "VARCHAR";

/**
 * Turns a recipe into a chain of DuckDB views: "coded" reads the raw table and applies the missing codes, and every step
 * reads the view before it. The raw table is never changed, so switching a step off is all it takes to undo it.
 *
 * A step needs the columns that exist at its place in the chain. That makes the list a dependency graph: moving a step
 * above the one that makes its column breaks it, and the message says which step to put first.
 */
export function compile(variables: Column[], recipe: RecipeStep[]): Compiled {
  let columns = [...variables];
  let last = "coded";
  const codes = variables.filter((v) => v.missingCodes?.length);
  const coded = `create or replace temp view coded as\nselect * ${replace(codes.map((v) => [v.name, `case when ${ident(v.name)} not in (${v.missingCodes!.map((c) => literal(v.type === "VARCHAR" ? String(c) : Number(c))).join(", ")}) then ${ident(v.name)} end`]))}from raw`;

  const steps = recipe.map((step, i): CompiledStep => {
    const problem = check(step);
    if (problem) return { step, problem };
    if (!step.enabled) return { step };
    const [from, view] = [last, `step_${i + 1}`];
    const { body, effect } = build(step, from, view);
    last = view;
    return { step, from, view, sql: `create or replace temp view ${view} as\n${body}`, effect };
  });
  return { coded, steps, last, columns };

  function find(name: string) {
    return columns.find((c) => c.name === name);
  }

  function check(step: RecipeStep): string | undefined {
    for (const name of "columns" in step ? step.columns : [step.column]) {
      const column = find(name);
      if (!column) {
        const maker = recipe.find((s) => makes(s).includes(name));
        if (!maker) return `${name} is not in this dataset.`;
        return maker.enabled ? `${name} is made by a step further down. Move this step below it.` : `${name} is made by a step that is switched off.`;
      }
      if (!["DROP_MISSING", "FILTER_ROWS"].includes(step.type) && !numeric(column)) return `${name} holds text, and this step needs numbers.`;
    }
    for (const name of makes(step)) if (step.enabled && columns.some((c) => c.name.toLowerCase() === name.toLowerCase())) return `There already is a column called ${name}.`;
    if (step.type === "FILTER_ROWS" && numeric(find(step.column)!) && !Number.isFinite(Number(step.value))) return `${step.column} holds numbers, so compare it with a number.`;
    if (step.type === "REVERSE_SCORE" && step.min >= step.max) return "The lowest score has to be below the highest.";
    return undefined;
  }

  function change(names: string[], patch: Partial<Column>) {
    columns = columns.map((c) => (names.includes(c.name) ? { ...c, ...patch } : c));
  }

  function build(step: RecipeStep, from: string, view: string): { body: string; effect: string } {
    const dropped = `select (select count(*) from ${from}) - (select count(*) from ${view}) as n`;
    const missing = (names: string[], where: string) => `select ${names.map((c) => `count(*) - count(${ident(c)})`).join(" + ")} as n from ${where}`;
    switch (step.type) {
      case "DROP_MISSING":
        return { body: `select * from ${from}\nwhere ${step.columns.map((c) => `${ident(c)} is not null`).join(" and ")}`, effect: dropped };
      case "FILTER_ROWS": {
        const column = find(step.column)!;
        return { body: `select * from ${from}\nwhere ${ident(column.name)} ${step.operator} ${literal(numeric(column) ? Number(step.value) : String(step.value))}`, effect: dropped };
      }
      // Window functions instead of a second look at the view before: every view is then read once, however long the chain.
      case "IMPUTE":
        change(step.columns, { type: "DOUBLE" });
        return {
          body: `select * ${replace(step.columns.map((c) => [c, `coalesce(cast(${ident(c)} as double), ${step.method === "MEAN" ? "avg" : "median"}(${ident(c)}) over ())`]))}from ${from}`,
          effect: `select (${missing(step.columns, from)}) - (${missing(step.columns, view)}) as n`,
        };
      case "WINSORIZE": {
        const bound = (c: string, share: number) => `quantile_cont(${ident(c)}, ${share}) over ()`;
        const outside = (c: string) => `count(*) filter (where ${ident(c)} < (select quantile_cont(${ident(c)}, ${step.lower}) from ${from}) or ${ident(c)} > (select quantile_cont(${ident(c)}, ${step.upper}) from ${from}))`;
        change(step.columns, { type: "DOUBLE" });
        return {
          // greatest() passes over a missing value and would return the bound, so those are kept out.
          body: `select * ${replace(step.columns.map((c) => [c, `case when ${ident(c)} is not null then cast(least(greatest(${ident(c)}, ${bound(c, step.lower)}), ${bound(c, step.upper)}) as double) end`]))}from ${from}`,
          effect: `select ${step.columns.map(outside).join(" + ")} as n from ${from}`,
        };
      }
      case "LOG1P": {
        const made = step.columns.map((c) => find(c)!);
        columns = [...columns, ...made.map((c): Column => ({ name: logName(c.name), label: `Log of ${c.label}`.slice(0, 200), type: "DOUBLE", scale: "CONTINUOUS", madeBy: step.id }))];
        return {
          body: `select *, ${step.columns.map((c) => `case when ${ident(c)} > -1 then ln(1 + ${ident(c)}) end as ${ident(logName(c))}`).join(", ")}\nfrom ${from}`,
          effect: `select ${step.columns.map((c) => `count(*) filter (where ${ident(c)} <= -1)`).join(" + ")} as n from ${from}`,
        };
      }
      case "REVERSE_SCORE": {
        // The labels turn with the scores: after reversing, 1 means what 5 meant before.
        const turn = (labels: Record<string, string> | undefined) => labels && Object.fromEntries(Object.entries(labels).map(([key, label]): [string, string] => [String(step.min + step.max - Number(key)), label]));
        columns = columns.map((c) => (step.columns.includes(c.name) ? { ...c, reverse: false, ...(c.valueLabels && { valueLabels: turn(c.valueLabels)! }) } : c));
        return {
          body: `select * ${replace(step.columns.map((c) => [c, `${literal(step.min + step.max)} - ${ident(c)}`]))}from ${from}`,
          effect: `select ${step.columns.map((c) => `count(${ident(c)})`).join(" + ")} as n from ${from}`,
        };
      }
      case "COMPUTE_SCALE": {
        const items = step.columns.map(ident);
        const need = step.method === "SUM" ? items.length : Math.min(step.atLeast ?? items.length, items.length);
        const answered = items.map((c) => `(${c} is not null)::int`).join(" + ");
        const sum = items.map((c) => `coalesce(${c}, 0)`).join(" + ");
        const value = need === items.length ? (step.method === "SUM" ? items.join(" + ") : `(${items.join(" + ")}) / ${items.length}.0::double`)
          : `case when ${answered} >= ${need} then (${sum}) / cast(${answered} as double) end`;
        columns = [...columns, { name: step.into, label: `${step.method === "SUM" ? "Sum" : "Mean"} of ${step.columns.length} items`, type: "DOUBLE", scale: "CONTINUOUS", madeBy: step.id }];
        return { body: `select *, cast(${value} as double) as ${ident(step.into)}\nfrom ${from}`, effect: `select count(*) - count(${ident(step.into)}) as n from ${view}` };
      }
    }
  }
}

function replace(changes: [string, string][]): string {
  return changes.length ? `replace (\n${changes.map(([name, expression]) => `  ${expression} as ${ident(name)}`).join(",\n")}\n) ` : "";
}

/** The columns a step adds. */
export const makes = (step: RecipeStep): string[] => (step.type === "LOG1P" ? step.columns.map(logName) : step.type === "COMPUTE_SCALE" ? [step.into] : []);

/** What a step did, in words. */
export function describeEffect(step: RecipeStep, n: number): string {
  const count = n.toLocaleString("en-US");
  const say = (one: string, many: string, none: string) => (n === 0 ? none : `${count} ${n === 1 ? one : many}`);
  switch (step.type) {
    case "DROP_MISSING": case "FILTER_ROWS": return say("row left out", "rows left out", "No row left out");
    case "IMPUTE": return say("value filled in", "values filled in", "Nothing was missing");
    case "WINSORIZE": return say("value moved to the limit", "values moved to the limit", "No value outside the limits");
    case "LOG1P": return say("value of −1 or less has no log and is missing", "values of −1 or less have no log and are missing", step.columns.length === 1 ? "New variable added" : `${step.columns.length} new variables added`);
    case "REVERSE_SCORE": return say("answer reversed", "answers reversed", "No answer to reverse");
    case "COMPUTE_SCALE": return say("row without a score, because items are missing", "rows without a score, because items are missing", "Every row has a score");
  }
}

/** The whole recipe as one script, to read or to run in any DuckDB. */
export const script = (compiled: Compiled) => [
  "-- raw is the file as it was read. Nothing below changes it.",
  compiled.coded, ...compiled.steps.flatMap((s) => (s.sql ? [s.sql] : [])), `select * from ${compiled.last}`,
].map((s) => (s.startsWith("--") ? s : `${s};`)).join("\n\n").replaceAll("temp view", "view");
