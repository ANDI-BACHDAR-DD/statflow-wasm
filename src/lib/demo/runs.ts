import { REFERENCE } from "../datasets/reference";
import { stars } from "../analysis/report";
import { formatter } from "../stats/format";
import { latexTable } from "../stats/latex";
import type { ResultTable, Run } from "../stats/types";

const en = formatter("en");
const id = formatter("id");
/** A value that has to be there. The tests build every run, so a renamed key fails them and not a visitor. */
const reader = (values: Record<string, number>) => (key: string) => {
  const value = values[key];
  if (value === undefined) throw new Error(`reference.json has no value "${key}"`);
  return value;
};
const finish = (run: Omit<Run, "latexTable">, label: string): Run => ({ ...run, latexTable: run.statisticalResults.tables.map((t, i) => latexTable(t, i ? `${label}-${i + 1}` : label)).join("\n\n") });

function mannWhitney(): Run {
  const source = REFERENCE["mann-whitney-u"];
  const v = reader(source.values);
  const { raw, log } = source.figure;
  const [drug, placebo] = raw.groups as [typeof raw.groups[0], typeof raw.groups[0]];
  const table: ResultTable = {
    title: "C-reactive protein at week 12 (mg/L) by treatment arm",
    columns: ["Arm", "*n*", "*Mdn*", "*IQR*", "*M*"],
    rows: [drug, placebo].map((g) => [g.name, en.count(g.n), en.n(g.box.median), `${en.n(g.box.q1)}–${en.n(g.box.q3)}`, en.n(g.box.mean)]),
    note: `Mann–Whitney *U* = ${en.count(v("U"))}, ${en.p(v("p"))}, rank-biserial *r* = ${en.r(v("r"))}, 95% CI ${en.ci(v("r_low"), v("r_high"), true)}.`,
  };
  const compared: ResultTable = {
    title: "The same comparison with three tests",
    columns: ["Test", "Statistic", "*p*", "Assumptions"],
    rows: [
      ["Student’s *t*, mg/L", `*t*(${raw.student.df}) = ${en.n(raw.student.t)}`, en.pCell(raw.student.p), "Normality violated"],
      ["Student’s *t*, log scale", `*t*(${log.student.df}) = ${en.n(log.student.t)}`, en.pCell(log.student.p), "Met"],
      ["Mann–Whitney", `*U* = ${en.count(v("U"))}`, en.pCell(v("p")), "Met"],
    ],
    note: "The skew and four very high readings hide the difference from the *t* test in mg/L.",
  };
  return finish({
    testType: "MANN_WHITNEY_U", title: "CRP at week 12, Drug A compared with placebo",
    parameters: { outcome: "crp_week12", group: "arm", alternative: "two-sided", confidence: 0.95, replaces: "INDEPENDENT_T_TEST" },
    assumptionChecks: [
      { label: "Normal distribution, Drug A", result: `Shapiro–Wilk *W* = ${en.r(drug.shapiro.w)}, ${en.p(drug.shapiro.p)}`, status: "VIOLATED", meaning: "Most readings are low and a few are very high, so the mean does not describe a typical patient." },
      { label: "Normal distribution, placebo", result: `Shapiro–Wilk *W* = ${en.r(placebo.shapiro.w)}, ${en.p(placebo.shapiro.p)}`, status: "VIOLATED", meaning: "The same skew as in the other arm." },
      { label: "Equal variances", result: `Levene *F*(${raw.levene.df.join(", ")}) = ${en.n(raw.levene.f)}, ${en.p(raw.levene.p)}`, status: "MET", meaning: "The spread is similar in both arms." },
    ],
    statisticalResults: { estimates: source.values, tables: [table, compared], figure: { kind: "raincloud", axis: "CRP at week 12 (mg/L)", from: raw.from, to: raw.to, groups: raw.groups.map(({ name, n, density, box }) => ({ name, n, density, box })), brackets: [{ a: 0, b: 1, label: stars(v("p")) }] } },
    apaNarrativeEn: `CRP at week 12 was not normally distributed in the Drug A arm, *W* = ${en.r(drug.shapiro.w)}, ${en.p(drug.shapiro.p)}, or in the placebo arm, *W* = ${en.r(placebo.shapiro.w)}, ${en.p(placebo.shapiro.p)}, so the arms were compared with a Mann–Whitney *U* test. CRP was lower with Drug A (*Mdn* = ${en.n(drug.box.median)} mg/L, *n* = ${drug.n}) than with placebo (*Mdn* = ${en.n(placebo.box.median)} mg/L, *n* = ${placebo.n}), *U* = ${en.count(v("U"))}, ${en.p(v("p"))}, rank-biserial *r* = ${en.r(v("r"))}, 95% CI ${en.ci(v("r_low"), v("r_high"), true)}. The Hodges–Lehmann estimate of the difference was ${en.n(v("shift"))} mg/L, 95% CI ${en.ci(v("shift_low"), v("shift_high"))}. Thirteen of the 240 patients had no week 12 visit and were left out.`,
    apaNarrativeId: `Kadar CRP pada minggu ke-12 tidak berdistribusi normal pada kelompok Drug A, *W* = ${id.r(drug.shapiro.w)}, ${id.p(drug.shapiro.p)}, maupun pada kelompok plasebo, *W* = ${id.r(placebo.shapiro.w)}, ${id.p(placebo.shapiro.p)}, sehingga kedua kelompok dibandingkan dengan uji Mann–Whitney *U*. Kadar CRP kelompok Drug A (*Mdn* = ${id.n(drug.box.median)} mg/L, *n* = ${drug.n}) lebih rendah daripada kelompok plasebo (*Mdn* = ${id.n(placebo.box.median)} mg/L, *n* = ${placebo.n}), *U* = ${id.count(v("U"))}, ${id.p(v("p"))}, *r* rank-biserial = ${id.r(v("r"))}, 95% CI ${id.ci(v("r_low"), v("r_high"), true)}. Estimasi selisih Hodges–Lehmann sebesar ${id.n(v("shift"))} mg/L, 95% CI ${id.ci(v("shift_low"), v("shift_high"))}. Sebanyak 13 dari 240 pasien tidak hadir pada minggu ke-12 dan tidak disertakan dalam analisis.`,
    reproduciblePython: source.python, reproducibleR: source.r,
  }, "crp");
}

