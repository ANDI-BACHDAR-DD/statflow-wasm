# What predicts churn in the next 90 days. Needs: numpy, pandas, scipy, statsmodels
import numpy as np
import pandas as pd
import statsmodels.api as sm
from scipy import stats

data = pd.read_csv("ecommerce-churn.csv")
# winback_email_sent is left out: it is recorded after a customer has left.
x = pd.DataFrame({
    "days_since_order": data["days_since_order"] / 30, "sessions": data["sessions_30d"], "orders": data["orders_12m"],
    "tenure": data["tenure_days"] / 365, "discount": data["discount_share"] * 10, "late": data["late_deliveries"], "tickets": data["tickets_90d"],
})
for channel, name in [("Paid search", "paid"), ("Social", "social"), ("Referral", "referral"), ("Email", "email")]:
    x[name] = (data["channel"] == channel).astype(int)  # compared with organic search
y = data["churned"]
design = sm.add_constant(x)
fit = sm.Logit(y, design).fit(disp=0)
interval = np.exp(fit.conf_int())
for name in x:
    print(f"or_{name} =", np.exp(fit.params[name]))
    print(f"low_{name} =", interval.loc[name, 0])
    print(f"high_{name} =", interval.loc[name, 1])
    print(f"z_{name} =", fit.tvalues[name])
    print(f"p_{name} =", fit.pvalues[name])
    # Variance inflation factor
    others = sm.OLS(x[name], design.drop(columns=name)).fit()
    print(f"vif_{name} =", 1 / (1 - others.rsquared))
print("n =", len(y))
print("events =", y.sum())
print("chi2 =", fit.llr)
print("mcfadden =", fit.prsquared)

# How well it separates the two groups, on the same data it was fitted to
p = fit.predict(design)
ranks = stats.rankdata(p)
events, rest = y.sum(), (1 - y).sum()
print("auc =", (ranks[y == 1].sum() - events * (events + 1) / 2) / (events * rest))
print("sensitivity =", ((p >= 0.5) & (y == 1)).sum() / events)
print("specificity =", ((p < 0.5) & (y == 0)).sum() / rest)
