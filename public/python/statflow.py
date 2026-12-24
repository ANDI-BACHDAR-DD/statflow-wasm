"""The same tests as src/lib/stats/tests, written with scipy, statsmodels and scikit-learn.

StatFlow runs this file in the browser, on Pyodide, and compares every number with the one TypeScript found. Both use the
same names, so a result only counts as confirmed when two independent implementations agree on it.
scripts/engine/fixtures.py runs it with ordinary Python, and scripts/engine/check.R repeats the tests in R.

In the browser NumPy counts with 32 bits, so a product of two counts overflows from about 46,000 rows, without an error.
Counts are therefore turned into Python's own integers, or floats, before they are multiplied.
"""
import numpy as np
from scipy import stats

Z = stats.norm.ppf(0.975)


def series(columns, prefix="x"):
    out = []
    while f"{prefix}{len(out)}" in columns:
        out.append(columns[f"{prefix}{len(out)}"])
    return out


def tail(t, df, shift, upper):
    """The noncentral t distribution. Far out in a tail scipy may answer NaN, and there the probability is 0 or 1."""
    p = (stats.nct.sf if upper else stats.nct.cdf)(t, df, shift)
    if np.isnan(p):
        distance = (shift - t) / np.sqrt(1 + t * t / (2 * df))
        if abs(distance) < 5:
            raise ArithmeticError("scipy could not compute a noncentral t probability")
        return float((distance > 0) == upper)
    return p


def effect_interval(t, df, scale):
    """The effects whose noncentral t distribution puts the observed t at its 97.5th and at its 2.5th percentile."""
    from scipy.optimize import brentq

    reach = 5 + abs(t)
    low = brentq(lambda d: tail(t, df, d, True) - 0.025, t - reach, t + 1, xtol=1e-12, rtol=1e-14)
    high = brentq(lambda d: tail(t, df, d, False) - 0.025, t - 1, t + reach, xtol=1e-12, rtol=1e-14)
    return low * scale, high * scale


def fisher(r, error):
    return (r, r) if abs(r) >= 1 else (np.tanh(np.arctanh(r) - Z * error), np.tanh(np.arctanh(r) + Z * error))


def normality(out, x, w="w", p="wp"):
    if 3 <= len(x) <= 5000 and np.ptp(x) > 0:
        test = stats.shapiro(x)
        out[w], out[p] = test.statistic, test.pvalue


def ties(x):
    counts = np.unique(x, return_counts=True)[1].astype(float)
    return (counts**3 - counts).sum()


def holm(p):
    """Holm's adjustment: the smallest p times the number of tests, the next one times one less, and never decreasing."""
    p = np.asarray(p)
    order = np.argsort(p)
    adjusted = np.empty(len(p))
    adjusted[order] = np.minimum(1, np.maximum.accumulate(p[order] * np.arange(len(p), 0, -1)))
    return adjusted


def compare(columns, options):
    y, g, k = columns["y"], columns["g"], int(options["k"])
    groups = [y[g == i] for i in range(k)]
    out = {}
    for i, x in enumerate(groups):
        q1, median, q3 = np.quantile(x, [0.25, 0.5, 0.75])
        out |= {f"n_{i}": len(x), f"mean_{i}": x.mean(), f"sd_{i}": x.std(ddof=1), f"median_{i}": median, f"q1_{i}": q1, f"q3_{i}": q3, f"skew_{i}": stats.skew(x, bias=False)}
        normality(out, x, f"w_{i}", f"wp_{i}")
    levene = stats.levene(*groups, center="median")
    out |= {"levene": levene.statistic, "levene_p": levene.pvalue}
    return out | (two(*groups) if k == 2 else several(groups))


