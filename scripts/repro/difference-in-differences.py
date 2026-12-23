# Effect of a higher minimum wage on teen employment. Needs: pandas, scipy, statsmodels
import pandas as pd
import statsmodels.formula.api as smf
from scipy import stats

data = pd.read_csv("minimum-wage.csv")
data["did"] = data["raised_minimum"] * data["post"]
regions = data["region_id"].nunique()


def clustered(formula, frame, term):
    """OLS with standard errors clustered by region, judged on a t distribution with regions - 1 degrees of freedom."""
    groups = frame["region_id"].astype("category").cat.codes
    fit = smf.ols(formula, frame).fit(cov_type="cluster", cov_kwds={"groups": groups})
    b, se = fit.params[term], fit.bse[term]
    return b, se, b / se, 2 * stats.t.sf(abs(b / se), regions - 1)


# Two-way fixed effects: every region and every quarter has its own level
att, se, t, p = clustered("teen_employment_rate ~ did + C(region_id) + C(period)", data, "did")
half = stats.t.ppf(0.975, regions - 1) * se
print("att =", att)
print("se =", se)
print("t =", t)
print("p =", p)
print("att_low =", att - half)
print("att_high =", att + half)

# Parallel trends: before the change, did the two groups move apart?
before = data[data["post"] == 0].assign(gap=lambda d: d["raised_minimum"] * d["period"])
slope, _, t_pre, p_pre = clustered("teen_employment_rate ~ gap + C(region_id) + C(period)", before, "gap")
print("pre_slope =", slope)
print("pre_t =", t_pre)
print("pre_p =", p_pre)
