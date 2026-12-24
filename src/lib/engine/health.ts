import { logName, type StepDraft } from "@/lib/recipe";
import type { Summary } from "@/lib/datasets/types";
import type { Column } from "./compile";
import { ident, literal, text, type Sql } from "./sql";

export const LIMITS = { skew: 2, missing: 0.15, correlation: 0.98 };
/** Pairs grow with the square of the variables. Beyond this many the check would be slow and nobody would read the list. */
const MOST_CORRELATED = 80;

export type Fix = { label: string } & ({ step: StepDraft } | { exclude: string } | { code: { column: string; value: string | number } });
export type Finding = {
  id: string;
  kind: "LEAKAGE" | "DUPLICATE" | "CONSTANT" | "MISSING" | "CODE" | "SKEW";
  column: string;
  title: string;
  detail: string;
  fixes: Fix[];
};
export type Correlation = { a: string; b: string; r: number };
export type Checked = { column: Column; summary: Summary };

/** A number for each variable that can have one. A text variable with two values counts as 0 and 1, like "No" and "Yes". */
function asNumber({ column, summary }: Checked): string | undefined {
  if (column.role === "ID" || column.excluded) return undefined;
  if (column.type !== "VARCHAR") return `cast(${ident(column.name)} as double)`;
  const names = summary.counts?.filter(([, n]) => n > 0) ?? [];
  return summary.unique === 2 && names.length === 2 ? `case when ${ident(column.name)} is not null then cast(${ident(column.name)} = ${text(names[1]![0])} as double) end` : undefined;
}

/** Pearson's r between every pair of active variables, on the rows where both are known. Only the strong ones come back. */
export async function strongCorrelations(db: Sql, table: string, checked: Checked[]): Promise<Correlation[]> {
  const usable = checked.flatMap((c) => {
    const x = asNumber(c);
    const varies = c.summary.min !== undefined ? c.summary.min !== c.summary.max : (c.summary.unique ?? 0) > 1;
    return x && varies ? [{ name: c.column.name, outcome: c.column.role === "OUTCOME", x }] : [];
  });
  // The outcome goes first, so that it is still compared with the first eighty variables of a very wide file.
  const variables = usable.sort((a, b) => Number(b.outcome) - Number(a.outcome)).slice(0, MOST_CORRELATED);
  const pairs = variables.flatMap((a, i) => variables.slice(i + 1).map((b) => ({ a, b })));
  const found: Correlation[] = [];
  for (let at = 0; at < pairs.length; at += 200) {
    const part = pairs.slice(at, at + 200);
    // A pair can still be constant where both are known, and corr() then returns NaN instead of nothing.
    const [row] = await db.rows(`select ${part.map(({ a, b }, i) => `corr(${a.x}, ${b.x}) as r${i}`).join(", ")} from ${table}`);
    part.forEach(({ a, b }, i) => {
      const r = Number(row?.[`r${i}`] ?? NaN);
      if (Math.abs(r) > LIMITS.correlation) found.push({ a: a.name, b: b.name, r });
    });
  }
  return found;
}

const CODES = [-9, -99, -999, -9999, 99, 999, 9999, 99999];

/** Numbers like 999 that stand far outside the rest of their variable: most likely "no answer", typed as a number. */
export async function suspiciousCodes(db: Sql, table: string, checked: Checked[]): Promise<{ column: string; value: number; n: number }[]> {
  const found: { column: string; value: number; n: number }[] = [];
  for (const { column, summary: s } of checked) {
    if (column.type === "VARCHAR" || column.role === "ID" || column.excluded || column.madeBy) continue;
    const x = ident(column.name);
    const [low, high] = s.histogram ? [s.min!, s.max!] : [Number(s.counts?.[0]?.[0]), Number(s.counts?.at(-1)?.[0])];
    const extremes = CODES.filter((c) => c === low || c === high || (!s.histogram && s.counts?.some(([name]) => Number(name) === c)));
    for (const value of extremes) {
      const [rest] = await db.rows(`select count(*) filter (where ${x} = ${literal(value)}) as n, quantile_cont(${x}, 0.25) filter (where ${x} <> ${literal(value)}) as q1, quantile_cont(${x}, 0.75) filter (where ${x} <> ${literal(value)}) as q3, min(${x}) filter (where ${x} <> ${literal(value)}) as low, max(${x}) filter (where ${x} <> ${literal(value)}) as high from ${table}`);
      if (!rest?.n || rest.q1 === null) continue;
      const [q1, q3] = [Number(rest.q1), Number(rest.q3)];
      const reach = 3 * Math.max(q3 - q1, 1);
      const outside = value < 0 ? value < q1 - reach && value < Number(rest.low) : value > q3 + reach && value > Number(rest.high);
      if (outside) found.push({ column: column.name, value, n: Number(rest.n) });
    }
  }
  return found;
}

const percent = (share: number) => `${(share * 100).toFixed(share < 0.1 ? 1 : 0)}%`;
const three = (r: number) => (Math.abs(r) >= 0.9995 ? (r < 0 ? "−1.00" : "1.00") : r.toFixed(3).replace("0.", ".").replace("-", "−"));

