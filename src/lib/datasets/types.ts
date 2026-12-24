export const SCALES = ["NOMINAL", "ORDINAL", "CONTINUOUS"] as const;
/** What a variable measures. It decides which tests are allowed, so it is stored with the data and not guessed twice. */
export type Scale = (typeof SCALES)[number];

export type Summary = {
  missing: number;
  /** Continuous variables, and the mean of a numeric ordinal one. */
  mean?: number; sd?: number; min?: number; q1?: number; median?: number; q3?: number; max?: number; skew?: number;
  histogram?: { from: number; to: number; counts: number[] };
  /** Nominal and ordinal variables: up to twelve categories with their counts. */
  unique?: number; counts?: [string, number][];
};

export type Variable = {
  name: string;
  label: string;
  type: "INTEGER" | "DOUBLE" | "VARCHAR";
  scale: Scale;
  role?: "ID" | "GROUP" | "OUTCOME";
  valueLabels?: Record<string, string>;
  /** The attitude a survey item is meant to measure. */
  construct?: string;
  /** Worded so that agreeing means less of the attitude. */
  reverse?: boolean;
  /** Values that stand for "no answer", such as 999. Applied before the first cleaning step. */
  missingCodes?: (string | number)[];
  /** Left out of the health check and, later, of the choice of variables for a test. */
  excluded?: boolean;
  summary: Summary;
};

export type Dataset = {
  slug: string; title: string; design: string; question: string; summary: string; notes: string[]; rowCount: number;
  files: { format: "csv" | "parquet"; path: string; bytes: number; sha256: string }[];
  variables: Variable[];
  preview: (string | number | null)[][];
};