def two(a, b):
    n1, n2 = len(a), len(b)
    student, welch = stats.ttest_ind(a, b), stats.ttest_ind(a, b, equal_var=False)
    df, difference = n1 + n2 - 2, a.mean() - b.mean()
    pooled = np.sqrt(((n1 - 1) * a.var(ddof=1) + (n2 - 1) * b.var(ddof=1)) / df)
    d_low, d_high = effect_interval(student.statistic, df, np.sqrt(1 / n1 + 1 / n2))
    s, w = student.confidence_interval(), welch.confidence_interval()
    exact = min(n1, n2) <= 8 and ties(np.concatenate([a, b])) == 0
    u, p = stats.mannwhitneyu(a, b, method="exact" if exact else "asymptotic")
    r = 2 * u / (n1 * n2) - 1
    r_low, r_high = fisher(r, np.sqrt((n1 + n2 + 1) / (3 * n1 * n2)))
    out = {
        "diff": difference, "t": student.statistic, "t_df": df, "t_p": student.pvalue, "diff_low": s.low, "diff_high": s.high,
        "d": difference / pooled, "d_low": d_low, "d_high": d_high, "g": difference / pooled * (1 - 3 / (4 * df - 1)),
        "welch_t": welch.statistic, "welch_df": welch.df, "welch_p": welch.pvalue, "welch_low": w.low, "welch_high": w.high,
        "u": u, "u_p": p, "u_exact": int(exact), "rb": r, "rb_low": r_low, "rb_high": r_high,
    }
    if n1 * n2 <= 4_000_000:
        shifts = np.sort(np.subtract.outer(a, b).ravel())
        cut = max(0, int(np.floor(n1 * n2 / 2 - Z * np.sqrt(n1 * n2 * (n1 + n2 + 1) / 12))))
        out |= {"shift": np.median(shifts), "shift_low": shifts[cut], "shift_high": shifts[-cut - 1]}
    return out


def several(groups):
    from scipy.optimize import brentq

    k, sizes = len(groups), np.array([len(x) for x in groups], dtype=float)
    n, everything = sum(len(x) for x in groups), np.concatenate(groups)
    f, p = stats.f_oneway(*groups)
    d1, d2 = k - 1, n - k
    within = sum(((x - x.mean()) ** 2).sum() for x in groups)
    total = ((everything - everything.mean()) ** 2).sum()
    between = total - within
    out = {"f": f, "df1": d1, "df2": d2, "f_p": p, "eta2": between / total, "omega2": (between - d1 * within / d2) / (total + within / d2)}
    for name, level in (("eta2_low", 0.025), ("eta2_high", 0.975)):
        if stats.f.sf(f, d1, d2) > level:
            out[name] = 0.0
        else:
            size = brentq(lambda nc: stats.ncf.sf(f, d1, d2, nc) - level, 1e-9, 4 * f * d1 + 100, xtol=1e-10, rtol=1e-13)
            out[name] = size / (size + n)
    welch = stats.f_oneway(*groups, equal_var=False)
    weights = sizes / np.array([x.var(ddof=1) for x in groups])
    spread = ((1 - weights / weights.sum()) ** 2 / (sizes - 1)).sum()
    out |= {"welch_f": welch.statistic, "welch_df2": (k * k - 1) / (3 * spread), "welch_fp": welch.pvalue}
    h, h_p = stats.kruskal(*groups)
    out |= {"h": h, "h_p": h_p, "eps2": h / (n - 1)}
    tukey, howell = stats.tukey_hsd(*groups), stats.tukey_hsd(*groups, equal_var=False)
    t, g = tukey.confidence_interval(), howell.confidence_interval()
    ranks = np.split(stats.rankdata(everything), np.cumsum([len(x) for x in groups])[:-1])
    variance = n * (n + 1) / 12 - ties(everything) / (12 * (n - 1))
    pairs = [(i, j) for i in range(k) for j in range(i + 1, k)]
    z = [(ranks[i].mean() - ranks[j].mean()) / np.sqrt(variance * (1 / sizes[i] + 1 / sizes[j])) for i, j in pairs]
    dunn = holm(2 * stats.norm.sf(np.abs(z)))
    for (i, j), zij, pij in zip(pairs, z, dunn):
        out |= {
            f"tukey_{i}_{j}": tukey.statistic[i, j], f"tukey_low_{i}_{j}": t.low[i, j], f"tukey_high_{i}_{j}": t.high[i, j], f"tukey_p_{i}_{j}": tukey.pvalue[i, j],
            f"gh_low_{i}_{j}": g.low[i, j], f"gh_high_{i}_{j}": g.high[i, j], f"gh_p_{i}_{j}": howell.pvalue[i, j], f"dunn_z_{i}_{j}": zij, f"dunn_p_{i}_{j}": pij,
        }
    return out


