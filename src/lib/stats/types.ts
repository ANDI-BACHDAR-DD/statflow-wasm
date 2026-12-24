/** Text may hold *stars* around statistical symbols, which are set in italics as APA asks. */
export type Markup = string;

export type AssumptionCheck = { label: string; result: Markup; status: "MET" | "WARNING" | "VIOLATED"; meaning: string };

/** A finished table. Cells are formatted once, so the page, LaTeX and a shared report always show the same digits. */
export type ResultTable = { title: string; columns: Markup[]; rows: Markup[][]; note?: Markup };

export type Box = { low: number; q1: number; median: number; q3: number; high: number; mean: number };

/** What a figure needs, summed up. Never a row of the dataset. */
export type Figure =
  | { kind: "raincloud"; axis: string; from: number; to: number; groups: { name: string; n: number; density: number[]; box: Box }[] }
  | { kind: "trends"; axis: string; periods: string[]; change: number; /** What happened then. */ event?: string; series: { name: string; values: number[] }[] }
  | { kind: "balance"; covariates: { label: string; before: number; after: number }[] }
  | { kind: "items"; threshold: number; items: { label: string; group: string; value: number }[] }
  | { kind: "roc"; auc: number; points: [number, number][] }
  /** A line over numbers: a scree plot, a power curve, or how well each number of clusters does. */
  | { kind: "curve"; x: string; y: string; points: [number, number][]; dots: boolean; lines: { at: number; label: string }[]; marks: { x: number; label: string }[]; top?: number; label: string };

export type Results = { estimates: Record<string, number>; tables: ResultTable[]; figure: Figure };

export type Run = {
  testType: string; title: string; parameters: Record<string, unknown>; assumptionChecks: AssumptionCheck[]; statisticalResults: Results;
  apaNarrativeEn: Markup; apaNarrativeId: Markup; latexTable: string; reproduciblePython: string; reproducibleR: string;
};