/** Everything worth a look before an analysis, the most harmful first. */
export function findProblems(checked: Checked[], rowCount: number, correlations: Correlation[], codes: { column: string; value: number; n: number }[]): Finding[] {
  const active = checked.filter(({ column }) => !column.excluded && column.role !== "ID");
  const outcome = new Set(active.filter(({ column }) => column.role === "OUTCOME").map(({ column }) => column.name));
  const all: Finding[] = [];
  // A variable made by a step goes away with the step, so there is nothing to switch off.
  const leaveOut = (column: string): Fix[] => (checked.find((c) => c.column.name === column)?.column.madeBy ? [] : [{ label: `Leave ${column} out of analyses`, exclude: column }]);

  for (const { a, b, r } of correlations) {
    if (outcome.has(a) !== outcome.has(b)) {
      const [target, column] = outcome.has(a) ? [a, b] : [b, a];
      all.push({ id: `LEAKAGE:${column}`, kind: "LEAKAGE", column, title: `${column} gives the outcome away`, fixes: leaveOut(column),
        detail: `It correlates with ${target} at r = ${three(r)}. A variable that knows the outcome is usually recorded after it. A model with it looks perfect here, and fails on new cases.` });
    } else {
      const made = checked.find(({ column }) => column.name === b)?.column.madeBy;
      const [keep, column] = made ? [b, a] : [a, b];
      if (checked.find((c) => c.column.name === column)?.column.madeBy) continue;
      all.push({ id: `DUPLICATE:${keep}:${column}`, kind: "DUPLICATE", column, title: `${column} repeats ${keep}`, fixes: leaveOut(column),
        detail: `They correlate at r = ${three(r)}. In one regression, neither coefficient can be trusted.` });
    }
  }
  for (const { column: c, summary: s } of active) {
    const filled = rowCount - s.missing;
    const constant = filled > 0 && (s.histogram ? s.min === s.max : s.unique === 1);
    if (!filled || constant) {
      all.push({ id: `CONSTANT:${c.name}`, kind: "CONSTANT", column: c.name, title: filled ? `${c.name} has one value` : `${c.name} is empty`, fixes: leaveOut(c.name),
        detail: filled ? "It is the same in every row, so it cannot explain anything, and most tests cannot run with it." : "No row has a value." });
      continue;
    }
    if (s.missing / rowCount > LIMITS.missing) {
      const share = percent(s.missing / rowCount);
      all.push({ id: `MISSING:${c.name}`, kind: "MISSING", column: c.name, title: `${c.name} is missing in ${share} of rows`,
        detail: `${s.missing.toLocaleString("en-US")} rows have no value. Leaving them out can bias the result if those people differ from the rest. Filling them in keeps the rows, and makes the variable look less spread out than it is.`,
        fixes: [{ label: "Leave these rows out", step: { type: "DROP_MISSING", columns: [c.name] } }, ...(c.type === "VARCHAR" || c.scale === "NOMINAL" ? [] : [{ label: "Fill in the median", step: { type: "IMPUTE" as const, columns: [c.name], method: "MEDIAN" as const } }])] });
    }
    if (c.scale === "CONTINUOUS" && s.skew !== undefined && Math.abs(s.skew) > LIMITS.skew && !checked.some((o) => o.column.name === logName(c.name))) {
      all.push({ id: `SKEW:${c.name}`, kind: "SKEW", column: c.name, title: `${c.name} is strongly skewed`,
        detail: `Skewness = ${s.skew.toFixed(2).replace("-", "−")}. ${s.skew > 0 ? "A few very high" : "A few very low"} values pull the mean away from the typical case, so a t test can miss a real difference.`,
        fixes: [...(s.skew > 0 && s.min! > -1 ? [{ label: `Make ${logName(c.name)}`, step: { type: "LOG1P" as const, columns: [c.name] } }] : []), { label: "Limit to the 1st to 99th percentile", step: { type: "WINSORIZE", columns: [c.name], lower: 0.01, upper: 0.99 } }] });
    }
  }
  for (const { column, value, n } of codes) {
    const shown = String(value).replace("-", "−");
    all.push({ id: `CODE:${column}:${value}`, kind: "CODE", column, title: `${shown} in ${column} may mean “no answer”`,
      detail: `It appears ${n === 1 ? "once" : `${n.toLocaleString("en-US")} times`}, far from every other value. If it is a code, it must not enter a mean.`, fixes: [{ label: `Count ${shown} as missing`, code: { column, value } }] });
  }
  const order: Finding["kind"][] = ["LEAKAGE", "CODE", "CONSTANT", "MISSING", "SKEW", "DUPLICATE"];
  return all.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
}

export async function checkHealth(db: Sql, table: string, checked: Checked[], rowCount: number): Promise<Finding[]> {
  return findProblems(checked, rowCount, await strongCorrelations(db, table, checked), await suspiciousCodes(db, table, checked));
}
