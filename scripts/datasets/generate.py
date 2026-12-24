"""Builds the four built-in datasets and their codebook.

Everything here is simulated from a fixed seed. No row describes a real person, region or company. The effects are
written into the generator on purpose, so each dataset has a known right answer that the statistics engine must find.

    python3 scripts/datasets/generate.py    writes public/datasets/*.csv, churn as Parquet, and src/lib/datasets/catalog.json
    python3 scripts/datasets/reference.py   writes src/lib/datasets/reference.json with scipy and statsmodels
"""
import hashlib
import json
from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "public/datasets"
N, O, C = "NOMINAL", "ORDINAL", "CONTINUOUS"
AGREE = {"1": "Strongly disagree", "2": "Disagree", "3": "Neutral", "4": "Agree", "5": "Strongly agree"}


def clinical_trial() -> pd.DataFrame:
    """Two-arm randomized trial. C-reactive protein (CRP) is log-normal, as it is in patients."""
    rng = np.random.default_rng(20260418)
    n = 240
    # Permuted blocks of four within each site, the usual way to keep the arms balanced.
    arm = np.concatenate([rng.permutation(["Drug A", "Drug A", "Placebo", "Placebo"]) for _ in range(n // 4)])
    site = np.repeat(["Site 1", "Site 2", "Site 3", "Site 4"], n // 4)
    drug = arm == "Drug A"
    age = np.clip(np.round(rng.normal(56, 11, n)), 24, 84).astype(int)
    sex = np.where(rng.random(n) < 0.54, "Female", "Male")
    bmi = np.round(np.clip(rng.normal(27.4, 4.1, n), 17.5, 44), 1)
    smoker = np.where(rng.random(n) < 0.21, "Yes", "No")
    patient = rng.normal(0, 0.62, n)
    log_base = 2.05 + patient + 0.012 * (bmi - 27.4) + 0.16 * (smoker == "Yes") + rng.normal(0, 0.24, n)
    # Drug A lowers CRP by about a third. On the log scale the effect is constant, on the raw scale it is not.
    log_12 = 1.98 + 0.92 * patient - 0.40 * drug + 0.16 * (smoker == "Yes") + rng.normal(0, 0.60, n)
    crp0, crp12 = np.exp(log_base), np.exp(log_12)
    # Infections during follow-up: four very high readings on Drug A, the kind that ruins a mean.
    flare = rng.choice(np.flatnonzero(drug), 4, replace=False)
    crp12[flare] = crp12[flare] * rng.uniform(7, 10, 4)
    pain0 = np.clip(np.round(58 + 7 * patient + rng.normal(0, 13, n)), 5, 100)
    pain12 = np.clip(np.round(pain0 - 11 - 9.5 * drug + rng.normal(0, 12, n)), 0, 100)
    adverse = np.where(rng.random(n) < np.where(drug, 0.19, 0.12), "Yes", "No")
    df = pd.DataFrame({
        "patient_id": [f"P{i:03d}" for i in range(1, n + 1)], "site": site, "arm": arm, "age": age, "sex": sex, "bmi": bmi, "smoker": smoker,
        "crp_baseline": np.round(crp0, 2), "crp_week12": np.round(crp12, 2), "pain_baseline": pain0.astype(int), "pain_week12": pain12, "adverse_event": adverse,
    })
    lost = rng.choice(n, 13, replace=False)
    df.loc[lost, ["crp_week12", "pain_week12"]] = np.nan
    df["pain_week12"] = df["pain_week12"].astype("Int64")
    return df


def minimum_wage() -> pd.DataFrame:
    """120 regions over 12 quarters. 42 of them raise their minimum wage in 2024 Q3."""
    rng = np.random.default_rng(1994)
    regions, quarters = 120, [f"{y} Q{q}" for y in (2023, 2024, 2025) for q in (1, 2, 3, 4)]
    urban = np.clip(rng.beta(4.2, 2.8, regions), 0.08, 0.98)
    income = 38 + 26 * urban + rng.normal(0, 4.6, regions)
    manufacturing = np.clip(0.24 - 0.15 * urban + rng.normal(0, 0.035, regions), 0.02, 0.4)
    unemployment = np.clip(6.6 - 0.042 * (income - 54) + rng.normal(0, 0.9, regions), 2.5, 11)
    population = np.exp(4.6 + 1.7 * urban + rng.normal(0, 0.42, regions))
    # Richer and more urban regions are more likely to act. That is why a plain comparison of regions is misleading.
    score = -0.95 + 0.105 * (income - income.mean()) + 1.5 * (urban - urban.mean()) - 0.12 * (unemployment - unemployment.mean())
    raises = np.zeros(regions, bool)
    raises[np.argsort(score + rng.logistic(0, 0.85, regions))[-42:]] = True
    level = 31 + 0.26 * (income - income.mean()) - 0.55 * (unemployment - unemployment.mean()) + rng.normal(0, 1.9, regions)
    wage = 15.2 + 0.11 * (income - income.mean()) + rng.normal(0, 0.55, regions)
    season = np.array([-0.5, 0.35, 0.75, -0.6])
    rows = []
    for r in range(regions):
        shock = rng.normal(0, 0.5)
        for t, quarter in enumerate(quarters):
            post = t >= 6
            shock = 0.45 * shock + rng.normal(0, 0.55)
            on = raises[r] and post
            floor = 11.0 + 0.1 * (t // 4) + (2.0 if on else 0.0)
            rows.append({
                "region_id": f"R{r + 1:03d}", "quarter": quarter, "period": t + 1, "raised_minimum": int(raises[r]), "post": int(post),
                "minimum_wage": round(floor, 2),
                "average_wage": round(wage[r] + 0.09 * t + (0.52 if on else 0) + rng.normal(0, 0.16), 2),
                # The true effect on teen employment is -0.90 percentage points.
                "teen_employment_rate": round(level[r] + season[t % 4] - 0.05 * t + shock + (-0.90 if on else 0), 2),
                "unemployment_rate": round(max(1.5, unemployment[r] - 0.03 * t + rng.normal(0, 0.22)), 2),
                "median_income": round(income[r], 1), "urban_share": round(urban[r], 3), "manufacturing_share": round(manufacturing[r], 3), "population": round(population[r], 1),
            })
    return pd.DataFrame(rows)


ITEMS = [
    ("trust_1", "I trust this company to keep its promises."), ("trust_2", "The company is honest about prices and fees."),
    ("trust_3", "My personal data is safe with this company."), ("trust_4", "I often doubt what the company tells me."),
    ("trust_5", "If something goes wrong, the company will put it right."),
    ("quality_1", "Orders arrive when promised."), ("quality_2", "Products match their description."),
    ("quality_3", "Support answers my questions well."), ("quality_4", "The website and app are easy to use."),
    ("quality_5", "The packaging looks attractive."),
    ("satisfaction_1", "Overall, I am satisfied with this company."), ("satisfaction_2", "My last purchase met my expectations."),
    ("satisfaction_3", "Buying here is worth the money."), ("satisfaction_4", "I enjoy buying from this company."),
    ("satisfaction_5", "This company is close to my idea of a perfect shop."),
    ("loyalty_1", "I will buy here again in the next three months."), ("loyalty_2", "I recommend this company to friends."),
    ("loyalty_3", "I would stay even if a competitor were slightly cheaper."), ("loyalty_4", "I am thinking about switching to another shop."),
    ("loyalty_5", "This is the first shop I think of."),
]


def customer_survey() -> pd.DataFrame:
    """20 Likert items on four correlated factors. Two items are worded in reverse, and one hardly belongs to its scale."""
    rng = np.random.default_rng(1951)
    n = 420
    between = np.array([[1, 0.52, 0.55, 0.46], [0.52, 1, 0.58, 0.36], [0.55, 0.58, 1, 0.60], [0.46, 0.36, 0.60, 1]])
    factors = rng.multivariate_normal(np.zeros(4), between, n)
    loadings = [0.80, 0.76, 0.70, -0.68, 0.74, 0.76, 0.79, 0.68, 0.64, 0.16, 0.84, 0.75, 0.72, 0.78, 0.70, 0.79, 0.81, 0.66, -0.70, 0.67]
    easy = [0.35, 0.05, 0.2, -0.35, 0.1, 0.4, 0.45, 0.1, 0.5, 0.15, 0.4, 0.45, 0.0, 0.2, -0.45, 0.35, 0.15, -0.35, -0.5, -0.2]
    df = pd.DataFrame({
        "respondent_id": [f"C{i:03d}" for i in range(1, n + 1)],
        "age_group": rng.choice(["18-24", "25-34", "35-44", "45-54", "55+"], n, p=[0.17, 0.29, 0.24, 0.17, 0.13]),
        "gender": rng.choice(["Female", "Male", "Other"], n, p=[0.52, 0.45, 0.03]),
        "tenure_months": np.clip(np.round(rng.gamma(2.1, 11, n)), 1, 96).astype(int),
    })
    for i, (name, _) in enumerate(ITEMS):
        answer = loadings[i] * factors[:, i // 5] + np.sqrt(1 - loadings[i] ** 2) * rng.normal(0, 1, n) + easy[i]
        df[name] = pd.array(np.digitize(answer, [-1.45, -0.55, 0.25, 1.15]) + 1, dtype="Int64")
    stays = 1 / (1 + np.exp(-(0.75 + 0.95 * factors[:, 3] + 0.35 * factors[:, 0] + 0.012 * (df["tenure_months"] - 23))))
    df["renewed"] = np.where(rng.random(n) < stays, "Yes", "No")
    for name, _ in ITEMS:
        df.loc[rng.random(n) < 0.009, name] = pd.NA
    return df


def ecommerce_churn() -> pd.DataFrame:
    """50,000 customers. Contains one of every problem the health check should find; see the notes in the catalog."""
    rng = np.random.default_rng(50000)
    n = 50_000
    channel = rng.choice(["Organic search", "Paid search", "Social", "Referral", "Email"], n, p=[0.31, 0.26, 0.21, 0.13, 0.09])
    country = rng.choice(["US", "GB", "DE", "SG", "AU", "ID"], n, p=[0.38, 0.17, 0.15, 0.09, 0.10, 0.11])
    device = rng.choice(["Mobile", "Desktop", "Tablet"], n, p=[0.61, 0.33, 0.06])
    tenure = np.clip(np.round(rng.gamma(1.7, 290, n)), 14, 2920).astype(int)
    engagement = rng.normal(0, 1, n) + 0.35 * (channel == "Referral") - 0.30 * (channel == "Paid search")
    orders = rng.poisson(np.exp(1.05 + 0.42 * engagement + 0.00022 * np.minimum(tenure, 1500))) + 1
    value = np.exp(rng.normal(3.85, 0.48, n) + 0.05 * (device == "Desktop"))
    sessions = rng.poisson(np.exp(1.45 + 0.46 * engagement))
    recency = np.clip(np.round(rng.exponential(np.exp(3.75 - 0.36 * engagement), n)), 0, 365).astype(int)
    discount = np.round(rng.beta(1.9, 5.4, n), 3)
    tickets = rng.poisson(np.exp(-0.75 + 0.05 * orders.clip(max=12)))
    late = rng.binomial(orders, np.where(country == "ID", 0.17, 0.09))
    logit = (-1.62 - 0.34 * np.log(sessions + 1) + 0.0135 * recency - 0.0005 * tenure + 0.21 * tickets + 0.34 * late + 1.25 * discount
             - 0.075 * orders + 0.24 * (channel == "Paid search") - 0.28 * (channel == "Referral") + rng.normal(0, 0.25, n))
    churned = (rng.random(n) < 1 / (1 + np.exp(-logit))).astype(int)
    # Written by the CRM after a customer has left. It "predicts" churn almost perfectly, and is useless in advance.
    winback = np.where(rng.random(n) < 0.0025, 1 - churned, churned)
    nps = pd.array(np.clip(np.round(7.6 + 0.9 * engagement - 1.1 * late - 0.5 * tickets + rng.normal(0, 1.9, n)), 0, 10), dtype="Int64")
    df = pd.DataFrame({
        "customer_id": np.arange(100001, 100001 + n), "country": country, "channel": channel, "device": device, "currency": "USD", "tenure_days": tenure,
        "orders_12m": orders, "avg_order_value": np.round(value, 2), "revenue_12m": np.round(orders * value, 2), "discount_share": discount,
        "sessions_30d": sessions, "days_since_order": recency, "late_deliveries": late, "tickets_90d": tickets, "nps_score": nps,
        "winback_email_sent": winback, "churned": churned,
    })
    df.loc[rng.random(n) < 0.31, "nps_score"] = pd.NA
    return df


def describe(series: pd.Series, scale: str, labels: dict | None) -> dict:
    """What the interface shows about a variable. Never a row of data."""
    known = series.dropna()
    out = {"missing": int(series.isna().sum())}
    if scale == C:
        v = known.astype(float)
        counts, edges = np.histogram(v, bins=24)
        out |= {"mean": v.mean(), "sd": v.std(ddof=1), "min": v.min(), "q1": v.quantile(0.25), "median": v.median(), "q3": v.quantile(0.75), "max": v.max(),
                "skew": v.skew(), "histogram": {"from": edges[0], "to": edges[-1], "counts": counts.tolist()}}
    else:
        counts = known.astype(str).value_counts()
        order = list(labels) if labels else sorted(counts.index, key=lambda k: float(k) if pd.api.types.is_numeric_dtype(known) else k) if scale == O else list(counts.index)
        out |= {"unique": int(known.nunique()), "counts": [[k, int(counts.get(k, 0))] for k in order][:12]}
        if scale == O and pd.api.types.is_numeric_dtype(known):
            out |= {"median": float(known.astype(float).median()), "mean": known.astype(float).mean(), "sd": known.astype(float).std(ddof=1)}
    return {k: float(f"{v:.6g}") if isinstance(v, (float, np.floating)) else v for k, v in out.items()}


def ident(name, label):
    return (name, label, N, {"role": "ID"})


YES = {"No": "No", "Yes": "Yes"}
FLAG = {"0": "No", "1": "Yes"}
DATASETS = [
    {"slug": "clinical-trial", "make": clinical_trial, "title": "Randomized clinical trial", "design": "Two-arm parallel trial",
     "question": "Does Drug A lower inflammation more than placebo after 12 weeks?",
     "summary": "240 patients at four sites, randomized to Drug A or placebo. The outcome is C-reactive protein, which is strongly right-skewed. An ordinary t-test misses the effect here, and a rank-based test finds it.",
     "notes": ["Drug A lowers CRP by about a third.", "Four patients on Drug A have an infection at week 12, with very high readings.", "13 patients have no week 12 visit."],
     "variables": [ident("patient_id", "Patient"), ("site", "Study site", N), ("arm", "Treatment arm", N, {"role": "GROUP", "labels": {"Drug A": "Drug A", "Placebo": "Placebo"}}), ("age", "Age (years)", C), ("sex", "Sex", N),
                   ("bmi", "Body mass index (kg/m²)", C), ("smoker", "Current smoker", N, {"labels": YES}), ("crp_baseline", "CRP at baseline (mg/L)", C), ("crp_week12", "CRP at week 12 (mg/L)", C, {"role": "OUTCOME"}),
                   ("pain_baseline", "Pain at baseline (0 to 100)", C), ("pain_week12", "Pain at week 12 (0 to 100)", C), ("adverse_event", "Any adverse event", N, {"labels": YES})]},
    {"slug": "minimum-wage", "make": minimum_wage, "title": "Regional minimum wage policy", "design": "Balanced panel, 120 regions over 12 quarters",
     "question": "Did raising the minimum wage reduce teen employment?",
     "summary": "42 of 120 regions raise their minimum wage by 2.00 in 2024 Q3. They were richer and more urban to begin with, so comparing regions directly gives the wrong answer. Use difference-in-differences or matching.",
     "notes": ["The simulated effect on teen employment is −0.90 percentage points.", "Employment follows the same trend in both groups before the change.", "Regions that acted had higher incomes, which hides the effect in a plain comparison."],
     "variables": [("region_id", "Region", N, {"role": "ID"}), ("quarter", "Quarter", O), ("period", "Period (1 to 12)", O), ("raised_minimum", "Region raised its minimum wage", N, {"role": "GROUP", "labels": FLAG}),
                   ("post", "After the change (2024 Q3 or later)", N, {"labels": FLAG}), ("minimum_wage", "Minimum wage (per hour)", C), ("average_wage", "Average wage (per hour)", C),
                   ("teen_employment_rate", "Teen employment rate (%)", C, {"role": "OUTCOME"}), ("unemployment_rate", "Unemployment rate (%)", C), ("median_income", "Median household income (thousands)", C),
                   ("urban_share", "Urban share of population", C), ("manufacturing_share", "Manufacturing share of jobs", C), ("population", "Population (thousands)", C)]},
    {"slug": "customer-survey", "make": customer_survey, "title": "Customer trust and retention survey", "design": "Cross-sectional survey, 20 Likert items",
     "question": "Do the 20 items measure four separate attitudes, and which items do not belong?",
     "summary": "420 customers rate 20 statements from 1 to 5 on trust, quality, satisfaction and loyalty. Two items are worded in reverse and must be recoded first. One item weakens its scale.",
     "notes": ["trust_4 and loyalty_4 are worded in reverse.", "quality_5 is about packaging, and barely relates to the rest of its scale.", "About 1% of the answers are missing."],
     "variables": [ident("respondent_id", "Respondent"), ("age_group", "Age group", O), ("gender", "Gender", N), ("tenure_months", "Customer for (months)", C),
                   *[(name, text, O, {"labels": AGREE, "construct": name.split("_")[0].capitalize(), **({"reverse": True} if name in ("trust_4", "loyalty_4") else {})}) for name, text in ITEMS],
                   ("renewed", "Renewed within 12 months", N, {"role": "OUTCOME", "labels": YES})]},
    {"slug": "ecommerce-churn", "make": ecommerce_churn, "title": "E-commerce churn and revenue", "design": "Customer snapshot, 50,000 rows",
     "question": "Which customers are about to leave, and what predicts it?",
     "summary": "50,000 customers of an online shop, with orders, visits, delivery problems and churn in the next 90 days. Large enough to show what an in-browser database can do, with one of every data problem worth catching.",
     "notes": ["winback_email_sent is recorded after a customer has left, so it leaks the answer.", "currency has the same value in every row.", "nps_score is missing for 31% of customers.", "revenue_12m is orders times order value, so the three cannot share a model."],
     "variables": [ident("customer_id", "Customer"), ("country", "Country", N), ("channel", "Acquisition channel", N), ("device", "Main device", N), ("currency", "Currency", N), ("tenure_days", "Customer for (days)", C),
                   ("orders_12m", "Orders in 12 months", C), ("avg_order_value", "Average order value (USD)", C), ("revenue_12m", "Revenue in 12 months (USD)", C), ("discount_share", "Share of orders discounted", C),
                   ("sessions_30d", "Visits in 30 days", C), ("days_since_order", "Days since last order", C), ("late_deliveries", "Late deliveries in 12 months", C), ("tickets_90d", "Support tickets in 90 days", C),
                   ("nps_score", "Likely to recommend (0 to 10)", O), ("winback_email_sent", "Win-back email sent", N, {"labels": FLAG}), ("churned", "Churned within 90 days", N, {"role": "OUTCOME", "labels": FLAG})]},
]


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    catalog = []
    for spec in DATASETS:
        df = spec["make"]()
        names = [v[0] for v in spec["variables"]]
        assert names == list(df.columns), (spec["slug"], set(names) ^ set(df.columns))
        files = [OUT / f"{spec['slug']}.csv"]
        df.to_csv(files[0], index=False, lineterminator="\n")
        if len(df) > 10_000:
            files.append(OUT / f"{spec['slug']}.parquet")
            df.to_parquet(files[1], index=False, compression="zstd")
        variables = []
        for name, label, scale, *rest in spec["variables"]:
            extra = rest[0] if rest else {}
            kind = "INTEGER" if pd.api.types.is_integer_dtype(df[name]) else "DOUBLE" if pd.api.types.is_float_dtype(df[name]) else "VARCHAR"
            variables.append({"name": name, "label": label, "type": kind, "scale": scale, **({"role": extra["role"]} if "role" in extra else {}), **({"valueLabels": extra["labels"]} if "labels" in extra else {}),
                              **({"construct": extra["construct"]} if "construct" in extra else {}), **({"reverse": True} if extra.get("reverse") else {}), "summary": describe(df[name], scale, extra.get("labels"))})
        catalog.append({
            "slug": spec["slug"], "title": spec["title"], "design": spec["design"], "question": spec["question"], "summary": spec["summary"], "notes": spec["notes"], "rowCount": len(df),
            "files": [{"format": f.suffix[1:], "path": f"/datasets/{f.name}", "bytes": f.stat().st_size, "sha256": hashlib.sha256(f.read_bytes()).hexdigest()} for f in files],
            "variables": variables,
            # The first rows of an invented dataset. A user's own rows are never written anywhere outside their browser.
            "preview": json.loads(df.head(8).to_json(orient="values")),
        })
        print(f"{spec['slug']:<18}{len(df):>7} rows {len(df.columns):>3} variables  " + ", ".join(f"{f.suffix[1:]} {f.stat().st_size / 1024:,.0f} KB" for f in files))
    target = ROOT / "src/lib/datasets/catalog.json"
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(json.dumps(catalog, ensure_ascii=False, indent=1) + "\n")


if __name__ == "__main__":
    main()
