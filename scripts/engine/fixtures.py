"""Runs public/python/statflow.py on the built-in datasets, has R check it, and stores the results for the tests.

    python3 scripts/engine/fixtures.py    writes test/fixtures/engine.json

test/statistics.test.ts then compares the TypeScript engine with these numbers, without needing Python or R.
"""
import json
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "public/python"))
import statflow  # noqa: E402

trial, wage, survey, churn = (pd.read_csv(ROOT / "public/datasets" / f"{name}.csv") for name in ("clinical-trial", "minimum-wage", "customer-survey", "ecommerce-churn"))
survey[["trust_4", "loyalty_4"]] = 6 - survey[["trust_4", "loyalty_4"]]
SCALES = ["trust", "quality", "satisfaction", "loyalty"]
ITEMS = [f"{s}_{i}" for s in SCALES for i in range(1, 6)]


def codes(column):
    return pd.Categorical(column).codes.astype(float)


def grouped(frame, y, g, labels=None):
    d = frame[[y, g]].dropna()
    c = pd.Categorical(d[g], labels)
    return "compare", {"y": d[y], "g": c.codes}, {"k": len(c.categories)}


def frame(d, names, **first):
    d = d.dropna(subset=[*first.values(), *names])
    return {**{k: d[v] for k, v in first.items()}, **{f"x{i}": d[n] for i, n in enumerate(names)}}


def dummies(d, column, reference):
    return {f"{column}={v}": (d[column] == v).astype(float) for v in sorted(set(d[column])) if v != reference}


small = trial.dropna().drop_duplicates("crp_week12").groupby("arm").head(7).assign(change=lambda d: d["crp_week12"] - d["crp_baseline"])
churn_x = churn[["days_since_order", "sessions_30d", "orders_12m", "tenure_days", "discount_share", "late_deliveries", "tickets_90d"]].assign(**dummies(churn, "channel", "Organic search"))
trial_x = trial.assign(drug=(trial["arm"] == "Drug A").astype(float), adverse=(trial["adverse_event"] == "Yes").astype(float), female=(trial["sex"] == "Female").astype(float), smokes=(trial["smoker"] == "Yes").astype(float))
before, after = wage[wage["post"] == 0], wage[wage["post"] == 1]
region = before.groupby("region_id").agg(t=("raised_minimum", "first"), x0=("median_income", "mean"), x1=("urban_share", "mean"), x2=("manufacturing_share", "mean"), x3=("unemployment_rate", "mean"), y0=("teen_employment_rate", "mean"))
region["y"] = after.groupby("region_id")["teen_employment_rate"].mean() - region["y0"]
means = pd.DataFrame({s: survey[[f"{s}_{i}" for i in range(1, 6)]].mean(axis=1, skipna=False) for s in SCALES}).dropna()
panel = {"y": wage["teen_employment_rate"], "treated": wage["raised_minimum"], "post": wage["post"], "unit": codes(wage["region_id"]), "time": wage["period"]}
gaps = np.random.default_rng(3).random(len(wage)) > 0.1
start = ((means.iloc[[3, 77, 200]] - means.mean()) / means.std()).to_numpy().tolist()