function differenceInDifferences(): Run {
  const source = REFERENCE["difference-in-differences"];
  const v = reader(source.values);
  const f = source.figure;
  const df = f.regions.raised + f.regions.others - 1;
  const mean = (values: number[], from: number, to: number) => values.slice(from, to).reduce((a, b) => a + b, 0) / (to - from);
  const cells = ([["Raised the minimum", f.raised], ["Did not", f.others]] as const).map(([name, y]) => ({ name, before: mean(y, 0, f.change), after: mean(y, f.change, y.length) }));
  return finish({
    testType: "DIFFERENCE_IN_DIFFERENCES", title: "Effect of a higher minimum wage on teen employment",
    parameters: { outcome: "teen_employment_rate", treatment: "raised_minimum", post: "post", unit: "region_id", time: "period", standardErrors: "clustered by region", confidence: 0.95 },
    assumptionChecks: [
      { label: "Parallel trends before the change", result: `Difference in slope = ${en.n(v("pre_slope"), 3)}, *t*(${df}) = ${en.n(v("pre_t"))}, ${en.p(v("pre_p"))}`, status: "MET", meaning: "The groups moved together for six quarters. This supports the method, but cannot prove that they would have kept doing so." },
      { label: "One date of change", result: "All 42 regions in 2024 Q3", status: "MET", meaning: "With several dates, a two-way fixed-effects model could mix up early and late effects." },
      { label: "Enough clusters", result: `${df + 1} regions`, status: "MET", meaning: "Standard errors clustered by region are reliable from about 40 clusters." },
    ],
    statisticalResults: {
      estimates: { ...source.values, naive: f.naive },
      tables: [
        { title: "Teen employment rate (%) before and after the change", columns: ["Regions", "*n*", "Before", "After", "Change"], rows: cells.map((c, i) => [c.name, en.count(i ? f.regions.others : f.regions.raised), en.n(c.before), en.n(c.after), en.n(c.after - c.before)]) },
        { title: "Two-way fixed-effects estimate of the effect", columns: ["Term", "*b*", "*SE*", "*t*", "*p*", "95% CI"], rows: [["Raised × after (ATT)", en.n(v("att")), en.n(v("se")), en.n(v("t")), en.pCell(v("p")), en.ci(v("att_low"), v("att_high"))]], note: `1,440 observations, with fixed effects for ${df + 1} regions and 12 quarters. Standard errors are clustered by region.` },
      ],
      figure: { kind: "trends", axis: "Teen employment rate (%)", periods: f.periods, change: f.change, event: "Minimum wage raised", series: [{ name: "Raised", values: f.raised }, { name: "Not raised", values: f.others }] },
    },
    apaNarrativeEn: `In 2024 Q3, ${f.regions.raised} regions raised their minimum wage and ${f.regions.others} did not. A two-way fixed-effects regression with standard errors clustered by region estimated that the increase lowered teen employment by ${en.n(-v("att"))} percentage points, *b* = ${en.n(v("att"))}, *SE* = ${en.n(v("se"))}, *t*(${df}) = ${en.n(v("t"))}, ${en.p(v("p"))}, 95% CI ${en.ci(v("att_low"), v("att_high"))}. In the six quarters before the change, the trends of the two groups did not differ, *t*(${df}) = ${en.n(v("pre_t"))}, ${en.p(v("pre_p"))}. Comparing the groups only after the change would have suggested the opposite, a rate ${en.n(f.naive)} points higher where the minimum was raised, because employment in those regions was higher to begin with.`,
    apaNarrativeId: `Pada kuartal ketiga 2024, sebanyak ${f.regions.raised} wilayah menaikkan upah minimum dan ${f.regions.others} wilayah tidak. Regresi efek tetap dua arah dengan galat baku yang dikelompokkan menurut wilayah menunjukkan bahwa kenaikan tersebut menurunkan tingkat pekerja remaja sebesar ${id.n(-v("att"))} poin persentase, *b* = ${id.n(v("att"))}, *SE* = ${id.n(v("se"))}, *t*(${df}) = ${id.n(v("t"))}, ${id.p(v("p"))}, 95% CI ${id.ci(v("att_low"), v("att_high"))}. Pada enam kuartal sebelum perubahan, tren kedua kelompok tidak berbeda, *t*(${df}) = ${id.n(v("pre_t"))}, ${id.p(v("pre_p"))}. Perbandingan kedua kelompok hanya pada periode setelah perubahan akan memberi kesan sebaliknya, yaitu ${id.n(f.naive)} poin lebih tinggi di wilayah yang menaikkan upah minimum, karena tingkat pekerja remaja di wilayah tersebut memang sudah lebih tinggi sejak awal.`,
    reproduciblePython: source.python, reproducibleR: source.r,
  }, "did");
}

