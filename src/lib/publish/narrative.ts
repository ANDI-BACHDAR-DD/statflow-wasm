import { numbers } from "@/lib/analysis/numbers";
import type { Prepared } from "@/lib/analysis/prepare";
import { effectWord, normality, significant, type TestName } from "@/lib/analysis/report";
import type { Language } from "@/lib/stats/format";
import type { Values } from "@/lib/stats/tests/types";
import type { Markup } from "@/lib/stats/types";

/**
 * The paragraph for a manuscript, in English and in Indonesian. It is written from the numbers by rule, so it is there at
 * once, says the same in both languages, and cannot contain a number that is not in the result.
 */
type Of<K extends Prepared["kind"]> = Extract<Prepared, { kind: K }>;
type F = ReturnType<typeof numbers>;
type Writer = (f: F, language: Language) => string[];

const words: Record<string, string> = { "very small": "sangat kecil", small: "kecil", medium: "sedang", large: "besar" };
/** "a, b, and c". Items that hold commas themselves are separated by semicolons. */
function joined(items: string[], language: Language, mark: "," | ";" = ",") {
  const and = language === "en" ? "and" : "dan";
  if (items.length < 2) return items.join("");
  return `${items.slice(0, -1).join(`${mark} `)}${items.length > 2 || mark === ";" ? mark : ""} ${and} ${items.at(-1)}`;
}
const MOST = 6;
/** The first few of a long list, and how many more there are. A table holds the rest. */
const some = (items: string[], language: Language, mark: "," | ";" = ",") => (items.length <= MOST ? joined(items, language, mark) : `${items.slice(0, MOST).join(`${mark} `)}${mark} ${language === "en" ? `and ${items.length - MOST} more (see the table)` : `dan ${items.length - MOST} lainnya (lihat tabel)`}`);
/** Indonesian writes 4,25, so numbers in a row need a semicolon between them. */
const between = (language: Language) => (language === "id" ? ";" : ",");

