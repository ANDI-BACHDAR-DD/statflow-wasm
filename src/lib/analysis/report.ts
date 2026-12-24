import { DESIGNS } from "@/lib/stats/tests/power";
import type { Values } from "@/lib/stats/tests/types";
import type { AssumptionCheck, Figure, Markup, ResultTable } from "@/lib/stats/types";
import type { Extras } from "./compute";
import { numbers } from "./numbers";
import type { Named, Prepared, Term } from "./prepare";

const en = numbers("en");

export const TESTS = {
  student: "Student’s *t* test", welch: "Welch’s *t* test", "mann-whitney": "Mann–Whitney *U* test",
  anova: "One-way ANOVA", "welch-anova": "Welch’s ANOVA", kruskal: "Kruskal–Wallis test",
  "paired-t": "Paired *t* test", wilcoxon: "Wilcoxon signed-rank test",
  pearson: "Pearson’s *r*", spearman: "Spearman’s *ρ*",
  ols: "Usual standard errors", hc3: "Robust standard errors (HC3)",
} as const;
export type TestName = keyof typeof TESTS;

/** What the assumption guard says about the test that is shown, and what it would use instead. */
export type Advice = { status: "OK" | "BETTER" | "UNSAFE"; title: Markup; text: Markup; use?: TestName };
export type Report = { title: string; test?: TestName; choices: TestName[]; advice?: Advice; headline: Markup; checks: AssumptionCheck[]; tables: ResultTable[]; figure?: Figure; figureNote?: string; /** Figures that check an assumption. */ more?: Figure[]; notes: string[] };

// Numbers --------------------------------------------------------------------------------------------------------------