function matching(): Run {
  const source = REFERENCE["propensity-score-matching"];
  const v = reader(source.values);
  const pairs = v("pairs");
  const covariates = [["income", "Median household income"], ["urban", "Urban share"], ["manufacturing", "Manufacturing share"], ["unemployment", "Unemployment rate"]].map(([key, label]) => ({ label: label!, before: v(`smd_before_${key}`), after: v(`smd_after_${key}`) }));
  const worst = Math.max(...covariates.map((c) => Math.abs(c.after)));
  return finish({
    testType: "PROPENSITY_SCORE_MATCHING", title: "The same policy, with matched regions",
    parameters: { outcome: "change in teen_employment_rate", treatment: "raised_minimum", covariates: ["median_income", "urban_share", "manufacturing_share", "unemployment_rate"], method: "nearest neighbour, 1:1, without replacement", caliper: "0.2 SD of the logit" },
    assumptionChecks: [
      { label: "Balance after matching", result: `Largest standardized difference = ${en.n(worst)}`, status: "WARNING", meaning: "Income and manufacturing are still slightly above the usual limit of 0.10. Before matching, income differed by 0.91." },
      { label: "Common support", result: `${pairs} of 42 regions matched`, status: "WARNING", meaning: "Ten regions were too unlike any region that did not act. The estimate says nothing about them." },
      { label: "No unmeasured confounders", result: "Cannot be tested", status: "WARNING", meaning: "Matching balances only what was measured. The difference-in-differences run does not need this assumption." },
    ],
    statisticalResults: {
      estimates: source.values,
      tables: [
        { title: "Standardized mean differences before and after matching", columns: ["Covariate", "Before", "After"], rows: covariates.map((c) => [c.label, en.n(c.before), en.n(c.after)]) },
        { title: "Effect on the regions that raised their minimum wage", columns: ["Estimate", "Pairs", "ATT", "*t*", "*p*", "95% CI"], rows: [["Change in teen employment (points)", en.count(pairs), en.n(v("att")), en.n(v("t")), en.pCell(v("p")), en.ci(v("att_low"), v("att_high"))]], note: `Paired *t* test with ${pairs - 1} degrees of freedom. The uncertainty of the propensity score itself is not included.` },
      ],
      figure: { kind: "balance", covariates },
    },
    apaNarrativeEn: `Regions that raised their minimum wage were matched one to one with similar regions that did not, using the nearest propensity score within a caliper of 0.2 standard deviations. ${pairs} of 42 regions found a match. Matching reduced the standardized difference in median income from ${en.n(covariates[0]!.before)} to ${en.n(covariates[0]!.after)}. Among the matched pairs, teen employment fell by ${en.n(-v("att"))} percentage points more where the minimum was raised, *t*(${pairs - 1}) = ${en.n(v("t"))}, ${en.p(v("p"))}, 95% CI ${en.ci(v("att_low"), v("att_high"))}. This agrees with the difference-in-differences estimate.`,
    apaNarrativeId: `Wilayah yang menaikkan upah minimum dipasangkan satu banding satu dengan wilayah serupa yang tidak menaikkannya, berdasarkan skor propensitas terdekat dengan batas jarak (*caliper*) 0,2 simpangan baku. Sebanyak ${pairs} dari 42 wilayah mendapat pasangan. Pemadanan menurunkan selisih terstandar pada median pendapatan dari ${id.n(covariates[0]!.before)} menjadi ${id.n(covariates[0]!.after)}. Pada pasangan yang terbentuk, tingkat pekerja remaja turun ${id.n(-v("att"))} poin persentase lebih banyak di wilayah yang menaikkan upah minimum, *t*(${pairs - 1}) = ${id.n(v("t"))}, ${id.p(v("p"))}, 95% CI ${id.ci(v("att_low"), v("att_high"))}. Hasil ini sejalan dengan estimasi *difference-in-differences*.`,
    reproduciblePython: source.python, reproducibleR: source.r,
  }, "psm");
}