function compare(p: Of<"compare">, v: Values, test: TestName): Writer {
  return (f, l) => {
    const en = l === "en";
    const groups = p.levels.map((name, i) => ({ name, n: v[`n_${i}`]!, mean: v[`mean_${i}`]!, sd: v[`sd_${i}`]!, median: v[`median_${i}`]!, q1: v[`q1_${i}`]!, q3: v[`q3_${i}`]!, skew: v[`skew_${i}`]!, w: v[`w_${i}`], wp: v[`wp_${i}`] }));
    const show = f.on(Math.max(...groups.map((g) => g.sd)));
    const byRank = test === "mann-whitney" || test === "kruskal";
    const bad = groups.filter((g) => normality(g.n, g.skew, g.wp) === "VIOLATED");
    const uneven = significant(v.levene_p!);
    const levene = `*F*(${groups.length - 1}, ${groups.reduce((a, g) => a + g.n, 0) - groups.length}) = ${f.n(v.levene!)}, ${f.p(v.levene_p!)}`;
    const out: string[] = [];

    // Why this test
    if (byRank && p.outcome.ordinal) out.push(en ? `${p.outcome.label} is an ordinal measure, so the groups were compared by rank.` : `${p.outcome.label} merupakan ukuran ordinal, sehingga kelompok dibandingkan berdasarkan peringkat.`);
    else if (byRank && bad.length) {
      const shapes = joined(bad.slice(0, 4).map((g) => `${g.name} (${g.w === undefined ? "" : `*W* = ${f.r(g.w)}, ${f.p(g.wp!)}, `}${en ? "skewness" : "kemencengan"} = ${f.n(g.skew)})`), l);
      out.push(en ? `${p.outcome.label} was not normally distributed in ${shapes}, so the groups were compared by rank.` : `${p.outcome.label} tidak berdistribusi normal pada kelompok ${shapes}, sehingga kelompok dibandingkan berdasarkan peringkat.`);
    } else if (test === "welch" || test === "welch-anova") out.push(uneven ? (en ? `Levene’s test showed unequal variances, ${levene}, so a test that does not assume equal variances was used.` : `Uji Levene menunjukkan varians yang tidak homogen, ${levene}, sehingga digunakan uji yang tidak mengasumsikan kesamaan varians.`) : (en ? `A test that does not assume equal variances was used; Levene’s test: ${levene}.` : `Digunakan uji yang tidak mengasumsikan kesamaan varians; uji Levene: ${levene}.`));
    else if (test === "student" || test === "anova") {
      if (bad.length) out.push(en ? `${p.outcome.label} deviated from a normal distribution in ${joined(bad.map((g) => g.name), l)}, which limits the following test.` : `${p.outcome.label} menyimpang dari distribusi normal pada kelompok ${joined(bad.map((g) => g.name), l)}, sehingga hasil uji berikut perlu ditafsirkan dengan hati-hati.`);
      out.push(uneven ? (en ? `Levene’s test showed unequal variances, ${levene}, which this test does not allow for.` : `Uji Levene menunjukkan varians yang tidak homogen, ${levene}, padahal uji ini mengasumsikan varians homogen.`) : (en ? `Levene’s test gave no sign of unequal variances, ${levene}.` : `Uji Levene tidak menunjukkan perbedaan varians, ${levene}.`));
    }

    const about = (g: (typeof groups)[0]) => `${g.name} (${byRank ? `*Mdn* = ${show(g.median)}, *IQR* = ${show(g.q1)}${en ? " to " : " hingga "}${show(g.q3)}` : `*M* = ${show(g.mean)}, *SD* = ${show(g.sd)}`}, *n* = ${f.count(g.n)})`;
    if (groups.length === 2) {
      const [a, b] = groups as [(typeof groups)[0], (typeof groups)[0]];
      const [pv, line, effect, size] = byRank
        ? [v.u_p!, `*U* = ${f.n(v.u!, v.u! % 1 ? 1 : 0)}, ${f.p(v.u_p!)}`, `rank-biserial *r* = ${f.r(v.rb!)}, 95% CI ${f.ci(v.rb_low!, v.rb_high!, true)}`, effectWord(v.rb!, [0.1, 0.3, 0.5])]
        : test === "welch"
          ? [v.welch_p!, `*t*(${f.df(v.welch_df!)}) = ${f.n(v.welch_t!)}, ${f.p(v.welch_p!)}`, `Cohen’s *d* = ${f.n(v.d!)}, 95% CI ${f.ci(v.d_low!, v.d_high!)}`, effectWord(v.d!, [0.2, 0.5, 0.8])]
          : [v.t_p!, `*t*(${v.t_df}) = ${f.n(v.t!)}, ${f.p(v.t_p!)}`, `Cohen’s *d* = ${f.n(v.d!)}, 95% CI ${f.ci(v.d_low!, v.d_high!)}`, effectWord(v.d!, [0.2, 0.5, 0.8])];
      const name = byRank ? (en ? "A Mann–Whitney *U* test" : "Uji Mann–Whitney *U*") : test === "welch" ? (en ? "Welch’s *t* test" : "Uji *t* Welch") : (en ? "An independent-samples *t* test" : "Uji *t* sampel independen");
      out.push(significant(pv)
        ? (en ? `${name} showed a difference between ${about(a)} and ${about(b)}, ${line}, ${effect}, a ${size} effect.` : `${name} menunjukkan perbedaan antara kelompok ${about(a)} dan ${about(b)}, ${line}, ${effect}, dengan ukuran efek ${words[size]}.`)
        : (en ? `${name} did not show a difference between ${about(a)} and ${about(b)}, ${line}, ${effect}.` : `${name} tidak menunjukkan perbedaan antara kelompok ${about(a)} dan ${about(b)}, ${line}, ${effect}.`));
      const [estimate, low, high] = byRank ? [v.shift, v.shift_low, v.shift_high] : test === "welch" ? [v.diff, v.welch_low, v.welch_high] : [v.diff, v.diff_low, v.diff_high];
      if (estimate !== undefined) out.push(byRank ? (en ? `The Hodges–Lehmann estimate of the difference was ${show(estimate)}, 95% CI ${f.range(low, high, show)}.` : `Estimasi selisih Hodges–Lehmann sebesar ${show(estimate)}, 95% CI ${f.range(low, high, show)}.`) : (en ? `The mean difference was ${show(estimate)}, 95% CI ${f.range(low, high, show)}.` : `Selisih rata-rata sebesar ${show(estimate)}, 95% CI ${f.range(low, high, show)}.`));
      return out;
    }

    const [pv, name, line, effect] = byRank
      ? [v.h_p!, en ? "A Kruskal–Wallis test" : "Uji Kruskal–Wallis", `*H*(${v.df1}) = ${f.n(v.h!)}, ${f.p(v.h_p!)}`, `*ε*² = ${f.r(v.eps2!)}`]
      : test === "welch-anova"
        ? [v.welch_fp!, en ? "Welch’s ANOVA" : "ANOVA Welch", `*F*(${v.df1}, ${f.df(v.welch_df2!)}) = ${f.n(v.welch_f!)}, ${f.p(v.welch_fp!)}`, `*ω*² = ${f.r(Math.max(0, v.omega2!))}`]
        : [v.f_p!, en ? "A one-way ANOVA" : "ANOVA satu arah", `*F*(${v.df1}, ${v.df2}) = ${f.n(v.f!)}, ${f.p(v.f_p!)}`, `*η*² = ${f.r(v.eta2!)}, 95% CI ${f.ci(v.eta2_low!, v.eta2_high!, true)}`];
    out.push(significant(pv)
      ? (en ? `${name} showed that ${p.outcome.label} differed between the ${groups.length} groups of ${p.by.name}, ${line}, ${effect}.` : `${name} menunjukkan bahwa ${p.outcome.label} berbeda di antara ${groups.length} kelompok ${p.by.name}, ${line}, ${effect}.`)
      : (en ? `${name} did not show a difference in ${p.outcome.label} between the ${groups.length} groups of ${p.by.name}, ${line}, ${effect}.` : `${name} tidak menunjukkan perbedaan ${p.outcome.label} di antara ${groups.length} kelompok ${p.by.name}, ${line}, ${effect}.`));
    const key = byRank ? "dunn_p" : test === "anova" ? "tukey_p" : "gh_p";
    const method = byRank ? (en ? "Dunn’s test with Holm’s adjustment" : "Uji Dunn dengan koreksi Holm") : test === "anova" ? (en ? "Tukey’s HSD test" : "Uji Tukey HSD") : (en ? "The Games–Howell test" : "Uji Games–Howell");
    const hits = groups.flatMap((a, i) => groups.slice(i + 1).map((b, k) => ({ a, b, p: v[`${key}_${i}_${i + 1 + k}`]! }))).filter((x) => significant(x.p)).sort((x, y) => x.p - y.p);
    if (significant(pv)) out.push(hits.length
      ? (en ? `${method} found differences between ${some(hits.map((x) => `${x.a.name} and ${x.b.name} (${f.p(x.p)})`), l)}.` : `${method} menemukan perbedaan antara ${some(hits.map((x) => `${x.a.name} dan ${x.b.name} (${f.p(x.p)})`), l)}.`)
      : (en ? `${method} did not single out any pair of groups.` : `${method} tidak menunjukkan pasangan kelompok tertentu yang berbeda.`));
    out.push(en ? `${byRank ? "Medians" : "Means"} were ${some(groups.map((g) => `${show(byRank ? g.median : g.mean)} for ${g.name}`), l)}.` : `${byRank ? "Median" : "Rata-rata"} tiap kelompok adalah ${some(groups.map((g) => `${show(byRank ? g.median : g.mean)} untuk ${g.name}`), l, ";")}.`);
    return out;
  };
}

