import type { Term } from "@/lib/analysis/prepare";
import type { Column } from "@/lib/engine/compile";
import type { Source } from "@/lib/engine/load";
import { describeStep, type RecipeStep } from "@/lib/recipe";

/** The file, its codebook, and the cleaning steps that ran: everything a script needs before the test itself. */
export type Origin = { source: Source; variables: Column[]; recipe: RecipeStep[] };
export type Script = { needs: string[]; body: string };

type Value = string | number;
/** A string in quotation marks. JSON's escapes mean the same in Python and in R. */
export const quote = (text: string) => JSON.stringify(text);
export const value = (v: Value) => (typeof v === "number" ? String(v) : quote(v));
/** A title or a label comes from a file and may hold anything. In a comment it must not start a new line. */
const comment = (text: string) => text.replace(/\*/g, "").replace(/\s+/g, " ").trim();

/** The columns of the file that a script reads: those of the test and those the cleaning steps look at. */
function needed({ variables, recipe }: Origin, names: string[]) {
  const wanted = new Set([...names, ...recipe.flatMap((s) => ("columns" in s ? s.columns : [s.column]))]);
  const used = variables.filter((v) => wanted.has(v.name) && !v.madeBy);
  return { numbers: used.filter((v) => v.type !== "VARCHAR"), texts: used.filter((v) => v.type === "VARCHAR"), used };
}

// Python ---------------------------------------------------------------------------------------------------------------

export const py = {
  list: (items: Value[]) => `[${items.map(value).join(", ")}]`,
  column: (name: string, frame = "used") => `${frame}[${quote(name)}]`,
  term: (t: Term, frame = "used") => (t.value === undefined ? `${frame}[${quote(t.name)}]` : `(${frame}[${quote(t.name)}] == ${value(t.value)}).astype(float)`),
};
/** A name of its own for every term: the variable, and for a category its value too. */
export const termName = (t: Term) => (t.value === undefined ? t.name : `${t.name}: ${t.value}`);

function pythonStep(s: RecipeStep, text: (name: string) => boolean): string {
  const each = (body: string) => `for name in ${py.list("columns" in s ? s.columns : [])}:\n    data[name] = ${body}`;
  switch (s.type) {
    case "DROP_MISSING": return `data = data.dropna(subset=${py.list(s.columns)}).copy()`;
    case "IMPUTE": return each(`data[name].fillna(data[name].${s.method === "MEAN" ? "mean" : "median"}())`);
    case "WINSORIZE": return each(`data[name].clip(data[name].quantile(${s.lower}), data[name].quantile(${s.upper}))`);
    case "LOG1P": return `for name in ${py.list(s.columns)}:\n    data[name + "_log"] = np.log1p(data[name].where(data[name] > -1))`;
    case "REVERSE_SCORE": return each(`${s.min + s.max} - data[name]`);
    case "COMPUTE_SCALE": {
      const least = s.method === "SUM" ? s.columns.length : Math.min(s.atLeast ?? s.columns.length, s.columns.length);
      return `items = data[${py.list(s.columns)}]\ndata[${quote(s.into)}] = items.${s.method === "SUM" ? "sum" : "mean"}(axis=1).where(items.notna().sum(axis=1) >= ${least})`;
    }
    case "FILTER_ROWS": {
      const compared = text(s.column) ? quote(String(s.value)) : String(Number(s.value));
      const operator = { "=": "==", "<>": "!=" }[s.operator as "="] ?? s.operator;
      return `data = data[data[${quote(s.column)}].notna()]\ndata = data[data[${quote(s.column)}] ${operator} ${compared}].copy()`;
    }
  }
}

