import type { Prepared } from "@/lib/analysis/prepare";
import type { TestName } from "@/lib/analysis/report";
import type { Input } from "@/lib/stats/tests/types";
import { py, python, quote, r, rScript, termName, value, type Origin, type Script } from "./code";

/**
 * The same analysis as a script in Python and in R, from the file to the numbers. The names they print are the ones the
 * engines use, so test/scripts.test.ts can run every script and compare what it prints with what the page shows.
 */
type Of<K extends Prepared["kind"]> = Extract<Prepared, { kind: K }>;
type Pair = { py: Script; r: Script; names: string[] };

const names = (list: (string | undefined)[]) => list.filter((n): n is string => Boolean(n));

// Compare --------------------------------------------------------------------------------------------------------------

function compare(p: Of<"compare">, test: TestName): Pair {
  const [y, g] = [p.outcome.name, p.by.name];
  const two = p.levels.length === 2;
  const levels = p.code.levels;
  const pyHead = `import itertools
from scipy import stats

used = data.dropna(subset=${py.list([y, g])})
groups = [used.loc[used[${quote(g)}] == level, ${quote(y)}].to_numpy() for level in ${py.list(levels)}]

# Assumptions: a normal distribution in each group, and equal variances
for i, x in enumerate(groups):
    if len(x) <= 5000:
        show(f"w_{i}", stats.shapiro(x).statistic)
        show(f"wp_{i}", stats.shapiro(x).pvalue)
    show(f"skew_{i}", stats.skew(x, bias=False))
levene = stats.levene(*groups, center="median")
show("levene", levene.statistic)
show("levene_p", levene.pvalue)
`;
  const rHead = `used <- data[complete.cases(data[${r.list([y, g])}]), ]
groups <- lapply(${r.list(levels)}, function(level) used[[${quote(y)}]][used[[${quote(g)}]] == level])
y <- unlist(groups)
group <- factor(rep(seq_along(groups), lengths(groups)))

# Assumptions: a normal distribution in each group, and equal variances
for (i in seq_along(groups)) {
  x <- groups[[i]]; n <- length(x); m <- x - mean(x)
  if (n <= 5000) {
    show(paste0("w_", i - 1), shapiro.test(x)$statistic)
    show(paste0("wp_", i - 1), shapiro.test(x)$p.value)
  }
  show(paste0("skew_", i - 1), mean(m^3) / mean(m^2)^1.5 * sqrt(n * (n - 1)) / (n - 2))
}
levene <- anova(lm(abs(y - ave(y, group, FUN = median)) ~ group))
show("levene", levene[1, "F value"])
show("levene_p", levene[1, "Pr(>F)"])
`;
  const body: Record<string, [string, string]> = {
    "mann-whitney": [`
# Mann-Whitney U test, exact for a small group without ties
a, b = groups
n1, n2 = len(a), len(b)
ties = len(np.unique(np.concatenate(groups))) < n1 + n2
u, p = stats.mannwhitneyu(a, b, method="exact" if min(n1, n2) <= 8 and not ties else "asymptotic")
rank_biserial = 2 * u / (n1 * n2) - 1
half = stats.norm.ppf(0.975) * np.sqrt((n1 + n2 + 1) / (3 * n1 * n2))
show("u", u)
show("u_p", p)
show("rb", rank_biserial)
show("rb_low", np.tanh(np.arctanh(rank_biserial) - half))
show("rb_high", np.tanh(np.arctanh(rank_biserial) + half))
if n1 * n2 <= 4_000_000:
    # Hodges-Lehmann estimate of the shift
    shifts = np.sort(np.subtract.outer(a, b).ravel())
    k = max(0, int(np.floor(n1 * n2 / 2 - stats.norm.ppf(0.975) * np.sqrt(n1 * n2 * (n1 + n2 + 1) / 12))))
    show("shift", np.median(shifts))
    show("shift_low", shifts[k])
    show("shift_high", shifts[-k - 1])`, `
# Mann-Whitney U test (R calls the statistic W), exact for a small group without ties
a <- groups[[1]]; b <- groups[[2]]
n1 <- as.numeric(length(a)); n2 <- as.numeric(length(b))
test <- wilcox.test(a, b, exact = min(n1, n2) <= 8 && !anyDuplicated(y))
rank_biserial <- 2 * test$statistic / (n1 * n2) - 1
half <- qnorm(0.975) * sqrt((n1 + n2 + 1) / (3 * n1 * n2))
show("u", test$statistic)
show("u_p", test$p.value)
show("rb", rank_biserial)
show("rb_low", tanh(atanh(rank_biserial) - half))
show("rb_high", tanh(atanh(rank_biserial) + half))
if (n1 * n2 <= 4e6) {
  # Hodges-Lehmann estimate of the shift
  shifts <- sort(as.vector(outer(a, b, "-")))
  k <- max(0, floor(n1 * n2 / 2 - qnorm(0.975) * sqrt(n1 * n2 * (n1 + n2 + 1) / 12)))
  show("shift", median(shifts))
  show("shift_low", shifts[k + 1])
  show("shift_high", shifts[length(shifts) - k])
}`],
    kruskal: [`
# Kruskal-Wallis test, then Dunn's test for every pair with Holm's adjustment
h, p = stats.kruskal(*groups)
n = sum(len(x) for x in groups)
show("h", h)
show("h_p", p)
show("eps2", h / (n - 1))
ranks = np.split(stats.rankdata(np.concatenate(groups)), np.cumsum([len(x) for x in groups])[:-1])
counts = np.unique(np.concatenate(groups), return_counts=True)[1].astype(float)
variance = n * (n + 1) / 12 - (counts**3 - counts).sum() / (12 * (n - 1))
pairs = list(itertools.combinations(range(len(groups)), 2))
z = np.array([(ranks[i].mean() - ranks[j].mean()) / np.sqrt(variance * (1 / len(ranks[i]) + 1 / len(ranks[j]))) for i, j in pairs])
raw = 2 * stats.norm.sf(np.abs(z))
order = np.argsort(raw)
holm = np.empty(len(raw))
holm[order] = np.minimum(1, np.maximum.accumulate(raw[order] * np.arange(len(raw), 0, -1)))
for (i, j), statistic, adjusted in zip(pairs, z, holm):
    show(f"dunn_z_{i}_{j}", statistic)
    show(f"dunn_p_{i}_{j}", adjusted)`, `
# Kruskal-Wallis test, then Dunn's test for every pair with Holm's adjustment
test <- kruskal.test(y, group)
n <- length(y)
show("h", test$statistic)
show("h_p", test$p.value)
show("eps2", test$statistic / (n - 1))
ranks <- tapply(rank(y), group, mean)
size <- lengths(groups)
counts <- as.numeric(table(y))
variance <- n * (n + 1) / 12 - sum(counts^3 - counts) / (12 * (n - 1))
pairs <- combn(length(groups), 2)
z <- apply(pairs, 2, function(p) (ranks[p[1]] - ranks[p[2]]) / sqrt(variance * sum(1 / size[p])))
adjusted <- p.adjust(2 * pnorm(-abs(z)), "holm")
for (k in seq_along(z)) {
  pair <- paste(pairs[, k] - 1, collapse = "_")
  show(paste0("dunn_z_", pair), z[k])
  show(paste0("dunn_p_", pair), adjusted[k])
}`],
  };
  for (const [name, equal] of [["student", true], ["welch", false]] as const) {
    const pre = equal ? "t" : "welch";
    const keys = equal ? ["t", "t_p", "diff_low", "diff_high"] : ["welch_t", "welch_p", "welch_low", "welch_high"];
    body[name] = [`
# ${equal ? "Student" : "Welch"}'s t test
a, b = groups
test = stats.ttest_ind(a, b, equal_var=${equal ? "True" : "False"})
interval = test.confidence_interval()
n1, n2 = len(a), len(b)
pooled = np.sqrt(((n1 - 1) * a.var(ddof=1) + (n2 - 1) * b.var(ddof=1)) / (n1 + n2 - 2))
show("diff", a.mean() - b.mean())
show("${keys[0]}", test.statistic)
show("${pre}_df", test.df)
show("${keys[1]}", test.pvalue)
show("${keys[2]}", interval.low)
show("${keys[3]}", interval.high)
show("d", (a.mean() - b.mean()) / pooled)  # Cohen's d
show("g", (a.mean() - b.mean()) / pooled * (1 - 3 / (4 * (n1 + n2 - 2) - 1)))  # Hedges' g`, `
# ${equal ? "Student" : "Welch"}'s t test
a <- groups[[1]]; b <- groups[[2]]
test <- t.test(a, b, var.equal = ${equal ? "TRUE" : "FALSE"})
n1 <- length(a); n2 <- length(b)
pooled <- sqrt(((n1 - 1) * var(a) + (n2 - 1) * var(b)) / (n1 + n2 - 2))
show("diff", mean(a) - mean(b))
show("${keys[0]}", test$statistic)
show("${pre}_df", test$parameter)
show("${keys[1]}", test$p.value)
show("${keys[2]}", test$conf.int[1])
show("${keys[3]}", test$conf.int[2])
show("d", (mean(a) - mean(b)) / pooled)  # Cohen's d
show("g", (mean(a) - mean(b)) / pooled * (1 - 3 / (4 * (n1 + n2 - 2) - 1)))  # Hedges' g`];
  }
  for (const [name, equal] of [["anova", true], ["welch-anova", false]] as const) {
    const [f, fp, after] = equal ? ["f", "f_p", "tukey"] : ["welch_f", "welch_fp", "gh"];
    body[name] = [`
# ${equal ? "One-way ANOVA, then Tukey's HSD" : "Welch's ANOVA, then the Games-Howell test"} for every pair
test = stats.f_oneway(*groups${equal ? "" : ", equal_var=False"})
show("${f}", test.statistic)
show("${fp}", test.pvalue)
everything = np.concatenate(groups)
within = sum(((x - x.mean()) ** 2).sum() for x in groups)
total = ((everything - everything.mean()) ** 2).sum()
show("eta2", 1 - within / total)
after = stats.tukey_hsd(*groups${equal ? "" : ", equal_var=False"})
interval = after.confidence_interval()
for i, j in itertools.combinations(range(len(groups)), 2):
    show(f"tukey_{i}_{j}", after.statistic[i, j])
    show(f"${after}_low_{i}_{j}", interval.low[i, j])
    show(f"${after}_high_{i}_{j}", interval.high[i, j])
    show(f"${after}_p_{i}_{j}", after.pvalue[i, j])`, `
# ${equal ? "One-way ANOVA, then Tukey's HSD" : "Welch's ANOVA, then the Games-Howell test"} for every pair
test <- oneway.test(y ~ group, var.equal = ${equal ? "TRUE" : "FALSE"})
show("${f}", test$statistic)
show("${fp}", test$p.value)
squares <- anova(lm(y ~ group))
show("eta2", squares[1, "Sum Sq"] / sum(squares[["Sum Sq"]]))
k <- length(groups)
size <- lengths(groups); average <- sapply(groups, mean); variance <- sapply(groups, var)
for (pair in asplit(combn(k, 2), 2)) {
  gap <- average[pair[1]] - average[pair[2]]
${equal ? `  error <- sqrt(squares[2, "Mean Sq"] * sum(1 / size[pair]) / 2)
  df <- length(y) - k` : `  share <- variance[pair] / size[pair]
  error <- sqrt(sum(share) / 2)
  df <- sum(share)^2 / sum(share^2 / (size[pair] - 1))`}
  half <- qtukey(0.95, k, df) * error
  key <- paste(pair - 1, collapse = "_")
  show(paste0("tukey_", key), gap)
  show(paste0("${after}_low_", key), gap - half)
  show(paste0("${after}_high_", key), gap + half)
  show(paste0("${after}_p_", key), ptukey(abs(gap) / error, k, df, lower.tail = FALSE))
}`];
  }
  const [a, b] = body[test]!;
  const needs = test === "welch-anova" ? ["scipy 1.16 or newer"] : ["scipy"];
  return { names: [y, g], py: { needs, body: (two || test === "mann-whitney" ? pyHead.replace("import itertools\n", "") : pyHead) + a }, r: { needs: [], body: rHead + b } };
}

