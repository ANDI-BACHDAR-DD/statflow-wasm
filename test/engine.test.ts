import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, test } from "vitest";
import { DATASETS } from "@/lib/datasets";
import reference from "@/lib/datasets/reference.json";
import { compile, type Column } from "@/lib/engine/compile";
import { decode, formatOf, toUtf8, type Format } from "@/lib/engine/decode";
import { guessVariables, readCsv, tidy, uniqueNames, type Loaded } from "@/lib/engine/load";
import { describeRaw, clean } from "@/lib/engine/run";
import { withoutRareCategories } from "@/lib/engine/profile";
import { describeStep, type RecipeStep, type StepDraft } from "@/lib/recipe";
import { openDuckDb, type TestDb } from "./support/duckdb";

let db: TestDb;
beforeAll(async () => { db = await openDuckDb(); });

const utf8 = (text: string) => new TextEncoder().encode(text);
async function load(bytes: Uint8Array, format: Format, sheet?: string): Promise<Loaded> {
  const decoded = await decode(bytes, format, sheet);
  if (decoded.kind === "sheets") throw new Error("choose a sheet");
  if (decoded.kind === "arrow") {
    await db.arrow(decoded.bytes);
    return tidy(db, { names: decoded.names });
  }
  db.file("file.csv", decoded.bytes);
  return tidy(db, await readCsv(db, "file.csv", decoded.delimiter));
}
const csv = (text: string) => load(utf8(text), "csv");
const raw = () => db.rows("select * exclude (_row) from raw order by _row");
const asset = (path: string) => new Uint8Array(readFileSync(join(import.meta.dirname, "../public", path)));
const step = (draft: StepDraft, id = "s"): RecipeStep => ({ ...draft, id, enabled: true }) as RecipeStep;
const columnsOf = (slug: string): Column[] => DATASETS.find((d) => d.slug === slug)!.variables.map(({ summary: _, ...v }) => v);

