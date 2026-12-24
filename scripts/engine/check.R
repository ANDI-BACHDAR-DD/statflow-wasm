# Repeats the tests of public/python/statflow.py in R and prints one line per number: case, name, value.
# scripts/engine/fixtures.py starts it and compares. Needs: sandwich
suppressMessages(library(sandwich))
folder <- commandArgs(TRUE)[1]
cases <- read.csv(file.path(folder, "cases.csv"))
z95 <- qnorm(0.975)

skew <- function(x) { n <- length(x); m <- x - mean(x); g <- mean(m^3) / mean(m^2)^1.5; g * sqrt(n * (n - 1)) / (n - 2) }
ties <- function(x) { t <- table(x); sum(t^3 - t) }
number <- function(prefix, values) setNames(as.list(values), paste0(prefix, "_", seq_along(values) - 1))
root <- function(f, low, high) uniroot(f, c(low, high), tol = 1e-12)$root
fisher <- function(r, error) if (abs(r) >= 1) c(r, r) else tanh(atanh(r) + c(-1, 1) * z95 * error)
shapiro <- function(x) if (length(x) <= 5000 && diff(range(x)) > 0) shapiro.test(x) else NULL
xs <- function(d) as.matrix(d[grep("^x[0-9]+$", names(d))])
effect <- function(t, df) suppressWarnings(c(root(function(d) pt(t, df, d, lower.tail = FALSE) - 0.025, t - 5 - abs(t) / 5, t), root(function(d) pt(t, df, d) - 0.025, t, t + 5 + abs(t) / 5)))

compare <- function(d, o) {
  out <- list(); groups <- split(d$y, d$g); k <- length(groups); g <- d$g <- factor(d$g)
  for (i in seq_len(k)) {
    x <- groups[[i]]; q <- quantile(x, c(.25, .5, .75), names = FALSE); s <- shapiro(x)
    values <- list(n = length(x), mean = mean(x), sd = sd(x), median = q[2], q1 = q[1], q3 = q[3], skew = skew(x), w = s$statistic, wp = s$p.value)
    for (name in names(values)) out[[paste0(name, "_", i - 1)]] <- values[[name]]
  }
  spread <- abs(d$y - ave(d$y, g, FUN = median)); levene <- anova(lm(spread ~ g))
  out$levene <- levene[1, 4]; out$levene_p <- levene[1, 5]
  if (k == 2) {
    a <- groups[[1]]; b <- groups[[2]]; n1 <- as.numeric(length(a)); n2 <- as.numeric(length(b))
    s <- t.test(a, b, var.equal = TRUE); w <- t.test(a, b); df <- s$parameter
    pooled <- sqrt(((n1 - 1) * var(a) + (n2 - 1) * var(b)) / df)
    out <- c(out, list(diff = mean(a) - mean(b), t = s$statistic, t_df = df, t_p = s$p.value, diff_low = s$conf.int[1], diff_high = s$conf.int[2], d = (mean(a) - mean(b)) / pooled, g = (mean(a) - mean(b)) / pooled * (1 - 3 / (4 * df - 1)),
      welch_t = w$statistic, welch_df = w$parameter, welch_p = w$p.value, welch_low = w$conf.int[1], welch_high = w$conf.int[2]))
    e <- effect(unname(s$statistic), df) * sqrt(1 / n1 + 1 / n2); out$d_low <- e[1]; out$d_high <- e[2]
    exact <- min(n1, n2) <= 8 && ties(d$y) == 0
    u <- suppressWarnings(wilcox.test(a, b, exact = exact)); r <- 2 * u$statistic[[1]] / (n1 * n2) - 1; i <- fisher(r, sqrt((n1 + n2 + 1) / (3 * n1 * n2)))
    out <- c(out, list(u = u$statistic, u_p = u$p.value, rb = r, rb_low = i[1], rb_high = i[2]))
    if (n1 * n2 <= 4e6) out$shift <- median(outer(a, b, "-"))
    return(out)
  }
  f <- oneway.test(y ~ g, d, var.equal = TRUE); w <- oneway.test(y ~ g, d); h <- kruskal.test(y ~ g, d); a <- anova(lm(y ~ g, d))
  n <- nrow(d); d1 <- k - 1; d2 <- n - k; F <- f$statistic[[1]]
  out <- c(out, list(f = F, df1 = d1, df2 = d2, f_p = f$p.value, eta2 = a[1, 2] / sum(a[, 2]), omega2 = (a[1, 2] - d1 * a[2, 3]) / (sum(a[, 2]) + a[2, 3]), welch_f = w$statistic, welch_df2 = w$parameter[[2]], welch_fp = w$p.value, h = h$statistic, h_p = h$p.value, eps2 = h$statistic / (n - 1)))
  for (e in list(c("eta2_low", .025), c("eta2_high", .975))) {
    p <- as.numeric(e[2]); size <- if (pf(F, d1, d2, lower.tail = FALSE) > p) 0 else root(function(nc) pf(F, d1, d2, nc, lower.tail = FALSE) - p, 1e-9, 4 * F * d1 + 100)
    out[[e[1]]] <- size / (size + n)
  }
  t <- TukeyHSD(aov(y ~ g, d))$g; ranks <- split(rank(d$y), d$g); sizes <- lengths(groups); means <- sapply(groups, mean); v <- sapply(groups, var) / sizes
  variance <- n * (n + 1) / 12 - ties(d$y) / (12 * (n - 1)); pairs <- combn(k, 2)
  dunn <- apply(pairs, 2, function(p) (mean(ranks[[p[1]]]) - mean(ranks[[p[2]]])) / sqrt(variance * (1 / sizes[[p[1]]] + 1 / sizes[[p[2]]])))
  holm <- p.adjust(2 * pnorm(-abs(dunn)), "holm")
  for (c in seq_len(ncol(pairs))) {
    i <- pairs[1, c]; j <- pairs[2, c]; key <- paste0("_", i - 1, "_", j - 1); row <- t[paste0(levels(g)[j], "-", levels(g)[i]), ]
    out[[paste0("tukey", key)]] <- -row[["diff"]]; out[[paste0("tukey_low", key)]] <- -row[["upr"]]; out[[paste0("tukey_high", key)]] <- -row[["lwr"]]; out[[paste0("tukey_p", key)]] <- row[["p adj"]]
    se <- sqrt((v[[i]] + v[[j]]) / 2); df <- (v[[i]] + v[[j]])^2 / (v[[i]]^2 / (sizes[[i]] - 1) + v[[j]]^2 / (sizes[[j]] - 1)); gap <- means[[i]] - means[[j]]; half <- qtukey(.95, k, df) * se
    out[[paste0("gh_low", key)]] <- gap - half; out[[paste0("gh_high", key)]] <- gap + half; out[[paste0("gh_p", key)]] <- ptukey(abs(gap) / se, k, df, lower.tail = FALSE)
    out[[paste0("dunn_z", key)]] <- dunn[c]; out[[paste0("dunn_p", key)]] <- holm[c]
  }
  out
}

