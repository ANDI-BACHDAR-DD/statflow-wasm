import { formatter, type Language } from "@/lib/stats/format";

/** Two decimals, or as many as it takes to see two digits of the scale the number lives on. */
export function digits(scale: number) {
  const size = Math.abs(scale);
  return !(size > 0) || !Number.isFinite(size) || size >= 0.1 ? 2 : Math.min(8, 1 - Math.floor(Math.log10(size)));
}

/** The ways a result writes its numbers, in the tables as well as in the paragraphs of either language. */
export function numbers(language: Language) {
  const f = formatter(language);
  const large = (v: number) => (Math.abs(v) >= 100_000 ? `${v < 0 ? "−" : ""}${f.count(Math.abs(v))}` : undefined);
  const on = (scale: number) => (v: number | undefined) => (v === undefined ? "–" : large(v) ?? f.n(v, digits(scale)));
  return {
    ...f, on,
    range: (low: number | undefined, high: number | undefined, show: (v: number | undefined) => string) => (low === undefined ? "–" : `[${show(low)}${language === "id" ? "; " : ", "}${show(high)}]`),
    statistic: (v: number) => large(v) ?? f.n(v),
    df: (v: number) => (Number.isInteger(v) ? String(v) : f.n(v)),
    percent: (v: number) => `${f.n(v * 100, v > 0.1 && v < 0.9 ? 0 : 1)}%`,
    /** An odds ratio near 1 needs more decimals, because it is for one unit of a predictor that may run into the hundreds. Its interval gets as many. */
    ratio: (v: number, near = v) => (v > 9999 ? `> ${f.count(9999)}` : f.n(v, Math.abs(near - 1) < 0.0995 && Math.abs(near - 1) > 1e-9 ? Math.min(5, digits(near - 1)) : near < 0.1 ? 3 : 2)),
  };
}