function paired(p: Of<"paired">, v: Values, test: TestName): Writer {
  return (f, l) => {
    const en = l === "en";
    const show = f.on(Math.max(v.sd_a!, v.sd_b!));
    const byRank = test === "wilcoxon";
    const bad = normality(v.n!, v.skew!, v.wp) === "VIOLATED";
    const shape = `${v.w === undefined ? "" : `*W* = ${f.r(v.w)}, ${f.p(v.wp!)}, `}${en ? "skewness" : "kemencengan"} = ${f.n(v.skew!)}`;
    const pv = byRank ? v.v_p! : v.p!;
    const line = byRank ? `*V* = ${f.n(v.v!, v.v! % 1 ? 1 : 0)}, ${f.p(pv)}, rank-biserial *r* = ${f.r(v.rb!)}, 95% CI ${f.ci(v.rb_low!, v.rb_high!, true)}` : `*t*(${v.df}) = ${f.n(v.t!)}, ${f.p(pv)}, *d*z = ${f.n(v.dz!)}, 95% CI ${f.ci(v.dz_low!, v.dz_high!)}`;
    const about = (name: string, side: "a" | "b") => `${name} (${byRank ? `*Mdn* = ${show(v[`median_${side}`])}` : `*M* = ${show(v[`mean_${side}`])}, *SD* = ${show(v[`sd_${side}`])}`})`;
    const name = byRank ? (en ? "A Wilcoxon signed-rank test" : "Uji peringkat bertanda Wilcoxon") : (en ? "A paired-samples *t* test" : "Uji *t* berpasangan");
    return [
      ...(byRank && bad ? [en ? `The differences between the two measurements were not normally distributed, ${shape}.` : `Selisih kedua pengukuran tidak berdistribusi normal, ${shape}.`] : bad ? [en ? `The differences deviated from a normal distribution, ${shape}, which limits the following test.` : `Selisih kedua pengukuran menyimpang dari distribusi normal, ${shape}, sehingga hasil uji berikut perlu ditafsirkan dengan hati-hati.`] : []),
      en ? `${name} with ${f.count(v.n!)} cases ${significant(pv) ? "showed" : "did not show"} a difference between ${about(p.a.label, "a")} and ${about(p.b.label, "b")}, ${line}.` : `${name} terhadap ${f.count(v.n!)} kasus ${significant(pv) ? "menunjukkan" : "tidak menunjukkan"} perbedaan antara ${about(p.a.label, "a")} dan ${about(p.b.label, "b")}, ${line}.`,
      byRank ? (en ? `The median difference was ${show(v.median_diff)}.` : `Median selisih sebesar ${show(v.median_diff)}.`) : (en ? `The mean difference was ${show(v.diff)}, 95% CI ${f.range(v.low, v.high, show)}.` : `Rata-rata selisih sebesar ${show(v.diff)}, 95% CI ${f.range(v.low, v.high, show)}.`),
    ];
  };
}

