# StatFlow

Statistics software for the browser. It checks a test's assumptions before it shows a p-value, points to the test that fits, and opens your files without sending them anywhere.

**Live:** https://statflow-wasm.vercel.app

**Try this:**

1. Press "Open the demo lab", open "E-commerce churn and revenue" and go to "Data check". It has read 50,000 rows in your browser, and found the variable that leaks the outcome.
2. Press one of the suggested fixes, then look at "Data view": the step is listed with what it did, and can be switched off again. "Show the SQL behind these steps" prints the whole chain.
3. On the dashboard, open a file of your own with the browser's network tab open. The only thing that leaves is the codebook.
4. Open "Regional minimum wage policy" to see one policy judged by difference-in-differences and by matching, each with tables, an APA paragraph in English and Indonesian, LaTeX, Python and R.

**Status:** phase 2 of 4. Opening, describing, checking and cleaning data is live. Running tests in the browser comes in phase 3, publishing in phase 4.

## How it fits together

```mermaid
flowchart TB
  file["CSV, Excel, Parquet or JSON file"] -->|"stays on this computer"| reader
  subgraph browser["Browser, cross-origin isolated by COOP and COEP headers"]
    subgraph workers["Web Workers"]
      reader["File reader<br/>encoding, sheets, Parquet pages"] -->|"CSV bytes or Arrow"| duck["DuckDB-Wasm<br/>types, codebook, cleaning steps, data check"]
      duck --> py["Pyodide<br/>scipy, statsmodels, scikit-learn<br/><i>phase 3</i>"]
    end
    duck -->|"rows in view, sums and counts"| ui["Interface<br/>grid, codebook, steps, results"]
    duck <-->|"copy of the file"| idb[("IndexedDB")]
    py -->|"statistics only"| ui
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

**Your rows cannot leave, and that is checked in four places.** The page's content security policy lets it talk to StatFlow's own server only. DuckDB is served from the same address, with its extension downloads turned off. The server refuses any field it does not know, and the codebook it accepts is counts and sums. Before saving, categories with fewer than five cases are added up and identifiers are saved without values, because in a column of names every category is a person.

**A cleaning step is a view.** The file is loaded once into a table that nothing changes. Each step is a DuckDB view on the one before it, so switching a step off, moving it or editing it is only a matter of building the chain again. Percentiles and means use window functions, so each view reads the one before it once, however long the chain gets. A step that needs a column made further down is skipped and says which step to move.

**StatFlow reads every value before it picks a type.** DuckDB can guess types from a sample. That turns the postal code 00531 into 531 and Namibia's country code NA into a missing value. Here every column arrives as text and becomes a number only if every filled cell is one. Files separated by semicolons are read with a decimal comma, as in Indonesia and most of Europe.

**A million rows, about thirty in the page.** The grid keeps only the visible cells and reads their rows from DuckDB in pages of 100. Firefox does not draw an element taller than about 17 million pixels, and a million rows need 32 million, so above 12 million one pixel of the scroll bar stands for more than one row.

**One thread, on purpose.** DuckDB has a build with several threads, which its authors call experimental. With a million rows on two cores it was about 15% faster, and in one of three runs it broke down while reading. The stable build opens the same file in about 12 seconds.

**The database decides who sees what.** The app connects as a role that owns nothing and switches to `statflow_member` for every query made for a person. Row-level security then limits that query to their rows. A test runs queries that "forget" the owner filter and checks that they return nothing.

**One demo account, but not one demo.** Everyone who presses the demo button signs in to the same account. The four prepared workspaces are read-only. Whatever a visitor adds carries the id of their login session, and only that session can see it.

**A result is a record.** It can be deleted, but the database gives nobody the right to change one after it was saved.

**Isolation without breaking other sites.** `Cross-Origin-Embedder-Policy: credentialless` turns on `SharedArrayBuffer` and still allows files from a CDN. Safari does not know the value and works without it, because nothing depends on threads. The dashboard shows what the current browser offers.

**Numbers are formatted in one place.** APA 7 has rules for zeros, minus signs and small p-values, and Indonesian uses a decimal comma. One module does it for the page, the LaTeX tables and the narratives, so they cannot disagree.

## Different from the spec

- **Next.js 16** instead of 15.
- **No service role key.** The spec lists `SUPABASE_SERVICE_ROLE_KEY`, which ignores row-level security. The server uses two limited database roles instead.
- **`read-excel-file` instead of `xlsx`.** The version of SheetJS on npm is no longer updated and has two known security holes. The fixed one is only on its own website.
- **`hyparquet` for Parquet.** In the browser, DuckDB downloads its Parquet and JSON readers from another server when it needs them. StatFlow unpacks these files itself and hands DuckDB an Arrow table.
- **No `@tanstack/react-table`.** The grid shows rows as the database returns them, and sorting or grouping happens in SQL, so TanStack Virtual is enough.
- **DuckDB comes from StatFlow's own address** and not from a CDN. `npm run assets` copies it from `node_modules` before every build.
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

They rebuild a throwaway database from the real migrations and check row-level security, the demo, shared links, the datasets against their codebook and checksums, what each dataset is meant to show, APA and LaTeX output, and the headers.

The engine is tested in Node with the same WebAssembly build of DuckDB that the browser loads. It has to describe all four datasets exactly as pandas did, bin by bin, and to arrive at the reference value of Cronbach's alpha after the cleaning steps.

## Author

Andi Bachdar DD: [portfolio](https://andi-bachdar-dd.vercel.app), [LinkedIn](https://www.linkedin.com/in/andi-bachdar-dd-62084a380)