export function python(title: string, origin: Origin | undefined, names: string[], { needs, body }: Script): string {
  const lines = [`# ${comment(title)}. Made with StatFlow.`, `# Needs: ${(origin ? ["pandas", ...needs] : needs).join(", ")}`];
  if (!origin) return [...lines, body].join("\n") + "\n";
  const { source: f } = origin;
  const { numbers, texts, used } = needed(origin, names);
  const file = quote(f.name);
  const read = f.format === "csv" ? `pd.read_csv(${file}, ${f.delimiter === "," || !f.delimiter ? "" : `sep=${quote(f.delimiter)}, `}dtype=str, keep_default_na=False, na_values=[""])`
    : f.format === "xlsx" ? `pd.read_excel(${file}${f.sheet ? `, sheet_name=${quote(f.sheet)}` : ""}${f.skip ? `, skiprows=${f.skip}` : ""}, dtype=str, keep_default_na=False, na_values=[""])`
    : f.format === "parquet" ? `pd.read_parquet(${file})` : `pd.read_json(${file}, dtype=False, lines=not open(${file}, encoding="utf-8").read(1).startswith("["))`;
  if (f.format === "xlsx") lines[1] += ", openpyxl";
  if (f.format === "parquet") lines[1] += ", pyarrow";
  const out = [
    ...lines, "import numpy as np", "import pandas as pd", ...body.split("\n").filter((l) => /^(import|from) /.test(l)), "",
    "", 'def show(name, value):\n    print(name, "=", float(value))', "", "",
    "# The file, read as text first. A cell that is no number, such as NA, counts as missing.", `data = ${read}`,
    ...(f.renamed ? ['data.columns = data.columns.astype(str).str.replace(r"\\s+", " ", regex=True).str.strip()'] : []),
  ];
  if (numbers.length) {
    out.push(`numbers = ${py.list(numbers.map((v) => v.name))}`);
    if (f.separators) out.push(f.delimiter === ";" ? 'data[numbers] = data[numbers].apply(lambda c: c.str.replace(".", "").str.replace(",", "."))' : 'data[numbers] = data[numbers].apply(lambda c: c.str.replace(",", ""))');
    out.push('data[numbers] = data[numbers].apply(pd.to_numeric, errors="coerce").astype(float)');
  }
  const codes = used.filter((v) => v.missingCodes?.length);
  if (codes.length) out.push("", "# Codes that stand for “no answer”", ...codes.map((v) => `data[${quote(v.name)}] = data[${quote(v.name)}].where(~data[${quote(v.name)}].isin(${py.list(v.missingCodes!.map((c) => (v.type === "VARCHAR" ? String(c) : Number(c))))}))`));
  if (origin.recipe.length) out.push("", "# Cleaning steps", ...origin.recipe.flatMap((s) => [`# ${comment(describeStep(s))}`, pythonStep(s, (n) => texts.some((v) => v.name === n))]));
  return `${[...out, "", body.split("\n").filter((l) => !/^(import|from) /.test(l)).join("\n").trim()].join("\n")}\n`;
}

// R --------------------------------------------------------------------------------------------------------------------

export const r = {
  list: (items: Value[]) => `c(${items.map(value).join(", ")})`,
  column: (name: string, frame = "used") => `${frame}[[${quote(name)}]]`,
  term: (t: Term, frame = "used") => (t.value === undefined ? `${frame}[[${quote(t.name)}]]` : `as.numeric(${frame}[[${quote(t.name)}]] == ${value(t.value)})`),
};

function rStep(s: RecipeStep, text: (name: string) => boolean): string {
  const each = (body: string) => `for (name in ${r.list("columns" in s ? s.columns : [])}) {\n  x <- data[[name]]\n  ${body}\n}`;
  switch (s.type) {
    case "DROP_MISSING": return `data <- data[complete.cases(data[${r.list(s.columns)}]), , drop = FALSE]`;
    case "IMPUTE": return each(`data[[name]] <- ifelse(is.na(x), ${s.method === "MEAN" ? "mean" : "median"}(x, na.rm = TRUE), x)`);
    case "WINSORIZE": return each(`data[[name]] <- pmin(pmax(x, quantile(x, ${s.lower}, na.rm = TRUE)), quantile(x, ${s.upper}, na.rm = TRUE))`);
    case "LOG1P": return each(`data[[paste0(name, "_log")]] <- log1p(ifelse(x > -1, x, NA))`);
    case "REVERSE_SCORE": return each(`data[[name]] <- ${s.min + s.max} - x`);
    case "COMPUTE_SCALE": {
      const least = s.method === "SUM" ? s.columns.length : Math.min(s.atLeast ?? s.columns.length, s.columns.length);
      return `items <- data[${r.list(s.columns)}]\ndata[[${quote(s.into)}]] <- ifelse(rowSums(!is.na(items)) >= ${least}, ${s.method === "SUM" ? "rowSums" : "rowMeans"}(items, na.rm = TRUE), NA)`;
    }
    case "FILTER_ROWS": {
      const operator = { "=": "==", "<>": "!=" }[s.operator as "="] ?? s.operator;
      return `data <- data[which(data[[${quote(s.column)}]] ${operator} ${text(s.column) ? quote(String(s.value)) : Number(s.value)}), , drop = FALSE]`;
    }
  }
}

