# StatFlow

Statistics software for the browser. It checks a test's assumptions before it shows a p-value, points to the test that fits, and is built so that your data never leaves your computer.

**Live:** https://statflow-wasm.vercel.app

**Try this:** on the landing page, switch the scale of the figure from mg/L to log(mg/L) and watch the assumptions and the t-test change while Mann–Whitney stays the same. Then press "Open the demo lab" and open "Regional minimum wage policy" to see the same policy judged by difference-in-differences and by matching, each with its tables, an APA paragraph in English and Indonesian, LaTeX, Python and R.

**Status:** phase 1 of 4. The datasets, the saved analyses, accounts and workspaces are live. The engine that runs analyses in the browser comes in phases 2 and 3.

## How it will fit together

```mermaid
flowchart TB
  file["CSV, Excel or Parquet file"] -->|"stays on this computer"| duck
  subgraph browser["Browser, cross-origin isolated by COOP and COEP headers"]
    subgraph workers["Web Workers"]
      duck["DuckDB-Wasm<br/>loading, cleaning steps, data grid<br/><i>phase 2</i>"] --> py["Pyodide<br/>scipy, statsmodels, scikit-learn<br/><i>phase 3</i>"]
    end
    py -->|"statistics only"| ui["Interface<br/>assumptions, tables, figures"]
  end
  ui -->|"codebook, cleaning steps, results"| server["Next.js on Vercel"]
  server -->|"as statflow_member, row-level security"| pg[("Supabase PostgreSQL<br/>schema statflow")]
  ui -.->|"summary statistics only, phase 4"| ai["Gemini"]
```

The line that matters is the one that is not there: from the file, or from a worker, to the server.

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

**Every number is computed twice.** Each saved analysis has a Python script (scipy, statsmodels) and an R script in `scripts/repro`. `reference.py` runs both and stops when any of the 178 values differ in the first four digits. The engine that will run in the browser is going to be tested against the same file.

**The database cannot hold your data.** A workspace stores the codebook, the cleaning steps and finished results. Every one of these columns has a size limit that a table of raw rows would exceed, and the interface says what is saved.

**The database decides who sees what.** The app connects as a role that owns nothing and switches to `statflow_member` for every query made for a person. Row-level security then limits that query to their rows. A test runs queries that "forget" the owner filter and checks that they return nothing.

**One demo account, but not one demo.** Everyone who presses the demo button signs in to the same account. The four prepared workspaces are read-only. Whatever a visitor adds carries the id of their login session, and only that session can see it.

**A result is a record.** It can be deleted, but the database gives nobody the right to change one after it was saved.

**Isolation without breaking other sites.** `Cross-Origin-Embedder-Policy: credentialless` turns on `SharedArrayBuffer` and still allows files from a CDN. Browsers that do not know the value fall back to one thread. The dashboard shows what the current browser offers.

**Numbers are formatted in one place.** APA 7 has rules for zeros, minus signs and small p-values, and Indonesian uses a decimal comma. One module does it for the page, the LaTeX tables and the narratives, so they cannot disagree.

## Different from the spec

- **Next.js 16** instead of 15.
- **No service role key.** The spec lists `SUPABASE_SERVICE_ROLE_KEY`, which ignores row-level security. The server uses two limited database roles instead.
- **One workspace for each dataset.** The spec describes one workspace with four datasets, and a table where a workspace has one `dataset_name`. The lab is therefore the demo account, with four workspaces.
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

To rebuild the datasets: `pip install -r scripts/datasets/requirements.txt`, then `npm run datasets`. With R and its `sandwich` package installed, the R scripts are checked too.

## Tests

```bash
npm test
```

They rebuild a throwaway database from the real migrations and check row-level security, the demo, shared links, the datasets against their codebook and checksums, what each dataset is meant to show, APA and LaTeX output, and the isolation headers.

## Author

Andi Bachdar DD: [portfolio](https://andi-bachdar-dd.vercel.app), [LinkedIn](https://www.linkedin.com/in/andi-bachdar-dd-62084a380)
