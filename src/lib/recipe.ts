import { z } from "zod";

const columns = z.array(z.string().min(1).max(120)).min(1).max(200);
const step = <T extends string, S extends z.ZodRawShape>(type: T, shape: S) => z.object({ id: z.string().min(1).max(40), type: z.literal(type), enabled: z.boolean(), ...shape });

/** One cleaning step. A recipe says what to do to the data and never holds any of it, so it is safe to save. */
export const recipeStep = z.discriminatedUnion("type", [
  step("DROP_MISSING", { columns }),
  step("IMPUTE", { columns, method: z.enum(["MEAN", "MEDIAN"]) }),
  step("WINSORIZE", { columns, lower: z.number().min(0).max(0.5), upper: z.number().min(0.5).max(1) }),
  step("LOG1P", { columns }),
  step("REVERSE_SCORE", { columns, min: z.number(), max: z.number() }),
  step("COMPUTE_SCALE", { columns, method: z.enum(["SUM", "MEAN"]), into: z.string().min(1).max(120) }),
  step("FILTER_ROWS", { column: z.string().min(1).max(120), operator: z.enum(["=", "<>", "<", "<=", ">", ">="]), value: z.union([z.string().max(200), z.number()]) }),
]);
export const recipe = z.array(recipeStep).max(60);
export type RecipeStep = z.infer<typeof recipeStep>;

/** The step in words, for people who read a saved workspace. */
export function describeStep(s: RecipeStep): string {
  const list = "columns" in s ? s.columns.join(", ") : "";
  switch (s.type) {
    case "DROP_MISSING": return `Leave out rows without a value in ${list}`;
    case "IMPUTE": return `Fill missing values in ${list} with the ${s.method === "MEAN" ? "mean" : "median"}`;
    case "WINSORIZE": return `Limit ${list} to the ${s.lower * 100}th to ${s.upper * 100}th percentile`;
    case "LOG1P": return `Take log(1 + x) of ${list}`;
    case "REVERSE_SCORE": return `Reverse the scores of ${list} (${s.min} becomes ${s.max})`;
    case "COMPUTE_SCALE": return `Make ${s.into}, the ${s.method === "SUM" ? "sum" : "mean"} of ${list}`;
    case "FILTER_ROWS": return `Keep rows where ${s.column} ${s.operator} ${s.value}`;
  }
}
