/**
 * Numbers the way APA 7 prints them: two decimals, a true minus sign, exact p values to three decimals, and no zero before
 * the point for values that cannot exceed 1. Indonesian text uses a decimal comma and keeps the zero.
 */
export type Language = "en" | "id";

function print(value: number, decimals: number, bounded: boolean, language: Language): string {
  const text = Math.abs(value).toFixed(decimals);
  const negative = value < 0 && Number(text) !== 0;
  const digits = language === "id" ? text.replace(".", ",") : bounded ? text.replace(/^0(?=\.)/, "") : text;
  return (negative ? "−" : "") + digits;
}

export function formatter(language: Language) {
  /** A statistic, estimate or effect size that can be larger than 1. */
  const n = (value: number, decimals = 2) => print(value, decimals, false, language);
  /** A correlation, proportion or reliability: never larger than 1. */
  const r = (value: number, decimals = 2) => print(value, decimals, true, language);
  const separator = language === "id" ? "; " : ", ";
  return {
    n, r,
    /** "*p* < .001" or "*p* = .004". A p value is never exactly 1 or 0, so the ends are written as limits. */
    p: (value: number) => (value < 0.001 ? `*p* < ${r(0.001, 3)}` : value > 0.9994 ? `*p* > ${r(0.999, 3)}` : `*p* = ${r(value, 3)}`),
    /** The same without its name, for a column headed *p*. */
    pCell: (value: number) => (value < 0.001 ? `< ${r(0.001, 3)}` : value > 0.9994 ? `> ${r(0.999, 3)}` : r(value, 3)),
    ci: (low: number, high: number, bounded = false) => `[${(bounded ? r : n)(low)}${separator}${(bounded ? r : n)(high)}]`,
    /** Whole numbers with separators between thousands. */
    count: (value: number) => new Intl.NumberFormat(language === "id" ? "id-ID" : "en-US", { maximumFractionDigits: 0 }).format(value),
  };
}
export type Formatter = ReturnType<typeof formatter>;