describe("opening a file", () => {
  test("keeps codes as text, and reads numbers around a “no answer”", async () => {
    const loaded = await csv("id,postcode,score,country,note\n1,00531,4.5,NA,\n2,55281,n/a,ID,\n3,01234,3,SG,\n");
    expect(loaded.columns.map((c) => c.type)).toEqual(["INTEGER", "VARCHAR", "DOUBLE", "VARCHAR", "DOUBLE"]);
    expect(await raw()).toEqual([
      { id: 1, postcode: "00531", score: 4.5, country: "NA", note: null }, { id: 2, postcode: "55281", score: null, country: "ID", note: null }, { id: 3, postcode: "01234", score: 3, country: "SG", note: null },
    ]);
    expect(loaded.notes).toEqual(["score: 1 cell says NA or similar and counts as missing."]);
  });

  test("understands semicolons with a decimal comma, and thousands separators", async () => {
    await csv("kota;pendapatan;n\nSleman;1.250,75;3\nBantul;980,5;4\n");
    expect(await raw()).toEqual([{ kota: "Sleman", pendapatan: 1250.75, n: 3 }, { kota: "Bantul", pendapatan: 980.5, n: 4 }]);
    await csv('city,revenue\nA,"1,250,000"\nB,"900"\n');
    expect(await raw()).toEqual([{ city: "A", revenue: 1250000 }, { city: "B", revenue: 900 }]);
    // Not a thousands separator, so it stays what it is.
    expect((await csv('city,pair\nA,"1,2"\nB,"3,4"\n')).columns[1]!.type).toBe("VARCHAR");
  });

  test("survives quotes, line breaks in a cell, short rows, one column and repeated names", async () => {
    await csv('name,quote,name\n"Bachdar, Andi","said ""yes""\nand left",x\nB\n');
    expect(await raw()).toEqual([{ name: "Bachdar, Andi", quote: 'said "yes"\nand left', name_1: "x" }, { name: "B", quote: null, name_1: null }]);
    await csv("age\n31\n44\n");
    expect(await raw()).toEqual([{ age: 31 }, { age: 44 }]);
    expect(uniqueNames(["Age", "age", "", " ", "_row"])).toEqual(["Age", "age_2", "column_3", "column_4", "_row_2"]);
  });

  test("a column name cannot break out of its quotes", async () => {
    const loaded = await csv('"a""; drop table raw; --",b\'c\n1,2\n3,4\n');
    const variables: Column[] = await guessVariables(db, loaded);
    const result = await clean(db, variables, [step({ type: "FILTER_ROWS", column: "b'c", operator: ">", value: 2 }), step({ type: "LOG1P", columns: ['a"; drop table raw; --'] }, "t")]);
    expect(result.rowCount).toBe(1);
    expect(await raw()).toHaveLength(2);
  });

  test("reads old Windows and UTF-16 text", async () => {
    expect(new TextDecoder().decode(toUtf8(new Uint8Array([0x63, 0x61, 0x66, 0xe9])))).toBe("café");
    expect(new TextDecoder().decode(toUtf8(new Uint8Array([0xff, 0xfe, 0x61, 0, 0xe9, 0])))).toBe("aé");
    expect(new TextDecoder().decode(toUtf8(new Uint8Array([0xef, 0xbb, 0xbf, 0x61])))).toBe("a");
  });

  test("reads JSON, as an array and by line", async () => {
    await load(utf8('[{"a":1,"b":"x","c":true},{"a":2.5,"d":[1]}]'), "json");
    expect(await raw()).toEqual([{ a: 1, b: "x", c: 1, d: null }, { a: 2.5, b: null, c: null, d: "[1]" }]);
    await load(utf8('{"a":1}\n{"a":2}\n'), "json");
    expect(await raw()).toEqual([{ a: 1 }, { a: 2 }]);
  });

  test("reads Excel: a title above the table, dates, and the sheet that was asked for", async () => {
    const book = asset("../test/fixtures/book.xlsx");
    expect(await decode(book, "xlsx")).toEqual({ kind: "sheets", sheets: ["Scores", "Second"] });
    const loaded = await load(book, "xlsx", "Scores");
    expect(loaded.columns).toEqual([{ name: "Name", type: "VARCHAR" }, { name: "Visit", type: "VARCHAR" }, { name: "Score", type: "DOUBLE" }, { name: "Passed", type: "INTEGER" }]);
    expect(await raw()).toEqual([{ Name: "Ayu", Visit: "2026-03-01", Score: 81.5, Passed: 1 }, { Name: "Budi", Visit: "2026-03-02", Score: null, Passed: 0 }]);
  });

  test("says what is wrong with a file it cannot open", async () => {
    await expect(csv("a,b\n")).rejects.toThrow("no rows");
    await expect(csv('a,b\n1,"x\n3,4\n')).rejects.toThrow("every quotation mark is closed");
    await expect(load(utf8("{oops"), "json")).rejects.toThrow("not valid JSON");
    await expect(load(utf8("PK nonsense"), "xlsx")).rejects.toThrow("could not be read");
    await expect(load(utf8("PAR1 nonsense"), "parquet")).rejects.toThrow("damaged");
    expect(() => formatOf("thesis.sav")).toThrow("Export the data as CSV");
  });
});