paired <- function(d, o) {
  gap <- round(d$a - d$b, 10); n <- length(gap); t <- t.test(d$a, d$b, paired = TRUE); s <- shapiro(gap); e <- effect(unname(t$statistic), n - 1) / sqrt(n)
  moved <- gap[gap != 0]; r <- length(moved); exact <- r <= 25 && r == n && ties(abs(moved)) == 0
  v <- suppressWarnings(wilcox.test(moved, exact = exact)); total <- r * (r + 1) / 2; rb <- 2 * v$statistic[[1]] / total - 1; i <- fisher(rb, sqrt((2 * r^3 + 3 * r^2 + r) / 6) / total)
  list(n = n, mean_a = mean(d$a), mean_b = mean(d$b), sd_a = sd(d$a), sd_b = sd(d$b), median_a = median(d$a), median_b = median(d$b), median_diff = median(gap), diff = mean(gap), sd_diff = sd(gap), skew = skew(gap),
    t = t$statistic, df = t$parameter, p = t$p.value, low = t$conf.int[1], high = t$conf.int[2], dz = mean(gap) / sd(gap), dz_low = e[1], dz_high = e[2], w = s$statistic, wp = s$p.value, moved = r, v = v$statistic, v_p = v$p.value, rb = rb, rb_low = i[1], rb_high = i[2])
}

correlation <- function(d, o) {
  out <- list()
  for (p in asplit(combn(ncol(d), 2), 2)) {
    pair <- na.omit(d[p]); key <- paste0("_", p[1] - 1, "_", p[2] - 1); n <- nrow(pair)
    r <- cor.test(pair[[1]], pair[[2]]); rho <- cor.test(rank(pair[[1]]), rank(pair[[2]])); s <- rho$estimate[[1]]; i <- fisher(s, sqrt((1 + s^2 / 2) / (n - 3)))
    values <- list(n = n, r = r$estimate, p = r$p.value, low = r$conf.int[1], high = r$conf.int[2], rho = s, rho_p = rho$p.value, rho_low = i[1], rho_high = i[2])
    for (name in names(values)) out[[paste0(name, key)]] <- values[[name]]
  }
  out
}

