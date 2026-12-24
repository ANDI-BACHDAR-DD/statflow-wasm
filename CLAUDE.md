# CLAUDE.md — SYSTEM ROLE, ARCHITECTURE & PRD: STATFLOW WASM

## 1. System Role & Expert Engineering Standards
You are a Principal Fullstack Software Engineer, Computational Statistician, and Data Platform Architect building **"StatFlow Wasm"**, a next-generation browser-native SPSS & Stata alternative powered by **WebAssembly (DuckDB-Wasm + Pyodide Scientific Python)**, an **Autonomous Statistical Assumption-Guard Engine**, a **Causal Inference & Econometrics Workbench**, and an **APA 7th Edition / LaTeX Publication Compiler**.

This project is a flagship portfolio piece targeting **Senior/Staff Data Scientist, Data Platform Engineer, and Fullstack Systems Engineer** roles globally (US, Singapore, Europe). All UI copy, statistical terminology, code, documentation, and demo datasets MUST be written in **clear, authoritative academic & engineering English** (with an optional toggle in the AI Narrative generator for English vs. Indonesian academic prose).

## 2. Tech Stack & Ecosystem (GitHub + Supabase + Vercel + Wasm + Gemini)
- **Framework:** Next.js 15+ (App Router), TypeScript (Strict Mode, zero `any`), React Server Components & Server Actions.
- **In-Browser OLAP & Data Grid Engine:** `@duckdb/duckdb-wasm` running inside a dedicated **Web Worker** for zero-upload CSV/XLSX/Parquet ingestion, SQL data wrangling recipes, and virtualized 1M-row data grid rendering (`@tanstack/react-virtual` + `@tanstack/react-table`).
- **In-Browser Scientific Python Statistical Engine:** `pyodide` (loaded asynchronously in a dedicated Web Worker with `numpy`, `scipy`, `statsmodels`, `pandas`, `scikit-learn`) for exact p-values, Shapiro-Wilk normality, Levene's homogeneity, ANOVA/Tukey HSD, Mann-Whitney/Wilcoxon, Multiple & Logistic Regression (VIF, Durbin-Watson, ROC-AUC), Difference-in-Differences (DiD), Propensity Score Matching (PSM), PCA, K-Means, and Cronbach's Alpha / EFA.
- **Publication-Grade Scientific Charts:** `plotly.js` (`react-plotly.js`) or custom SVG/Recharts components for **Raincloud Plots** (Half-Violin + Boxplot + Jitter), **Q-Q Normality Plots**, **Correlation Heatmaps**, **Parallel Trends DiD Plots**, **Love Plots (PSM Covariate Balance)**, and **ROC Curves** with 300-DPI PNG/SVG export.
- **Styling & UI:** Tailwind CSS, Shadcn UI, Lucide Icons, Zustand (for non-blocking Data View / Variable View / Recipe DAG state).
- **Cloud Workspace & Auth:** Supabase (PostgreSQL for saving project metadata, cleaning recipe DAGs, statistical run snapshots, and shareable read-only advisor links; Supabase Auth with Email/Google OAuth; Row-Level Security / RLS).
- **AI Research Co-Pilot & Peer Reviewer:** Vercel AI SDK (`ai` + `@ai-sdk/google`) using `gemini-2.5-flash` with `generateObject` + Zod schemas (receives ONLY schema metadata and summary statistics—never raw sensitive dataset rows—to recommend tests, write APA 7th narratives, and critique methodology).
- **Testing & CI:** Vitest (unit tests for statistical math parity, assumption-guard routing logic, APA/LaTeX formatter, and cleaning recipe SQL compiler), GitHub Actions CI.

## 3. Strict Coding & WebAssembly Anti-Error Rules
1. **Zero Placeholders:** Never write `// TODO` or partial code. Deliver complete, compilable, strict TypeScript files.
2. **Next.js 15 & WebAssembly SSR/Worker Safety:**
   - Always await `params` and `searchParams` in App Router routes.
   - Strictly isolate `@duckdb/duckdb-wasm`, `pyodide`, and `react-plotly.js` inside client-only modules (`'use client'` + `dynamic(..., { ssr: false })`) and Web Workers so `next build` and Node.js SSR never attempt to evaluate browser Wasm globals.
   - Configure `next.config.ts` with proper Cross-Origin headers (`Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Embedder-Policy: credentialless`) to enable `SharedArrayBuffer` acceleration while still allowing external CDN assets (Pyodide/DuckDB Wasm bundles & Google avatars).
   - Provide a **fast TypeScript statistical fallback engine** alongside Pyodide so statistical tests execute instantaneously even while Pyodide finishes warming up in the background.
