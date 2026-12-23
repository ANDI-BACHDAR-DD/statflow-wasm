# Reliability of the four scales, and whether the items suit a factor analysis. Base R only.
data <- read.csv("customer-survey.csv")
data$trust_4 <- 6 - data$trust_4  # worded in reverse
data$loyalty_4 <- 6 - data$loyalty_4
scales <- c("trust", "quality", "satisfaction", "loyalty")
show <- function(name, value) cat(name, "=", format(value, digits = 12), "\n")
alpha <- function(x) ncol(x) / (ncol(x) - 1) * (1 - sum(apply(x, 2, var)) / var(rowSums(x)))

for (scale in scales) {
  x <- na.omit(data[paste0(scale, "_", 1:5)])
  n <- nrow(x); a <- alpha(x)
  show(paste0(scale, "_n"), n)
  show(paste0(scale, "_alpha"), a)
  # Feldt's 95% interval
  show(paste0(scale, "_low"), 1 - (1 - a) * qf(0.975, n - 1, (n - 1) * 4))
  show(paste0(scale, "_high"), 1 - (1 - a) * qf(0.025, n - 1, (n - 1) * 4))
  # McDonald's omega, from a one-factor model
  loading <- factanal(x, 1)$loadings[, 1]
  show(paste0(scale, "_omega"), sum(loading)^2 / (sum(loading)^2 + sum(1 - loading^2)))
  for (item in names(x)) {
    rest <- x[setdiff(names(x), item)]
    show(paste0(item, "_total"), cor(x[[item]], rowSums(rest)))
    show(paste0(item, "_deleted"), alpha(rest))
  }
}

# All 20 items together
x <- na.omit(data[paste0(rep(scales, each = 5), "_", 1:5)])
n <- nrow(x); k <- ncol(x)
r <- cor(x)
partial <- -cov2cor(solve(r))
off <- row(r) != col(r)
show("n", n)
show("kmo", sum(r[off]^2) / (sum(r[off]^2) + sum(partial[off]^2)))
show("chi2", -(n - 1 - (2 * k + 5) / 6) * as.numeric(determinant(r)$modulus))
values <- eigen(r)$values
for (i in 1:6) show(paste0("eigen_", i), values[i])