export function rScript(title: string, origin: Origin | undefined, names: string[], { needs, body }: Script): string {
  if (!origin) return `# ${comment(title)}. Made with StatFlow.\n# Base R only.\n${body}\n`;
  const { source: f } = origin;
  const { numbers, texts, used } = needed(origin, names);
  const packages = [...(f.format === "xlsx" ? ["readxl"] : f.format === "parquet" ? ["arrow"] : f.format === "json" ? ["jsonlite"] : []), ...needs];
  const file = quote(f.name);
  const read = f.format === "csv" ? `read.csv(${file}${f.delimiter === "," || !f.delimiter ? "" : `, sep = ${quote(f.delimiter)}`}, colClasses = "character", na.strings = "", check.names = FALSE, fileEncoding = "UTF-8-BOM")`
    : f.format === "xlsx" ? `as.data.frame(readxl::read_excel(${file}${f.sheet ? `, sheet = ${quote(f.sheet)}` : ""}${f.skip ? `, skip = ${f.skip}` : ""}, col_types = "text"))`
    : f.format === "parquet" ? `as.data.frame(arrow::read_parquet(${file}))` : `if (readChar(${file}, 1) == "[") jsonlite::fromJSON(${file}) else jsonlite::stream_in(file(${file}), verbose = FALSE)`;
  const libraries = body.split("\n").filter((l) => l.startsWith("library("));
  const out = [
    `# ${comment(title)}. Made with StatFlow.`, packages.length ? `# Needs: ${packages.join(", ")}` : "# Base R only.", ...libraries,
    'show <- function(name, value) cat(name, "=", format(as.numeric(value), digits = 12), "\\n")', "",
    "# The file, read as text first. A cell that is no number, such as NA, counts as missing.", `data <- ${read}`,
    ...(f.renamed ? ['names(data) <- trimws(gsub("\\\\s+", " ", names(data)))'] : []),
  ];
  if (numbers.length) {
    const clean = !f.separators ? "x" : f.delimiter === ";" ? 'sub(",", ".", gsub(".", "", x, fixed = TRUE), fixed = TRUE)' : 'gsub(",", "", x, fixed = TRUE)';
    out.push(`numbers <- ${r.list(numbers.map((v) => v.name))}`, `data[numbers] <- lapply(data[numbers], function(x) suppressWarnings(as.numeric(${clean})))`);
  }
  const codes = used.filter((v) => v.missingCodes?.length);
  if (codes.length) out.push("", "# Codes that stand for \"no answer\"", ...codes.map((v) => `data[[${quote(v.name)}]][data[[${quote(v.name)}]] %in% ${r.list(v.missingCodes!.map((c) => (v.type === "VARCHAR" ? String(c) : Number(c))))}] <- NA`));
  const compares = origin.recipe.some((s) => s.type === "FILTER_ROWS" && texts.some((v) => v.name === s.column) && !["=", "<>"].includes(s.operator));
  if (origin.recipe.length) out.push("", "# Cleaning steps", ...(compares ? ['invisible(Sys.setlocale("LC_COLLATE", "C"))'] : []), ...origin.recipe.flatMap((s) => [`# ${comment(describeStep(s))}`, rStep(s, (n) => texts.some((v) => v.name === n))]));
  return `${[...out, "", body.split("\n").filter((l) => !l.startsWith("library(")).join("\n").trim()].join("\n")}\n`;
}