describe("the codebook", () => {
  test.each(DATASETS.map((d) => [d.slug, d] as const))("%s: DuckDB describes it exactly as pandas did", async (slug, dataset) => {
    const loaded = await load(asset(dataset.files[0]!.path), "csv");
    expect(loaded).toMatchObject({ rowCount: dataset.rowCount, notes: [] });
    const described = await describeRaw(db, columnsOf(slug));
    for (const [i, expected] of dataset.variables.entries()) {
      const { summary: s, ...variable } = described[i]!;
      expect({ ...variable, type: loaded.columns[i]!.type }).toEqual({ ...variable, name: expected.name, type: expected.type });
      if (expected.role === "ID") continue;
      const { counts, histogram, ...numbers } = expected.summary;
      expect(s.histogram?.counts, expected.name).toEqual(histogram?.counts);
      expect(new Map(s.counts), expected.name).toEqual(new Map(counts));
      for (const [key, value] of Object.entries(numbers)) expect(s[key as "mean"], `${expected.name} ${key}`).toBeCloseTo(value as number, Math.max(0, 4 - Math.floor(Math.log10(Math.abs(value as number) + 1))));
    }
  });

  test("Parquet and CSV hold the same data", async () => {
    const churn = DATASETS.find((d) => d.slug === "ecommerce-churn")!;
    await load(asset(churn.files[0]!.path), "csv");
    await db.run("create or replace table from_csv as select * from raw");
    const loaded = await load(asset(churn.files[1]!.path), "parquet");
    expect(loaded.columns.map((c) => c.type)).toEqual(churn.variables.map((v) => v.type));
    expect(await db.rows("select count(*) as n from (select * from raw except select * from from_csv)")).toEqual([{ n: 0 }]);
  });

  test("guesses what a column measures", async () => {
    const rows = Array.from({ length: 30 }, (_, i) => `P${i},${i + 100},${(i % 5) + 1},${i % 2},${i * 1.5},${i % 4},2026-01-${String(i + 1).padStart(2, "0")},${i + 1}`);
    const guessed = await guessVariables(db, await csv(`code,patient_id,trust,smoker,bmi,children,visit,rank\n${rows.join("\n")}\n`));
    expect(Object.fromEntries(guessed.map((v) => [v.name, v.role ?? v.scale]))).toEqual({ code: "ID", patient_id: "ID", trust: "ORDINAL", smoker: "NOMINAL", bmi: "CONTINUOUS", children: "CONTINUOUS", visit: "NOMINAL", rank: "CONTINUOUS" });
  });

  test("leaves the browser without names or rare categories", async () => {
    const names = Array.from({ length: 10 }, (_, i) => `Person ${i}`);
    const loaded = await csv(`name,city\n${names.map((n, i) => `${n},${i < 7 ? "Sleman" : i < 9 ? "Bantul" : "Klaten"}`).join("\n")}\n`);
    const saved = JSON.stringify(withoutRareCategories(await describeRaw(db, await guessVariables(db, loaded))));
    expect(saved).not.toMatch(/Person|Bantul|Klaten/);
    expect(saved).toContain('[["Sleman",7],["(rare)",3]]');
  });
});