3. **Privacy-First Architecture:** Never send raw user dataset rows to the backend or AI API. Only persist user-saved cleaning recipe steps, schema metadata, and aggregated result JSON snapshots in Supabase.
4. **Phased Execution:** Execute strictly one phase at a time. Stop and wait for my confirmation after completing each phase.

## 4. Tool & CLI Execution Rules (GitHub, Supabase, Vercel)
1. **GitHub:** Initialize Git, create public repository `statflow-wasm` (via `gh repo create` or GitHub MCP), and commit logically per phase (e.g., `feat(phase-1): scaffold nextjs, wasm headers, supabase schema, and demo seeder`).
2. **Supabase:** Execute SQL migrations and RLS policies directly against my connected Supabase project.
3. **Vercel:** Link repository to Vercel, provide the exact checklist of required `.env` variables (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`), and verify zero build errors on Vercel deployment.
4. **Documentation:** Create a comprehensive `README.md` with a Mermaid architecture diagram of the Dual-Wasm Web Worker runtime, statistical capabilities matrix, local setup instructions, and live demo instructions.

---

# PRODUCT REQUIREMENTS DOCUMENT (PRD): STATFLOW WASM

## 1. Executive Summary
StatFlow Wasm is a zero-upload, browser-native statistical analysis and econometrics platform designed to replace legacy desktop tools (SPSS, Stata) for researchers, graduate students, and senior data analysts. Users load CSV, Excel, Parquet, or built-in datasets directly into an in-browser DuckDB-Wasm + Pyodide Python engine, clean data via a non-destructive Recipe DAG, run assumption-guarded statistical and causal inference tests, and export APA 7th Edition reports, LaTeX tables, 300-DPI Raincloud/Q-Q charts, and reproducible Python/R scripts.

## 2. User Personas & Access Control
1. **Researcher / Graduate Student / Data Analyst (Authenticated):** Uploads private datasets locally, configures Variable Measurement Scales (`Nominal`, `Ordinal`, `Continuous`), builds visual cleaning recipes, runs inferential/causal/psychometric tests, saves analysis snapshots to cloud workspaces, and shares read-only report links with advisors/reviewers.
2. **Portfolio Recruiter / Demo Guest:** Uses **"1-Click Demo Login"** on the landing/login page to immediately enter a pre-seeded workspace (**"Clinical & Econometric Research Lab"**) pre-loaded with 4 rich datasets ready to launch in 1 click:
   - *Dataset 1: Randomized Clinical Trial (Drug A vs. Placebo — skewed biomarkers to showcase Assumption-Guard auto-routing to Mann-Whitney U).*
   - *Dataset 2: Regional Minimum Wage Policy Evaluation (Panel data for Difference-in-Differences & Propensity Score Matching).*
   - *Dataset 3: 20-Item Likert Customer Trust & Retention Survey (for Cronbach's Alpha, McDonald's Omega, and EFA).*
   - *Dataset 4: E-Commerce Churn & Revenue Telemetry (50,000 rows to showcase DuckDB-Wasm instant SQL & Logistic Regression).*

## 3. Core Functional Requirements

### Module A: Dual-View Data Grid & Non-Destructive Wrangling Recipe DAG
- **F-01 (Multi-Format In-Browser Loader):** Drag-and-drop `.csv`, `.xlsx` (via `xlsx`), `.parquet`, `.json`, or 1-click load of the 4 built-in datasets directly into DuckDB-Wasm.
- **F-02 (SPSS-Style Data View & Variable View):**
  - **Data View:** Virtualized high-speed grid (`@tanstack/react-virtual`) displaying rows, missing-value badges, and inline column summary sparklines.
  - **Variable View:** Interactive schema table where users set variable labels, missing-value codes, and **Measurement Scale (`NOMINAL` | `ORDINAL` | `CONTINUOUS`)**—used by the engine to validate test eligibility.
- **F-03 (Visual Cleaning Recipe Pipeline & Anomaly Doctor):**
  - Non-destructive step-by-step recipe cards (`Drop Missing`, `Impute Median/Mean`, `Winsorize Outliers 1%/99%`, `Log1p Transform`, `Compute Scale Sum/Mean`, `Filter Rows`) that compile into DuckDB SQL views and can be toggled on/off or reordered.
  - **Automated Data Health & Leakage Detector:** Scans active variables and flags extreme skewness (`|skew| > 2`), high missingness (`> 15%`), constant columns, and potential target data leakage (`|r| > 0.98`).

### Module B: Autonomous Assumption-Guard & Inferential Workbench
- **F-04 (Assumption-First Test Execution):**
  - Before computing primary test statistics, automatically runs **Shapiro-Wilk Normality** (`p < 0.05` triggers non-normal warning) and **Levene's Variance Homogeneity** tests.
  - Displays an **Assumption-Guard Banner**: if parametric assumptions fail (e.g., for Independent T-Test or One-Way ANOVA), explains why in plain English and offers a 1-click **"Switch to Recommended Non-Parametric Equivalent (Mann-Whitney U / Welch's / Kruskal-Wallis)"** button (or runs both side-by-side).
- **F-05 (Supported Statistical Suite):**
  1. **Compare Groups:** Independent T-Test (+ Welch's), Paired T-Test, One-Way ANOVA (+ Tukey HSD Post-Hoc), Mann-Whitney U, Wilcoxon Signed-Rank, Kruskal-Wallis. All include **Effect Size** (*Cohen's d*, *Hedges' g*, *Eta-squared $\eta^2$*, *Rank-Biserial $r$*) and **95% Confidence Intervals**.
  2. **Correlation & Regression:** Pearson & Spearman Correlation Matrix, Multiple Linear Regression (with **VIF Multicollinearity** diagnostics, Adjusted $R^2$, F-stat, and Standardized Beta), and Binary Logistic Regression (Odds Ratios $\exp(\beta)$, Confusion Matrix, ROC-AUC).
  3. **Causal Inference & Econometrics (Stata-Grade):**
     - **Difference-in-Differences (DiD):** Treatment indicator $\times$ Post-period interaction regression with Average Treatment Effect on the Treated (**ATT**), robust standard errors, and Parallel Trends chart.
     - Propensity Score Matching (PSM): Logistic propensity estimation + 1:1 Nearest-Neighbor matching + ATT estimation + before/after Standardized Mean Difference (Love Plot).
  4. Psychometrics & Multivariate: Cronbach's Alpha & Item-Total Statistics ("Alpha if Item Deleted"), Principal Component Analysis (PCA with Scree Plot & Loadings), and K-Means Clustering.
  5. Statistical Power & Sample Size Simulator: Computes achieved post-hoc power ($1 - \beta$) and renders an interactive power curve showing required sample size $N$ for 80% and 90% power.

### Module C: Publication-Grade Visual Studio

- F-06 (Scientific Charting Suite):
  - Raincloud Plot (Half-Violin density + Boxplot + Jittered raw observations) with significance bracket annotations (*, **, ***, ns).
  - Residual & Q-Q Normality Diagnostic Plots for regression models.
  - Annotated Correlation Heatmap and DiD Parallel Trends / PSM Love Plot.
  - 1-click export to 300-DPI PNG and Vector SVG.

### Module D: APA 7th Edition, LaTeX & Reproducible Code Studio

- F-07 (Publication Output Panel): Every analysis generates 4 synchronized output tabs:
	1. APA 7th Edition Table & Academic Narrative: Formatted statistical table + AI/template-synthesized academic interpretation paragraph (toggleable between English and Bahasa Indonesia academic style).
	2. LaTeX Table Code (booktabs): Clean \begin{table} ... \end{table} snippet ready for Overleaf/IEEE/Elsevier manuscripts.
	3. Reproducible Python (scipy/statsmodels) & R Script: Exact equivalent script reflecting the user's cleaning recipe and statistical test.
	4. AI Methodology Peer-Reviewer: Gemini 2.5 Flash critique auditing sample size, violated assumptions, confounding risks, and suggested robustness checks.

### Module E: Cloud Workspaces & Advisor Share Links

- F-08 (Workspace Persistence & Public Report Sharing /report/[shareToken]): Authenticated users save their dataset schema, cleaning recipe JSON, and analysis results to Supabase PostgreSQL and generate a clean read-only link for thesis advisors or stakeholders.

## 4. Database Schema (PostgreSQL / Supabase)

1. profiles: id (uuid, FK auth.users), email (text), full_name (text), institution (text, nullable), created_at (timestamptz)
2. workspaces: id (uuid), owner_id (uuid, FK profiles), title (text), description (text, nullable), dataset_name (text), row_count (int), variable_schema (jsonb — column names, types, measurement scales, summary stats), cleaning_recipe (jsonb — ordered array of wrangling steps), created_at (timestamptz), updated_at (timestamptz)
3. analysis_runs: id (uuid), workspace_id (uuid, FK), test_type (text), parameters (jsonb), assumption_checks (jsonb), statistical_results (jsonb), apa_narrative_en (text), apa_narrative_id (text), latex_table (text), reproducible_python (text), reproducible_r (text), created_at (timestamptz)
4. shared_reports: id (uuid), workspace_id (uuid, FK), share_token (text, unique), is_active (boolean, default true), expires_at (timestamptz, nullable), created_at (timestamptz)

## 5. Phased Execution Roadmap

- Phase 1 (Foundation, Wasm Headers, Supabase Schema & 4-Dataset Seeder): Scaffold Next.js 15 + TypeScript + Tailwind + Shadcn UI, configure COOP/COEP Wasm headers in next.config.ts, execute Supabase SQL migrations + RLS policies, implement Auth + 1-Click Demo Login, and build the 4 rich built-in datasets + pre-seeded workspace snapshots.
- Phase 2 (DuckDB-Wasm Worker, Virtualized Data/Variable View & Recipe DAG): Implement the DuckDB-Wasm Web Worker (useDuckDB), CSV/XLSX/Parquet loader, virtualized Data View & Measurement Scale Variable View, interactive Cleaning Recipe DAG builder, and Automated Data Health & Leakage Detector.
- Phase 3 (Pyodide Scientific Worker, Assumption-Guard Engine & Causal Inference Suite): Implement the Pyodide Web Worker (with instant TypeScript statistical engine fallback), Assumption-Guard auto-routing (Shapiro-Wilk & Levene's), Compare Means / Non-Parametric suite, Multiple/Logistic Regression (VIF, ROC), Causal Inference (DiD & PSM), Psychometrics (Cronbach's Alpha), and Power/Sample Size calculator + Vitest unit tests.
- Phase 4 (Publication Charts, APA 7th / LaTeX / AI Peer-Reviewer & Production Deploy): Build Raincloud, Q-Q, Heatmap, and Love Plot visualizations with 300-DPI export, build the APA 7th / LaTeX / Python / R output studio + Gemini AI Academic Synthesizer & Peer-Reviewer, implement Cloud Workspace saving & Advisor Share Links (/report/[shareToken]), configure GitHub Actions CI, write README.md with Mermaid Wasm architecture diagram, and verify clean Vercel deployment.

## 6. Decisions taken during the build (see README, "Different from the spec")
- No `SUPABASE_SERVICE_ROLE_KEY`: the server connects as `statflow_app` and switches to `statflow_member` for signed-in users (`asUser`), so row-level security applies to every query. `asServer` is only for sign-in, the demo and shared reports.
- StatFlow shares one Supabase project with other apps and lives only in the schemas `statflow` and `statflow_private`. Never touch the others.
- Rows of a user's dataset never go to the server: not to the database, not to a log, not to the AI. The size limits in `0001_schema.sql` are a backstop, not the rule.
- One workspace holds one dataset. "Clinical & Econometric Research Lab" is the demo account's institution, with four workspaces.
- Demo visitors share one account. Whatever they make carries `session_key` (their login session), and row-level security shows it to that session only. `is_sample` rows cannot be changed by a member.
- As a signed-in member, insert with raw SQL and named columns: Drizzle's `insert().values()` lists every column, and members have rights to only some. In a subquery, spell out table names: Drizzle leaves them away in a query on one table.
- The datasets are written by `scripts/datasets/generate.py` from fixed seeds. Never edit a CSV, `catalog.json` or `reference.json` by hand: run `npm run datasets`.
- `reference.json` holds the results of scipy and statsmodels, confirmed in R by the scripts in `scripts/repro`. The phase 3 engine has to reproduce it. A new analysis gets a Python and an R script there first.
- Numbers are formatted only by `src/lib/stats/format.ts`, and tables hold finished strings, so the page, LaTeX and shared reports show the same digits. `*stars*` mark statistical symbols.
- Figures get sums and curves (`Figure` in `src/lib/stats/types.ts`), never rows.
- Colours of data are Okabe–Ito (`group-a`, `group-b`). STIX Two is for results only.
- COOP and COEP are on every response in `next.config.ts`. An embed, a popup login or an image from another site has to work with them.
- Engine (phase 2): `src/lib/engine`. `load`, `profile`, `compile`, `health` and `run` know only the `Sql` interface, so they run in the browser and in the tests. `client.ts` is the only file that touches the browser's DuckDB, `store.ts` the only one that holds state.
- Tables in DuckDB: `raw` (the file, never changed, `_row` is its order), views `coded` and `step_N`, and `cleaned` (`_at` is the position in the grid). The engine of phase 3 reads `cleaned`.
- A step refers to columns by name and must not read the view before it twice: use window functions. Every column name goes through `ident()`, every value through `literal()` or `text()`.
- `greatest()` and `least()` in DuckDB skip NULL. Guard them, or a missing value becomes the limit.
- What a workspace saves passes `withoutRareCategories()` in the browser and the strict schema in `src/lib/workspace-input.ts` on the server. A new field of `Variable` has to be added there, or saving fails.
- DuckDB extensions are off (`autoload_known_extensions`), so nothing is fetched from another server: Parquet, JSON and Excel are read in `decode.ts`. The policy `connect-src 'self'` in `next.config.ts` enforces it. Pyodide is served from this site too.
- Use the `eh` build of DuckDB. The threaded `coi` build crashed while reading a million rows.
- Copies of opened files are in IndexedDB by workspace id (`files.ts`), removed with the workspace and at sign-out.
- Statistics (phase 3): `src/lib/stats/tests` (TypeScript) and `public/python/statflow.py` calculate the same numbers under the same names. Change both, add the case to `scripts/engine/fixtures.py` and the formula to `scripts/engine/check.R`, and run `npm run engine`. Never edit `test/fixtures/engine.json` by hand.
- `src/lib/analysis`: `define` (forms, which scales a test takes), `prepare` (SQL to columns, refuses unusable data), `compute` (values and figure curves, in a worker), `report` (guard, checks, tables, sentences; pure, so switching a test calculates nothing), `engines` (workers), `store` (state of the tab). Only `engines` and `store` touch the browser.
- Python runs in `public/python/worker.mjs`, a plain file: the bundler makes classic workers, and Pyodide needs a module worker. What a test needs besides SciPy is in `PACKAGES` in `statflow.py`; keep the first download small.
- `scripts/copy-pyodide.mjs` fetches the wheels and checks their SHA-256. On CI and Vercel a failure stops the build. Locally it warns, and `test/python.test.ts` is skipped.
- The normality rule is `normality()` in `report.ts` (Cochran: 25 × skewness², at least 30). Do not go back to a bare p < .05.
- `Sql.numbers()` needs DOUBLE columns without NULL. Write `coalesce(…, 'nan'::double)` where a value can be missing.
- Differences between two measurements are rounded to twelve digits before they are ranked, or 2.3 − 2.0 and 1.3 − 1.0 are no tie.
- In report text a single `*` starts italics. For significance stars use `∗` (U+2217).
- Publishing (phase 4): `src/lib/publish`. `toRun()` makes a `Run` from a result, `toSave()` removes single cases from it. Whatever leaves the browser (saving, the AI) passes `toSave()`. The strict schema in `src/lib/run-input.ts` refuses the rest, so a new field of `Run` or `Figure` has to be added there.
- In a figure, single cases may only be in fields called `points`. Every other field is a sum, a curve or a quantile.
- A new test needs a sentence in both languages in `narrative.ts`, both scripts in `scripts.ts` and a case in `test/support/analyses.ts`. `test/scripts.test.ts` runs the scripts and compares, `test/publish.test.ts` compares the languages.
- A script prints `key = value` with the names of the engine. It reads the file as text first, as StatFlow does.
- Figures are plain SVG with colours from the theme. `export-figure.ts` writes the colours and the typeface into the file: use `var(--color-…)`, `<text>` and shapes, no CSS classes inside the SVG that change how it looks.
- The AI (`src/lib/ai`) sees only `summaryOf()`. After changing a prompt or the summary, raise `PROMPT_VERSION` in `src/app/dashboard/results.ts`, or old answers come back from the cache. Without `GEMINI_API_KEY` the tab says that it is off.
- `SAMPLE_REPORT` is a public link to the demo's trial, written only by `seedDemo()`. The landing page and the README point to it.
- Saving from a sample makes the visitor's own copy first (`keepCopy()`), because `is_sample` rows are read-only.