function correlation(p: Of<"correlation">, v: Values, test: TestName): Writer {
  return (f, l) => {
    const en = l === "en";
    const rank = test === "spearman";
    const [r, pk, low, high] = rank ? ["rho", "rho_p", "rho_low", "rho_high"] : ["r", "p", "low", "high"];
    const symbol = rank ? "*ρ*" : "*r*";
    const pairs = p.variables.flatMap((a, i) => p.variables.slice(i + 1).map((b, k) => ({ a, b, key: `${i}_${i + 1 + k}` }))).filter((x) => v[`${r}_${x.key}`] !== undefined).map((x) => ({ ...x, r: v[`${r}_${x.key}`]!, p: v[`${pk}_${x.key}`]!, n: v[`n_${x.key}`]!, low: v[`${low}_${x.key}`]!, high: v[`${high}_${x.key}`]! })).sort((a, b) => Math.abs(b.r) - Math.abs(a.r));
    const hits = pairs.filter((x) => significant(x.p));
    const tell = (x: (typeof pairs)[0]) => `${x.a.name} ${en ? "and" : "dan"} ${x.b.name}, ${symbol}(${f.count(x.n - 2)}) = ${f.r(x.r)}, ${f.p(x.p)}, 95% CI ${f.ci(x.low, x.high, true)}`;
    return [
      en ? `Relationships between ${p.variables.length} variables were examined with ${rank ? "Spearman’s rank correlations" : "Pearson correlations"}.` : `Hubungan antara ${p.variables.length} variabel dianalisis dengan korelasi ${rank ? "peringkat Spearman" : "Pearson"}.`,
      ...(pairs.length === 1 ? [] : [en ? `Of the ${pairs.length} pairs, ${hits.length} ${hits.length === 1 ? "was" : "were"} below the .05 level, without an adjustment for the number of pairs.` : `Dari ${pairs.length} pasangan, ${hits.length} berada di bawah taraf 0,05, tanpa koreksi untuk banyaknya pasangan.`]),
      ...(pairs[0] ? [en ? `${pairs.length === 1 ? "The correlation was" : "The strongest correlation was"} between ${tell(pairs[0])}.` : `${pairs.length === 1 ? "Korelasi diperoleh" : "Korelasi terkuat terdapat"} antara ${tell(pairs[0])}.`] : []),
      ...(hits.length > 1 && hits[1] ? [en ? `It was followed by the one between ${tell(hits[1])}.` : `Berikutnya adalah korelasi antara ${tell(hits[1])}.`] : []),
    ];
  };
}

function linear(p: Of<"linear">, v: Values, test: TestName): Writer {
  return (f, l) => {
    const en = l === "en";
    const pre = test === "hc3" ? "hc_" : "";
    const terms = p.terms.map((t, i) => ({ t, i: i + 1, p: v[`${pre}p_${i + 1}`]! }));
    const hits = terms.filter((x) => significant(x.p));
    const rest = terms.filter((x) => !significant(x.p));
    const tell = ({ t, i, p: pv }: (typeof terms)[0]) => { const show = f.on(v[`se_${i}`]!); return `${t.label}, *b* = ${show(v[`b_${i}`])}, 95% CI ${f.range(v[`${pre}low_${i}`], v[`${pre}high_${i}`], show)}, *β* = ${f.n(v[`beta_${i}`]!)}, ${f.p(pv)}`; };
    const uneven = significant(v.bp_p!);
    const bp = `χ²(${v.df1}) = ${f.statistic(v.bp!)}, ${f.p(v.bp_p!)}`;
    return [
      en ? `A linear regression with ${p.terms.length} ${p.terms.length === 1 ? "predictor" : "predictors"} explained ${f.percent(v.r2!)} of the variation in ${p.outcome.label}, *R*² = ${f.r(v.r2!)}, adjusted *R*² = ${f.r(v.adj_r2!)}, *F*(${v.df1}, ${v.df2}) = ${f.statistic(v.f!)}, ${f.p(v.f_p!)}.` : `Regresi linear dengan ${p.terms.length} prediktor menjelaskan ${f.percent(v.r2!)} variasi ${p.outcome.label}, *R*² = ${f.r(v.r2!)}, *R*² terkoreksi = ${f.r(v.adj_r2!)}, *F*(${v.df1}, ${v.df2}) = ${f.statistic(v.f!)}, ${f.p(v.f_p!)}.`,
      ...(uneven ? [test === "hc3" ? (en ? `The residuals did not vary equally, Breusch–Pagan ${bp}, so standard errors robust to unequal variance (HC3) are reported.` : `Varians residual tidak homogen, Breusch–Pagan ${bp}, sehingga dilaporkan galat baku yang tahan terhadap heteroskedastisitas (HC3).`) : (en ? `The residuals did not vary equally, Breusch–Pagan ${bp}, which the standard errors do not allow for.` : `Varians residual tidak homogen, Breusch–Pagan ${bp}, dan galat baku yang dilaporkan belum memperhitungkannya.`)] : test === "hc3" ? [en ? "Standard errors are robust to unequal variance (HC3)." : "Galat baku yang dilaporkan tahan terhadap heteroskedastisitas (HC3)."] : []),
      ...(hits.length ? [en ? `With the other predictors held constant, the outcome was related to ${some(hits.map(tell), l, ";")}.` : `Dengan prediktor lain dianggap tetap, luaran berkaitan dengan ${some(hits.map(tell), l, ";")}.`] : []),
      ...(rest.length ? [en ? `No clear relationship was found for ${some(rest.map((x) => `${x.t.label} (${f.p(x.p)})`), l)}.` : `Tidak ditemukan hubungan yang jelas untuk ${some(rest.map((x) => `${x.t.label} (${f.p(x.p)})`), l)}.`] : []),
      ...compared(p.references, l),
    ];
  };
}
/** "site is compared with Site 1", which says what a coefficient of a category means. */
const compared = (references: string[], l: Language) => (references.length ? [`${(l === "en" ? references : references.map((r) => r.replace(" is compared with ", " dibandingkan dengan "))).join("; ")}.`] : []);

