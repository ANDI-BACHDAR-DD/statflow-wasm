import { z } from "zod";
import { SCALES } from "./datasets/types";
import { recipe } from "./recipe";

const name = z.string().min(1).max(120);
const number = z.number().finite();
const count = z.number().int().min(0).max(2_000_000_000);

// Strict everywhere: a field that is not listed here is refused, so a mistake in the browser cannot slip rows of data in.
const summary = z.strictObject({
  missing: count, mean: number.optional(), sd: number.optional(), min: number.optional(), q1: number.optional(), median: number.optional(), q3: number.optional(), max: number.optional(), skew: number.optional(),
  histogram: z.strictObject({ from: number, to: number, counts: z.array(count).max(40) }).optional(),
  unique: count.optional(), counts: z.array(z.tuple([z.string().max(200), count])).max(13).optional(),
});
export const variable = z.strictObject({
  name, label: z.string().min(1).max(300), type: z.enum(["INTEGER", "DOUBLE", "VARCHAR"]), scale: z.enum(SCALES), role: z.enum(["ID", "GROUP", "OUTCOME"]).optional(),
  valueLabels: z.record(z.string().max(100), z.string().max(200)).refine((r) => Object.keys(r).length <= 100).optional(), construct: z.string().max(100).optional(), reverse: z.boolean().optional(),
  missingCodes: z.array(z.union([z.string().min(1).max(60), number])).max(10).optional(), excluded: z.boolean().optional(), summary,
});
export const workspaceContent = z.strictObject({
  rowCount: count,
  variables: z.array(variable).min(1).max(500).refine((v) => new Set(v.map((x) => x.name.toLowerCase())).size === v.length, "Two variables have the same name"),
  recipe,
});
export const newWorkspace = workspaceContent.extend({
  title: z.string().trim().min(2).max(120), description: z.string().trim().max(600).nullable(), datasetName: z.string().min(1).max(200), datasetSlug: z.string().regex(/^[a-z0-9-]{2,60}$/).nullable(),
});
export type WorkspaceContent = z.infer<typeof workspaceContent>;
export type NewWorkspace = z.infer<typeof newWorkspace>;