const { on, range, statistic, df, percent, ratio } = en;
export const significant = (p: number) => p < 0.05;
const list = (words: string[]) => (words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`);
const plural = (n: number, one: string, many = `${one}s`) => `${en.count(n)} ${n === 1 ? one : many}`;

// Rules ----------------------------------------------------------------------------------------------------------------

/**
 * Whether a mean can be tested although the data is not normal. A small p of the Shapiro–Wilk test is not enough to
 * decide: with many cases it finds deviations that do no harm. What counts is whether the sample is large enough for its
 * skew, and Cochran's rule says that takes 25 times the squared skewness, and never fewer than 30.
 */
export function normality(n: number, skew: number, p: number | undefined): AssumptionCheck["status"] {
  const enough = n >= Math.max(30, 25 * skew * skew);
  if (p === undefined) return enough ? "MET" : "VIOLATED";
  return p >= 0.05 ? "MET" : enough ? "WARNING" : "VIOLATED";
}
function normalityCheck(label: string, n: number, skew: number, w: number | undefined, p: number | undefined): AssumptionCheck {
  const status = normality(n, skew, p);
  const shape = `Skewness = ${en.n(skew)}`;
  return {
    label, status, result: p === undefined ? `${shape}, *n* = ${en.count(n)}` : `Shapiro–Wilk *W* = ${en.r(w!)}, ${en.p(p)}. ${shape}`,
    meaning: status === "MET" ? (p === undefined ? "With this many cases the shape hardly matters for a mean." : "No sign that the values deviate from a normal distribution.")
      : status === "WARNING" ? `Not exactly normal, but ${en.count(n)} cases are enough for this much skew.`
      : n < 30 ? "Not normal, and there are too few cases for that not to matter." : `So skewed that ${en.count(n)} cases are too few. A mean does not describe a typical case here.`,
  };
}
/** A test of means and a test of ranks can disagree. That is worth knowing, whichever of them is reported. */
const disagreement = (means: number, ranks: number): string[] => (significant(means) === significant(ranks) ? [] : [`The test of the means and the test of the ranks disagree (${en.p(means).replaceAll("*", "")} and ${en.p(ranks).replaceAll("*", "")}). They ask different questions: whether the average differs, and whether a typical case does. Look at the figure before you decide which one you need.`]);
/** Judged as it is printed: a *d* of 0.496 is shown as 0.50 and counts as medium. */
export const effectWord = (size: number, [small, medium, big]: [number, number, number]) => { const shown = Math.round(Math.abs(size) * 100) / 100; return shown >= big ? "large" : shown >= medium ? "medium" : shown >= small ? "small" : "very small"; };
const collinear = (values: Values, terms: Term[]): AssumptionCheck[] => {
  if (terms.length < 2) return [];
  const worst = terms.map((t, i) => ({ t, v: values[`vif_${i + 1}`]! })).reduce((a, b) => (b.v > a.v ? b : a));
  return [{ label: "No multicollinearity", result: `Highest VIF = ${statistic(worst.v)} (${worst.t.label})`, status: worst.v >= 10 ? "VIOLATED" : worst.v >= 5 ? "WARNING" : "MET", meaning: worst.v >= 5 ? "This predictor can largely be calculated from the others, so their effects cannot be told apart. Leave one of them out." : "The predictors overlap little." }];
};

type Of<K extends Prepared["kind"]> = Extract<Prepared, { kind: K }>;
type Part = Omit<Report, "notes" | "choices"> & { choices?: TestName[]; notes?: string[] };

// Compare groups -------------------------------------------------------------------------------------------------------

function compare(p: Of<"compare">, v: Values, extras: Extras, asked?: TestName): Part {
  const k = p.levels.length;
  const at = (name: string, i: number) => v[`${name}_${i}`]!;
  const groups = p.levels.map((name, i) => ({ name, n: at("n", i), mean: at("mean", i), sd: at("sd", i), median: at("median", i) }));
  const show = on(Math.max(...groups.map((g) => g.sd)));
  const normal = groups.map((g, i) => normalityCheck(`Normal distribution, ${g.name}`, g.n, at("skew", i), v[`w_${i}`], v[`wp_${i}`]));
  const uneven = significant(v.levene_p!);
  const [parametric, unequal, ranks] = k === 2 ? (["student", "welch", "mann-whitney"] as const) : (["anova", "welch-anova", "kruskal"] as const);
  const bad = normal.filter((c) => c.status === "VIOLATED").length;
  const best: TestName = p.outcome.ordinal || bad ? ranks : uneven ? unequal : parametric;
  const test: TestName = asked && ([parametric, unequal, ranks] as TestName[]).includes(asked) ? asked : p.outcome.ordinal ? ranks : parametric;

  const reasons = [
    ...(p.outcome.ordinal ? [`${p.outcome.name} is ordinal, and its categories need not be equally far apart`] : []),
    ...(bad ? [bad === k ? `the outcome is too skewed in ${k === 2 ? "both" : "all"} groups` : `the outcome is too far from normal in ${list(groups.filter((_, i) => normal[i]!.status === "VIOLATED").map((g) => g.name))}`] : []),
    ...(uneven && test === parametric ? ["the groups do not vary equally"] : []),
  ];
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  const advice: Advice = test === best || (test === unequal && best === parametric)
    ? { status: "OK", title: `${TESTS[test]} fits this data`, text: test === ranks ? `${cap(list(reasons))}, so the groups are compared by rank. Extreme values cannot decide the result.` : test === unequal ? (uneven ? "It does not assume that the groups vary equally, and they do not." : "It does not assume that the groups vary equally. Here they do, so Student’s version would give nearly the same answer.") : "Its assumptions hold, or the sample is large enough for the deviations that were found." }
    : test === ranks
      ? { status: "BETTER", title: `${TESTS[best]} would be more precise`, text: "Comparing ranks is allowed here. The assumptions for comparing means hold too, and that test finds a difference more easily and says how large it is.", use: best }
      : { status: "UNSAFE", title: `${TESTS[test]} is not safe here`, text: `${cap(list(reasons))}. ${best === ranks ? `The ${TESTS[best]} compares ranks and does not need that assumption.` : `${TESTS[best]} does not need that assumption.`}`, use: best };

  const describe: ResultTable = {
    title: `${p.outcome.label} by ${p.by.name}`, columns: ["Group", "*n*", "*M*", "*SD*", "*Mdn*", "*IQR*"],
    rows: groups.map((g, i) => [g.name, en.count(g.n), show(g.mean), show(g.sd), show(g.median), `${show(at("q1", i))} to ${show(at("q3", i))}`]),
  };
  /** The pairs that differ, the clearest first. With two groups the bracket also says when they do not. */
  function brackets(chosen: TestName): { a: number; b: number; label: string }[] {
    if (k === 2) return [{ a: 0, b: 1, label: stars(chosen === ranks ? v.u_p! : chosen === unequal ? v.welch_p! : v.t_p!) || "ns" }];
    const key = chosen === ranks ? "dunn_p" : chosen === unequal ? "gh_p" : "tukey_p";
    return p.levels.flatMap((_, a) => p.levels.slice(a + 1).map((_x, i) => ({ a, b: a + 1 + i, p: v[`${key}_${a}_${a + 1 + i}`]! }))).filter((x) => significant(x.p)).sort((x, y) => x.p - y.p).slice(0, 5).map((x) => ({ a: x.a, b: x.b, label: stars(x.p) }));
  }
  const checks = [...normal, { label: "Equal variances", result: `Levene *F*(${k - 1}, ${groups.reduce((a, g) => a + g.n, 0) - k}) = ${en.n(v.levene!)}, ${en.p(v.levene_p!)}`, status: uneven ? "VIOLATED" as const : "MET" as const, meaning: uneven ? "One group is spread out more than another. Student’s test and the usual ANOVA then misjudge the uncertainty." : "The groups vary about equally." }];
  const figure: Figure | undefined = extras.cloud && { kind: "raincloud", axis: p.outcome.label, from: extras.cloud.from, to: extras.cloud.to, groups: extras.cloud.groups.map((g, i) => ({ name: p.levels[i]!, ...g })), brackets: brackets(test) };
  const disagree = k === 2 ? disagreement(uneven ? v.welch_p! : v.t_p!, v.u_p!) : disagreement(uneven ? v.welch_fp! : v.f_p!, v.h_p!);
  const more: Figure[] = extras.normal ? [{ kind: "qq", of: p.outcome.label, groups: extras.normal.map((g, i) => ({ name: p.levels[i]!, ...g })) }] : [];
  const shared = { more, notes: disagree, title: `${p.outcome.label}, compared by ${p.by.name}`, test, choices: [parametric, unequal, ranks], advice, checks, ...(figure && { figure }), ...(extras.cloud?.trimmed && { figureNote: "The outermost 0.5% at each end is not drawn." }) };
  const verdict = (name: TestName) => (name === ranks ? "Met" : p.outcome.ordinal || bad || (name === parametric && uneven) ? "Violated" : "Met");

  if (k === 2) {
    const [a, b] = groups as [typeof groups[0], typeof groups[0]];
    const lines: Record<string, string[]> = {
      student: [`*t*(${v.t_df}) = ${en.n(v.t!)}`, en.pCell(v.t_p!)], welch: [`*t*(${df(v.welch_df!)}) = ${en.n(v.welch_t!)}`, en.pCell(v.welch_p!)], "mann-whitney": [`*U* = ${en.n(v.u!, v.u! % 1 ? 1 : 0)}`, en.pCell(v.u_p!)],
    };
    const byRank = test === "mann-whitney";
    const pValue = byRank ? v.u_p! : test === "welch" ? v.welch_p! : v.t_p!;
    const [low, high] = byRank ? [v.shift_low, v.shift_high] : test === "welch" ? [v.welch_low, v.welch_high] : [v.diff_low, v.diff_high];
    const detail: ResultTable = byRank
      ? { title: "Mann–Whitney *U* test", columns: ["Comparison", "*U*", "*p*", "Rank-biserial *r*", "95% CI", "Shift", "95% CI"], rows: [[`${a.name} − ${b.name}`, en.n(v.u!, v.u! % 1 ? 1 : 0), en.pCell(v.u_p!), en.r(v.rb!), en.ci(v.rb_low!, v.rb_high!, true), show(v.shift), range(low, high, show)]], note: `The shift is the Hodges–Lehmann estimate, the median of all differences between a case of one group and a case of the other. *p* is ${v.u_exact ? "exact" : "from the normal approximation, corrected for ties and continuity"}.${v.shift === undefined ? " With this many cases the shift is not calculated." : ""}` }
      : { title: `${TESTS[test]}`, columns: ["Comparison", "Difference", "95% CI", "*t*", "*df*", "*p*", "Cohen’s *d*", "95% CI"], rows: [[`${a.name} − ${b.name}`, show(v.diff), range(low, high, show), en.n(test === "welch" ? v.welch_t! : v.t!), df(test === "welch" ? v.welch_df! : v.t_df!), en.pCell(pValue), en.n(v.d!), en.ci(v.d_low!, v.d_high!)]], note: `Hedges’ *g*, corrected for small samples, is ${en.n(v.g!)}.` };
    const words = byRank ? effectWord(v.rb!, [0.1, 0.3, 0.5]) : effectWord(v.d!, [0.2, 0.5, 0.8]);
    const which = byRank ? "median" : "mean";
    const values = byRank ? `${show(a.median)} for ${a.name} and ${show(b.median)} for ${b.name}` : `${show(a.mean)} for ${a.name} and ${show(b.mean)} for ${b.name}`;
    return { ...shared,
      headline: significant(pValue) ? `The groups differ, ${en.p(pValue)}. The ${which} is ${values}, and the difference is ${words} by the usual rule of thumb.` : `No difference was shown, ${en.p(pValue)}. The ${which} is ${values}.${low === undefined ? "" : ` That does not prove the groups are equal: differences from ${show(low)} to ${show(high)} are compatible with the data.`}`,
      tables: [describe, detail, { title: "The same comparison with all three tests", columns: ["Test", "Statistic", "*p*", "Assumptions"], rows: [parametric, unequal, ranks].map((name) => [TESTS[name], ...lines[name]!, verdict(name)]) }],
    };
  }

  const byRank = test === "kruskal";
  const pValue = byRank ? v.h_p! : test === "welch-anova" ? v.welch_fp! : v.f_p!;
  const pairs = p.levels.flatMap((x, i) => p.levels.slice(i + 1).map((y, j) => ({ name: `${x} − ${y}`, key: `${i}_${i + 1 + j}` })));
  const f = (name: string, key: string) => v[`${name}_${key}`]!;
  const after: ResultTable = byRank
    ? { title: "Every pair of groups (Dunn’s test)", columns: ["Comparison", "*z*", "*p*"], rows: pairs.map((x) => [x.name, en.n(f("dunn_z", x.key)), en.pCell(f("dunn_p", x.key))]), note: "The *p* values are adjusted for the number of pairs with Holm’s method." }
    : { title: `Every pair of groups (${test === "anova" ? "Tukey’s HSD" : "Games–Howell"})`, columns: ["Comparison", "Difference", "95% CI", "*p*"], rows: pairs.map((x) => { const prefix = test === "anova" ? "tukey" : "gh"; return [x.name, show(f("tukey", x.key)), range(f(`${prefix}_low`, x.key), f(`${prefix}_high`, x.key), show), en.pCell(f(`${prefix}_p`, x.key))]; }), note: "The *p* values and intervals are adjusted for the number of pairs." };
  const differing = pairs.filter((x) => significant(f(byRank ? "dunn_p" : test === "anova" ? "tukey_p" : "gh_p", x.key)));
  if (!significant(pValue)) after.note += " The test for all groups together found nothing, so a single pair that stands out is weak evidence.";
  return { ...shared,
    headline: significant(pValue) ? `At least one group differs from another, ${en.p(pValue)}. ${differing.length ? `${plural(differing.length, "pair")} of ${pairs.length} ${differing.length === 1 ? "differs" : "differ"} when compared one by one.` : "No single pair differs clearly enough on its own."} ${byRank ? `The effect is ${effectWord(v.eps2!, [0.01, 0.06, 0.14])}, *ε*² = ${en.r(v.eps2!)}.` : `The groups explain ${percent(v.eta2!)} of the variation in the outcome, a ${effectWord(v.eta2!, [0.01, 0.06, 0.14])} effect.`}` : `No difference between the groups was shown, ${en.p(pValue)}. That does not prove that they are equal.`,
    tables: [describe, { title: "The same comparison with all three tests", columns: ["Test", "Statistic", "*p*", "Effect size", "Assumptions"], rows: [
      [TESTS.anova, `*F*(${v.df1}, ${v.df2}) = ${en.n(v.f!)}`, en.pCell(v.f_p!), `*η*² = ${en.r(v.eta2!)}, 95% CI ${en.ci(v.eta2_low!, v.eta2_high!, true)}`, verdict("anova")],
      [TESTS["welch-anova"], `*F*(${v.df1}, ${df(v.welch_df2!)}) = ${en.n(v.welch_f!)}`, en.pCell(v.welch_fp!), `*ω*² = ${en.r(Math.max(0, v.omega2!))}`, verdict("welch-anova")],
      [TESTS.kruskal, `*H*(${v.df1}) = ${en.n(v.h!)}`, en.pCell(v.h_p!), `*ε*² = ${en.r(v.eps2!)}`, verdict("kruskal")],
    ] }, after],
  };
}

function paired(p: Of<"paired">, v: Values, extras: Extras, asked?: TestName): Part {
  const show = on(Math.max(v.sd_a!, v.sd_b!));
  const ordinal = p.a.ordinal || p.b.ordinal;
  const normal = normalityCheck("Normal distribution of the differences", v.n!, v.skew!, v.w, v.wp);
  const bad = normal.status === "VIOLATED";
  const best: TestName = ordinal || bad ? "wilcoxon" : "paired-t";
  const test: TestName = asked === "paired-t" || asked === "wilcoxon" ? asked : ordinal ? "wilcoxon" : "paired-t";
  const reason = ordinal ? "The measurements are ordinal, and their categories need not be equally far apart." : "The differences are too far from normal for this number of cases.";
  const advice: Advice = test === best ? { status: "OK", title: `${TESTS[test]} fits this data`, text: test === "wilcoxon" ? `${reason} This test compares the ranks of the differences.` : "Only the differences have to be normal, not the measurements themselves, and they are close enough." }
    : test === "wilcoxon" ? { status: "BETTER", title: `${TESTS[best]} would be more precise`, text: "Comparing ranks is allowed here. The differences are close enough to normal for a test of the mean, which says how large the change is.", use: best }
    : { status: "UNSAFE", title: `${TESTS[test]} is not safe here`, text: `${reason} The ${TESTS[best]} compares ranks and does not need that assumption.`, use: best };
  const byRank = test === "wilcoxon";
  const pValue = byRank ? v.v_p! : v.p!;
  const values = byRank ? `${show(v.median_b)} to ${show(v.median_a)}` : `${show(v.mean_b)} to ${show(v.mean_a)}`;
  const change = `${p.a.name} − ${p.b.name}`;
  return {
    title: `${p.a.label}, compared with ${p.b.name}`, test, choices: ["paired-t", "wilcoxon"], advice,
    headline: significant(pValue) ? `The measurements differ, ${en.p(pValue)}. The ${byRank ? "median" : "mean"} went from ${values}.` : `No change was shown, ${en.p(pValue)}. The ${byRank ? "median" : "mean"} went from ${values}.${byRank ? "" : ` Changes from ${show(v.low)} to ${show(v.high)} are compatible with the data.`}`,
    notes: v.v_p === undefined ? [] : disagreement(v.p!, v.v_p),
    checks: [normal, ...(v.moved !== undefined && v.moved < v.n! ? [{ label: "Cases that changed", result: `${en.count(v.moved)} of ${en.count(v.n!)}`, status: "MET" as const, meaning: "Wilcoxon’s test leaves out the cases without any change." }] : [])],
    tables: [
      { title: "The two measurements", columns: ["Measurement", "*n*", "*M*", "*SD*", "*Mdn*"], rows: [[p.b.label, en.count(v.n!), show(v.mean_b), show(v.sd_b), show(v.median_b)], [p.a.label, en.count(v.n!), show(v.mean_a), show(v.sd_a), show(v.median_a)]] },
      { title: "The change, with both tests", columns: ["Test", "Statistic", "*p*", "Effect size", "95% CI", "Assumptions"], rows: [
        [TESTS["paired-t"], `*t*(${v.df}) = ${en.n(v.t!)}`, en.pCell(v.p!), `*d*z = ${en.n(v.dz!)}`, en.ci(v.dz_low!, v.dz_high!), bad || ordinal ? "Violated" : "Met"],
        ...(v.v === undefined ? [] : [[TESTS.wilcoxon, `*V* = ${en.n(v.v, v.v % 1 ? 1 : 0)}`, en.pCell(v.v_p!), `Rank-biserial *r* = ${en.r(v.rb!)}`, en.ci(v.rb_low!, v.rb_high!, true), "Met"]]),
      ], note: `${change}: mean difference ${show(v.diff)}, 95% CI ${range(v.low, v.high, show)}, median difference ${show(v.median_diff)}.` },
    ],
    ...(extras.cloud && { figure: { kind: "raincloud" as const, axis: "Value", from: extras.cloud.from, to: extras.cloud.to, groups: [p.a, p.b].map((m, i) => ({ name: m.name, ...extras.cloud!.groups[i]! })), brackets: [{ a: 0, b: 1, label: stars(pValue) || "ns" }] } }),
    ...(extras.normal && { more: [{ kind: "qq" as const, of: change, groups: [{ name: "Difference", ...extras.normal[0]! }] }] }),
  };
}

// Relationships --------------------------------------------------------------------------------------------------------

/** An asterisk that is not the sign for italics. */
const STAR = "∗";
export const stars = (p: number) => (p < 0.001 ? STAR.repeat(3) : p < 0.01 ? STAR.repeat(2) : p < 0.05 ? STAR : "");

function correlation(p: Of<"correlation">, v: Values, asked?: TestName): Part {
  const x = p.variables;
  const pairs = x.flatMap((a, i) => x.slice(i + 1).map((b, j) => ({ a, b, key: `${i}_${i + 1 + j}` }))).filter((q) => v[`r_${q.key}`] !== undefined);
  const ordinal = x.filter((c) => c.ordinal);
  const skewed = x.filter((c) => Math.abs(c.skew ?? 0) > 2);
  const apart = pairs.filter((q) => Math.abs(v[`r_${q.key}`]! - v[`rho_${q.key}`]!) > 0.1);
  const best: TestName = ordinal.length || skewed.length || apart.length ? "spearman" : "pearson";
  const test: TestName = asked === "spearman" || asked === "pearson" ? asked : ordinal.length ? "spearman" : "pearson";
  const gap = Math.max(0, ...pairs.map((q) => Math.abs(v[`r_${q.key}`]! - v[`rho_${q.key}`]!)));
  const why = ordinal.length ? `${list(ordinal.slice(0, 3).map((c) => c.name))}${ordinal.length > 3 ? " and others" : ""} ${ordinal.length === 1 ? "is" : "are"} ordinal.` : skewed.length ? `${list(skewed.slice(0, 3).map((c) => c.name))} ${skewed.length === 1 ? "is" : "are"} strongly skewed, so a few cases can decide Pearson’s coefficient.` : `For ${apart[0]?.a.name} and ${apart[0]?.b.name} the two coefficients are more than .10 apart, a sign of a curve or of outliers.`;
  const advice: Advice = test === best ? { status: "OK", title: `${TESTS[test]} fits this data`, text: test === "spearman" ? `${why} Ranks are not affected by that.` : "No variable is strongly skewed, and comparing ranks gives nearly the same picture." }
    : test === "spearman" ? { status: "BETTER", title: "Pearson’s *r* would be more precise", text: "No variable is strongly skewed, so the values themselves can be used, and not only their ranks.", use: best }
    : !ordinal.length && !skewed.length ? { status: "BETTER", title: "Look at Spearman’s *ρ* as well", text: why, use: best }
    : { status: "UNSAFE", title: "Pearson’s *r* can mislead here", text: `${why} Spearman’s *ρ* uses ranks and is not affected by that.`, use: best };
  const key = test === "pearson" ? { r: "r", p: "p", low: "low", high: "high" } : { r: "rho", p: "rho_p", low: "rho_low", high: "rho_high" };
  const get = (name: keyof typeof key, pair: string) => v[`${key[name]}_${pair}`]!;
  const ranked = [...pairs].sort((a, b) => Math.abs(get("r", b.key)) - Math.abs(get("r", a.key)));
  const strongest = ranked[0];
  const hits = pairs.filter((q) => significant(get("p", q.key))).length;
  const symbol = test === "pearson" ? "*r*" : "*ρ*";
  return {
    title: `Correlation of ${x.length} variables`, test, choices: ["pearson", "spearman"], advice,
    headline: strongest ? `The strongest relationship is between ${strongest.a.name} and ${strongest.b.name}, ${symbol} = ${en.r(get("r", strongest.key))}, ${en.p(get("p", strongest.key))}. ${plural(hits, "pair")} of ${pairs.length} ${hits === 1 ? "is" : "are"} below .05${pairs.length > 5 ? `, and about ${en.count(Math.max(1, Math.round(pairs.length * 0.05)))} would be by chance alone` : ""}.` : "No pair of variables has enough rows in common.",
    checks: [{ label: "No strong skew", result: skewed.length ? `Beyond ±2: ${list(skewed.map((c) => c.name))}` : "All within ±2", status: skewed.length ? (test === "pearson" ? "VIOLATED" : "WARNING") : "MET", meaning: skewed.length ? "A few extreme cases weigh more than all others together." : "No variable has a few cases that decide everything." },
      { label: "Pearson and Spearman agree", result: `Largest gap = ${en.r(gap)}`, status: gap > 0.1 ? "WARNING" : "MET", meaning: gap > 0.1 ? "A relationship may be curved, or outliers may pull one of the coefficients." : "The relationships look straight, and no outlier decides them." }],
    tables: [
      { title: `Matrix of ${test === "pearson" ? "Pearson’s *r*" : "Spearman’s *ρ*"}`, columns: ["Variable", ...x.slice(0, -1).map((_, i) => String(i + 1))], rows: x.map((c, i) => [`${i + 1}. ${c.name}`, ...x.slice(0, -1).map((_, j) => (j < i && v[`${key.r}_${j}_${i}`] !== undefined ? `${en.r(get("r", `${j}_${i}`))}${stars(get("p", `${j}_${i}`))}` : j === i ? "—" : ""))]), note: `${STAR} *p* < .05, ${STAR}${STAR} *p* < .01, ${STAR}${STAR}${STAR} *p* < .001. Not adjusted for the number of pairs.` },
      { title: "Every pair, the strongest first", columns: ["Pair", "*n*", symbol, "95% CI", "*p*"], rows: ranked.slice(0, 45).map((q) => [`${q.a.name}, ${q.b.name}`, en.count(v[`n_${q.key}`]!), en.r(get("r", q.key)), en.ci(get("low", q.key), get("high", q.key), true), en.pCell(get("p", q.key))]), note: `Each pair uses the rows where both are known.${ranked.length > 45 ? ` The ${ranked.length - 45} weakest pairs are only in the matrix.` : ""} A correlation does not say what causes what.${p.used >= 5000 ? " With this many rows, even a relationship too weak to matter has a small *p* value." : ""}` },
    ],
    figure: { kind: "heatmap", symbol, labels: x.map((c) => c.name), rows: x.map((_, i) => x.slice(0, i).map((_x, j) => { const pair = `${j}_${i}`; return v[`${key.r}_${pair}`] === undefined ? null : { r: Number(get("r", pair).toFixed(4)), stars: stars(get("p", pair)) }; })) },
  };
}

function linear(p: Of<"linear">, v: Values, extras: Extras, asked?: TestName): Part {
  const uneven = significant(v.bp_p!);
  const best: TestName = uneven ? "hc3" : "ols";
  const test: TestName = asked === "hc3" || asked === "ols" ? asked : "ols";
  const pre = test === "hc3" ? "hc_" : "";
  const get = (name: string, i: number) => v[`${pre}${name}_${i}`]!;
  const rows = ["Constant", ...p.terms.map((t) => t.label)];
  const advice: Advice = test === best || test === "hc3"
    ? { status: "OK", title: `${TESTS[test]} fit this data`, text: test === "hc3" ? (uneven ? "The residuals do not vary equally, and these standard errors take that into account." : "These standard errors are also right when the residuals vary unequally. Here they do not, so the usual ones would do.") : "The residuals vary about equally over the whole range of predictions." }
    : { status: "UNSAFE", title: "The usual standard errors are not safe here", text: "The residuals are spread out more for some predictions than for others, so the *p* values and intervals can be wrong. The coefficients stay the same.", use: "hc3" };
  const hits = p.terms.filter((_, i) => significant(get("p", i + 1)));
  const normal = normalityCheck("Normal residuals", v.n!, v.skew!, v.w, v.wp);
  const steps = v.dw! < 1.5 || v.dw! > 2.5;
  return {
    title: `What goes with ${p.outcome.label}`, test, choices: ["ols", "hc3"], advice,
    headline: `The model explains ${percent(v.r2!)} of the variation in ${p.outcome.name}, *F*(${v.df1}, ${v.df2}) = ${statistic(v.f!)}, ${en.p(v.f_p!)}. ${hits.length ? `${list(hits.slice(0, 5).map((t) => t.label))}${hits.length > 5 ? " and others" : ""} ${hits.length === 1 ? "contributes" : "contribute"} while the other predictors are held constant.` : "No single predictor contributes clearly on its own."}`,
    checks: [
      { label: "Equal spread of the residuals", result: `Breusch–Pagan χ²(${v.df1}) = ${statistic(v.bp!)}, ${en.p(v.bp_p!)}`, status: uneven ? (test === "hc3" ? "WARNING" : "VIOLATED") : "MET", meaning: uneven ? (test === "hc3" ? "They do not vary equally. The robust standard errors allow for it." : "They do not vary equally. Use robust standard errors.") : "No sign that some predictions are less certain than others." },
      { ...normal, meaning: normal.status === "VIOLATED" ? "The residuals are too far from normal for this number of rows. Try the log of the outcome." : normal.meaning },
      ...collinear(v, p.terms),
      { label: "Independent rows", result: `Durbin–Watson = ${en.n(v.dw!)}`, status: steps ? "WARNING" : "MET", meaning: steps ? "Rows next to each other resemble each other. If the same case or place appears in several rows, the *p* values are too small." : "Rows next to each other are no more alike than others. This only means something if the order of the rows does." },
      { label: "Enough rows", result: `${en.count(v.n!)} rows, ${plural(p.terms.length, "predictor")}`, status: v.n! >= 10 * p.terms.length + 20 ? "MET" : "WARNING", meaning: v.n! >= 10 * p.terms.length + 20 ? "More than ten for each predictor." : "Fewer than ten for each predictor. The model may describe chance." },
    ],
    tables: [
      { title: `Linear regression predicting ${p.outcome.label}`, columns: ["Predictor", "*b*", "*SE*", "95% CI", "*β*", "*t*", "*p*", ...(p.terms.length > 1 ? ["VIF"] : [])],
        rows: rows.map((label, i) => { const show = on(v[`se_${i}`]!); return [label, show(v[`b_${i}`]), show(get("se", i)), range(get("low", i), get("high", i), show), i ? en.n(v[`beta_${i}`]!) : "", en.n(get("t", i)), en.pCell(get("p", i)), ...(p.terms.length > 1 ? [i ? statistic(v[`vif_${i}`]!) : ""] : [])]; }),
        note: `*N* = ${en.count(v.n!)}. *R*² = ${en.r(v.r2!)}, adjusted *R*² = ${en.r(v.adj_r2!)}. ${test === "hc3" ? "Standard errors are robust to unequal variance (HC3). " : ""}${p.references.length ? `${p.references.join(". ")}.` : ""}`.trim() },
    ],
    ...(extras.spread && { figure: { kind: "residuals" as const, axis: p.outcome.label, ...extras.spread } }),
    ...(extras.normal && { more: [{ kind: "qq" as const, of: "Residuals", groups: [{ name: "Residuals", ...extras.normal[0]! }] }] }),
  };
}

function logistic(p: Of<"logistic">, v: Values, extras: Extras): Part {
  const fewer = Math.min(v.events!, v.n! - v.events!);
  const each = fewer / p.terms.length;
  const hits = p.terms.map((t, i) => ({ t, or: v[`or_${i + 1}`]!, p: v[`p_${i + 1}`]! })).filter((x) => significant(x.p));
  const cut = en.r(p.input.options.cut as number);
  return {
    title: `What goes with ${p.outcome.name}: ${p.event}`,
    headline: `Predicting “${p.event}”: ${hits.length ? `${list(hits.slice(0, 4).map((x) => `${x.t.label} (*OR* ${x.or > 9999 ? "> 9,999" : `= ${ratio(x.or)}`})`))}${hits.length > 4 ? " and others" : ""} ${hits.length === 1 ? "changes" : "change"} the odds.` : "no single predictor changes the odds clearly."} The model tells the two outcomes apart ${v.auc! >= 0.9 ? "very well" : v.auc! >= 0.8 ? "well" : v.auc! >= 0.7 ? "moderately well" : v.auc! >= 0.6 ? "poorly" : "hardly better than guessing"}, AUC = ${en.r(v.auc!)}.`,
    checks: [
      { label: "Enough cases of both outcomes", result: `${en.count(v.events!)} ${p.event}, ${en.count(v.n! - v.events!)} ${p.other}, ${plural(p.terms.length, "predictor")}`, status: each >= 10 ? "MET" : each >= 5 ? "WARNING" : "VIOLATED", meaning: each >= 10 ? "At least ten of the rarer outcome for each predictor." : "Fewer than ten of the rarer outcome for each predictor. Odds ratios come out too extreme. Use fewer predictors." },
      ...collinear(v, p.terms),
      { label: "No data leakage", result: `AUC = ${en.r(v.auc!, v.auc! > 0.985 ? 3 : 2)}`, status: v.auc! > 0.98 ? "WARNING" : "MET", meaning: v.auc! > 0.98 ? "Almost too good to be true. Check whether a predictor is recorded after the outcome." : "No predictor gives the outcome away." },
    ],
    tables: [
      { title: `Logistic regression predicting ${p.outcome.name} (${p.event})`, columns: ["Predictor", "*OR*", "95% CI", "*b*", "*SE*", "*z*", "*p*", ...(p.terms.length > 1 ? ["VIF"] : [])],
        rows: [...p.terms.map((t, i) => { const show = on(v[`se_${i + 1}`]!); return [t.label, ratio(v[`or_${i + 1}`]!), `[${ratio(v[`low_${i + 1}`]!, v[`or_${i + 1}`])}, ${ratio(v[`high_${i + 1}`]!, v[`or_${i + 1}`])}]`, show(v[`b_${i + 1}`]), show(v[`se_${i + 1}`]), en.n(v[`z_${i + 1}`]!), en.pCell(v[`p_${i + 1}`]!), ...(p.terms.length > 1 ? [statistic(v[`vif_${i + 1}`]!)] : [])]; }), ["Constant", "", "", on(v.se_0!)(v.b_0), on(v.se_0!)(v.se_0), en.n(v.z_0!), en.pCell(v.p_0!), ...(p.terms.length > 1 ? [""] : [])]],
        note: `*N* = ${en.count(v.n!)}, χ²(${v.df}) = ${statistic(v.chi2!)}, ${en.p(v.chi2_p!)}, McFadden’s *R*² = ${en.r(v.mcfadden!)}. An odds ratio is for one unit more of the predictor.${p.references.length ? ` ${p.references.join(". ")}.` : ""}` },
      { title: `Predictions at a cut-off of ${cut}`, columns: ["", `Predicted ${p.other}`, `Predicted ${p.event}`], rows: [[p.other, en.count(v.tn!), en.count(v.fp!)], [p.event, en.count(v.fn!), en.count(v.tp!)]], note: `Sensitivity ${en.r(v.sensitivity!)}, specificity ${en.r(v.specificity!)}. Measured on the data the model was fitted to, so new cases will do somewhat worse.` },
    ],
    ...(extras.roc && { figure: { kind: "roc" as const, auc: v.auc!, points: extras.roc } }),
  };
}
// Causes ---------------------------------------------------------------------------------------------------------------

function did(p: Of<"did">, v: Values): Part {
  const show = on(v.se!);
  const mean = on(v.se!);
  const [yes, no] = p.treated;
  const clusters = v.units;
  const trend = v.pre_p;
  const other = v.att! < 0 ? "lower" : "higher";
  return {
    title: `Effect of the change on ${p.outcome.label}`,
    headline: significant(v.p!) ? `After the change, the treated group is ${show(Math.abs(v.att!))} ${other} than it would have been if it had moved like the other group, ${en.p(v.p!)}, 95% CI ${range(v.att_low, v.att_high, show)}. This holds if both would have kept moving together.` : `No effect was shown, ${en.p(v.p!)}. The estimate is ${show(v.att)}, and effects from ${show(v.att_low)} to ${show(v.att_high)} are compatible with the data.`,
    checks: [
      trend === undefined
        ? { label: "Parallel trends before the change", result: "Cannot be checked", status: "WARNING", meaning: clusters === undefined ? "Choose the case and the period to compare the trends before the change." : "There is only one period before the change." }
        : { label: "Parallel trends before the change", result: `Difference in slope = ${on(Math.abs(v.pre_slope! / v.pre_t!))(v.pre_slope)}, *t*(${v.df}) = ${en.n(v.pre_t!)}, ${en.p(trend)}`, status: significant(trend) ? "VIOLATED" : "MET", meaning: significant(trend) ? "The groups were already moving apart or together, so the estimate mixes that with the effect of the change." : "The groups moved together. This supports the method, but cannot prove that they would have kept doing so." },
      { label: "One date of change", result: p.oneDate ? "The same for all" : "Differs between cases", status: p.oneDate ? "MET" : "VIOLATED", meaning: p.oneDate ? "Every case has its “after” from the same period on." : "With several dates, this estimate mixes early and late effects, and can even get the sign wrong. It needs a method for staggered dates." },
      clusters === undefined
        ? { label: "Independent rows", result: "No case was chosen", status: "WARNING", meaning: "Every row is taken for a different case. If the same ones were measured several times, choose what identifies them, or the uncertainty is understated." }
        : { label: "Enough cases", result: `${en.count(clusters)} cases, ${en.count(v.units_treated!)} of them treated`, status: clusters >= 40 ? "MET" : "WARNING", meaning: clusters >= 40 ? "Standard errors clustered by case are reliable from about 40." : "Standard errors clustered by case are reliable from about 40. With fewer, they tend to be too small." },
    ],
    tables: [
      { title: `${p.outcome.label} before and after the change`, columns: ["Group", "Before", "After", "Change"], rows: [[yes, 1], [no, 0]].map(([name, t]) => [`Treated: ${name}`, mean(v[`mean_${t}_0`]), mean(v[`mean_${t}_1`]), mean(v[`mean_${t}_1`]! - v[`mean_${t}_0`]!)]) },
      { title: clusters === undefined ? "Difference between the changes" : "Two-way fixed-effects estimate", columns: ["Term", "*b*", "*SE*", "95% CI", "*t*", "*p*"], rows: [["Treated × after (ATT)", show(v.att), show(v.se), range(v.att_low, v.att_high, show), en.n(v.t!), en.pCell(v.p!)]], note: clusters === undefined ? `${en.count(v.n!)} rows. Standard errors are robust to unequal variance (HC1).` : `${en.count(v.n!)} rows, with a level for each of the ${en.count(clusters)} cases and ${p.periods.length} periods. Standard errors are clustered by ${p.unit?.name ?? "case"}.` },
    ],
    ...(p.change > 0 && p.periods.length > 1 && { figure: { kind: "trends" as const, axis: p.outcome.label, periods: p.periods, change: p.change, event: "Change", series: [{ name: "Treated", values: p.means.treated }, { name: "Others", values: p.means.others }] } }),
  };
}

function psm(p: Of<"psm">, v: Values): Part {
  const show = on(v.se!);
  const covariates = p.terms.map((t, i) => ({ label: t.label, before: v[`smd_before_${i}`]!, after: v[`smd_after_${i}`]! }));
  const worst = covariates.reduce((a, b) => (Math.abs(b.after) > Math.abs(a.after) ? b : a));
  const off = Math.abs(worst.after);
  const share = v.pairs! / v.treated!;
  const what = p.change ? `change in ${p.outcome.name}` : p.outcome.name;
  return {
    title: `Effect on ${p.outcome.label}, with matched cases`,
    headline: `${significant(v.p!) ? `Treated cases have a ${show(Math.abs(v.att!))} ${v.att! < 0 ? "lower" : "higher"} ${what} than similar untreated ones, ${en.p(v.p!)}.` : `No effect was shown, ${en.p(v.p!)}. The estimate is ${show(v.att)}, 95% CI ${range(v.att_low, v.att_high, show)}.`} Without matching, the difference would have been ${show(v.naive)}.`,
    checks: [
      { label: "Balance after matching", result: `Largest standardized difference = ${en.n(off)} (${worst.label})`, status: off <= 0.1 ? "MET" : off <= 0.25 ? "WARNING" : "VIOLATED", meaning: off <= 0.1 ? "The matched groups are alike in everything they were matched on." : "The matched groups still differ in this. Part of the estimate may come from it." },
      { label: "Common support", result: `${en.count(v.pairs!)} of ${en.count(v.treated!)} treated cases matched`, status: share >= 0.9 ? "MET" : share >= 0.5 ? "WARNING" : "VIOLATED", meaning: share >= 0.9 ? "Nearly every treated case has a similar untreated one." : "The others are unlike any untreated case. The estimate says nothing about them." },
      { label: "No unmeasured confounders", result: "Cannot be tested", status: "WARNING", meaning: "Matching balances only what was measured. Something else may still explain the difference." },
    ],
    tables: [
      { title: `Effect on the treated: ${what}`, columns: ["Estimate", "Pairs", "ATT", "95% CI", "*t*", "*p*"], rows: [["Matched pairs", en.count(v.pairs!), show(v.att), range(v.att_low, v.att_high, show), en.n(v.t!), en.pCell(v.p!)]], note: `1:1 nearest neighbour on the logit of the propensity score, without replacement, within 0.2 standard deviations. Paired *t* test with ${v.pairs! - 1} degrees of freedom. The uncertainty of the score itself is not included.` },
      { title: "Standardized mean differences before and after matching", columns: ["Covariate", "Before", "After"], rows: covariates.map((c) => [c.label, en.n(c.before), en.n(c.after)]), ...(p.references.length && { note: `${p.references.join(". ")}.` }) },
    ],
    figure: { kind: "balance", covariates },
    notes: p.panel ? [`Each ${p.unit ?? "case"} counts once: its rows were averaged${p.change ? " before and after the treatment" : ""}.`] : [],
  };
}

// Scales and structure -------------------------------------------------------------------------------------------------

function reliability(p: Of<"reliability">, v: Values): Part {
  const items = p.variables.map((x, i) => ({ x, total: v[`total_${i}`]!, deleted: v[`deleted_${i}`] }));
  const weak = items.filter((i) => i.total < 0.3);
  const reversed = items.filter((i) => i.total < 0);
  const a = v.alpha!;
  const word = a >= 0.9 ? "excellent" : a >= 0.8 ? "good" : a >= 0.7 ? "acceptable" : a >= 0.6 ? "questionable" : "poor";
  const gain = items.filter((i) => i.deleted !== undefined && i.deleted > a + 0.005).sort((x, y) => y.deleted! - x.deleted!)[0];
  return {
    title: `Reliability of ${p.variables.length} items`,
    headline: `Internal consistency is ${word}, *α* = ${en.r(a)}, 95% CI ${en.ci(v.low!, v.high!, true)}${v.omega === undefined ? "" : `, *ω* = ${en.r(v.omega)}`}.${gain ? ` Without ${gain.x.name}, *α* would be ${en.r(gain.deleted!)}.` : " No item lowers it."}`,
    checks: [
      { label: "All items point the same way", result: reversed.length ? `Negative: ${list(reversed.map((i) => i.x.name))}` : "No negative item–total correlation", status: reversed.length ? "VIOLATED" : "MET", meaning: reversed.length ? "Probably worded in reverse. Add the step “Reverse scores” in the Data view, and run this again." : "No item seems to be worded in reverse." },
      { label: "Every item fits the scale", result: weak.length ? `Below .30: ${list(weak.map((i) => i.x.name))}` : `Lowest corrected item–total *r* = ${en.r(Math.min(...items.map((i) => i.total)))}`, status: weak.length ? "WARNING" : "MET", meaning: weak.length ? "Hardly related to the other items. Read the wording again before you leave it out." : "All above the usual limit of .30." },
      { label: "Enough respondents", result: `*n* = ${en.count(v.n!)}`, status: v.n! >= 100 ? "MET" : "WARNING", meaning: v.n! >= 100 ? "Enough for a stable estimate." : "With fewer than about 100, *α* can change a lot from sample to sample." },
    ],
    tables: [
      { title: "Reliability", columns: ["Items", "*n*", "Cronbach’s *α*", "95% CI", "McDonald’s *ω*", "Mean inter-item *r*"], rows: [[String(v.k), en.count(v.n!), en.r(a), en.ci(v.low!, v.high!, true), v.omega === undefined ? "–" : en.r(v.omega), en.r(v.mean_r!)]], note: v.omega === undefined ? "McDonald’s *ω* needs at least three items." : "*ω* comes from a model with one factor. It does not assume that all items are equally good." },
      { title: "Item–total statistics", columns: ["Item", "*M*", "*SD*", "Corrected item–total *r*", "*α* if item deleted"], rows: items.map((i, k) => [i.x.name, en.n(v[`mean_${k}`]!), en.n(v[`sd_${k}`]!), en.r(i.total), i.deleted === undefined ? "–" : en.r(i.deleted)]) },
    ],
    figure: { kind: "items", threshold: 0.3, items: items.map((i) => ({ label: i.x.name, group: i.x.group ?? "", value: i.total })) },
  };
}

function pca(p: Of<"pca">, v: Values): Part {
  const [k, kept] = [v.k!, v.kept!];
  const values = Array.from({ length: k }, (_, i) => v[`eigen_${i}`]!);
  const own = values.filter((x) => x > 1).length;
  const loading = (i: number, j: number) => v[`l_${i}_${j}`]!;
  const low = p.variables.filter((_, i) => v[`h2_${i}`]! < 0.4);
  // Variables that belong together stand together, the strongest first.
  const order = p.variables.map((_, i) => { const row = Array.from({ length: kept }, (_x, j) => Math.abs(loading(i, j))); const best = row.indexOf(Math.max(...row)); return { i, best, size: row[best]! }; }).sort((a, b) => a.best - b.best || b.size - a.size);
  return {
    title: `Principal components of ${k} variables`,
    headline: `${plural(kept, "component")} ${kept === 1 ? "explains" : "explain"} ${percent(v.explained!)} of the variation in ${k} variables.${kept === own ? ` ${kept === 1 ? "It has" : "They have"} an eigenvalue above 1.` : ` By the usual rule, an eigenvalue above 1, ${own} would be kept.`}`,
    checks: [
      { label: "Sampling adequacy", result: `KMO = ${en.r(v.kmo!)}`, status: v.kmo! >= 0.7 ? "MET" : v.kmo! >= 0.5 ? "WARNING" : "VIOLATED", meaning: v.kmo! >= 0.7 ? "The variables share enough to be summed up in fewer." : v.kmo! >= 0.5 ? "The variables share little. Read the components with care." : "The variables share too little for this." },
      { label: "Correlated variables", result: `Bartlett χ²(${v.df}) = ${statistic(v.chi2!)}, ${en.p(v.chi2_p!)}`, status: significant(v.chi2_p!) ? "MET" : "VIOLATED", meaning: significant(v.chi2_p!) ? "The variables are related." : "The variables may not be related at all." },
      { label: "Every variable is represented", result: low.length ? `Communality below .40: ${list(low.map((x) => x.name))}` : "All communalities are .40 or higher", status: low.length ? "WARNING" : "MET", meaning: low.length ? "Most of what this measures is lost in the components." : "The components keep most of every variable." },
    ],
    tables: [
      { title: kept > 1 ? "Loadings after varimax rotation" : "Loadings", columns: ["Variable", ...Array.from({ length: kept }, (_, j) => `C${j + 1}`), "Communality"], rows: [...order.map(({ i }) => [p.variables[i]!.name, ...Array.from({ length: kept }, (_, j) => (Math.abs(loading(i, j)) >= 0.3 ? en.r(loading(i, j)) : "")), en.r(v[`h2_${i}`]!)]), ["Variance explained", ...Array.from({ length: kept }, (_, j) => percent(v[`ss_${j}`]! / k)), percent(v.explained!)]], note: `*N* = ${en.count(v.n!)}. Loadings below .30 are left out.` },
      { title: "Eigenvalues", columns: ["Component", "Eigenvalue", "Variance", "Cumulative"], rows: values.slice(0, Math.max(kept + 2, 6)).map((x, i) => [String(i + 1), en.n(x), percent(x / k), percent(values.slice(0, i + 1).reduce((s, y) => s + y, 0) / k)]) },
    ],
    figure: { kind: "curve", x: "Component", y: "Eigenvalue", dots: true, points: values.map((x, i) => [i + 1, x]), lines: [{ at: 1, label: "1" }], marks: [], label: `Scree plot. The first eigenvalues are ${values.slice(0, 5).map((x) => en.n(x)).join(", ")}.` },
    figureNote: "Every component above the dashed line explains more than a single variable does. Look for the point where the curve levels off.",
  };
}

function kmeans(p: Of<"kmeans">, v: Values, extras: Extras): Part {
  const k = v.k!;
  const s = v.silhouette!;
  const scan = extras.scan ?? [];
  const best = scan.length ? scan.reduce((a, b) => (b.silhouette > a.silhouette ? b : a)) : undefined;
  const names = Array.from({ length: k }, (_, i) => `Cluster ${i + 1}`);
  const show = p.variables.map((_, j) => on(Math.max(...names.map((_n, i) => Math.abs(v[`mean_${i}_${j}`]!)))));
  return {
    title: `${k} clusters of ${p.variables.length} variables`,
    headline: `The clusters hold ${list(names.map((_, i) => en.count(v[`size_${i}`]!)))} cases. They are ${s >= 0.5 ? "clearly separated" : s >= 0.25 ? "partly separated" : "hardly separated"}, silhouette = ${en.r(s)}.${best && best.k !== k ? ` ${best.k} clusters would be separated best.` : ""}`,
    checks: [
      { label: "Separate clusters", result: `Silhouette = ${en.r(s)}`, status: s >= 0.5 ? "MET" : s >= 0.25 ? "WARNING" : "VIOLATED", meaning: s >= 0.5 ? "Cases are much closer to their own cluster than to the next." : s >= 0.25 ? "The clusters overlap. They may be a useful summary, and are not separate kinds of cases." : "K-means always returns clusters, even where there are none. Here there is little sign of any." },
      { label: "Comparable scales", result: "Every variable was standardized", status: "MET", meaning: "Otherwise the variable with the largest numbers would decide alone." },
      ...(best ? [{ label: "Number of clusters", result: `Best silhouette with ${best.k}`, status: best.k === k ? "MET" as const : "WARNING" as const, meaning: best.k === k ? "No other number from 2 to 8 separates the cases better." : `Try ${best.k}, unless you have a reason for ${k}.` }] : []),
    ],
    tables: [
      { title: "Mean of each cluster", columns: ["Cluster", "*n*", "Share", ...p.variables.map((x) => x.name)], rows: names.map((name, i) => [name, en.count(v[`size_${i}`]!), percent(v[`size_${i}`]! / v.n!), ...p.variables.map((_, j) => show[j]!(v[`mean_${i}_${j}`]))]) },
      { title: "The same in standard deviations from the overall mean", columns: ["Cluster", ...p.variables.map((x) => x.name)], rows: names.map((name, i) => [name, ...p.variables.map((_, j) => en.n(v[`z_${i}_${j}`]!))]), note: `The clusters explain ${percent(v.explained!)} of the variation. The best of twenty starting points was used.` },
    ],
    ...(scan.length && { figure: { kind: "curve" as const, x: "Number of clusters", y: "Silhouette", dots: true, points: scan.map((c): [number, number] => [c.k, c.silhouette]), lines: [], marks: [{ x: k, label: "Yours" }], label: `Silhouette for 2 to 8 clusters: ${scan.map((c) => `${c.k}: ${en.r(c.silhouette)}`).join(", ")}.` } }),
    figureNote: "Higher is better: cases are closer to their own cluster than to the next one.",
  };
}

// Planning -------------------------------------------------------------------------------------------------------------

function power(p: Of<"power">, v: Values, extras: Extras): Part {
  const o = p.input.options as Record<string, number>;
  const design = DESIGNS[o.design!]!;
  const unit = design === "paired" ? "cases" : "cases in each group";
  const [n80, n90] = [Math.ceil(v.n80! - 1e-6), Math.ceil(v.n90! - 1e-6)];
  const groups = design === "paired" ? 1 : o.k!;
  const size = design === "anova" ? `*f* = ${en.n(o.effect!)}` : `*d* = ${en.n(o.effect!)}`;
  return {
    title: "Sample size and power",
    headline: `To find an effect of ${size}, you need ${en.count(n80)} ${unit} for a chance of 80%, and ${en.count(n90)} for 90%. With ${en.count(o.n!)} the chance is ${percent(v.power!)}.`,
    checks: [
      { label: "Power with your number of cases", result: `1 − *β* = ${en.r(v.power!)}`, status: v.power! >= 0.8 ? "MET" : v.power! >= 0.5 ? "WARNING" : "VIOLATED", meaning: v.power! >= 0.8 ? "At least 80%, the usual minimum." : "Below 80%, the usual minimum. A result without a difference would say little." },
      { label: "Where the effect size comes from", result: "Your decision", status: "WARNING", meaning: "Use the smallest effect that would matter, or one from earlier studies. Filling in the effect your own data just showed only repeats its *p* value in other words." },
    ],
    tables: [{ title: "Cases needed", columns: ["Power", design === "paired" ? "Cases" : "In each group", "In total"], rows: [["80%", en.count(n80), en.count(n80 * groups)], ["90%", en.count(n90), en.count(n90 * groups)], [`${percent(v.power!)} (yours)`, en.count(o.n!), en.count(o.n! * groups)]], note: `${design === "independent" ? "Student’s *t* test" : design === "paired" ? "Paired *t* test" : `One-way ANOVA with ${o.k} groups`}${design === "anova" ? "" : ", two-sided"}, *α* = ${String(o.alpha!).replace(/^0/, "")}. Plan for more if cases can drop out.` }],
    ...(extras.curve && { figure: { kind: "curve" as const, x: design === "paired" ? "Cases" : "Cases in each group", y: "Power", dots: false, points: extras.curve, lines: [{ at: 0.8, label: "80%" }, { at: 0.9, label: "90%" }], marks: [{ x: o.n!, label: "Yours" }], top: 1, label: `Power rises with the number of cases: 80% at ${n80}, 90% at ${n90}.` } }),
    figureNote: "The chance of finding the effect, if it exists, by number of cases.",
  };
}

/** Everything the page shows about a result. Works from the numbers alone, so switching the test calculates nothing again. */
export function report(p: Prepared, v: Values, extras: Extras, asked?: TestName): Report {
  const part = ((): Part => {
    switch (p.kind) {
      case "compare": return compare(p, v, extras, asked);
      case "paired": return paired(p, v, extras, asked);
      case "correlation": return correlation(p, v, asked);
      case "linear": return linear(p, v, extras, asked);
      case "logistic": return logistic(p, v, extras);
      case "did": return did(p, v);
      case "psm": return psm(p, v);
      case "reliability": return reliability(p, v);
      case "pca": return pca(p, v);
      case "kmeans": return kmeans(p, v, extras);
      case "power": return power(p, v, extras);
    }
  })();
  const left = p.rows - p.used;
  return { choices: [], ...part, notes: [...(left > 0 ? [`${plural(left, "row")} of ${en.count(p.rows)} ${left === 1 ? "was" : "were"} left out, because a value is missing.`] : []), ...p.notes, ...(part.notes ?? [])] };
}
export type { Named };