function logistic(p: Of<"logistic">, v: Values): Writer {
  return (f, l) => {
    const en = l === "en";
    const terms = p.terms.map((t, i) => ({ t, i: i + 1, p: v[`p_${i + 1}`]! }));
    const hits = terms.filter((x) => significant(x.p));
    const rest = terms.filter((x) => !significant(x.p));
    const odds = (i: number) => { const or = v[`or_${i}`]!; return `*OR* ${or > 9999 ? "" : "= "}${f.ratio(or)}, 95% CI [${f.ratio(v[`low_${i}`]!, or)}${en ? ", " : "; "}${f.ratio(v[`high_${i}`]!, or)}]`; };
    const separates = v.auc! >= 0.9 ? ["very well", "sangat baik"] : v.auc! >= 0.8 ? ["well", "baik"] : v.auc! >= 0.7 ? ["moderately well", "cukup baik"] : v.auc! >= 0.6 ? ["poorly", "kurang baik"] : ["hardly better than chance", "hampir tidak lebih baik daripada tebakan"];
    const cut = f.r(p.input.options.cut as number);
    return [
      en ? `A logistic regression with ${p.terms.length} ${p.terms.length === 1 ? "predictor" : "predictors"} was fitted to predict ${p.outcome.name} (${p.event}: ${f.count(v.events!)} of ${f.count(v.n!)} cases). The model ${significant(v.chi2_p!) ? "improved" : "did not improve"} on one without predictors, χ²(${v.df}, *N* = ${f.count(v.n!)}) = ${f.statistic(v.chi2!)}, ${f.p(v.chi2_p!)}, McFadden’s *R*² = ${f.r(v.mcfadden!)}.`
        : `Regresi logistik dengan ${p.terms.length} prediktor digunakan untuk memprediksi ${p.outcome.name} (${p.event}: ${f.count(v.events!)} dari ${f.count(v.n!)} kasus). Model ini ${significant(v.chi2_p!) ? "lebih baik" : "tidak lebih baik"} daripada model tanpa prediktor, χ²(${v.df}, *N* = ${f.count(v.n!)}) = ${f.statistic(v.chi2!)}, ${f.p(v.chi2_p!)}, *R*² McFadden = ${f.r(v.mcfadden!)}.`,
      ...(hits.length ? [en ? `With the other predictors held constant, the odds of ${p.event} changed with ${some(hits.map((x) => `${x.t.label}, ${odds(x.i)}, ${f.p(x.p)}`), l, ";")}.` : `Dengan prediktor lain dianggap tetap, *odds* ${p.event} berubah menurut ${some(hits.map((x) => `${x.t.label}, ${odds(x.i)}, ${f.p(x.p)}`), l, ";")}.`] : []),
      ...(rest.length ? [en ? `No clear relationship was found for ${some(rest.map((x) => `${x.t.label} (${f.p(x.p)})`), l)}.` : `Tidak ditemukan hubungan yang jelas untuk ${some(rest.map((x) => `${x.t.label} (${f.p(x.p)})`), l)}.`] : []),
      en ? `The model told the outcomes apart ${separates[0]}, AUC = ${f.r(v.auc!)}. At a cut-off of ${cut}, sensitivity was ${f.r(v.sensitivity!)} and specificity ${f.r(v.specificity!)}, measured on the data the model was fitted to.` : `Kemampuan model membedakan kedua luaran ${separates[1]}, AUC = ${f.r(v.auc!)}. Pada titik potong ${cut}, sensitivitas sebesar ${f.r(v.sensitivity!)} dan spesifisitas ${f.r(v.specificity!)}, diukur pada data yang sama dengan data penyusun model.`,
      ...compared(p.references, l),
    ];
  };
}