describe("cleaning steps", () => {
  const small = "a,b,g\n1,10,x\n2,,y\n,30,x\n4,40,y\n100,50,\n";
  const run = async (text: string, ...steps: StepDraft[]) => clean(db, await guessVariables(db, await csv(text)), steps.map((s, i) => step(s, `s${i}`)));
  const cleaned = (columns = "* exclude (_row, _at)") => db.rows(`select ${columns} from cleaned order by _at`);

  test("each does what it says, and reports it", async () => {
    expect((await run(small, { type: "DROP_MISSING", columns: ["a", "b"] })).steps[0]!.effect).toBe("2 rows left out");
    expect(await cleaned("a")).toEqual([{ a: 1 }, { a: 4 }, { a: 100 }]);
    expect((await run(small, { type: "IMPUTE", columns: ["a", "b"], method: "MEDIAN" })).steps[0]!.effect).toBe("2 values filled in");
    expect(await cleaned("a, b")).toEqual([{ a: 1, b: 10 }, { a: 2, b: 35 }, { a: 3, b: 30 }, { a: 4, b: 40 }, { a: 100, b: 50 }]);
    await run(small, { type: "IMPUTE", columns: ["b"], method: "MEAN" });
    expect((await cleaned("b"))[1]).toEqual({ b: 32.5 });
    // numpy.quantile([1, 2, 4, 100], [0.1, 0.9]) = [1.3, 71.2]; the missing value stays missing.
    expect((await run(small, { type: "WINSORIZE", columns: ["a"], lower: 0.1, upper: 0.9 })).steps[0]!.effect).toBe("2 values moved to the limit");
    expect((await cleaned("a")).map((r) => r.a === null ? null : Number(Number(r.a).toFixed(6)))).toEqual([1.3, 2, null, 4, 71.2]);
    await run(small, { type: "FILTER_ROWS", column: "g", operator: "=", value: "x" });
    expect(await cleaned("a, g")).toEqual([{ a: 1, g: "x" }, { a: null, g: "x" }]);
  });

  test("the log goes into a new variable, and what has no log is missing", async () => {
    const result = await run("v\n0\n1.5\n-1\n-3\n", { type: "LOG1P", columns: ["v"] });
    expect(result.steps[0]!.effect).toBe("2 values of −1 or less have no log and are missing");
    expect(await cleaned("v, round(v_log, 6) as l")).toEqual([{ v: 0, l: 0 }, { v: 1.5, l: 0.916291 }, { v: -1, l: null }, { v: -3, l: null }]);
    expect(result.variables.map((v) => v.name)).toEqual(["v", "v_log"]);
  });

  test("a scale needs every item, or as many as asked", async () => {
    const items = "q1,q2,q3\n1,2,3\n4,,5\n,,2\n";
    await run(items, { type: "COMPUTE_SCALE", columns: ["q1", "q2", "q3"], method: "MEAN", into: "m" }, { type: "COMPUTE_SCALE", columns: ["q1", "q2", "q3"], method: "MEAN", into: "m2", atLeast: 2 }, { type: "COMPUTE_SCALE", columns: ["q1", "q2", "q3"], method: "SUM", into: "s" });
    expect(await cleaned("m, m2, s")).toEqual([{ m: 2, m2: 2, s: 6 }, { m: null, m2: 4.5, s: null }, { m: null, m2: null, s: null }]);
  });

  test("a step that comes before the one it needs is skipped with the reason, and the rest still runs", async () => {
    const variables = await guessVariables(db, await csv(small));
    const log = step({ type: "LOG1P", columns: ["a"] }, "log");
    const drop = step({ type: "DROP_MISSING", columns: ["a_log"] }, "drop");
    const right = await clean(db, variables, [log, drop]);
    expect(right).toMatchObject({ rowCount: 4, steps: [{ effect: "New variable added" }, { effect: "1 row left out" }] });
    const wrong = await clean(db, variables, [drop, log]);
    expect(wrong).toMatchObject({ rowCount: 5, steps: [{ problem: "a_log is made by a step further down. Move this step below it." }, { effect: "New variable added" }] });
    expect((await clean(db, variables, [{ ...log, enabled: false }, drop])).steps[1]!.problem).toBe("a_log is made by a step that is switched off.");
    expect(compile(variables, [step({ type: "IMPUTE", columns: ["g"], method: "MEAN" })]).steps[0]!.problem).toBe("g holds text, and this step needs numbers.");
    expect(compile(variables, [log, { ...log, id: "again" }]).steps[1]!.problem).toBe("There already is a column called a_log.");
  });

  test("the file itself never changes, and switching everything off brings it back", async () => {
    const variables = await guessVariables(db, await csv(small));
    const before = await raw();
    await clean(db, variables, [step({ type: "WINSORIZE", columns: ["a"], lower: 0.1, upper: 0.9 }), step({ type: "FILTER_ROWS", column: "a", operator: ">", value: 3 }, "f")]);
    expect(await raw()).toEqual(before);
    await clean(db, variables, []);
    expect(await cleaned()).toEqual(before);
  });

  test("a missing code counts as missing from the first step on", async () => {
    const variables = (await guessVariables(db, await csv("age,city\n30,A\n999,B\n40,?\n"))).map((v) => (v.name === "age" ? { ...v, missingCodes: [999] } : { ...v, missingCodes: ["?"] }));
    const result = await clean(db, variables, [step({ type: "IMPUTE", columns: ["age"], method: "MEAN" })]);
    expect(await cleaned("age, city")).toEqual([{ age: 30, city: "A" }, { age: 35, city: "B" }, { age: 40, city: null }]);
    expect(result.steps[0]!.effect).toBe("1 value filled in");
  });

  test("prepares the clinical trial and the survey as the reference analyses did", async () => {
    await load(asset("datasets/clinical-trial.csv"), "csv");
    expect((await clean(db, columnsOf("clinical-trial"), [step({ type: "DROP_MISSING", columns: ["crp_week12"] })])).rowCount).toBe(227);
    await load(asset("datasets/customer-survey.csv"), "csv");
    const trust = ["trust_1", "trust_2", "trust_3", "trust_4", "trust_5"];
    const result = await clean(db, columnsOf("customer-survey"), [step({ type: "REVERSE_SCORE", columns: ["trust_4", "loyalty_4"], min: 1, max: 5 }), step({ type: "DROP_MISSING", columns: trust }, "d")]);
    const items = trust.map((c) => `var_samp(${c})`).join(" + ");
    const [row] = await db.rows(`select 5 / 4.0::double * (1 - (${items}) / var_samp(${trust.join(" + ")})) as alpha from cleaned`);
    expect(Number(row!.alpha)).toBeCloseTo((reference as unknown as Record<string, { values: Record<string, number> }>)["scale-reliability"]!.values.trust_alpha!, 6);
    expect(result.variables.find((v) => v.name === "trust_4")!.valueLabels!["1"]).toBe("Strongly agree");
  });

  test("the SQL it shows runs in a plain DuckDB", async () => {
    const variables = await guessVariables(db, await csv(small));
    const { sql } = await clean(db, variables.map((v) => (v.name === "a" ? { ...v, missingCodes: [100] } : v)), [step({ type: "IMPUTE", columns: ["a"], method: "MEAN" }), step({ type: "LOG1P", columns: ["b"] }, "l")]);
    const other = await openDuckDb();
    await other.run("create table raw as select * from (values (0, 1, 10, 'x'), (1, null, null, 'y'), (2, 100, 50, null)) t(_row, a, b, g)");
    for (const statement of sql.split(";").filter((s) => s.replace(/--.*/g, "").trim())) await other.run(statement);
    expect(await other.rows("select a from step_2 order by _row")).toEqual([{ a: 1 }, { a: 1 }, { a: 1 }]);
  });

  test("reads well", () => {
    expect(describeStep({ type: "WINSORIZE", columns: ["x"], lower: 0.01, upper: 0.99 })).toBe("Limit x to the 1st to 99th percentile");
    expect(describeStep({ type: "FILTER_ROWS", column: "age", operator: ">=", value: 18 })).toBe("Keep rows where age is at least 18");
  });
});