def paired(columns, options):
    a, b = columns["a"], columns["b"]
    # 2.3 - 2.0 and 1.3 - 1.0 differ in the sixteenth digit. Without rounding, Wilcoxon's test would not see that they are equal.
    unit = 10.0 ** (12 - np.ceil(np.log10(max(1e-290, np.abs(a).max(), np.abs(b).max()))))
    d, n = np.round((a - b) * unit) / unit, len(a)
    test = stats.ttest_1samp(d, 0)
    interval = test.confidence_interval()
    low, high = effect_interval(test.statistic, n - 1, 1 / np.sqrt(n))
    out = {
        "n": n, "mean_a": a.mean(), "mean_b": b.mean(), "sd_a": a.std(ddof=1), "sd_b": b.std(ddof=1), "median_a": np.median(a), "median_b": np.median(b), "median_diff": np.median(d),
        "diff": d.mean(), "sd_diff": d.std(ddof=1), "skew": stats.skew(d, bias=False), "t": test.statistic, "df": n - 1, "p": test.pvalue, "low": interval.low, "high": interval.high,
        "dz": d.mean() / d.std(ddof=1), "dz_low": low, "dz_high": high,
    }
    normality(out, d)
    moved = d[d != 0]
    r = len(moved)
    if not r:
        return out
    total = r * (r + 1) / 2
    up = stats.rankdata(np.abs(moved))[moved > 0].sum()
    exact = r <= 25 and r == n and ties(np.abs(moved)) == 0
    p = stats.wilcoxon(moved, correction=not exact, method="exact" if exact else "asymptotic").pvalue
    rb = 2 * up / total - 1
    rb_low, rb_high = fisher(rb, np.sqrt((2 * r**3 + 3 * r**2 + r) / 6) / total)
    return out | {"moved": r, "v": up, "v_p": p, "v_exact": int(exact), "rb": rb, "rb_low": rb_low, "rb_high": rb_high}


def correlation(columns, options):
    x, out = series(columns), {}
    for i in range(len(x)):
        for j in range(i + 1, len(x)):
            known = ~(np.isnan(x[i]) | np.isnan(x[j]))
            a, b, n, key = x[i][known], x[j][known], int(known.sum()), f"{i}_{j}"
            out[f"n_{key}"] = n
            if n < 4:
                continue
            r, rho = stats.pearsonr(a, b), stats.spearmanr(a, b)
            low, high = fisher(r.statistic, 1 / np.sqrt(n - 3))
            rho_low, rho_high = fisher(rho.statistic, np.sqrt((1 + rho.statistic**2 / 2) / (n - 3)))
            out |= {f"r_{key}": r.statistic, f"p_{key}": r.pvalue, f"low_{key}": low, f"high_{key}": high, f"rho_{key}": rho.statistic, f"rho_p_{key}": rho.pvalue, f"rho_low_{key}": rho_low, f"rho_high_{key}": rho_high}
    return out


def inflation(out, x):
    if len(x) > 1:
        for i, value in enumerate(np.diag(np.linalg.inv(np.corrcoef(x)))):
            out[f"vif_{i + 1}"] = value


def linear(columns, options):
    import statsmodels.api as sm
    from statsmodels.stats.diagnostic import het_breuschpagan
    from statsmodels.stats.stattools import durbin_watson

    y, x = columns["y"], series(columns)
    design = sm.add_constant(np.column_stack(x))
    fit = sm.OLS(y, design).fit()
    robust = fit.get_robustcov_results("HC3", use_t=True)
    out = {"n": len(y), "r2": fit.rsquared, "adj_r2": fit.rsquared_adj, "f": fit.fvalue, "df1": len(x), "df2": fit.df_resid, "f_p": fit.f_pvalue, "sigma": np.sqrt(fit.scale)}
    interval, wide = fit.conf_int(), robust.conf_int()
    for i in range(len(x) + 1):
        out |= {f"b_{i}": fit.params[i], f"se_{i}": fit.bse[i], f"t_{i}": fit.tvalues[i], f"p_{i}": fit.pvalues[i], f"low_{i}": interval[i, 0], f"high_{i}": interval[i, 1]}
        out |= {f"hc_se_{i}": robust.bse[i], f"hc_t_{i}": robust.tvalues[i], f"hc_p_{i}": robust.pvalues[i], f"hc_low_{i}": wide[i, 0], f"hc_high_{i}": wide[i, 1]}
        if i:
            out[f"beta_{i}"] = fit.params[i] * x[i - 1].std() / y.std()
    inflation(out, x)
    bp = het_breuschpagan(fit.resid, design)
    out |= {"dw": durbin_watson(fit.resid), "bp": bp[0], "bp_p": bp[1], "skew": stats.skew(fit.resid, bias=False)}
    normality(out, fit.resid)
    return out


