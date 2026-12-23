# Effect of a higher minimum wage on teen employment. Needs: sandwich
library(sandwich)
data <- read.csv("minimum-wage.csv")
data$did <- data$raised_minimum * data$post
regions <- length(unique(data$region_id))
show <- function(name, value) cat(name, "=", format(value, digits = 12), "\n")

# OLS with standard errors clustered by region, judged on a t distribution with regions - 1 degrees of freedom
clustered <- function(formula, frame, term) {
  fit <- lm(formula, frame)
  b <- coef(fit)[[term]]
  se <- sqrt(vcovCL(fit, cluster = frame$region_id, type = "HC1")[term, term])
  c(b = b, se = se, t = b / se, p = 2 * pt(-abs(b / se), regions - 1))
}

# Two-way fixed effects: every region and every quarter has its own level
effect <- clustered(teen_employment_rate ~ did + factor(region_id) + factor(period), data, "did")
half <- qt(0.975, regions - 1) * effect[["se"]]
show("att", effect[["b"]])
show("se", effect[["se"]])
show("t", effect[["t"]])
show("p", effect[["p"]])
show("att_low", effect[["b"]] - half)
show("att_high", effect[["b"]] + half)

# Parallel trends: before the change, did the two groups move apart?
before <- subset(data, post == 0)
before$gap <- before$raised_minimum * before$period
trend <- clustered(teen_employment_rate ~ gap + factor(region_id) + factor(period), before, "gap")
show("pre_slope", trend[["b"]])
show("pre_t", trend[["t"]])
show("pre_p", trend[["p"]])