const SCALE_NAMES = [["trust", "Trust", "Kepercayaan"], ["quality", "Quality", "Kualitas"], ["satisfaction", "Satisfaction", "Kepuasan"], ["loyalty", "Loyalty", "Loyalitas"]] as const;

function reliability(): Run {
  const source = REFERENCE["scale-reliability"];
  const v = reader(source.values);
  const items = SCALE_NAMES.flatMap(([key, name]) => [1, 2, 3, 4, 5].map((i) => ({ item: `${key}_${i}`, group: name, total: v(`${key}_${i}_total`), deleted: v(`${key}_${i}_deleted`), alpha: v(`${key}_alpha`) })));
  const list = (language: 1 | 2, f: typeof en) => SCALE_NAMES.map((s) => `${language === 1 ? s[1].toLowerCase() : s[2].toLowerCase()} (α = ${f.r(v(`${s[0]}_alpha`))}, ω = ${f.r(v(`${s[0]}_omega`))})`);
  const [e, i] = [list(1, en), list(2, id)];
  return finish({
    testType: "SCALE_RELIABILITY", title: "Reliability of the four attitude scales",
    parameters: { scales: Object.fromEntries(SCALE_NAMES.map(([key]) => [key, [1, 2, 3, 4, 5].map((n) => `${key}_${n}`)])), reversed: ["trust_4", "loyalty_4"], missing: "listwise within each scale", confidence: 0.95 },
    assumptionChecks: [
      { label: "Reversed items recoded", result: "trust_4, loyalty_4", status: "MET", meaning: "Left as they are, these two would lower the reliability of their scales." },
      { label: "Sampling adequacy", result: `KMO = ${en.r(v("kmo"))}`, status: "MET", meaning: "Above .80, the items share enough for a factor analysis." },
      { label: "Correlated items", result: `Bartlett χ²(190) = ${en.count(v("chi2"))}, *p* < .001`, status: "MET", meaning: "The items are related, so looking for common factors makes sense." },
      { label: "Every item fits its scale", result: `quality_5: corrected item–total *r* = ${en.r(v("quality_5_total"))}`, status: "VIOLATED", meaning: `Below the usual limit of .30. Without this item, the alpha of Quality rises from ${en.r(v("quality_alpha"))} to ${en.r(v("quality_5_deleted"))}.` },
    ],
    statisticalResults: {
      estimates: source.values,
      tables: [
        { title: "Reliability of the four scales", columns: ["Scale", "Items", "*n*", "Cronbach’s α", "95% CI", "McDonald’s ω"], rows: SCALE_NAMES.map(([key, name]) => [name, "5", en.count(v(`${key}_n`)), en.r(v(`${key}_alpha`)), en.ci(v(`${key}_low`), v(`${key}_high`), true), en.r(v(`${key}_omega`))]) },
        { title: "Item–total statistics", columns: ["Item", "Corrected item–total *r*", "α if item deleted"], rows: items.map((x) => [x.item, en.r(x.total), en.r(x.deleted)]), note: "trust_4 and loyalty_4 were recoded, because they are worded in reverse." },
      ],
      figure: { kind: "items", threshold: 0.3, items: items.map((x) => ({ label: x.item, group: x.group, value: x.total })) },
    },
    apaNarrativeEn: `Internal consistency was satisfactory for ${e[0]}, ${e[2]} and ${e[3]}, and lower for ${e[1]}. The item quality_5 was hardly related to the rest of its scale, corrected item–total *r* = ${en.r(v("quality_5_total"))}, and leaving it out would raise α to ${en.r(v("quality_5_deleted"))}. The 20 items were suitable for a factor analysis, KMO = ${en.r(v("kmo"))}, Bartlett’s χ²(190, *N* = ${v("n")}) = ${en.count(v("chi2"))}, *p* < .001. Four eigenvalues were greater than 1 (${[1, 2, 3, 4].map((n) => en.n(v(`eigen_${n}`))).join(", ")}), which matches the four intended scales.`,
    apaNarrativeId: `Konsistensi internal memadai pada skala ${i[0]}, ${i[2]}, dan ${i[3]}, serta lebih rendah pada skala ${i[1]}. Butir quality_5 hampir tidak berkaitan dengan butir lain dalam skalanya, *r* butir-total terkoreksi = ${id.r(v("quality_5_total"))}, dan jika butir ini dihapus nilai α naik menjadi ${id.r(v("quality_5_deleted"))}. Kedua puluh butir layak untuk analisis faktor, KMO = ${id.r(v("kmo"))}, χ² Bartlett (190, *N* = ${v("n")}) = ${id.count(v("chi2"))}, *p* < 0,001. Terdapat empat nilai eigen yang lebih besar dari 1 (${[1, 2, 3, 4].map((n) => id.n(v(`eigen_${n}`))).join("; ")}), sesuai dengan empat skala yang dirancang.`,
    reproduciblePython: source.python, reproducibleR: source.r,
  }, "reliability");
}