def logistic(columns, options):
    import statsmodels.api as sm

    y, x = columns["y"], series(columns)
    # Newton's method starts badly from predictors of very different sizes, so they are scaled and the results scaled back.
    scale = np.array([1.0] + [c.std() for c in x])
    design = sm.add_constant(np.column_stack(x)) / scale
    fit = sm.Logit(y, design).fit(disp=0, tol=1e-12, maxiter=100)
    b, se, p = fit.params / scale, fit.bse / scale, fit.predict(design)
    yes, event = p >= options.get("cut", 0.5), y == 1
    tp, fp, fn, tn = (yes & event).sum(), (yes & ~event).sum(), (~yes & event).sum(), (~yes & ~event).sum()
    # The area under the ROC curve is Mann and Whitney's U, as a share of all pairs of an event and a non-event.
    area = stats.mannwhitneyu(p[event], p[~event]).statistic / (float(event.sum()) * float((~event).sum()))
    out = {"n": len(y), "events": y.sum(), "chi2": fit.llr, "df": len(x), "chi2_p": fit.llr_pvalue, "mcfadden": fit.prsquared, "aic": fit.aic, "auc": area,
           "tp": tp, "fp": fp, "fn": fn, "tn": tn, "sensitivity": tp / (tp + fn), "specificity": tn / (tn + fp)}
    for i in range(len(x) + 1):
        out |= {f"b_{i}": b[i], f"se_{i}": se[i], f"z_{i}": b[i] / se[i], f"p_{i}": 2 * stats.norm.sf(abs(b[i] / se[i])), f"or_{i}": np.exp(b[i]), f"low_{i}": np.exp(b[i] - Z * se[i]), f"high_{i}": np.exp(b[i] + Z * se[i])}
    inflation(out, x)
    return out


def two_way(y, x, unit, time):
    """The effect of x with a level for each unit and each period, and standard errors clustered by unit.

    The levels are taken out first, which gives the same estimate as a regression with a column for each of them
    (Frisch, Waugh and Lovell). Those columns are nearly all zero, so a panel with thousands of units still fits in memory.
    """
    from scipy.sparse import csc_matrix, hstack
    from scipy.sparse.linalg import splu

    n, u, t = len(y), np.unique(unit, return_inverse=True)[1], np.unique(time, return_inverse=True)[1]
    level = lambda code: csc_matrix((np.ones(n), (np.arange(n), code)))
    levels = csc_matrix(hstack([level(u), level(t)[:, 1:]]))
    solve = splu(csc_matrix(levels.T @ levels)).solve
    rest = lambda v: v - levels @ solve(levels.T @ v)
    x, y = rest(x), rest(y)
    b = x @ y / (x @ x)
    scores = np.bincount(u, x * (y - b * x))
    groups, k = len(scores), levels.shape[1] + 1
    se = np.sqrt((scores**2).sum() * groups / (groups - 1) * (n - 1) / (n - k)) / (x @ x)
    df = groups - 1
    return b, se, b / se, 2 * stats.t.sf(abs(b / se), df), df


def did(columns, options):
    y, treated, post = columns["y"], columns["treated"], columns["post"]
    out = {"n": len(y), "n_treated": treated.sum()}
    for t in (0, 1):
        for p in (0, 1):
            out[f"mean_{t}_{p}"] = y[(treated == t) & (post == p)].mean()

    def report(b, se, t, p, df):
        half = stats.t.ppf(0.975, df) * se
        return {"att": b, "se": se, "t": t, "p": p, "df": df, "att_low": b - half, "att_high": b + half}

    if "unit" not in columns:
        # OLS on the three columns, with standard errors that allow for unequal variance (HC1).
        x = np.column_stack([np.ones(len(y)), treated, post, treated * post])
        bread, df = np.linalg.inv(x.T @ x), len(y) - 4
        b = bread @ x.T @ y
        covariance = bread @ (x.T * (y - x @ b) ** 2) @ x @ bread * len(y) / df
        se = np.sqrt(covariance[3, 3])
        return out | report(b[3], se, b[3] / se, 2 * stats.t.sf(abs(b[3] / se), df), df)
    unit, time = columns["unit"], columns["time"]
    out |= report(*two_way(y, treated * post, unit, time)) | {"units": len(np.unique(unit)), "units_treated": len(np.unique(unit[treated == 1]))}
    before = post == 0
    if len(np.unique(time[before])) > 1:
        slope, _, t, p, _ = two_way(y[before], (treated * time)[before], unit[before], time[before])
        out |= {"pre_slope": slope, "pre_t": t, "pre_p": p}
    return out


