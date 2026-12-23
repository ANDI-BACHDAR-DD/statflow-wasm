# Compares each region that raised its minimum wage with a similar one that did not. Needs: pandas, scipy, statsmodels
import numpy as np
import pandas as pd
import statsmodels.formula.api as smf
from scipy import stats

data = pd.read_csv("minimum-wage.csv")
before, after = data[data["post"] == 0], data[data["post"] == 1]
region = before.groupby("region_id").agg(
    treated=("raised_minimum", "first"), income=("median_income", "first"), urban=("urban_share", "first"),
    manufacturing=("manufacturing_share", "first"), unemployment=("unemployment_rate", "mean"), y0=("teen_employment_rate", "mean"))
region["change"] = after.groupby("region_id")["teen_employment_rate"].mean() - region["y0"]

# Propensity score, on the logit scale
model = smf.logit("treated ~ income + urban + manufacturing + unemployment", region).fit(disp=0)
region["score"] = model.fittedvalues
treated, control = region[region["treated"] == 1], region[region["treated"] == 0]
caliper = 0.2 * region["score"].std()

# 1:1 nearest neighbour without replacement, hardest cases first
free, pairs = control["score"].copy(), []
for name, score in treated["score"].sort_values(ascending=False, kind="stable").items():
    distance = (free - score).abs()
    if len(free) and distance.min() <= caliper:
        pairs.append((name, distance.idxmin()))
        free = free.drop(distance.idxmin())
left, right = region.loc[[a for a, _ in pairs]], region.loc[[b for _, b in pairs]]

# Balance: standardized mean differences before and after matching
for name in ["income", "urban", "manufacturing", "unemployment"]:
    spread = np.sqrt((treated[name].var() + control[name].var()) / 2)
    print(f"smd_before_{name} =", (treated[name].mean() - control[name].mean()) / spread)
    print(f"smd_after_{name} =", (left[name].mean() - right[name].mean()) / spread)

# Average treatment effect on the treated
gap = left["change"].to_numpy() - right["change"].to_numpy()
test = stats.ttest_1samp(gap, 0)
interval = test.confidence_interval()
print("pairs =", len(gap))
print("att =", gap.mean())
print("t =", test.statistic)
print("p =", test.pvalue)
print("att_low =", interval.low)
print("att_high =", interval.high)
