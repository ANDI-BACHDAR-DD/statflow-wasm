"""Runs every script in scripts/repro and stores what it found, with the numbers its figure needs.

The Python result is the reference. When R is installed, each R script must agree to four significant digits, or this
stops. The saved analyses of the demo are built from this file, and the statistics engine will be tested against it.
"""
import json
import re
import shutil
import subprocess
import sys
from pathlib import Path

import numpy as np
import pandas as pd
import statsmodels.api as sm
from scipy import stats

ROOT = Path(__file__).resolve().parents[2]
DATA, SCRIPTS = ROOT / "public/datasets", ROOT / "scripts/repro"
RUNS = {"mann-whitney-u": "clinical-trial", "difference-in-differences": "minimum-wage", "propensity-score-matching": "minimum-wage",
        "scale-reliability": "customer-survey", "logistic-regression": "ecommerce-churn"}


def run(command: list[str]) -> dict[str, float]:
    out = subprocess.run(command, cwd=DATA, capture_output=True, text=True, check=True).stdout
    return {name: float(value) for name, value in re.findall(r"^(\w+) = +(\S+)", out, re.M)}


def number(value: float) -> float:
    return float(f"{value:.6g}")


def density(values: np.ndarray, grid: np.ndarray) -> list[float]:
    return [number(v) for v in stats.gaussian_kde(values)(grid)]


def box(values: np.ndarray) -> dict:
    q1, median, q3 = np.quantile(values, [0.25, 0.5, 0.75])
    inside = values[(values >= q1 - 1.5 * (q3 - q1)) & (values <= q3 + 1.5 * (q3 - q1))]
    return {k: number(v) for k, v in dict(low=inside.min(), q1=q1, median=median, q3=q3, high=inside.max(), mean=values.mean()).items()}


def trial() -> dict:
    """The raincloud of the landing page and of the saved run, in mg/L and on the log scale, with each scale's own tests."""
    data = pd.read_csv(DATA / "clinical-trial.csv").dropna(subset=["crp_week12"])
    drug, placebo = (data.loc[data["arm"] == a, "crp_week12"].to_numpy() for a in ("Drug A", "Placebo"))
    out = {}
    for name, change in (("raw", lambda v: v), ("log", np.log)):
        a, b = change(drug), change(placebo)
        both = np.concatenate([a, b])
        # A concentration cannot be negative, so the curve is cut at zero. On the log scale it is cut at the data.
        grid = np.linspace(0 if name == "raw" else both.min(), both.max(), 90)
        t, u = stats.ttest_ind(a, b), stats.mannwhitneyu(a, b, method="asymptotic")
        out[name] = {
            "from": number(grid[0]), "to": number(grid[-1]),
            "groups": [{"name": g, "n": len(v), "density": density(v, grid), "box": box(v), "points": sorted(number(x) for x in v),
                        "shapiro": {"w": number(stats.shapiro(v).statistic), "p": number(stats.shapiro(v).pvalue)}} for g, v in (("Drug A", a), ("Placebo", b))],
            "levene": {"f": number(stats.levene(a, b).statistic), "p": number(stats.levene(a, b).pvalue), "df": [1, len(both) - 2]},
            "student": {"t": number(t.statistic), "p": number(t.pvalue), "df": int(t.df), "d": number((a.mean() - b.mean()) / np.sqrt(((len(a) - 1) * a.var(ddof=1) + (len(b) - 1) * b.var(ddof=1)) / (len(both) - 2)))},
            "mannWhitney": {"u": number(u.statistic), "p": number(u.pvalue)},
        }
    return out


def trends() -> dict:
    data = pd.read_csv(DATA / "minimum-wage.csv")
    mean = data.pivot_table("teen_employment_rate", "period", "raised_minimum")
    regions = data.groupby("raised_minimum")["region_id"].nunique()
    return {"periods": list(dict.fromkeys(data["quarter"])), "change": 6, "raised": [number(v) for v in mean[1]], "others": [number(v) for v in mean[0]], "regions": {"raised": int(regions[1]), "others": int(regions[0])},
            "naive": number(data[data["post"] == 1].groupby("raised_minimum")["teen_employment_rate"].mean().diff().iloc[-1])}


def roc() -> dict:
    """The curve at 60 thresholds, from the same model as scripts/repro/logistic-regression.py."""
    d = pd.read_csv(DATA / "ecommerce-churn.csv")
    x = d[["days_since_order", "sessions_30d", "orders_12m", "tenure_days", "discount_share", "late_deliveries", "tickets_90d"]].astype(float)
    x = (x - x.mean()) / x.std()
    for channel in ("Paid search", "Social", "Referral", "Email"):
        x[channel] = (d["channel"] == channel).astype(float)
    x, y = sm.add_constant(x), d["churned"].to_numpy()
    p = sm.Logit(y, x).fit(disp=0).predict(x).to_numpy()
    cuts = np.quantile(p, np.linspace(1, 0, 60))
    leak = float(np.corrcoef(d["winback_email_sent"], y)[0, 1])
    return {"leak": number(leak), "points": [[number((p[y == 0] >= c).mean()), number((p[y == 1] >= c).mean())] for c in cuts], "confusion": {"tp": int(((p >= 0.5) & (y == 1)).sum()), "fp": int(((p >= 0.5) & (y == 0)).sum()), "fn": int(((p < 0.5) & (y == 1)).sum()), "tn": int(((p < 0.5) & (y == 0)).sum())}}


def main() -> None:
    r = shutil.which("Rscript")
    out = {}
    for name, dataset in RUNS.items():
        python = run([sys.executable, str(SCRIPTS / f"{name}.py")])
        if r:
            other = run([r, str(SCRIPTS / f"{name}.R")])
            wrong = {k for k in python.keys() | other.keys() if k not in python or k not in other or abs(python[k] - other[k]) > 1e-4 * max(abs(python[k]), 1e-6)}
            assert not wrong, (name, {k: (python.get(k), other.get(k)) for k in wrong})
        out[name] = {"dataset": dataset, "values": {k: number(v) for k, v in python.items()}, "python": (SCRIPTS / f"{name}.py").read_text(), "r": (SCRIPTS / f"{name}.R").read_text()}
        print(f"{name:<28}{len(python):>3} values, " + ("R agrees" if r else "R not installed, not compared"))
    out["mann-whitney-u"]["figure"] = trial()
    out["difference-in-differences"]["figure"] = trends()
    out["logistic-regression"]["figure"] = roc()
    (ROOT / "src/lib/datasets/reference.json").write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n")


if __name__ == "__main__":
    main()