def psm(columns, options):
    import statsmodels.api as sm

    t, y, x = columns["t"], columns["y"], series(columns)
    scale = np.array([1.0] + [c.std() for c in x])
    design = sm.add_constant(np.column_stack(x)) / scale
    score = design @ sm.Logit(t, design).fit(disp=0, tol=1e-12, maxiter=100).params
    treated, controls = np.flatnonzero(t == 1), np.flatnonzero(t == 0)
    caliper = options.get("caliper", 0.2) * score.std(ddof=1)
    free, pairs = score[controls].copy(), []
    for i in treated[np.argsort(-score[treated], kind="stable")]:
        distance = np.abs(free - score[i])
        best = int(np.nanargmin(distance)) if not np.isnan(free).all() else -1
        if best >= 0 and distance[best] <= caliper:
            pairs.append((i, controls[best]))
            free[best] = np.nan
    left, right = np.array(pairs).T
    test = stats.ttest_1samp(y[left] - y[right], 0)
    interval = test.confidence_interval()
    att = (y[left] - y[right]).mean()
    out = {"n": len(t), "treated": len(treated), "controls": len(controls), "pairs": len(pairs), "caliper": caliper, "att": att, "se": att / test.statistic, "t": test.statistic, "p": test.pvalue,
           "att_low": interval.low, "att_high": interval.high, "naive": y[treated].mean() - y[controls].mean()}
    for j, c in enumerate(x):
        spread = np.sqrt((c[treated].var(ddof=1) + c[controls].var(ddof=1)) / 2)
        out |= {f"smd_before_{j}": (c[treated].mean() - c[controls].mean()) / spread, f"smd_after_{j}": (c[left].mean() - c[right].mean()) / spread}
    return out


def alpha(x):
    k = x.shape[1]
    return k / (k - 1) * (1 - x.var(axis=0, ddof=1).sum() / x.sum(axis=1).var(ddof=1))


def reliability(columns, options):
    from statsmodels.multivariate.factor import Factor

    x = np.column_stack(series(columns))
    (n, k), a, r = x.shape, alpha(x), np.corrcoef(x, rowvar=False)
    out = {"n": n, "k": k, "alpha": a, "mean_r": r[np.triu_indices(k, 1)].mean()}
    out |= {name: 1 - (1 - a) * stats.f.ppf(p, n - 1, (n - 1) * (k - 1)) for name, p in (("low", 0.975), ("high", 0.025))}
    if k > 2:
        loading = Factor(corr=r, n_factor=1, method="ml").fit(tol=1e-12, maxiter=2000).loadings[:, 0].real
        out["omega"] = loading.sum() ** 2 / (loading.sum() ** 2 + (1 - loading**2).sum())
    for i in range(k):
        rest = np.delete(x, i, axis=1)
        out |= {f"mean_{i}": x[:, i].mean(), f"sd_{i}": x[:, i].std(ddof=1), f"total_{i}": np.corrcoef(x[:, i], rest.sum(axis=1))[0, 1]}
        if k > 2:
            out[f"deleted_{i}"] = alpha(rest)
    return out


def varimax(loadings):
    """Kaiser's rotation by singular value decomposition, the way R does it."""
    length = np.sqrt((loadings**2).sum(axis=1, keepdims=True))
    a, turn = loadings / length, np.eye(loadings.shape[1])
    for _ in range(5000):
        z = a @ turn
        u, _, v = np.linalg.svd(a.T @ (z**3 - z * (z**2).mean(axis=0)))
        before, turn = turn, u @ v
        if np.abs(turn - before).max() < 1e-13:
            break
    return a @ turn * length