describe("the health check", () => {
  test("finds what was built into the churn data, and nothing else", async () => {
    await load(asset("datasets/ecommerce-churn.csv"), "csv");
    const { findings } = await clean(db, columnsOf("ecommerce-churn"), []);
    expect(findings.map((f) => f.id)).toEqual(expect.arrayContaining(["LEAKAGE:winback_email_sent", "CONSTANT:currency", "MISSING:nps_score"]));
    expect(findings.filter((f) => f.kind !== "SKEW")).toHaveLength(3);
    expect(findings[0]!.detail).toContain("r = .993");
  }, 30_000);

  test("goes quiet once a problem is dealt with", async () => {
    await load(asset("datasets/clinical-trial.csv"), "csv");
    const columns = columnsOf("clinical-trial");
    const { findings } = await clean(db, columns, []);
    expect(findings.map((f) => f.id)).toEqual(["SKEW:crp_baseline", "SKEW:crp_week12"]);
    const fix = findings[1]!.fixes[0]!;
    const without = columns.map((c) => (c.name === "crp_baseline" ? { ...c, excluded: true } : c));
    expect("step" in fix && (await clean(db, without, [step(fix.step)])).findings).toEqual([]);
  });

  test("notices codes for “no answer”, a text outcome, and a repeated variable", async () => {
    const rows = Array.from({ length: 60 }, (_, i) => `${i % 20 === 0 ? 999 : 20 + (i % 40)},${i % 3 ? "No" : "Yes"},${i % 3 ? 0 : 1},${i * 7 % 13},${(i * 7 % 13) * 2 + 1}`);
    const variables = (await guessVariables(db, await csv(`age,left,exit_call,cm,inch\n${rows.join("\n")}\n`))).map((v) => (v.name === "left" ? { ...v, role: "OUTCOME" as const } : v));
    const { findings } = await clean(db, variables, []);
    expect(findings.map((f) => f.id)).toEqual(["LEAKAGE:exit_call", "CODE:age:999", "SKEW:age", "DUPLICATE:cm:inch"]);
    expect(findings[1]!.detail).toContain("3 times");
  });
});
