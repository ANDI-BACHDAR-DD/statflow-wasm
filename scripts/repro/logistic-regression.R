# What predicts churn in the next 90 days. Base R only.
data <- read.csv("ecommerce-churn.csv")
show <- function(name, value) cat(name, "=", format(value, digits = 12), "\n")
# winback_email_sent is left out: it is recorded after a customer has left.
x <- data.frame(
  days_since_order = data$days_since_order / 30, sessions = data$sessions_30d, orders = data$orders_12m,
  tenure = data$tenure_days / 365, discount = data$discount_share * 10, late = data$late_deliveries, tickets = data$tickets_90d,
  paid = as.integer(data$channel == "Paid search"), social = as.integer(data$channel == "Social"),  # compared with organic search
  referral = as.integer(data$channel == "Referral"), email = as.integer(data$channel == "Email"))
y <- data$churned
fit <- glm(y ~ ., binomial, x)
table <- summary(fit)$coefficients
for (name in names(x)) {
  b <- table[name, "Estimate"]; se <- table[name, "Std. Error"]
  show(paste0("or_", name), exp(b))
  show(paste0("low_", name), exp(b - qnorm(0.975) * se))
  show(paste0("high_", name), exp(b + qnorm(0.975) * se))
  show(paste0("z_", name), b / se)
  show(paste0("p_", name), 2 * pnorm(-abs(b / se)))
  # Variance inflation factor
  others <- summary(lm(x[[name]] ~ ., x[setdiff(names(x), name)]))
  show(paste0("vif_", name), 1 / (1 - others$r.squared))
}
show("n", length(y))
show("events", sum(y))
show("chi2", fit$null.deviance - fit$deviance)
show("mcfadden", 1 - fit$deviance / fit$null.deviance)

# How well it separates the two groups, on the same data it was fitted to
p <- fitted(fit)
events <- sum(y); rest <- sum(1 - y)
show("auc", (sum(rank(p)[y == 1]) - events * (events + 1) / 2) / (events * rest))
show("sensitivity", sum(p >= 0.5 & y == 1) / events)
show("specificity", sum(p < 0.5 & y == 0) / rest)