function did(p: Of<"did">, v: Values): Writer {
  return (f, l) => {
    const en = l === "en";
    const show = f.on(v.se!);
    const estimate = `*b* = ${show(v.att)}, *SE* = ${show(v.se)}, *t*(${v.df}) = ${f.n(v.t!)}, ${f.p(v.p!)}, 95% CI ${f.range(v.att_low, v.att_high, show)}`;
    const panel = v.units !== undefined;
    const means = (t: 0 | 1) => [show(v[`mean_${t}_0`]), show(v[`mean_${t}_1`])];
    const [[t0, t1], [c0, c1]] = [means(1), means(0)] as [string[], string[]];
    return [
      panel ? (en ? `The effect of the change on ${p.outcome.label} was estimated with a two-way fixed-effects regression for ${f.count(v.units!)} cases, ${f.count(v.units_treated!)} of them treated, over ${p.periods.length} periods, with standard errors clustered by case.` : `Pengaruh perubahan terhadap ${p.outcome.label} diestimasi dengan regresi efek tetap dua arah pada ${f.count(v.units!)} unit, ${f.count(v.units_treated!)} di antaranya kelompok perlakuan, selama ${p.periods.length} periode, dengan galat baku yang dikelompokkan menurut unit.`)
        : (en ? `The effect of the change on ${p.outcome.label} was estimated as the difference between the changes of the two groups, with standard errors robust to unequal variance.` : `Pengaruh perubahan terhadap ${p.outcome.label} diestimasi sebagai selisih perubahan kedua kelompok, dengan galat baku yang tahan terhadap heteroskedastisitas.`),
      en ? `The average went from ${t0} to ${t1} in the treated group and from ${c0} to ${c1} in the other.` : `Rata-rata kelompok perlakuan berubah dari ${t0} menjadi ${t1}, dan kelompok lainnya dari ${c0} menjadi ${c1}.`,
      significant(v.p!) ? (en ? `The change ${v.att! < 0 ? "lowered" : "raised"} the outcome in the treated group, ${estimate}, provided that both groups would otherwise have moved in parallel.` : `Perubahan tersebut ${v.att! < 0 ? "menurunkan" : "menaikkan"} luaran pada kelompok perlakuan, ${estimate}, dengan asumsi bahwa tanpa perubahan itu kedua kelompok bergerak sejajar.`) : (en ? `No effect was shown, ${estimate}.` : `Tidak ditemukan bukti adanya pengaruh, ${estimate}.`),
      ...(v.pre_p === undefined ? [en ? "The trends before the change could not be compared." : "Tren sebelum perubahan tidak dapat dibandingkan."] : [significant(v.pre_p) ? (en ? `However, the groups already followed different trends before it, *t*(${v.df}) = ${f.n(v.pre_t!)}, ${f.p(v.pre_p)}, which calls that assumption into question.` : `Namun, sebelum perubahan kedua kelompok sudah memiliki tren yang berbeda, *t*(${v.df}) = ${f.n(v.pre_t!)}, ${f.p(v.pre_p)}, sehingga asumsi tersebut diragukan.`) : (en ? `Before the change, the trends of the two groups did not differ, *t*(${v.df}) = ${f.n(v.pre_t!)}, ${f.p(v.pre_p)}.` : `Sebelum perubahan, tren kedua kelompok tidak berbeda, *t*(${v.df}) = ${f.n(v.pre_t!)}, ${f.p(v.pre_p)}.`)]),
      ...(p.oneDate ? [] : [en ? "The change did not come at the same time for all, which this method can handle poorly." : "Perubahan tidak terjadi pada waktu yang sama untuk semua unit, sehingga hasil metode ini perlu ditafsirkan dengan hati-hati."]),
    ];
  };
}

function psm(p: Of<"psm">, v: Values): Writer {
  return (f, l) => {
    const en = l === "en";
    const show = f.on(v.se!);
    const estimate = `ATT = ${show(v.att)}, *t*(${v.pairs! - 1}) = ${f.n(v.t!)}, ${f.p(v.p!)}, 95% CI ${f.range(v.att_low, v.att_high, show)}`;
    const covariates = p.terms.map((t, i) => ({ t, before: Math.abs(v[`smd_before_${i}`]!), after: Math.abs(v[`smd_after_${i}`]!) }));
    const [before, after] = [Math.max(...covariates.map((c) => c.before)), Math.max(...covariates.map((c) => c.after))];
    return [
      en ? `Treated cases were matched one to one with similar untreated ones on ${some(p.terms.map((t) => t.label), l)}, using the nearest propensity score without replacement and a caliper of ${f.r(0.2, 1)} standard deviations of its logit.` : `Kasus perlakuan dipasangkan satu banding satu dengan kasus kontrol yang serupa berdasarkan ${some(p.terms.map((t) => t.label), l)}, menggunakan skor propensitas terdekat tanpa pengembalian dan batas jarak (*caliper*) ${f.r(0.2, 1)} simpangan baku dari logit skor.`,
      en ? `A match was found for ${f.count(v.pairs!)} of ${f.count(v.treated!)} treated cases, and the largest standardized mean difference went from ${f.n(before)} to ${f.n(after)}.` : `Sebanyak ${f.count(v.pairs!)} dari ${f.count(v.treated!)} kasus perlakuan memperoleh pasangan, dan selisih rata-rata terstandar terbesar berubah dari ${f.n(before)} menjadi ${f.n(after)}.`,
      significant(v.p!) ? (en ? `Among the matched pairs, ${p.change ? "the change in " : ""}${p.outcome.label} was ${v.att! < 0 ? "lower" : "higher"} in the treated cases, ${estimate}.` : `Pada pasangan yang terbentuk, ${p.change ? "perubahan " : ""}${p.outcome.label} lebih ${v.att! < 0 ? "rendah" : "tinggi"} pada kasus perlakuan, ${estimate}.`) : (en ? `Among the matched pairs, no difference in ${p.change ? "the change in " : ""}${p.outcome.label} was shown, ${estimate}.` : `Pada pasangan yang terbentuk, tidak ditemukan perbedaan ${p.change ? "perubahan " : ""}${p.outcome.label}, ${estimate}.`),
      en ? "Matching accounts only for what was measured." : "Pemadanan hanya memperhitungkan variabel yang diukur.",
    ];
  };
}