const PREDICTORS = [["days_since_order", "Days since last order (per 30)"], ["late", "Late deliveries (each)"], ["tickets", "Support tickets (each)"], ["discount", "Discount share (per 10 points)"], ["paid", "Paid search"], ["social", "Social"], ["email", "Email"], ["sessions", "Visits in 30 days (each)"], ["orders", "Orders in 12 months (each)"], ["tenure", "Customer for (per year)"], ["referral", "Referral"]] as const;

function churn(): Run {
  const source = REFERENCE["logistic-regression"];
  const v = reader(source.values);
  const { confusion: c, points, leak } = source.figure;
  const vif = Math.max(...PREDICTORS.map(([key]) => v(`vif_${key}`)));
  return finish({
    testType: "LOGISTIC_REGRESSION", title: "What predicts churn in the next 90 days",
    parameters: { outcome: "churned", predictors: ["days_since_order", "sessions_30d", "orders_12m", "tenure_days", "discount_share", "late_deliveries", "tickets_90d", "channel"], reference: { channel: "Organic search" }, excluded: ["winback_email_sent", "revenue_12m", "currency", "nps_score"], cutoff: 0.5, confidence: 0.95 },
    assumptionChecks: [
      { label: "No data leakage", result: `winback_email_sent and churned: *r* = ${en.r(leak)}`, status: "WARNING", meaning: "This variable is recorded after a customer has left, so it was kept out of the model." },
      { label: "No multicollinearity", result: `Highest VIF = ${en.n(vif)}`, status: "MET", meaning: "The predictors overlap little. Revenue was left out, because it is orders times order value." },
      { label: "Enough events", result: `${en.count(v("events"))} churned, 11 predictors`, status: "MET", meaning: "Far more than the usual minimum of 10 events for each predictor." },
    ],
    statisticalResults: {
      estimates: source.values,
      tables: [
        { title: "Logistic regression predicting churn within 90 days", columns: ["Predictor", "*OR*", "95% CI", "*z*", "*p*", "VIF"], rows: PREDICTORS.map(([key, label]) => [label, en.n(v(`or_${key}`)), en.ci(v(`low_${key}`), v(`high_${key}`)), en.n(v(`z_${key}`)), en.pCell(v(`p_${key}`)), en.n(v(`vif_${key}`))]), note: `*N* = ${en.count(v("n"))}. Channels are compared with organic search. McFadden’s *R*² = ${en.r(v("mcfadden"))}.` },
        { title: "Predictions at a cut-off of .50", columns: ["", "Predicted to stay", "Predicted to leave"], rows: [["Stayed", en.count(c.tn), en.count(c.fp)], ["Left", en.count(c.fn), en.count(c.tp)]], note: `Sensitivity ${en.r(v("sensitivity"))}, specificity ${en.r(v("specificity"))}. Measured on the data the model was fitted to.` },
      ],
      figure: { kind: "roc", auc: v("auc"), points },
    },
    apaNarrativeEn: `A logistic regression with 11 predictors improved on a model without any, χ²(11, *N* = ${en.count(v("n"))}) = ${en.count(v("chi2"))}, *p* < .001. The strongest predictor was the time since the last order: every 30 days went with odds of leaving that were ${en.n(v("or_days_since_order"))} times as high, 95% CI ${en.ci(v("low_days_since_order"), v("high_days_since_order"))}. Every late delivery went with odds that were ${en.n((v("or_late") - 1) * 100, 0)}% higher, *OR* = ${en.n(v("or_late"))}, 95% CI ${en.ci(v("low_late"), v("high_late"))}, and customers who came through a referral were less likely to leave, *OR* = ${en.n(v("or_referral"))}, 95% CI ${en.ci(v("low_referral"), v("high_referral"))}. The model separated the groups moderately well, AUC = ${en.r(v("auc"))}, but at a cut-off of .50 it found only ${en.n(v("sensitivity") * 100, 0)}% of the customers who left. A lower cut-off is needed to act on it.`,
    apaNarrativeId: `Regresi logistik dengan 11 prediktor lebih baik daripada model tanpa prediktor, χ²(11, *N* = ${id.count(v("n"))}) = ${id.count(v("chi2"))}, *p* < 0,001. Prediktor terkuat adalah lama waktu sejak pesanan terakhir: setiap tambahan 30 hari berkaitan dengan *odds* berhenti berlangganan sebesar ${id.n(v("or_days_since_order"))} kali lipat, 95% CI ${id.ci(v("low_days_since_order"), v("high_days_since_order"))}. Setiap keterlambatan pengiriman berkaitan dengan *odds* yang ${id.n((v("or_late") - 1) * 100, 0)}% lebih tinggi, *OR* = ${id.n(v("or_late"))}, 95% CI ${id.ci(v("low_late"), v("high_late"))}, sedangkan pelanggan yang datang melalui rujukan lebih kecil kemungkinannya untuk berhenti, *OR* = ${id.n(v("or_referral"))}, 95% CI ${id.ci(v("low_referral"), v("high_referral"))}. Kemampuan model membedakan kedua kelompok tergolong sedang, AUC = ${id.r(v("auc"))}, tetapi pada titik potong 0,50 model hanya menemukan ${id.n(v("sensitivity") * 100, 0)}% pelanggan yang berhenti. Titik potong yang lebih rendah diperlukan agar model ini berguna.`,
    reproduciblePython: source.python, reproducibleR: source.r,
  }, "churn");
}

/** The saved analyses of each built-in dataset. */
export const demoRuns = (): Record<string, Run[]> => ({
  "clinical-trial": [mannWhitney()],
  "minimum-wage": [differenceInDifferences(), matching()],
  "customer-survey": [reliability()],
  "ecommerce-churn": [churn()],
});