def pca(columns, options):
    x = np.column_stack(series(columns))
    (n, k), r = x.shape, np.corrcoef(x, rowvar=False)
    inverse = np.linalg.inv(r)
    partial = inverse**2 / np.outer(np.diag(inverse), np.diag(inverse))
    off = ~np.eye(k, dtype=bool)
    values, vectors = np.linalg.eigh(r)
    values, vectors = values[::-1], vectors[:, ::-1]
    kept = int(options.get("components", 0)) or max(1, int((values > 1).sum()))
    df, chi2 = k * (k - 1) / 2, -(n - 1 - (2 * k + 5) / 6) * np.linalg.slogdet(r)[1]
    out = {"n": n, "k": k, "kmo": (r[off] ** 2).sum() / ((r[off] ** 2).sum() + partial[off].sum()), "chi2": chi2, "df": df, "chi2_p": stats.chi2.sf(chi2, df), "kept": kept, "explained": values[:kept].sum() / k}
    out |= {f"eigen_{i}": v for i, v in enumerate(values)}
    loadings = vectors[:, :kept] * np.sqrt(values[:kept])
    if kept > 1:
        loadings = varimax(loadings)
    loadings = loadings * np.where(loadings.sum(axis=0) < 0, -1, 1)
    loadings = loadings[:, np.argsort(-(loadings**2).sum(axis=0), kind="stable")]
    for i, row in enumerate(loadings):
        out |= {f"l_{i}_{j}": v for j, v in enumerate(row)} | {f"h2_{i}": (row**2).sum()}
    return out | {f"ss_{j}": v for j, v in enumerate((loadings**2).sum(axis=0))}


def kmeans(columns, options):
    from sklearn.cluster import KMeans
    from sklearn.metrics import silhouette_score

    x = np.column_stack(series(columns))
    z = (x - x.mean(axis=0)) / x.std(axis=0, ddof=1)
    n, start = len(x), np.array(options["start"], dtype=float)
    fit = KMeans(n_clusters=len(start), init=start, n_init=1, max_iter=300, tol=0, algorithm="lloyd").fit(z)
    m = min(n, 2000)
    rows = np.arange(m, dtype=np.int64) * n // m
    out = {"n": n, "k": len(start), "inertia": fit.inertia_, "explained": 1 - fit.inertia_ / (z**2).sum(), "silhouette": silhouette_score(z[rows], fit.labels_[rows])}
    sizes = np.bincount(fit.labels_, minlength=len(start))
    for i, c in enumerate(sorted(range(len(start)), key=lambda c: (-sizes[c], fit.cluster_centers_[c][0]))):
        out[f"size_{i}"] = sizes[c]
        for j in range(x.shape[1]):
            out |= {f"z_{i}_{j}": fit.cluster_centers_[c][j], f"mean_{i}_{j}": x[fit.labels_ == c, j].mean()}
    return out


def power(columns, options):
    from scipy.optimize import brentq

    design, effect, alpha_, n, k = int(options["design"]), options["effect"], options["alpha"], options["n"], int(options.get("k", 2))

    def reach(n):
        if design == 2:
            d1, d2 = k - 1, k * n - k
            return stats.ncf.sf(stats.f.isf(alpha_, d1, d2), d1, d2, effect**2 * k * n)
        df, delta = (n - 1, effect * np.sqrt(n)) if design == 1 else (2 * n - 2, effect * np.sqrt(n / 2))
        critical = stats.t.isf(alpha_ / 2, df)
        return tail(critical, df, delta, True) + tail(-critical, df, delta, False)

    need = lambda target: 2 if reach(2.0001) >= target else brentq(lambda n: reach(n) - target, 2.0001, 1e6, xtol=1e-9)
    return {"power": reach(n), "n80": need(0.8), "n90": need(0.9)}


TESTS = {f.__name__: f for f in (compare, paired, correlation, linear, logistic, did, psm, reliability, pca, kmeans, power)}


def run(kind, columns, options):
    """Every number of one test. Columns arrive as buffers of 64-bit floats."""
    values = TESTS[kind]({name: np.asarray(column, dtype=float) for name, column in columns.items()}, options)
    return {name: float(value) for name, value in values.items() if np.isfinite(value)}


# What a test needs besides numpy and scipy. The browser downloads these packages when they are first asked for.
PACKAGES = {"linear": "statsmodels", "logistic": "statsmodels", "psm": "statsmodels", "reliability": "statsmodels", "kmeans": "scikit-learn"}


def versions(kind):
    from importlib.metadata import version

    return " and ".join(f"{label} {version(name)}" for name, label in (("scipy", "SciPy"), ("statsmodels", "statsmodels"), ("scikit-learn", "scikit-learn")) if name in ("scipy", PACKAGES.get(kind)))