function reliability(p: Of<"reliability">, v: Values): Writer {
  return (f, l) => {
    const en = l === "en";
    const a = v.alpha!;
    const word = a >= 0.9 ? ["excellent", "sangat baik"] : a >= 0.8 ? ["good", "baik"] : a >= 0.7 ? ["acceptable", "dapat diterima"] : a >= 0.6 ? ["questionable", "diragukan"] : ["poor", "rendah"];
    const items = p.variables.map((x, i) => ({ x, total: v[`total_${i}`]!, deleted: v[`deleted_${i}`] }));
    const weak = items.filter((i) => i.total < 0.3);
    return [
      en ? `The internal consistency of the ${p.variables.length} items was ${word[0]}, Cronbach’s *α* = ${f.r(a)}, 95% CI ${f.ci(v.low!, v.high!, true)}${v.omega === undefined ? "" : `, McDonald’s *ω* = ${f.r(v.omega)}`} (*n* = ${f.count(v.n!)}).` : `Konsistensi internal ${p.variables.length} butir tergolong ${word[1]}, Cronbach’s *α* = ${f.r(a)}, 95% CI ${f.ci(v.low!, v.high!, true)}${v.omega === undefined ? "" : `, McDonald’s *ω* = ${f.r(v.omega)}`} (*n* = ${f.count(v.n!)}).`,
      en ? `Corrected item–total correlations ranged from ${f.r(Math.min(...items.map((i) => i.total)))} to ${f.r(Math.max(...items.map((i) => i.total)))}.` : `Korelasi butir-total terkoreksi berkisar antara ${f.r(Math.min(...items.map((i) => i.total)))} dan ${f.r(Math.max(...items.map((i) => i.total)))}.`,
      ...(weak.length ? [en ? `${some(weak.map((i) => i.x.name), l)} ${weak.length === 1 ? "was" : "were"} below the usual limit of ${f.r(0.3)}${weak.length === 1 && weak[0]!.deleted !== undefined ? `; without it, *α* would be ${f.r(weak[0]!.deleted!)}` : ""}.` : `${some(weak.map((i) => i.x.name), l)} berada di bawah batas yang lazim, yaitu ${f.r(0.3)}${weak.length === 1 && weak[0]!.deleted !== undefined ? `; tanpa butir ini, *α* menjadi ${f.r(weak[0]!.deleted!)}` : ""}.`] : []),
    ];
  };
}

function pca(p: Of<"pca">, v: Values): Writer {
  return (f, l) => {
    const en = l === "en";
    const [k, kept] = [v.k!, v.kept!];
    const eigen = Array.from({ length: k }, (_, i) => v[`eigen_${i}`]!);
    const groups = Array.from({ length: kept }, (_, j) => p.variables.map((x, i) => ({ x, size: Math.abs(v[`l_${i}_${j}`]!), best: Array.from({ length: kept }, (_x, m) => Math.abs(v[`l_${i}_${m}`]!)) })).filter((i) => i.size >= 0.4 && i.size === Math.max(...i.best)).sort((a, b) => b.size - a.size).map((i) => i.x.name));
    const kmo = v.kmo! >= 0.5 ? ["The variables were suitable for a component analysis", "Variabel layak untuk analisis komponen"] : ["The variables shared little, which limits this analysis", "Variabel hanya sedikit berkaitan, sehingga hasil analisis ini terbatas"];
    return [
      `${kmo[en ? 0 : 1]}, KMO = ${f.r(v.kmo!)}, Bartlett${en ? "’s" : ""} χ²(${v.df}, *N* = ${f.count(v.n!)}) = ${f.statistic(v.chi2!)}, ${f.p(v.chi2_p!)}.`,
      en ? `A principal component analysis${kept > 1 ? " with varimax rotation" : ""} of ${k} variables kept ${kept} ${kept === 1 ? "component" : "components"}, with ${kept === 1 ? "an eigenvalue" : "eigenvalues"} of ${some(eigen.slice(0, kept).map((e) => f.n(e)), l, between(l))}, which explained ${f.percent(v.explained!)} of the variation.` : `Analisis komponen utama${kept > 1 ? " dengan rotasi varimax" : ""} terhadap ${k} variabel mempertahankan ${kept} komponen, dengan nilai eigen ${some(eigen.slice(0, kept).map((e) => f.n(e)), l, between(l))}, yang menjelaskan ${f.percent(v.explained!)} variasi.`,
      ...(kept <= MOST ? groups.map((names, j) => (names.length ? (en ? `Component ${j + 1} was formed mainly by ${some(names, l)}.` : `Komponen ${j + 1} terutama dibentuk oleh ${some(names, l)}.`) : "")).filter(Boolean) : []),
    ];
  };
}

