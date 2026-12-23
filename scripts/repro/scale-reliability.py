# Reliability of the four scales, and whether the items suit a factor analysis. Needs: pandas, scipy, statsmodels
import numpy as np
import pandas as pd
from scipy import stats
from statsmodels.multivariate.factor import Factor

data = pd.read_csv("customer-survey.csv")
data[["trust_4", "loyalty_4"]] = 6 - data[["trust_4", "loyalty_4"]]  # worded in reverse
scales = ["trust", "quality", "satisfaction", "loyalty"]


def alpha(x):
    k = x.shape[1]
    return k / (k - 1) * (1 - x.var().sum() / x.sum(axis=1).var())


for scale in scales:
    x = data[[f"{scale}_{i}" for i in range(1, 6)]].dropna()
    n, a = len(x), alpha(x)
    print(f"{scale}_n =", n)
    print(f"{scale}_alpha =", a)
    # Feldt's 95% interval
    print(f"{scale}_low =", 1 - (1 - a) * stats.f.ppf(0.975, n - 1, (n - 1) * 4))
    print(f"{scale}_high =", 1 - (1 - a) * stats.f.ppf(0.025, n - 1, (n - 1) * 4))
    # McDonald's omega, from a one-factor model
    loading = Factor(corr=x.corr().to_numpy(), n_factor=1, method="ml").fit().loadings[:, 0].real
    print(f"{scale}_omega =", loading.sum() ** 2 / (loading.sum() ** 2 + (1 - loading**2).sum()))
    for item in x:
        rest = x.drop(columns=item)
        print(f"{item}_total =", np.corrcoef(x[item], rest.sum(axis=1))[0, 1])
        print(f"{item}_deleted =", alpha(rest))

# All 20 items together
x = data[[f"{scale}_{i}" for scale in scales for i in range(1, 6)]].dropna()
n, k = x.shape
r = x.corr().to_numpy()
inverse = np.linalg.inv(r)
partial = -inverse / np.sqrt(np.outer(np.diag(inverse), np.diag(inverse)))
off = ~np.eye(k, dtype=bool)
print("n =", n)
print("kmo =", (r[off] ** 2).sum() / ((r[off] ** 2).sum() + (partial[off] ** 2).sum()))
print("chi2 =", -(n - 1 - (2 * k + 5) / 6) * np.linalg.slogdet(r)[1])
for i, value in enumerate(np.linalg.eigvalsh(r)[::-1][:6], start=1):
    print(f"eigen_{i} =", value)