CASES = {
    "two-skewed": grouped(trial, "crp_week12", "arm", ["Drug A", "Placebo"]),
    "two-normal": grouped(trial, "pain_week12", "arm", ["Drug A", "Placebo"]),
    "two-small": grouped(small, "crp_week12", "arm", ["Drug A", "Placebo"]),
    "two-large": grouped(churn, "revenue_12m", "churned", [0, 1]),
    "three-or-more": grouped(survey.assign(trust=survey[ITEMS[:5]].mean(axis=1, skipna=False)), "trust", "age_group"),
    "four-sites": grouped(trial, "bmi", "site"),
    "channels": grouped(churn, "days_since_order", "channel"),
    "paired-pain": ("paired", dict(zip("ab", (trial.dropna()[c] for c in ("pain_week12", "pain_baseline")))), {}),
    "paired-small": ("paired", dict(zip("ab", (small[c] for c in ("crp_week12", "crp_baseline")))), {}),
    "correlation": ("correlation", {f"x{i}": trial[c] for i, c in enumerate(["age", "bmi", "crp_baseline", "crp_week12", "pain_baseline", "pain_week12"])}, {}),
    "linear": ("linear", frame(trial_x, ["pain_baseline", "drug", "age", "bmi"], y="pain_week12"), {}),
    "linear-one": ("linear", frame(trial_x, ["crp_baseline"], y="crp_week12"), {}),
    "linear-large": ("linear", {"y": churn["revenue_12m"], **{f"x{i}": churn[c] for i, c in enumerate(["tenure_days", "sessions_30d", "discount_share"])}}, {}),
    "logistic": ("logistic", frame(trial_x, ["drug", "age", "bmi", "female", "smokes"], y="adverse"), {"cut": 0.2}),
    "logistic-large": ("logistic", {"y": churn["churned"], **{f"x{i}": churn_x[c] for i, c in enumerate(churn_x)}}, {"cut": 0.5}),
    "did": ("did", panel, {}),
    "did-gaps": ("did", {k: v[gaps] for k, v in panel.items()}, {}),
    "did-people": ("did", {k: panel[k] for k in ("y", "treated", "post")}, {}),
    "psm": ("psm", {k: region[k] for k in ("t", "y", "x0", "x1", "x2", "x3")}, {"caliper": 0.2}),
    **{f"reliability-{s}": ("reliability", frame(survey, [f"{s}_{i}" for i in range(1, 6)]), {}) for s in SCALES},
    "pca": ("pca", frame(survey, ITEMS), {}),
    "pca-one": ("pca", frame(survey, ITEMS[:5]), {}),
    "kmeans": ("kmeans", {f"x{i}": means[s] for i, s in enumerate(SCALES)}, {"start": start}),
    "power-independent": ("power", {}, {"design": 0, "effect": 0.5, "alpha": 0.05, "n": 30, "k": 2}),
    "power-paired": ("power", {}, {"design": 1, "effect": 0.3, "alpha": 0.01, "n": 50, "k": 2}),
    "power-anova": ("power", {}, {"design": 2, "effect": 0.25, "alpha": 0.05, "n": 25, "k": 4}),
}


def main() -> None:
    out, rows = {}, []
    with tempfile.TemporaryDirectory() as folder:
        for name, (kind, columns, options) in CASES.items():
            columns = {k: np.asarray(v, dtype=float) for k, v in columns.items()}
            values = statflow.run(kind, columns, options)
            large = kind != "power" and len(next(iter(columns.values()))) > 5000
            out[name] = {"kind": kind, "options": options, "values": {k: float(f"{v:.12g}") for k, v in values.items()},
                         # Large ones are read from the dataset again by the test, instead of being stored a second time.
                         **({} if large else {"columns": {k: [None if np.isnan(x) else float(f"{x:.12g}") for x in v] for k, v in columns.items()}})}
            pd.DataFrame(columns).to_csv(f"{folder}/{name}.csv", index=False, float_format="%.17g")
            rows.append({"name": name, "kind": kind, **{k: v for k, v in options.items() if k != "start"}})
        pd.DataFrame(start).to_csv(f"{folder}/start.csv", index=False)
        pd.DataFrame(rows).to_csv(f"{folder}/cases.csv", index=False)
        if r := shutil.which("Rscript"):
            found = subprocess.run([r, str(ROOT / "scripts/engine/check.R"), folder], capture_output=True, text=True)
            assert not found.returncode, found.stderr
            checked: dict[str, int] = {}
            wrong = []
            for line in found.stdout.splitlines():
                case, key, value = line.split("\t")[:3]
                mine, theirs = out[case]["values"].get(key), float(value)
                checked[case] = checked.get(case, 0) + 1
                # R rounds the studentized range: it takes more than 25,000 degrees of freedom for infinitely many, and small p values stop at 1e-8.
                loose = key.startswith(("tukey_", "gh_"))
                if mine is None or abs(mine - theirs) > (3e-3 if loose else 1e-4) * max(abs(mine), abs(theirs)) + (2e-8 if loose else 1e-10):
                    wrong.append((case, key, mine, theirs))
            for name in CASES:
                print(f"{name:<24}{len(out[name]['values']):>4} values, {checked.get(name, 0):>4} checked in R")
            assert not wrong, f"{len(wrong)} differ\n" + "\n".join(map(str, wrong[:40]))
            print(f"{sum(checked.values())} numbers confirmed in R")
    (ROOT / "test/fixtures/engine.json").write_text(json.dumps(out, separators=(",", ":")) + "\n")


if __name__ == "__main__":
    main()
