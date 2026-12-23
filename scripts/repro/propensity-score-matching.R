# Compares each region that raised its minimum wage with a similar one that did not. Base R only.
data <- read.csv("minimum-wage.csv")
before <- subset(data, post == 0)
after <- subset(data, post == 1)
first <- function(column) as.numeric(tapply(before[[column]], before$region_id, function(x) x[1]))
average <- function(frame, column) as.numeric(tapply(frame[[column]], frame$region_id, mean))
region <- data.frame(
  treated = first("raised_minimum"), income = first("median_income"), urban = first("urban_share"),
  manufacturing = first("manufacturing_share"), unemployment = average(before, "unemployment_rate"),
  change = average(after, "teen_employment_rate") - average(before, "teen_employment_rate"))
show <- function(name, value) cat(name, "=", format(value, digits = 12), "\n")

# Propensity score, on the logit scale
model <- glm(treated ~ income + urban + manufacturing + unemployment, binomial, region)
region$score <- predict(model)
caliper <- 0.2 * sd(region$score)

# 1:1 nearest neighbour without replacement, hardest cases first
treated <- which(region$treated == 1)
free <- which(region$treated == 0)
all_controls <- free
left <- right <- integer(0)
for (i in treated[order(-region$score[treated])]) {
  distance <- abs(region$score[free] - region$score[i])
  if (length(free) && min(distance) <= caliper) {
    left <- c(left, i); right <- c(right, free[which.min(distance)])
    free <- free[-which.min(distance)]
  }
}

# Balance: standardized mean differences before and after matching
for (name in c("income", "urban", "manufacturing", "unemployment")) {
  x <- region[[name]]
  spread <- sqrt((var(x[treated]) + var(x[all_controls])) / 2)
  show(paste0("smd_before_", name), (mean(x[treated]) - mean(x[all_controls])) / spread)
  show(paste0("smd_after_", name), (mean(x[left]) - mean(x[right])) / spread)
}

# Average treatment effect on the treated
test <- t.test(region$change[left] - region$change[right])
show("pairs", length(left))
show("att", test$estimate[[1]])
show("t", test$statistic)
show("p", test$p.value)
show("att_low", test$conf.int[1])
show("att_high", test$conf.int[2])
