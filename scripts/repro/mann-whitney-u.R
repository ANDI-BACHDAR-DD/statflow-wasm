# CRP at week 12 by treatment arm. Base R only.
data <- subset(read.csv("clinical-trial.csv"), !is.na(crp_week12))
drug <- data$crp_week12[data$arm == "Drug A"]
placebo <- data$crp_week12[data$arm == "Placebo"]
n1 <- length(drug); n2 <- length(placebo)
show <- function(name, value) cat(name, "=", format(value, digits = 12), "\n")

# Assumptions of the t-test
show("W_drug", shapiro.test(drug)$statistic)
show("W_placebo", shapiro.test(placebo)$statistic)
spread <- abs(data$crp_week12 - ave(data$crp_week12, data$arm, FUN = median))
show("F_levene", anova(lm(spread ~ data$arm))[1, "F value"])

# What the t-test would have said
student <- t.test(drug, placebo, var.equal = TRUE)
show("t_student", student$statistic)
show("p_student", student$p.value)

# Mann-Whitney U (R calls the statistic W)
test <- wilcox.test(drug, placebo, exact = FALSE)
r <- 2 * test$statistic / (n1 * n2) - 1  # rank-biserial correlation
half <- qnorm(0.975) * sqrt((n1 + n2 + 1) / (3 * n1 * n2))
show("U", test$statistic)
show("p", test$p.value)
show("r", r)
show("r_low", tanh(atanh(r) - half))
show("r_high", tanh(atanh(r) + half))

# Hodges-Lehmann estimate of the shift in mg/L
shifts <- sort(as.vector(outer(drug, placebo, "-")))
k <- floor(n1 * n2 / 2 - qnorm(0.975) * sqrt(n1 * n2 * (n1 + n2 + 1) / 12))
show("shift", median(shifts))
show("shift_low", shifts[k + 1])
show("shift_high", shifts[length(shifts) - k])
