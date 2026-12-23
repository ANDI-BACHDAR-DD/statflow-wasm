# CRP at week 12 by treatment arm. Needs: pandas, scipy
import numpy as np
import pandas as pd
from scipy import stats

data = pd.read_csv("clinical-trial.csv").dropna(subset=["crp_week12"])
drug = data.loc[data["arm"] == "Drug A", "crp_week12"]
placebo = data.loc[data["arm"] == "Placebo", "crp_week12"]
n1, n2 = len(drug), len(placebo)

# Assumptions of the t-test
print("W_drug =", stats.shapiro(drug).statistic)
print("W_placebo =", stats.shapiro(placebo).statistic)
print("F_levene =", stats.levene(drug, placebo, center="median").statistic)

# What the t-test would have said
print("t_student =", stats.ttest_ind(drug, placebo).statistic)
print("p_student =", stats.ttest_ind(drug, placebo).pvalue)

# Mann-Whitney U
u, p = stats.mannwhitneyu(drug, placebo, alternative="two-sided", method="asymptotic")
r = 2 * u / (n1 * n2) - 1  # rank-biserial correlation
half = stats.norm.ppf(0.975) * np.sqrt((n1 + n2 + 1) / (3 * n1 * n2))
print("U =", u)
print("p =", p)
print("r =", r)
print("r_low =", np.tanh(np.arctanh(r) - half))
print("r_high =", np.tanh(np.arctanh(r) + half))

# Hodges-Lehmann estimate of the shift in mg/L
shifts = np.sort(np.subtract.outer(drug.to_numpy(), placebo.to_numpy()).ravel())
k = int(n1 * n2 / 2 - stats.norm.ppf(0.975) * np.sqrt(n1 * n2 * (n1 + n2 + 1) / 12))
print("shift =", np.median(shifts))
print("shift_low =", shifts[k])
print("shift_high =", shifts[-k - 1])