function kmeans(p: Of<"kmeans">, v: Values): Writer {
  return (f, l) => {
    const en = l === "en";
    const k = v.k!;
    const s = v.silhouette!;
    const word = s >= 0.5 ? ["clearly separated", "terpisah dengan jelas"] : s >= 0.25 ? ["partly separated", "terpisah sebagian"] : ["hardly separated", "hampir tidak terpisah"];
    const show = p.variables.map((_, j) => f.on(Math.max(...Array.from({ length: k }, (_x, i) => Math.abs(v[`mean_${i}_${j}`]!)))));
    const shown = p.variables.slice(0, 5);
    return [
      en ? `K-means clustering of ${f.count(v.n!)} cases on ${p.variables.length} standardized variables (${some(p.variables.map((x) => x.name), l)}) gave ${k} clusters, which explained ${f.percent(v.explained!)} of the variation.` : `Pengelompokan *K-means* terhadap ${f.count(v.n!)} kasus berdasarkan ${p.variables.length} variabel terstandar (${some(p.variables.map((x) => x.name), l)}) menghasilkan ${k} klaster yang menjelaskan ${f.percent(v.explained!)} variasi.`,
      en ? `The clusters were ${word[0]}, average silhouette = ${f.r(s)}.` : `Klaster yang terbentuk ${word[1]}, rata-rata siluet = ${f.r(s)}.`,
      ...Array.from({ length: k }, (_, i) => `${en ? "Cluster" : "Klaster"} ${i + 1} (*n* = ${f.count(v[`size_${i}`]!)}): ${shown.map((x, j) => `${x.name} *M* = ${show[j]!(v[`mean_${i}_${j}`])}`).join(", ")}.`),
    ];
  };
}

function power(p: Of<"power">, v: Values): Writer {
  return (f, l) => {
    const en = l === "en";
    const o = p.input.options as Record<string, number>;
    const each = o.design !== 1;
    const design = en ? ["an independent-samples *t* test", "a paired-samples *t* test", `a one-way ANOVA with ${o.k} groups`][o.design!] : ["uji *t* sampel independen", "uji *t* berpasangan", `ANOVA satu arah dengan ${o.k} kelompok`][o.design!];
    const size = `${o.design === 2 ? "*f*" : "*d*"} = ${f.n(o.effect!)}`;
    const alpha = `*α* = ${en ? String(o.alpha!).replace(/^0/, "") : String(o.alpha!).replace(".", ",")}`;
    const [n80, n90] = [Math.ceil(v.n80! - 1e-6), Math.ceil(v.n90! - 1e-6)];
    return [
      en ? `An a priori power analysis for ${design} (${o.design === 2 ? "" : "two-sided, "}${alpha}) showed that ${f.count(n80)} cases${each ? " in each group" : ""} are needed to find an effect of ${size} with a power of ${f.r(0.8)}, and ${f.count(n90)} with a power of ${f.r(0.9)}.` : `Analisis kekuatan uji *a priori* untuk ${design} (${o.design === 2 ? "" : "dua sisi, "}${alpha}) menunjukkan bahwa dibutuhkan ${f.count(n80)} kasus${each ? " per kelompok" : ""} untuk mendeteksi efek ${size} dengan kekuatan ${f.r(0.8)}, dan ${f.count(n90)} kasus untuk kekuatan ${f.r(0.9)}.`,
      en ? `With ${f.count(o.n!)} cases${each ? " in each group" : ""}, the power is ${f.r(v.power!)}.` : `Dengan ${f.count(o.n!)} kasus${each ? " per kelompok" : ""}, kekuatan uji sebesar ${f.r(v.power!)}.`,
    ];
  };
}

const formats = { en: numbers("en"), id: numbers("id") };

/** A sentence may start with the name of a variable, which keeps its own spelling. Everything else starts with a capital. */
export function narrative(p: Prepared, v: Values, test: TestName | undefined): Record<Language, Markup> {
  const write = ((): Writer => {
    switch (p.kind) {
      case "compare": return compare(p, v, test!);
      case "paired": return paired(p, v, test!);
      case "correlation": return correlation(p, v, test!);
      case "linear": return linear(p, v, test!);
      case "logistic": return logistic(p, v);
      case "did": return did(p, v);
      case "psm": return psm(p, v);
      case "reliability": return reliability(p, v);
      case "pca": return pca(p, v);
      case "kmeans": return kmeans(p, v);
      case "power": return power(p, v);
    }
  })();
  const left = p.rows - p.used;
  const missing = (l: Language) => (left > 0 ? [l === "en" ? `Rows with a missing value were left out (${formats.en.count(left)} of ${formats.en.count(p.rows)}).` : `Baris dengan nilai yang hilang tidak disertakan (${formats.id.count(left)} dari ${formats.id.count(p.rows)}).`] : []);
  const text = (l: Language) => [...write(formats[l], l), ...missing(l)].join(" ").slice(0, 7900);
  return { en: text("en"), id: text("id") };
}