linear <- function(d, o) {
  fit <- lm(y ~ ., d); s <- summary(fit); k <- ncol(d) - 1; n <- nrow(d); df <- n - k - 1; b <- coef(fit); e <- resid(fit); robust <- sqrt(diag(vcovHC(fit, "HC3"))); half <- qt(.975, df)
  aux <- summary(lm(e^2 ~ ., d[-1])); w <- shapiro(e); f <- s$fstatistic
  out <- c(list(n = n, r2 = s$r.squared, adj_r2 = s$adj.r.squared, f = f[1], df1 = k, df2 = df, f_p = pf(f[1], f[2], f[3], lower.tail = FALSE), sigma = s$sigma, dw = sum(diff(e)^2) / sum(e^2), bp = n * aux$r.squared, bp_p = pchisq(n * aux$r.squared, k, lower.tail = FALSE), skew = skew(e), w = w$statistic, wp = w$p.value),
    number("b", b), number("se", s$coefficients[, 2]), number("t", s$coefficients[, 3]), number("p", s$coefficients[, 4]), number("low", confint(fit)[, 1]), number("high", confint(fit)[, 2]),
    number("hc_se", robust), number("hc_t", b / robust), number("hc_p", 2 * pt(-abs(b / robust), df)), number("hc_low", b - half * robust), number("hc_high", b + half * robust), number("beta", c(NA, b[-1] * sapply(d[-1], sd) / sd(d$y))))
  if (k > 1) out <- c(out, number("vif", c(NA, diag(solve(cor(d[-1]))))))
  out
}

logistic <- function(d, o) {
  fit <- glm(y ~ ., binomial, d, epsilon = 1e-14, maxit = 100); s <- summary(fit)$coefficients; p <- fitted(fit); b <- s[, 1]; se <- s[, 2]; events <- sum(d$y); n <- nrow(d); yes <- p >= o$cut
  chi2 <- fit$null.deviance - fit$deviance; tp <- sum(yes & d$y == 1); tn <- sum(!yes & d$y == 0)
  c(list(n = n, events = events, chi2 = chi2, df = ncol(d) - 1, chi2_p = pchisq(chi2, ncol(d) - 1, lower.tail = FALSE), mcfadden = chi2 / fit$null.deviance, aic = AIC(fit), auc = (sum(rank(p)[d$y == 1]) - events * (events + 1) / 2) / (events * (n - events)),
    tp = tp, tn = tn, fp = sum(yes) - tp, fn = events - tp, sensitivity = tp / events, specificity = tn / (n - events)),
    number("b", b), number("se", se), number("z", b / se), number("p", 2 * pnorm(-abs(b / se))), number("or", exp(b)), number("low", exp(b - z95 * se)), number("high", exp(b + z95 * se)), number("vif", c(NA, diag(solve(cor(d[-1]))))))
}

did <- function(d, o) {
  out <- list(n = nrow(d), n_treated = sum(d$treated)); means <- tapply(d$y, d[c("treated", "post")], mean)
  for (t in 1:2) for (p in 1:2) out[[paste("mean", t - 1, p - 1, sep = "_")]] <- means[t, p]
  d$did <- d$treated * d$post
  report <- function(fit, term, V, df) { b <- coef(fit)[[term]]; se <- sqrt(V[term, term]); half <- qt(.975, df) * se; list(att = b, se = se, t = b / se, p = 2 * pt(-abs(b / se), df), df = df, att_low = b - half, att_high = b + half) }
  if (is.null(d$unit)) { fit <- lm(y ~ treated + post + did, d); return(c(out, report(fit, "did", vcovHC(fit, "HC1"), nrow(d) - 4))) }
  clustered <- function(formula, frame, term) { fit <- lm(formula, frame); report(fit, term, vcovCL(fit, cluster = frame$unit, type = "HC1"), length(unique(frame$unit)) - 1) }
  out <- c(out, clustered(y ~ did + factor(unit) + factor(time), d, "did"), units = length(unique(d$unit)), units_treated = length(unique(d$unit[d$treated == 1])))
  before <- d[d$post == 0, ]; before$gap <- before$treated * before$time; s <- clustered(y ~ gap + factor(unit) + factor(time), before, "gap")
  c(out, pre_slope = s$att, pre_t = s$t, pre_p = s$p)
}

psm <- function(d, o) {
  score <- predict(glm(t ~ . - y, binomial, d, epsilon = 1e-14)); treated <- which(d$t == 1); controls <- free <- which(d$t == 0); caliper <- o$caliper * sd(score); left <- right <- integer(0)
  for (i in treated[order(-score[treated])]) { gap <- abs(score[free] - score[i]); if (length(free) && min(gap) <= caliper) { left <- c(left, i); right <- c(right, free[which.min(gap)]); free <- free[-which.min(gap)] } }
  t <- t.test(d$y[left] - d$y[right]); x <- xs(d); smd <- function(a, b) (colMeans(x[a, ]) - colMeans(x[b, ])) / sqrt((apply(x[treated, ], 2, var) + apply(x[controls, ], 2, var)) / 2)
  c(list(n = nrow(d), treated = length(treated), controls = length(controls), pairs = length(left), caliper = caliper, att = t$estimate, se = t$stderr, t = t$statistic, p = t$p.value, att_low = t$conf.int[1], att_high = t$conf.int[2], naive = mean(d$y[treated]) - mean(d$y[controls])), number("smd_before", smd(treated, controls)), number("smd_after", smd(left, right)))
}

