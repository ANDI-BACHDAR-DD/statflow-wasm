/** Text may hold *stars* around statistical symbols, which are set in italics as APA asks. */
export type Markup = string;

export type AssumptionCheck = { label: string; result: Markup; status: "MET" | "WARNING" | "VIOLATED"; meaning: string };

/** A finished table. Cells are formatted once, so the page, LaTeX and a shared report always show the same digits. */
export type ResultTable = { title: string; columns: Markup[]; rows: Markup[][]; note?: Markup };

export type Box = { low: number; q1: number; median: number; q3: number; high: number; mean: number };

/**
 * What a figure needs, summed up. The fields called "points" are the exception: they hold single cases, are drawn only in
 * the tab that has the data, and are taken out by withoutCases() before anything is saved. The server refuses them.
 */
export type Figure =
  | { kind: "raincloud"; axis: string; from: number; to: number; groups: { name: string; n: number; density: number[]; box: Box; points?: number[] }[]; /** Two groups that were compared, and how clearly they differ. */ brackets?: { a: number; b: number; label: string }[] }
  | { kind: "trends"; axis: string; periods: string[]; change: number; /** What happened then. */ event?: string; series: { name: string; values: number[] }[] }
  | { kind: "balance"; covariates: { label: string; before: number; after: number }[] }
  | { kind: "items"; threshold: number; items: { label: string; group: string; value: number }[] }
  | { kind: "roc"; auc: number; points: [number, number][] }
  /** Quantiles of the data against those of a normal distribution, both in standard deviations. */
  | { kind: "qq"; of: string; groups: { name: string; quantiles: [number, number][]; points?: [number, number][] }[] }
  /** Residuals over the predictions: the middle half of each stretch, and its median. */
  | { kind: "residuals"; axis: string; bins: { x: number; low: number; mid: number; high: number }[]; points?: [number, number][] }
  | { kind: "heatmap"; symbol: Markup; labels: string[]; /** Row i holds the coefficients with the variables before it. */ rows: ({ r: number; stars: string } | null)[][] }
  /** A line over numbers: a scree plot, a power curve, or how well each number of clusters does. */
  | { kind: "curve"; x: string; y: string; points: [number, number][]; dots: boolean; lines: { at: number; label: string }[]; marks: { x: number; label: string }[]; top?: number; label: string };

export type Results = { estimates: Record<string, number>; tables: ResultTable[]; figure?: Figure; /** Figures that check an assumption. */ more?: Figure[]; notes?: string[] };

export type Run = {
  testType: string; title: string; parameters: Record<string, unknown>; assumptionChecks: AssumptionCheck[]; statisticalResults: Results;
  apaNarrativeEn: Markup; apaNarrativeId: Markup; latexTable: string; reproduciblePython: string; reproducibleR: string;
};