function paired(p: Of<"paired">, test: TestName): Pair {
  const [a, b] = [p.a.name, p.b.name];
  const t = test === "paired-t";
  return {
    names: [a, b],
    py: { needs: ["scipy"], body: `from scipy import stats

used = data.dropna(subset=${py.list([a, b])})
# Rounded, so that 2.3 - 2.0 and 1.3 - 1.0 are the same difference
change = (used[${quote(a)}] - used[${quote(b)}]).round(10).to_numpy()
n = len(change)

# Assumption: the differences are normally distributed
if n <= 5000:
    show("w", stats.shapiro(change).statistic)
    show("wp", stats.shapiro(change).pvalue)
show("skew", stats.skew(change, bias=False))
${t ? `
# Paired t test
test = stats.ttest_1samp(change, 0)
interval = test.confidence_interval()
show("diff", change.mean())
show("t", test.statistic)
show("df", n - 1)
show("p", test.pvalue)
show("low", interval.low)
show("high", interval.high)
show("dz", change.mean() / change.std(ddof=1))  # Cohen's d of the differences` : `
# Wilcoxon signed-rank test, exact for up to 25 cases without ties
moved = change[change != 0]
r = len(moved)
exact = r <= 25 and r == n and len(np.unique(np.abs(moved))) == r
up = stats.rankdata(np.abs(moved))[moved > 0].sum()
show("median_diff", np.median(change))
show("v", up)
show("v_p", stats.wilcoxon(moved, correction=not exact, method="exact" if exact else "asymptotic").pvalue)
show("rb", 2 * up / (r * (r + 1) / 2) - 1)  # rank-biserial correlation`}` },
    r: { needs: [], body: `used <- data[complete.cases(data[${r.list([a, b])}]), ]
# Rounded, so that 2.3 - 2.0 and 1.3 - 1.0 are the same difference
change <- round(used[[${quote(a)}]] - used[[${quote(b)}]], 10)
n <- length(change)

# Assumption: the differences are normally distributed
if (n <= 5000) {
  show("w", shapiro.test(change)$statistic)
  show("wp", shapiro.test(change)$p.value)
}
m <- change - mean(change)
show("skew", mean(m^3) / mean(m^2)^1.5 * sqrt(n * (n - 1)) / (n - 2))
${t ? `
# Paired t test
test <- t.test(change)
show("diff", mean(change))
show("t", test$statistic)
show("df", test$parameter)
show("p", test$p.value)
show("low", test$conf.int[1])
show("high", test$conf.int[2])
show("dz", mean(change) / sd(change))  # Cohen's d of the differences` : `
# Wilcoxon signed-rank test, exact for up to 25 cases without ties
moved <- change[change != 0]
r <- length(moved)
test <- wilcox.test(moved, exact = r <= 25 && r == n && !anyDuplicated(abs(moved)))
show("median_diff", median(change))
show("v", test$statistic)
show("v_p", test$p.value)
show("rb", 2 * test$statistic / (r * (r + 1) / 2) - 1)  # rank-biserial correlation`}` },
  };
}

// Relationships --------------------------------------------------------------------------------------------------------

function correlation(p: Of<"correlation">, test: TestName): Pair {
  const x = p.variables.map((v) => v.name);
  const rank = test === "spearman";
  const key = rank ? "rho" : "r";
  const pKey = rank ? "rho_p" : "p";
  return {
    names: x,
    py: { needs: ["scipy"], body: `import itertools
from scipy import stats

# ${rank ? "Spearman's rho" : "Pearson's r"} for every pair, on the rows where both are known
variables = ${py.list(x)}
for (i, a), (j, b) in itertools.combinations(enumerate(variables), 2):
    pair = data[[a, b]].dropna()
    test = stats.${rank ? "spearmanr" : "pearsonr"}(pair[a], pair[b])
    print(a, "and", b)
    show(f"n_{i}_{j}", len(pair))
    show(f"${key}_{i}_{j}", test.statistic)
    show(f"${pKey}_{i}_{j}", test.pvalue)` },
    r: { needs: [], body: `# ${rank ? "Spearman's rho" : "Pearson's r"} for every pair, on the rows where both are known
variables <- ${r.list(x)}
for (pair in asplit(combn(length(variables), 2), 2)) {
  both <- na.omit(data[variables[pair]])
  ${rank ? "# Pearson's r of the ranks, with the t approximation for p\n  test <- cor.test(rank(both[[1]]), rank(both[[2]]))" : "test <- cor.test(both[[1]], both[[2]])"}
  key <- paste(pair - 1, collapse = "_")
  cat(variables[pair[1]], "and", variables[pair[2]], "\\n")
  show(paste0("n_", key), nrow(both))
  show(paste0("${key}_", key), test$estimate)
  show(paste0("${pKey}_", key), test$p.value)
}` },
  };
}

const pyTerms = (p: { terms: Of<"linear">["terms"] }, frame = "used") => `x = pd.DataFrame({\n${p.terms.map((t) => `    ${quote(termName(t))}: ${py.term(t, frame)},`).join("\n")}\n})`;
const rTerms = (p: { terms: Of<"linear">["terms"] }, frame = "used") => `x <- cbind(\n${p.terms.map((t) => `  ${quote(termName(t))} = ${r.term(t, frame)}`).join(",\n")}\n)`;
const vif = {
  py: `if x.shape[1] > 1:\n    for i, value in enumerate(np.diag(np.linalg.inv(x.corr().to_numpy()))):\n        show(f"vif_{i + 1}", value)`,
  r: `if (ncol(x) > 1) for (i in seq_len(ncol(x))) show(paste0("vif_", i), diag(solve(cor(x)))[i])`,
};

function linear(p: Of<"linear">, test: TestName): Pair {
  const list = [p.outcome.name, ...new Set(p.terms.map((t) => t.name))];
  const robust = test === "hc3";
  const pre = robust ? "hc_" : "";
  return {
    names: list,
    py: { needs: ["scipy", "statsmodels"], body: `import statsmodels.api as sm
from scipy import stats
from statsmodels.stats.diagnostic import het_breuschpagan
from statsmodels.stats.stattools import durbin_watson

used = data.dropna(subset=${py.list(list)})
y = used[${quote(p.outcome.name)}]
${pyTerms(p)}

# Linear regression${robust ? " with standard errors that allow for unequal variance (HC3)" : ""}
fit = sm.OLS(y, sm.add_constant(x)).fit()
print(fit.summary())
show("n", fit.nobs)
show("r2", fit.rsquared)
show("adj_r2", fit.rsquared_adj)
show("f", fit.fvalue)
show("f_p", fit.f_pvalue)
${robust ? 'chosen = fit.get_robustcov_results("HC3", use_t=True)' : "chosen = fit"}
interval = np.asarray(chosen.conf_int())
for i, name in enumerate(["Constant", *x.columns]):
    print(name)
    show(f"b_{i}", np.asarray(chosen.params)[i])
    show(f"${pre}se_{i}", np.asarray(chosen.bse)[i])
    show(f"${pre}p_{i}", np.asarray(chosen.pvalues)[i])
    show(f"${pre}low_{i}", interval[i, 0])
    show(f"${pre}high_{i}", interval[i, 1])

# Assumptions
spread = het_breuschpagan(fit.resid, fit.model.exog)
show("bp", spread[0])
show("bp_p", spread[1])
show("dw", durbin_watson(fit.resid))
if fit.nobs <= 5000:
    show("w", stats.shapiro(fit.resid).statistic)
${vif.py}` },
    r: { needs: robust ? ["sandwich"] : [], body: `${robust ? "library(sandwich)\n" : ""}used <- data[complete.cases(data[${r.list(list)}]), ]
y <- used[[${quote(p.outcome.name)}]]
${rTerms(p)}

# Linear regression${robust ? " with standard errors that allow for unequal variance (HC3)" : ""}
fit <- lm(y ~ x)
result <- summary(fit)
print(result)
show("n", length(y))
show("r2", result$r.squared)
show("adj_r2", result$adj.r.squared)
f <- result$fstatistic
show("f", f[1])
show("f_p", pf(f[1], f[2], f[3], lower.tail = FALSE))
b <- coef(fit)
error <- ${robust ? 'sqrt(diag(vcovHC(fit, "HC3")))' : "result$coefficients[, 2]"}
half <- qt(0.975, df.residual(fit)) * error
for (i in seq_along(b)) {
  show(paste0("b_", i - 1), b[i])
  show(paste0("${pre}se_", i - 1), error[i])
  show(paste0("${pre}p_", i - 1), 2 * pt(-abs(b[i] / error[i]), df.residual(fit)))
  show(paste0("${pre}low_", i - 1), b[i] - half[i])
  show(paste0("${pre}high_", i - 1), b[i] + half[i])
}

# Assumptions
e <- resid(fit)
spread <- length(y) * summary(lm(e^2 ~ x))$r.squared
show("bp", spread)
show("bp_p", pchisq(spread, ncol(x), lower.tail = FALSE))
show("dw", sum(diff(e)^2) / sum(e^2))
if (length(y) <= 5000) show("w", shapiro.test(e)$statistic)
${vif.r}` },
  };
}

function logistic(p: Of<"logistic">): Pair {
  const list = [p.outcome.name, ...new Set(p.terms.map((t) => t.name))];
  const cut = p.input.options.cut as number;
  const one = p.code.ones.y!;
  return {
    names: list,
    py: { needs: ["scipy", "statsmodels"], body: `import statsmodels.api as sm
from scipy import stats

used = data.dropna(subset=${py.list(list)})
y = (used[${quote(p.outcome.name)}] == ${value(one)}).astype(float)
${pyTerms(p)}

# Logistic regression
fit = sm.Logit(y, sm.add_constant(x)).fit(disp=0, maxiter=200, tol=1e-12)
print(fit.summary())
show("n", fit.nobs)
show("events", y.sum())
show("chi2", fit.llr)
show("chi2_p", fit.llr_pvalue)
show("mcfadden", fit.prsquared)
interval = np.exp(fit.conf_int().to_numpy())
for i, name in enumerate(fit.params.index):
    print(name)
    show(f"b_{i}", fit.params.iloc[i])
    show(f"se_{i}", fit.bse.iloc[i])
    show(f"p_{i}", fit.pvalues.iloc[i])
    show(f"or_{i}", np.exp(fit.params.iloc[i]))
    show(f"low_{i}", interval[i, 0])
    show(f"high_{i}", interval[i, 1])

# How well it tells the outcomes apart, and its predictions at a cut-off of ${cut}
chance = fit.predict()
event = y.to_numpy() == 1
show("auc", stats.mannwhitneyu(chance[event], chance[~event]).statistic / (int(event.sum()) * int((~event).sum())))
show("tp", ((chance >= ${cut}) & event).sum())
show("fp", ((chance >= ${cut}) & ~event).sum())
show("fn", ((chance < ${cut}) & event).sum())
show("tn", ((chance < ${cut}) & ~event).sum())
${vif.py}` },
    r: { needs: [], body: `used <- data[complete.cases(data[${r.list(list)}]), ]
y <- as.numeric(used[[${quote(p.outcome.name)}]] == ${value(one)})
${rTerms(p)}

# Logistic regression
fit <- glm(y ~ x, binomial, epsilon = 1e-14, maxit = 100)
print(summary(fit))
b <- coef(fit)
error <- summary(fit)$coefficients[, 2]
chi2 <- fit$null.deviance - fit$deviance
show("n", length(y))
show("events", sum(y))
show("chi2", chi2)
show("chi2_p", pchisq(chi2, ncol(x), lower.tail = FALSE))
show("mcfadden", chi2 / fit$null.deviance)
for (i in seq_along(b)) {
  show(paste0("b_", i - 1), b[i])
  show(paste0("se_", i - 1), error[i])
  show(paste0("p_", i - 1), 2 * pnorm(-abs(b[i] / error[i])))
  show(paste0("or_", i - 1), exp(b[i]))
  show(paste0("low_", i - 1), exp(b[i] - qnorm(0.975) * error[i]))
  show(paste0("high_", i - 1), exp(b[i] + qnorm(0.975) * error[i]))
}

# How well it tells the outcomes apart, and its predictions at a cut-off of ${cut}
chance <- fitted(fit)
events <- sum(y)
show("auc", (sum(rank(chance)[y == 1]) - events * (events + 1) / 2) / (events * (length(y) - events)))
show("tp", sum(chance >= ${cut} & y == 1))
show("fp", sum(chance >= ${cut} & y == 0))
show("fn", sum(chance < ${cut} & y == 1))
show("tn", sum(chance < ${cut} & y == 0))
${vif.r}` },
  };
}

// Causes ---------------------------------------------------------------------------------------------------------------

function did(p: Of<"did">): Pair {
  const n = p.code.names;
  const o = p.code.ones;
  const panel = Boolean(n.unit && n.time);
  const list = names([n.y, n.treated, n.post, ...(panel ? [n.unit, n.time] : [n.time, n.unit])]);
  const hasPre = p.change > 1 && panel;
  return {
    names: list,
    py: { needs: ["scipy", "statsmodels"], body: `import statsmodels.formula.api as smf
from scipy import stats

used = data.dropna(subset=${py.list(list)})
frame = pd.DataFrame({
    "y": used[${quote(n.y!)}],
    "treated": (used[${quote(n.treated!)}] == ${value(o.treated!)}).astype(float),
    "post": (used[${quote(n.post!)}] == ${value(o.post!)}).astype(float),${panel ? `
    "unit": used[${quote(n.unit!)}].rank(method="dense").astype(int),
    "time": used[${quote(n.time!)}].rank(method="dense").astype(int),` : ""}
})
frame["did"] = frame["treated"] * frame["post"]
${panel ? `

def clustered(formula, rows, term):
    """OLS with standard errors clustered by case, judged on a t distribution with cases - 1 degrees of freedom."""
    fit = smf.ols(formula, rows).fit(cov_type="cluster", cov_kwds={"groups": rows["unit"]})
    b, error, df = fit.params[term], fit.bse[term], rows["unit"].nunique() - 1
    return b, error, b / error, 2 * stats.t.sf(abs(b / error), df), df


# Two-way fixed effects: every case and every period has its own level
att, error, t, p, df = clustered("y ~ did + C(unit) + C(time)", frame, "did")` : `
# The difference between the two changes, with standard errors that allow for unequal variance (HC1)
fit = smf.ols("y ~ treated + post + did", frame).fit(cov_type="HC1", use_t=True)
att, error, t, p, df = fit.params["did"], fit.bse["did"], fit.tvalues["did"], fit.pvalues["did"], fit.df_resid`}
half = stats.t.ppf(0.975, df) * error
show("att", att)
show("se", error)
show("t", t)
show("p", p)
show("att_low", att - half)
show("att_high", att + half)${hasPre ? `

# Parallel trends: before the change, did the two groups move apart?
before = frame[frame["post"] == 0].assign(gap=lambda d: d["treated"] * d["time"])
slope, _, t, p, _ = clustered("y ~ gap + C(unit) + C(time)", before, "gap")
show("pre_slope", slope)
show("pre_t", t)
show("pre_p", p)` : ""}` },
    r: { needs: ["sandwich"], body: `library(sandwich)
used <- data[complete.cases(data[${r.list(list)}]), ]
frame <- data.frame(
  y = used[[${quote(n.y!)}]],
  treated = as.numeric(used[[${quote(n.treated!)}]] == ${value(o.treated!)}),
  post = as.numeric(used[[${quote(n.post!)}]] == ${value(o.post!)})${panel ? `,
  unit = used[[${quote(n.unit!)}]],
  time = match(used[[${quote(n.time!)}]], sort(unique(used[[${quote(n.time!)}]]), method = "radix"))` : ""})
frame$did <- frame$treated * frame$post
${panel ? `
# OLS with standard errors clustered by case, judged on a t distribution with cases - 1 degrees of freedom
clustered <- function(formula, rows, term) {
  fit <- lm(formula, rows)
  b <- coef(fit)[[term]]
  error <- sqrt(vcovCL(fit, cluster = rows$unit, type = "HC1")[term, term])
  df <- length(unique(rows$unit)) - 1
  list(b = b, error = error, t = b / error, p = 2 * pt(-abs(b / error), df), df = df)
}

# Two-way fixed effects: every case and every period has its own level
effect <- clustered(y ~ did + factor(unit) + factor(time), frame, "did")` : `
# The difference between the two changes, with standard errors that allow for unequal variance (HC1)
fit <- lm(y ~ treated + post + did, frame)
error <- sqrt(vcovHC(fit, "HC1")["did", "did"])
b <- coef(fit)[["did"]]
effect <- list(b = b, error = error, t = b / error, p = 2 * pt(-abs(b / error), df.residual(fit)), df = df.residual(fit))`}
half <- qt(0.975, effect$df) * effect$error
show("att", effect$b)
show("se", effect$error)
show("t", effect$t)
show("p", effect$p)
show("att_low", effect$b - half)
show("att_high", effect$b + half)${hasPre ? `

# Parallel trends: before the change, did the two groups move apart?
before <- frame[frame$post == 0, ]
before$gap <- before$treated * before$time
trend <- clustered(y ~ gap + factor(unit) + factor(time), before, "gap")
show("pre_slope", trend$b)
show("pre_t", trend$t)
show("pre_p", trend$p)` : ""}` },
  };
}

function psm(p: Of<"psm">): Pair {
  const n = p.code.names;
  const o = p.code.ones;
  const list = names([n.y, n.t, ...new Set(p.terms.map((t) => t.name)), n.unit, n.post]);
  const caliper = p.input.options.caliper as number;
  const x = p.terms.map((_, i) => `x${i}`);
  const legend = p.terms.map((t, i) => `# x${i}: ${termName(t).replace(/\s+/g, " ")}`).join("\n");
  const pyFrame = `cases = pd.DataFrame({
    "y": used[${quote(n.y!)}],
    "t": (used[${quote(n.t!)}] == ${value(o.t!)}).astype(float),
${p.terms.map((t, i) => `    "x${i}": ${py.term(t)},`).join("\n")}
})`;
  const pyPanel = !n.unit ? "" : n.post ? `
# One row for each case: the averages before the treatment, and the change of the outcome after it
unit, after = used[${quote(n.unit)}], used[${quote(n.post)}] == ${value(o.post!)}
before = cases[~after].groupby(unit[~after], sort=False).mean()
change = cases[after].groupby(unit[after], sort=False)["y"].mean() - before["y"]
cases = before.assign(y=change).dropna().reindex([u for u in unit.unique() if u in before.index]).dropna()` : `
# One row for each case: the averages of all its rows
cases = cases.groupby(used[${quote(n.unit)}], sort=False).mean()`;
  const rPanel = !n.unit ? "" : n.post ? `
# One row for each case: the averages before the treatment, and the change of the outcome after it
after <- used[[${quote(n.post)}]] == ${value(o.post!)}
unit <- factor(used[[${quote(n.unit)}]], levels = unique(used[[${quote(n.unit)}]]))
average <- function(rows) as.data.frame(lapply(cases, function(v) as.numeric(tapply(v[rows], unit[rows], mean))))
before <- average(!after)
before$y <- average(after)$y - before$y
cases <- na.omit(before)` : `
# One row for each case: the averages of all its rows
unit <- factor(used[[${quote(n.unit)}]], levels = unique(used[[${quote(n.unit)}]]))
cases <- as.data.frame(lapply(cases, function(v) as.numeric(tapply(v, unit, mean))))`;
  return {
    names: list,
    py: { needs: ["scipy", "statsmodels"], body: `import statsmodels.api as sm
from scipy import stats

used = data.dropna(subset=${py.list(list)})
${legend}
${pyFrame}
${pyPanel}
cases = cases.reset_index(drop=True)
covariates = ${py.list(x)}

# Propensity score, on the logit scale
design = sm.add_constant(cases[covariates])
score = design @ sm.Logit(cases["t"], design).fit(disp=0, maxiter=200, tol=1e-12).params
treated, control = score[cases["t"] == 1], score[cases["t"] == 0]
caliper = ${caliper} * score.std()

# 1:1 nearest neighbour without replacement, highest scores first
free, left, right = control.copy(), [], []
for case, own in treated.sort_values(ascending=False, kind="stable").items():
    distance = (free - own).abs()
    if len(free) and distance.min() <= caliper:
        left.append(case)
        right.append(distance.idxmin())
        free = free.drop(distance.idxmin())

# Balance: standardized mean differences before and after matching
for i, name in enumerate(covariates):
    c = cases[name]
    spread = np.sqrt((c[treated.index].var() + c[control.index].var()) / 2)
    show(f"smd_before_{i}", (c[treated.index].mean() - c[control.index].mean()) / spread)
    show(f"smd_after_{i}", (c[left].mean() - c[right].mean()) / spread)

# Average treatment effect on the treated
gap = cases["y"][left].to_numpy() - cases["y"][right].to_numpy()
test = stats.ttest_1samp(gap, 0)
interval = test.confidence_interval()
show("naive", cases["y"][treated.index].mean() - cases["y"][control.index].mean())
show("pairs", len(gap))
show("att", gap.mean())
show("t", test.statistic)
show("p", test.pvalue)
show("att_low", interval.low)
show("att_high", interval.high)` },
    r: { needs: [], body: `used <- data[complete.cases(data[${r.list(list)}]), ]
${legend}
cases <- data.frame(
  y = used[[${quote(n.y!)}]],
  t = as.numeric(used[[${quote(n.t!)}]] == ${value(o.t!)}),
${p.terms.map((t, i) => `  x${i} = ${r.term(t)}`).join(",\n")}
)
${rPanel}

# Propensity score, on the logit scale
score <- predict(glm(t ~ . - y, binomial, cases, epsilon = 1e-14))
treated <- which(cases$t == 1)
control <- free <- which(cases$t == 0)
caliper <- ${caliper} * sd(score)

# 1:1 nearest neighbour without replacement, highest scores first
left <- right <- integer(0)
for (i in treated[order(-score[treated])]) {
  distance <- abs(score[free] - score[i])
  if (length(free) && min(distance) <= caliper) {
    left <- c(left, i); right <- c(right, free[which.min(distance)])
    free <- free[-which.min(distance)]
  }
}

# Balance: standardized mean differences before and after matching
for (i in seq_len(${x.length}) - 1) {
  v <- cases[[paste0("x", i)]]
  spread <- sqrt((var(v[treated]) + var(v[control])) / 2)
  show(paste0("smd_before_", i), (mean(v[treated]) - mean(v[control])) / spread)
  show(paste0("smd_after_", i), (mean(v[left]) - mean(v[right])) / spread)
}

# Average treatment effect on the treated
test <- t.test(cases$y[left] - cases$y[right])
show("naive", mean(cases$y[treated]) - mean(cases$y[control]))
show("pairs", length(left))
show("att", test$estimate)
show("t", test$statistic)
show("p", test$p.value)
show("att_low", test$conf.int[1])
show("att_high", test$conf.int[2])` },
  };
}

// Scales and structure -------------------------------------------------------------------------------------------------

function reliability(p: Of<"reliability">): Pair {
  const list = p.variables.map((v) => v.name);
  const omega = list.length > 2;
  return {
    names: list,
    py: { needs: omega ? ["scipy", "statsmodels"] : ["scipy"], body: `from scipy import stats
${omega ? "from statsmodels.multivariate.factor import Factor\n" : ""}
items = data[${py.list(list)}].dropna()
n, k = items.shape


def alpha(x):
    return x.shape[1] / (x.shape[1] - 1) * (1 - x.var().sum() / x.sum(axis=1).var())


# Cronbach's alpha with Feldt's interval
a = alpha(items)
show("n", n)
show("alpha", a)
show("low", 1 - (1 - a) * stats.f.ppf(0.975, n - 1, (n - 1) * (k - 1)))
show("high", 1 - (1 - a) * stats.f.ppf(0.025, n - 1, (n - 1) * (k - 1)))
${omega ? `
# McDonald's omega, from a model with one factor
loading = Factor(corr=items.corr().to_numpy(), n_factor=1, method="ml").fit(tol=1e-12, maxiter=2000).loadings[:, 0].real
show("omega", loading.sum() ** 2 / (loading.sum() ** 2 + (1 - loading**2).sum()))
` : ""}
# Each item against the sum of the others
for i, name in enumerate(items.columns):
    rest = items.drop(columns=name)
    print(name)
    show(f"total_{i}", items[name].corr(rest.sum(axis=1)))${omega ? `
    show(f"deleted_{i}", alpha(rest))` : ""}` },
    r: { needs: [], body: `items <- na.omit(data[${r.list(list)}])
n <- nrow(items); k <- ncol(items)
alpha <- function(x) ncol(x) / (ncol(x) - 1) * (1 - sum(sapply(x, var)) / var(rowSums(x)))

# Cronbach's alpha with Feldt's interval
a <- alpha(items)
show("n", n)
show("alpha", a)
show("low", 1 - (1 - a) * qf(0.975, n - 1, (n - 1) * (k - 1)))
show("high", 1 - (1 - a) * qf(0.025, n - 1, (n - 1) * (k - 1)))
${omega ? `
# McDonald's omega, from a model with one factor
loading <- as.numeric(factanal(items, 1, control = list(opt = list(factr = 100)))$loadings)
show("omega", sum(loading)^2 / (sum(loading)^2 + sum(1 - loading^2)))
` : ""}
# Each item against the sum of the others
for (i in seq_len(k)) {
  cat(names(items)[i], "\\n")
  show(paste0("total_", i - 1), cor(items[[i]], rowSums(items[-i])))${omega ? `
  show(paste0("deleted_", i - 1), alpha(items[-i]))` : ""}
}` },
  };
}

function pca(p: Of<"pca">, kept: number): Pair {
  const list = p.variables.map((v) => v.name);
  return {
    names: list,
    py: { needs: ["scipy"], body: `from scipy import stats

x = data[${py.list(list)}].dropna()
n, k = x.shape
correlation = x.corr().to_numpy()

# Do the variables share enough? Kaiser-Meyer-Olkin and Bartlett
inverse = np.linalg.inv(correlation)
partial = inverse**2 / np.outer(np.diag(inverse), np.diag(inverse))
off = ~np.eye(k, dtype=bool)
shared = (correlation[off] ** 2).sum()
show("kmo", shared / (shared + partial[off].sum()))
chi2 = -(n - 1 - (2 * k + 5) / 6) * np.linalg.slogdet(correlation)[1]
show("chi2", chi2)
show("chi2_p", stats.chi2.sf(chi2, k * (k - 1) / 2))

# Principal components of the correlations
values, vectors = np.linalg.eigh(correlation)
values, vectors = values[::-1], vectors[:, ::-1]
for i, v in enumerate(values):
    show(f"eigen_{i}", v)
kept = ${kept}
show("explained", values[:kept].sum() / k)
loadings = vectors[:, :kept] * np.sqrt(values[:kept])
${kept > 1 ? `
# Varimax rotation with Kaiser's normalization
length = np.sqrt((loadings**2).sum(axis=1, keepdims=True))
scaled, turn = loadings / length, np.eye(kept)
for _ in range(5000):
    z = scaled @ turn
    u, _, v = np.linalg.svd(scaled.T @ (z**3 - z * (z**2).mean(axis=0)))
    before, turn = turn, u @ v
    if np.abs(turn - before).max() < 1e-13:
        break
loadings = scaled @ turn * length
` : ""}
# The strongest component first, each pointing the way most of its loadings do
loadings = loadings * np.where(loadings.sum(axis=0) < 0, -1, 1)
loadings = loadings[:, np.argsort(-(loadings**2).sum(axis=0), kind="stable")]
print(pd.DataFrame(loadings, index=x.columns).round(2))
for i, row in enumerate(loadings):
    show(f"h2_{i}", (row**2).sum())
    for j, v in enumerate(row):
        show(f"l_{i}_{j}", v)` },
    r: { needs: [], body: `x <- na.omit(data[${r.list(list)}])
n <- nrow(x); k <- ncol(x)
correlation <- cor(x)

# Do the variables share enough? Kaiser-Meyer-Olkin and Bartlett
partial <- cov2cor(solve(correlation))
off <- row(correlation) != col(correlation)
show("kmo", sum(correlation[off]^2) / (sum(correlation[off]^2) + sum(partial[off]^2)))
chi2 <- -(n - 1 - (2 * k + 5) / 6) * log(det(correlation))
show("chi2", chi2)
show("chi2_p", pchisq(chi2, k * (k - 1) / 2, lower.tail = FALSE))

# Principal components of the correlations
parts <- eigen(correlation)
for (i in seq_len(k)) show(paste0("eigen_", i - 1), parts$values[i])
kept <- ${kept}
show("explained", sum(parts$values[1:kept]) / k)
loadings <- parts$vectors[, 1:kept, drop = FALSE] %*% diag(sqrt(parts$values[1:kept]), kept)
${kept > 1 ? "\n# Varimax rotation with Kaiser's normalization\nloadings <- unclass(varimax(loadings, eps = 1e-14)$loadings)\n" : ""}
# The strongest component first, each pointing the way most of its loadings do
loadings <- loadings %*% diag(ifelse(colSums(loadings) < 0, -1, 1), kept)
loadings <- loadings[, order(-colSums(loadings^2)), drop = FALSE]
rownames(loadings) <- names(x)
print(round(loadings, 2))
for (i in seq_len(k)) {
  show(paste0("h2_", i - 1), sum(loadings[i, ]^2))
  for (j in seq_len(kept)) show(paste0("l_", i - 1, "_", j - 1), loadings[i, j])
}` },
  };
}

function kmeans(p: Of<"kmeans">, options: Input["options"]): Pair {
  const list = p.variables.map((v) => v.name);
  const start = (options.start as number[][]).map((row) => row.map((v) => Number(v.toPrecision(12))));
  return {
    names: list,
    py: { needs: ["scikit-learn"], body: `from sklearn.cluster import KMeans
from sklearn.metrics import silhouette_score

x = data[${py.list(list)}].dropna()
z = ((x - x.mean()) / x.std()).to_numpy()

# K-means on standard scores, from the best of twenty starting points
start = np.array([
${start.map((row) => `    [${row.join(", ")}],`).join("\n")}
])
fit = KMeans(n_clusters=len(start), init=start, n_init=1, max_iter=300, tol=0, algorithm="lloyd").fit(z)
sample = np.arange(min(len(z), 2000), dtype=np.int64) * len(z) // min(len(z), 2000)
show("inertia", fit.inertia_)
show("explained", 1 - fit.inertia_ / (z**2).sum())
show("silhouette", silhouette_score(z[sample], fit.labels_[sample]))

# The largest cluster first
size = np.bincount(fit.labels_)
for i, cluster in enumerate(sorted(range(len(start)), key=lambda c: (-size[c], fit.cluster_centers_[c][0]))):
    show(f"size_{i}", size[cluster])
    for j, average in enumerate(x[fit.labels_ == cluster].mean()):
        show(f"mean_{i}_{j}", average)` },
    r: { needs: ["cluster"], body: `x <- na.omit(data[${r.list(list)}])
z <- scale(x)

# K-means on standard scores, from the best of twenty starting points
start <- rbind(
${start.map((row) => `  c(${row.join(", ")})`).join(",\n")}
)
fit <- kmeans(z, start, iter.max = 300, algorithm = "Lloyd")
sample <- floor((seq_len(min(nrow(z), 2000)) - 1) * nrow(z) / min(nrow(z), 2000)) + 1
show("inertia", fit$tot.withinss)
show("explained", 1 - fit$tot.withinss / fit$totss)
show("silhouette", mean(cluster::silhouette(fit$cluster[sample], dist(z[sample, ]))[, 3]))

# The largest cluster first
place <- order(-fit$size, fit$centers[, 1])
for (i in seq_along(place)) {
  show(paste0("size_", i - 1), fit$size[place[i]])
  average <- colMeans(x[fit$cluster == place[i], ])
  for (j in seq_along(average)) show(paste0("mean_", i - 1, "_", j - 1), average[j])
}` },
  };
}

function power(p: Of<"power">): Pair {
  const o = p.input.options as Record<string, number>;
  const anova = o.design === 2;
  const solver = ["TTestIndPower", "TTestPower", "FTestAnovaPower"][o.design!]!;
  const fixed = `effect_size=${o.effect}, alpha=${o.alpha}${anova ? `, k_groups=${o.k}` : ""}`;
  const call = (rest: string) => (anova ? `power.anova.test(groups = ${o.k}, between.var = ${o.effect}^2 * ${o.k} / (${o.k} - 1), within.var = 1, sig.level = ${o.alpha}, ${rest})` : `power.t.test(delta = ${o.effect}, sd = 1, sig.level = ${o.alpha}, type = "${o.design === 1 ? "paired" : "two.sample"}", strict = TRUE, ${rest})`);
  return {
    names: [],
    py: { needs: ["statsmodels"], body: `from statsmodels.stats.power import ${solver}

# ${anova ? "One-way ANOVA. statsmodels counts all cases together, so the number is divided by the number of groups" : "Two-sided t test"}
design = ${solver}()
print("power =", float(design.power(effect_size=${o.effect}, nobs${o.design === 0 ? "1" : ""}=${anova ? o.n! * o.k! : o.n}, alpha=${o.alpha}${anova ? `, k_groups=${o.k}` : ""})))
print("n80 =", float(design.solve_power(${fixed}, power=0.8))${anova ? ` / ${o.k}` : ""})
print("n90 =", float(design.solve_power(${fixed}, power=0.9))${anova ? ` / ${o.k}` : ""})` },
    r: { needs: [], body: `cat("power =", ${call(`n = ${o.n}`)}$power, "\\n")
cat("n80 =", ${call("power = 0.8")}$n, "\\n")
cat("n90 =", ${call("power = 0.9")}$n, "\\n")` },
  };
}

/** Both scripts for one result. `origin` is missing only for the planner, which reads no file. */
export function scripts(title: string, p: Prepared, test: TestName | undefined, options: Input["options"], values: Record<string, number>, origin?: Origin): { python: string; r: string } {
  const pair = ((): Pair => {
    switch (p.kind) {
      case "compare": return compare(p, test!);
      case "paired": return paired(p, test!);
      case "correlation": return correlation(p, test!);
      case "linear": return linear(p, test!);
      case "logistic": return logistic(p);
      case "did": return did(p);
      case "psm": return psm(p);
      case "reliability": return reliability(p);
      case "pca": return pca(p, values.kept!);
      case "kmeans": return kmeans(p, options);
      case "power": return power(p);
    }
  })();
  const from = p.kind === "power" ? undefined : origin;
  return { python: python(title, from, pair.names, pair.py), r: rScript(title, from, pair.names, pair.r) };
}