alpha <- function(x) ncol(x) / (ncol(x) - 1) * (1 - sum(apply(x, 2, var)) / var(rowSums(x)))
reliability <- function(d, o) {
  x <- xs(d); n <- nrow(x); k <- ncol(x); a <- alpha(x); r <- cor(x); l <- as.numeric(factanal(x, 1, control = list(opt = list(factr = 1e2, pgtol = 0)))$loadings); f <- qf(c(.975, .025), n - 1, (n - 1) * (k - 1))
  c(list(n = n, k = k, alpha = a, low = 1 - (1 - a) * f[1], high = 1 - (1 - a) * f[2], mean_r = mean(r[upper.tri(r)]), omega = sum(l)^2 / (sum(l)^2 + sum(1 - l^2))),
    number("mean", colMeans(x)), number("sd", apply(x, 2, sd)), number("total", sapply(1:k, function(i) cor(x[, i], rowSums(x[, -i])))), number("deleted", sapply(1:k, function(i) alpha(x[, -i]))))
}

pca <- function(d, o) {
  x <- xs(d); n <- nrow(x); k <- ncol(x); r <- cor(x); e <- eigen(r); inverse <- cov2cor(solve(r)); off <- row(r) != col(r); chi2 <- -(n - 1 - (2 * k + 5) / 6) * log(det(r)); df <- k * (k - 1) / 2; kept <- max(1, sum(e$values > 1))
  l <- e$vectors[, 1:kept, drop = FALSE] %*% diag(sqrt(e$values[1:kept]), kept); if (kept > 1) l <- unclass(varimax(l, eps = 1e-14)$loadings)
  l <- l %*% diag(ifelse(colSums(l) < 0, -1, 1), kept); l <- l[, order(-colSums(l^2)), drop = FALSE]
  out <- c(list(n = n, k = k, kmo = sum(r[off]^2) / (sum(r[off]^2) + sum(inverse[off]^2)), chi2 = chi2, df = df, chi2_p = pchisq(chi2, df, lower.tail = FALSE), kept = kept, explained = sum(e$values[1:kept]) / k), number("eigen", e$values), number("h2", rowSums(l^2)), number("ss", colSums(l^2)))
  for (i in 1:k) for (j in 1:kept) out[[paste("l", i - 1, j - 1, sep = "_")]] <- l[i, j]
  out
}

kmeans_ <- function(d, o) {
  z <- scale(xs(d)); fit <- kmeans(z, as.matrix(read.csv(file.path(folder, "start.csv"))), iter.max = 300, algorithm = "Lloyd"); k <- nrow(fit$centers)
  out <- list(n = nrow(z), k = k, inertia = fit$tot.withinss, explained = 1 - fit$tot.withinss / fit$totss, silhouette = mean(cluster::silhouette(fit$cluster, dist(z))[, 3])); order <- order(-fit$size)
  for (i in 1:k) { c <- order[i]; out[[paste0("size_", i - 1)]] <- fit$size[c]; for (j in 1:ncol(z)) { out[[paste("z", i - 1, j - 1, sep = "_")]] <- fit$centers[c, j]; out[[paste("mean", i - 1, j - 1, sep = "_")]] <- mean(xs(d)[fit$cluster == c, j]) } }
  out
}

power <- function(d, o) {
  reach <- function(n = NULL, target = NULL) {
    r <- if (o$design == 2) power.anova.test(groups = o$k, n = n, between.var = o$effect^2 * o$k / (o$k - 1), within.var = 1, sig.level = o$alpha, power = target)
         else power.t.test(n, o$effect, 1, o$alpha, target, type = c("two.sample", "paired")[o$design + 1], strict = TRUE, tol = 1e-10)
    if (is.null(n)) r$n else r$power
  }
  list(power = reach(o$n), n80 = reach(target = .8), n90 = reach(target = .9))
}

tests <- list(compare = compare, paired = paired, correlation = correlation, linear = linear, logistic = logistic, did = did, psm = psm, reliability = reliability, pca = pca, kmeans = kmeans_, power = power)
for (i in seq_len(nrow(cases))) {
  o <- as.list(cases[i, ]); d <- if (o$kind == "power") NULL else read.csv(file.path(folder, paste0(o$name, ".csv")))
  values <- tests[[o$kind]](d, o)
  for (key in names(values)) if (isTRUE(unname(is.finite(values[[key]])))) cat(o$name, key, format(unname(values[[key]]), digits = 15), sep = "\t", fill = FALSE, "\n")
}
