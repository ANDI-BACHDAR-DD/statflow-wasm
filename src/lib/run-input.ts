import { z } from "zod";

/**
 * What the server accepts as a result. Strict like workspace-input.ts: there is no field for rows, and none of the lists
 * is long enough to hold a dataset.
 */
const number = z.number().finite();
const text = (most: number) => z.string().max(most);
const point = z.tuple([number, number]);
const count = z.number().int().min(0).max(2_000_000_000);

const box = z.strictObject({ low: number, q1: number, median: number, q3: number, high: number, mean: number });
const figure = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("raincloud"), axis: text(200), from: number, to: number, groups: z.array(z.strictObject({ name: text(200), n: count, density: z.array(number).max(100), box })).min(1).max(12),
    brackets: z.array(z.strictObject({ a: count, b: count, label: text(5) })).max(5).optional(),
  }),
  z.strictObject({ kind: z.literal("trends"), axis: text(200), periods: z.array(text(100)).max(400), change: count, event: text(100).optional(), series: z.array(z.strictObject({ name: text(100), values: z.array(number).max(400) })).max(4) }),
  z.strictObject({ kind: z.literal("balance"), covariates: z.array(z.strictObject({ label: text(300), before: number, after: number })).max(300) }),
  z.strictObject({ kind: z.literal("items"), threshold: number, items: z.array(z.strictObject({ label: text(200), group: text(200), value: number })).max(40) }),
  z.strictObject({ kind: z.literal("roc"), auc: number, points: z.array(point).max(70) }),
  z.strictObject({ kind: z.literal("qq"), of: text(300), groups: z.array(z.strictObject({ name: text(200), quantiles: z.array(point).max(40) })).min(1).max(12) }),
  z.strictObject({ kind: z.literal("residuals"), axis: text(200), bins: z.array(z.strictObject({ x: number, low: number, mid: number, high: number })).min(1).max(14) }),
  z.strictObject({ kind: z.literal("heatmap"), symbol: text(10), labels: z.array(text(120)).max(15), rows: z.array(z.array(z.strictObject({ r: number, stars: text(5) }).nullable()).max(15)).max(15) }),
  z.strictObject({ kind: z.literal("curve"), x: text(100), y: text(100), points: z.array(point).max(60), dots: z.boolean(), lines: z.array(z.strictObject({ at: number, label: text(20) })).max(4), marks: z.array(z.strictObject({ x: number, label: text(20) })).max(4), top: number.optional(), label: text(1000) }),
]);
const cell = text(400);
const table = z.strictObject({ title: text(400), columns: z.array(cell).min(1).max(20), rows: z.array(z.array(cell).max(20)).max(320), note: text(6000).optional() })
  .refine((t) => t.rows.every((r) => r.length === t.columns.length), "A row has another number of cells than the header");

export const newRun = z.strictObject({
  testType: z.string().regex(/^[A-Z][A-Z0-9_]{2,59}$/), title: z.string().trim().min(2).max(160),
  parameters: z.record(text(40), z.union([text(200), number, z.array(text(120)).max(40), z.strictObject({ by: text(100), numbers: count })])).refine((r) => Object.keys(r).length <= 20),
  assumptionChecks: z.array(z.strictObject({ label: text(300), result: text(2000), status: z.enum(["MET", "WARNING", "VIOLATED"]), meaning: text(600) })).max(30),
  statisticalResults: z.strictObject({
    estimates: z.record(z.string().regex(/^[a-z][a-z0-9_]{0,40}$/i), number).refine((r) => Object.keys(r).length <= 2500), tables: z.array(table).min(1).max(6),
    figure: figure.optional(), more: z.array(figure).max(3).optional(), notes: z.array(text(1200)).max(8).optional(),
  }),
  apaNarrativeEn: text(8000), apaNarrativeId: text(8000), latexTable: text(40_000), reproduciblePython: text(40_000), reproducibleR: text(40_000),
}).refine((r) => JSON.stringify(r.statisticalResults).length <= 300_000, "This result is too large to save");
