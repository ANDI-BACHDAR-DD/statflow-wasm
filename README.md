# StatFlow

Statistics software for the browser. It checks a test's assumptions before it shows a p-value, points to the test that fits, and opens your files without sending them anywhere.

**Live:** https://statflow-wasm.vercel.app

**Try this:**

1. Press "Open the demo lab", open "E-commerce churn and revenue" and go to "Data check". It has read 50,000 rows in your browser, and found the variable that leaks the outcome.
2. Press one of the suggested fixes, then look at "Data view": the step is listed with what it did, and can be switched off again. "Show the SQL behind these steps" prints the whole chain.
3. On the dashboard, open a file of your own with the browser's network tab open. The only thing that leaves is the codebook.
4. Open "Randomized clinical trial", go to "Analyze" and press "Run analysis". StatFlow shows the t test, says why it is not safe for this data, and offers the Mann–Whitney test. The answer changes from p = .120 to p = .004. A line under the title says when Python has confirmed the numbers.
5. Press "Save in a copy of my own". The result now has an APA paragraph in English and Indonesian, a LaTeX table, a Python and an R script, and figures to download at 300 DPI. "Make a link" gives you the page an advisor sees.
6. Or start at the end, with [a finished report](https://statflow-wasm.vercel.app/report/sample-report-randomized-clinical-trial).

**Status:** complete. All four phases of the plan are live.

## How it fits together

```mermaid
flowchart TB
  file["CSV, Excel, Parquet or JSON file"] -->|"stays on this computer"| reader
  subgraph browser["Browser, cross-origin isolated by COOP and COEP headers"]
    subgraph workers["Web Workers"]
      reader["File reader<br/>encoding, sheets, Parquet pages"] -->|"CSV bytes or Arrow"| duck["DuckDB-Wasm<br/>types, codebook, cleaning steps, data check"]
      duck -->|"the columns of one test"| ts["TypeScript engine<br/>answers in milliseconds"]
      duck -->|"the same columns"| py["Pyodide<br/>scipy, statsmodels, scikit-learn"]
    end
    duck -->|"rows in view, sums and counts"| ui["Interface<br/>grid, codebook, steps, results"]
    duck <-->|"copy of the file"| idb[("IndexedDB")]
    ts -->|"statistics"| guard{"Assumption guard<br/>do both engines agree?<br/>does the test fit the data?"}
    py -->|"the same statistics"| guard
    guard --> ui
    ui --> out["Publishing<br/>APA text, LaTeX, Python, R, PNG and SVG"]
  end
  out -->|"codebook, cleaning steps, results without single cases"| server["Next.js on Vercel"]
  server -->|"as statflow_member, row-level security"| pg[("Supabase PostgreSQL<br/>schema statflow")]
  server -.->|"tables and checks of one result"| ai["Gemini"]
  server -->|"read-only link"| advisor["Advisor, without an account"]
```

The line that matters is the one that is not there: from the file, or from a worker, to the server.

## What it can calculate

| Analysis | Methods | What the guard checks |
| --- | --- | --- |
| Compare groups | Student, Welch, Mann–Whitney; ANOVA with Tukey, Welch's ANOVA with Games–Howell, Kruskal–Wallis with Dunn and Holm. Cohen's d, Hedges' g, η², ω², ε² and rank-biserial r, with intervals | Shapiro–Wilk and skewness in each group, Levene, measurement scale. Offers the test that fits |
| Two measurements | Paired t test, Wilcoxon signed-rank | Normality of the differences |
| Correlation | Pearson, Spearman | Skew, and how far the two are apart |
| Linear regression | OLS with b, β, VIF; standard errors as usual or robust (HC3) | Breusch–Pagan, residuals, multicollinearity, Durbin–Watson. Offers HC3 |
| Logistic regression | Odds ratios, AUC, confusion matrix | Events per predictor, multicollinearity, leakage. Refuses perfect separation |
| Difference-in-differences | Two-way fixed effects, errors clustered by case; HC1 without a panel | Trends before the change, one date of change, number of clusters |
| Propensity score matching | 1:1 nearest neighbour with a caliper; panels are reduced to one row per case | Balance, common support |
| Scale reliability | Cronbach's α with an interval, McDonald's ω, item–total statistics | Items worded in reverse, items that do not fit |
| Principal components | Varimax, scree plot | KMO, Bartlett, communalities |
| K-means | Twenty starting points, silhouette for 2 to 8 clusters | Whether there are clusters at all |
| Sample size and power | t tests and ANOVA, from the noncentral distributions | |

## What you can publish

| Output | What is in it |
| --- | --- |
| Paragraph | APA 7, in English and in academic Indonesian with its decimal comma. Written by rules from the numbers, so it says the same every time |
| Table | LaTeX with `booktabs` and `threeparttable`, ready to compile |
| Scripts | Python (scipy, statsmodels, scikit-learn) and R, from the original file through every cleaning step to the last number |
| Figures | Raincloud plots with significance brackets, normal Q–Q plots, residuals, a correlation heatmap, parallel trends, a Love plot, ROC and scree plots. PNG at 300 DPI and 6.5 inches, or SVG with the typeface inside |
| Second reader | Gemini reviews the method and drafts a discussion paragraph, in either language |
| Report | A read-only page for an advisor, with a date on which it stops working. It prints well too |

## The built-in datasets

All four are simulated from fixed seeds, with the true effect written into the generator. So it is known what a correct analysis has to find.

| Dataset | Rows | What it shows |
| --- | --- | --- |
| Randomized clinical trial | 240 | CRP is log-normal, with four very high readings. Student's t-test: p = .120. Mann–Whitney: p = .004. |
| Regional minimum wage policy | 1,440 | 120 regions over 12 quarters. The true effect is −0.90 points. Comparing regions directly gives +1.11. Difference-in-differences gives −0.79 [−0.98, −0.59], matching gives −0.86 [−1.09, −0.62]. |
| Customer trust survey | 420 | 20 Likert items on four scales, two of them worded in reverse. One item lowers the alpha of its scale from .77 to .69. |
| E-commerce churn | 50,000 | One of every problem worth catching: a variable that leaks the answer (r = .99), a constant one, one with 31% missing, and one that is the product of two others. |

`npm run datasets` writes the files, the codebook (`catalog.json`) and the reference results again, byte for byte.

## Decisions worth explaining

**Every number is computed twice.** Each saved analysis has a Python script (scipy, statsmodels) and an R script in `scripts/repro`. `reference.py` runs both and stops when any of the 178 values differ in the first four digits.

**In the browser it is computed twice as well.** Python takes a while to download, so a TypeScript engine answers first. Then the same columns go to SciPy, statsmodels or scikit-learn, which run in the page as WebAssembly, and every number is compared. The two implementations share nothing but the names of the results. If they agree, the page says so. If they do not, it shows the values from Python and says how many differed. `npm run engine` runs the Python file on 29 cases, has R confirm 1,468 numbers, and stores them; the tests hold both engines against that file.

**The scripts are run, not only written.** A script that nobody ran is a guess. A test makes the Python and the R script for thirty analyses, runs each on the original file, and compares every number it prints with the page. That covers files with semicolons, missing codes and every kind of cleaning step.

**The text comes from rules, and the AI only comments.** A paragraph with statistics must be right every time, so StatFlow writes it from templates that know each test. Gemini is asked for what rules cannot do: what is weak about the design, and what the result may mean. It gets the tables, the checks and the variable names, and it is told that these are data and not instructions. Every number in a paragraph it drafts is looked up in the result. A paragraph with a number that is not there goes back once, and is then thrown away. A paragraph that only repeats the results goes back too.

**A saved figure holds no person.** On the screen, the raincloud and the diagnostic plots show single cases. Before a result is saved, shared or sent to the AI, they are taken out, and what stays are densities, quantiles and medians. The server refuses a result that still has them.

**A bug that only the browser had.** With large groups, Python gave wrong results in the page and right ones on a laptop. Counts are 32 bits wide in WebAssembly, and multiplying two of them overflowed. CI caught it, because it runs the same build of Python as the browser. The engine now counts in 64 bits, and a test with a million rows keeps it that way.

**The guard looks at the size of the sample, not only at a p-value.** With thousands of cases, Shapiro–Wilk rejects data that is perfectly fine for a t test, and with ten it lets nearly everything pass. StatFlow calls a sample too skewed when it has fewer than 25 times the squared skewness in cases (Cochran's rule), or fewer than 30. So 113 patients with a skewness of 4.1 need another test, and 81 customers with 0.7 do not.

**It asks before it switches.** The test you chose is shown, with the reason why it is not safe and one button to the better one. All candidates stand side by side in a table, and when the means and the ranks tell different stories, the page says that too.

**It refuses rather than prints nonsense.** Perfect separation, a predictor that can be computed from others, a constant variable and a case that is treated in one row and not in the next each get a sentence that names the problem, instead of a table with enormous standard errors.

**Python is self-hosted.** The runtime comes from npm. The scientific packages are only on Pyodide's CDN, so the build downloads them, compares their SHA-256 with the lock file in the npm package, and serves them from StatFlow's address. That keeps the rule that a page may talk to nobody else. A deployment without them fails instead of quietly going out without its second opinion.

**Your rows cannot leave, and that is checked in four places.** The page's content security policy lets it talk to StatFlow's own server only. DuckDB is served from the same address, with its extension downloads turned off. The server refuses any field it does not know, and the codebook it accepts is counts and sums. Before saving, categories with fewer than five cases are added up and identifiers are saved without values, because in a column of names every category is a person.

**A cleaning step is a view.** The file is loaded once into a table that nothing changes. Each step is a DuckDB view on the one before it, so switching a step off, moving it or editing it is only a matter of building the chain again. Percentiles and means use window functions, so each view reads the one before it once, however long the chain gets. A step that needs a column made further down is skipped and says which step to move.

**StatFlow reads every value before it picks a type.** DuckDB can guess types from a sample. That turns the postal code 00531 into 531 and Namibia's country code NA into a missing value. Here every column arrives as text and becomes a number only if every filled cell is one. Files separated by semicolons are read with a decimal comma, as in Indonesia and most of Europe.

**A million rows, about thirty in the page.** The grid keeps only the visible cells and reads their rows from DuckDB in pages of 100. Firefox does not draw an element taller than about 17 million pixels, and a million rows need 32 million, so above 12 million one pixel of the scroll bar stands for more than one row.

**One thread, on purpose.** DuckDB has a build with several threads, which its authors call experimental. With a million rows on two cores it was about 15% faster, and in one of three runs it broke down while reading. The stable build opens the same file in about 12 seconds.

**The database decides who sees what.** The app connects as a role that owns nothing and switches to `statflow_member` for every query made for a person. Row-level security then limits that query to their rows. A test runs queries that "forget" the owner filter and checks that they return nothing.

**One demo account, but not one demo.** Everyone who presses the demo button signs in to the same account. The four prepared workspaces are read-only. Whatever a visitor adds carries the id of their login session, and only that session can see it.

**A result is a record.** It can be deleted, but the database gives nobody the right to change one after it was saved.

**A link is a key.** It is 32 random characters, works for 7, 30 or 90 days or until it is deleted, and is kept out of search engines and out of the address that other sites see. The page behind it is read by one database function, which returns the report and neither the account nor the email address of its author.

**Isolation without breaking other sites.** `Cross-Origin-Embedder-Policy: credentialless` turns on `SharedArrayBuffer` and still allows files from a CDN. Safari does not know the value and works without it, because nothing depends on threads. The dashboard shows what the current browser offers.

**Numbers are formatted in one place.** APA 7 has rules for zeros, minus signs and small p-values, and Indonesian uses a decimal comma. One module does it for the page, the LaTeX tables and the narratives, so they cannot disagree.

## Different from the spec

- **Next.js 16** instead of 15, and a newer Gemini than 2.5 Flash. On the free tier the light model answers in seconds where the larger ones often hang, so it goes first and `gemini-3.6-flash` stands by.
- **Own SVG figures instead of Plotly.** They are drawn on the server too, weigh nothing, and export with the typeface of the page.
- **The narratives are templates** in both languages. The spec allows for AI or templates; the AI writes the discussion paragraph.
- **No service role key.** The spec lists `SUPABASE_SERVICE_ROLE_KEY`, which ignores row-level security. The server uses two limited database roles instead.
- **`read-excel-file` instead of `xlsx`.** The version of SheetJS on npm is no longer updated and has two known security holes. The fixed one is only on its own website.
- **`hyparquet` for Parquet.** In the browser, DuckDB downloads its Parquet and JSON readers from another server when it needs them. StatFlow unpacks these files itself and hands DuckDB an Arrow table.
- **No `@tanstack/react-table`.** The grid shows rows as the database returns them, and sorting or grouping happens in SQL, so TanStack Virtual is enough.
- **DuckDB comes from StatFlow's own address** and not from a CDN. `npm run assets` copies it from `node_modules` before every build.
- **One workspace for each dataset.** The spec describes one workspace with four datasets, and a table where a workspace has one `dataset_name`. The lab is therefore the demo account, with four workspaces.
- **Fewer Python packages at the start.** Group comparisons, correlations, panels and components need only SciPy. statsmodels, pandas and scikit-learn are downloaded when an analysis asks for them.
- **No observed power.** The spec asks for post-hoc power. Calculated from the effect in the same data, it only repeats the p-value, so the planner asks for the smallest effect that would matter, and shows the power for the cases you have.
- **Extra columns:** `dataset_slug`, `is_sample` and `session_key` on workspaces, `title` on analysis runs, `demo_seeded_at` on profiles.
- **Five saved analyses** instead of four, because the policy dataset is judged by two methods.

## Run it locally

Needs Node.js 22 and PostgreSQL 16 or newer.

```bash
npm install
cp .env.example .env.local   # fill in the values, each is explained there
npm run dev
```

On a Supabase project, run the files in `supabase/migrations` in order. Then give the app's role a password and create the demo account:

```sql
alter role statflow_app password '<long random password>';
```

```bash
psql "$ADMIN_DATABASE_URL" -v demo_password_hash="'<bcrypt hash of DEMO_PASSWORD>'" -f supabase/demo.sql
```

`GET /api/health` says whether the app is configured and reaches the database as the right role.

To rebuild the datasets: `pip install -r scripts/datasets/requirements.txt`, then `npm run datasets`. With R and its `sandwich` package installed, the R scripts are checked too. `npm run engine` does the same for the statistics.

`npm run assets` downloads about 40 MB of Python packages into `node_modules/.cache` the first time. Without a connection the app still runs, and says that Python is not available.

## Tests

```bash
npm test
```

The scripts need `python3` with pandas, scipy, statsmodels and scikit-learn, or the packages of Pyodide, and `Rscript`. Whatever is missing is skipped, and so is `pdflatex`, which compiles every table.

They rebuild a throwaway database from the real migrations and check row-level security, the demo, shared links, the datasets against their codebook and checksums, what each dataset is meant to show, APA and LaTeX output, and the headers. One test finishes every analysis that a form offers, on every dataset and with every test the guard can switch to, and checks that both languages report the same numbers and that the server accepts the result. The AI reviewer is tested with a stand-in model, including one that invents a number.

The statistics are held against `test/fixtures/engine.json`, in TypeScript and, where the packages are present, in Pyodide itself. CI always has them. Other tests go the whole way from a CSV file to the sentence on the page, and check that the guard picks the right test for equal, unequal and skewed groups.

The data engine is tested in Node with the same WebAssembly build of DuckDB that the browser loads. It has to describe all four datasets exactly as pandas did, bin by bin, and to arrive at the reference value of Cronbach's alpha after the cleaning steps.

## Author

Andi Bachdar DD: [portfolio](https://andi-bachdar-dd.vercel.app), [LinkedIn](https://www.linkedin.com/in/andi-bachdar-dd-62084a380)
