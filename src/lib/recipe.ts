import { z } from "zod";

const name = z.string().min(1).max(120);
const columns = z.array(name).min(1).max(200);
const step = <T extends string, S extends z.ZodRawShape>(type: T, shape: S) => z.object({ id: z.string().min(1).max(40), type: z.literal(type), enabled: z.boolean(), ...shape });

export const OPERATORS = ["=", "<>", "<", "<=", ">", ">="] as const;

/** One cleaning step. A recipe says what to do to the data and never holds any of it, so it is safe to save. */
export const recipeStep = z.discriminatedUnion("type", [
  step("DROP_MISSING", { columns }),
  step("IMPUTE", { columns, method: z.enum(["MEAN", "MEDIAN"]) }),
  step("WINSORIZE", { columns, lower: z.number().min(0).lt(0.5), upper: z.number().gt(0.5).max(1) }),
  step("LOG1P", { columns }),
  step("REVERSE_SCORE", { columns, min: z.number(), max: z.number() }),
  // atLeast: how many items a person has to answer to get a mean. Left out, it is all of them.
  step("COMPUTE_SCALE", { columns, method: z.enum(["SUM", "MEAN"]), into: name, atLeast: z.number().int().min(1).max(200).optional() }),
  step("FILTER_ROWS", { column: name, operator: z.enum(OPERATORS), value: z.union([z.string().max(200), z.number()]) }),
]);
export const recipe = z.array(recipeStep).max(60);
export type RecipeStep = z.infer<typeof recipeStep>;
export type StepType = RecipeStep["type"];
type WithoutId<T> = T extends unknown ? Omit<T, "id" | "enabled"> : never;
/** A step that has not been added yet. */
export type StepDraft = WithoutId<RecipeStep>;

/** A log is written beside the original, which stays as it was. */
export const logName = (column: string) => `${column}_log`;
const ordinal = (share: number) => {
  const n = Number((share * 100).toFixed(2));
  const last = n % 100 >= 11 && n % 100 <= 13 ? 0 : n % 10;
  return `${n}${last === 1 ? "st" : last === 2 ? "nd" : last === 3 ? "rd" : "th"}`;
};
const OPERATOR_TEXT: Record<(typeof OPERATORS)[number], string> = { "=": "is", "<>": "is not", "<": "is below", "<=": "is at most", ">": "is above", ">=": "is at least" };

/** The step in words, for people who read a saved workspace. */
export function describeStep(s: StepDraft): string {
  const list = "columns" in s ? s.columns.join(", ") : "";
  switch (s.type) {
    case "DROP_MISSING": return `Leave out rows without a value in ${list}`;
    case "IMPUTE": return `Fill missing values in ${list} with the ${s.method === "MEAN" ? "mean" : "median"}`;
    case "WINSORIZE": return `Limit ${list} to the ${ordinal(s.lower)} to ${ordinal(s.upper)} percentile`;
    case "LOG1P": return `Make ${s.columns.map(logName).join(", ")}, the log of 1 + ${s.columns.length === 1 ? list : "each"}`;
    case "REVERSE_SCORE": return `Reverse the scores of ${list} (${s.min} becomes ${s.max})`;
    case "COMPUTE_SCALE": return `Make ${s.into}, the ${s.method === "SUM" ? "sum" : "mean"} of ${list}${s.method === "MEAN" && s.atLeast && s.atLeast < s.columns.length ? `, for rows with at least ${s.atLeast} of them` : ""}`;
    case "FILTER_ROWS": return `Keep rows where ${s.column} ${OPERATOR_TEXT[s.operator]} ${s.value}`;
  }
}
