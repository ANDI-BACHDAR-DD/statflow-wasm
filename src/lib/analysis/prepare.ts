import { AppError } from "@/lib/errors";
import { ident, literal, type Cell, type Sql } from "@/lib/engine/sql";
import type { Input } from "@/lib/stats/tests/types";
import type { Active, Answers } from "./define";

/** The variables by the part they play, the value that counts as 1 in a yes-or-no variable, and the groups in order. */
export type Code = { names: Record<string, string>; ones: Record<string, string | number>; levels: (string | number)[] };
/** What a variable is called in a result. */
export type Named = { name: string; label: string; ordinal: boolean; skew?: number; group?: string };
export type Term = { label: string; name: string; /** For a category: the value that this term stands for. */ value?: string | number };
export type Prepared = { input: Input; /** Rows of the cleaned data, and those that entered the test. */ rows: number; used: number; notes: string[]; /** What a script needs to do the same to the file. */ code: Code } & (
  | { kind: "compare"; outcome: Named; by: Named; levels: string[] }
  | { kind: "paired"; a: Named; b: Named }
  | { kind: "correlation"; variables: Named[] } | { kind: "reliability"; variables: Named[] } | { kind: "pca"; variables: Named[] } | { kind: "kmeans"; variables: Named[] }
  | { kind: "linear"; outcome: Named; terms: Term[]; references: string[] }
  | { kind: "logistic"; outcome: Named; event: string; other: string; terms: Term[]; references: string[] }
  | { kind: "did"; outcome: Named; unit?: Named; treated: [string, string]; periods: string[]; change: number; means: { treated: number[]; others: number[] }; oneDate: boolean }
  | { kind: "psm"; outcome: Named; treated: string; terms: Term[]; references: string[]; panel: boolean; change: boolean; unit?: string }
  | { kind: "power" }
);

const FROM = "from cleaned";
const number = (name: string) => `cast(${ident(name)} as double)`;
const known = (names: string[]) => names.map((n) => `${ident(n)} is not null`).join(" and ") || "true";
/** The label, unless it is too long for a sentence or is one itself, as the items of a questionnaire are. */
const called = (v: Active, most: number) => (v.label && v.label.length <= most && !/[.?!]$/.test(v.label) ? v.label : v.name);
const named = (v: Active): Named => ({ name: v.name, label: called(v, 70), ordinal: v.scale === "ORDINAL", ...(v.summary.skew !== undefined && { skew: v.summary.skew }), ...(v.construct && { group: v.construct }) });
const show = (v: Active, value: Cell) => v.valueLabels?.[String(value)] ?? String(value);
/** For a 0/1 variable, "raised_minimum" says more than "Yes". */
const YES = /^(1|1\.0|yes|y|true|treated|treatment|after|post|case|event|ya|sesudah|setelah)$/i;

const count = async (db: Sql, where = "true") => Number((await db.rows(`select count(*) as n ${FROM} where ${where}`))[0]?.n ?? 0);
const levelsOf = async (db: Sql, v: Active, where: string) => (await db.rows(`select ${ident(v.name)} as value, count(*) as n ${FROM} where ${where} group by 1 order by 1`)).map((r) => ({ value: r.value!, n: Number(r.n) }));

/** The value that counts as 1, and the other one. */
async function twoValues(db: Sql, v: Active, where: string) {
  const levels = await levelsOf(db, v, where);
  if (levels.length !== 2) throw new AppError(422, "NOT_BINARY", `In the rows that can be used, ${v.name} has ${levels.length === 1 ? "only one value" : `${levels.length} values`}, and it needs two.`);
  const [a, b] = levels as [typeof levels[0], typeof levels[0]];
  return YES.test(String(a.value)) && !YES.test(String(b.value)) ? { one: a.value, zero: b.value } : { one: b.value, zero: a.value };
}
const flag = (name: string, one: Cell) => `cast(${ident(name)} = ${literal(one!)} as double)`;

/** Predictors as numbers. A category becomes a 0/1 column for each level but the most common one. */
async function expand(db: Sql, predictors: Active[], where: string) {
  const [terms, sql, references]: [Term[], string[], string[]] = [[], [], []];
  for (const v of predictors) {
    if (v.type !== "VARCHAR" && v.scale !== "NOMINAL") {
      terms.push({ label: called(v, 45), name: v.name });
      sql.push(number(v.name));
      continue;
    }
    const levels = await levelsOf(db, v, where);
    if (levels.length < 2) throw constant(v.name);
    if (levels.length > 12) throw new AppError(422, "TOO_MANY_LEVELS", `${v.name} has ${levels.length} categories. Use at most 12.`);
    const isFlag = levels.length === 2 && levels.some((l) => YES.test(String(l.value)));
    const reference = isFlag ? levels.find((l) => !YES.test(String(l.value)))! : levels.reduce((a, b) => (b.n > a.n ? b : a));
    for (const level of levels) {
      if (level === reference) continue;
      terms.push({ label: `${v.name}: ${show(v, level.value)}`, name: v.name, value: level.value });
      sql.push(flag(v.name, level.value));
    }
    references.push(`${v.name} is compared with ${show(v, reference.value)}`);
  }
  return { terms, sql, references };
}
const constant = (name: string) => new AppError(422, "CONSTANT", `${name} has the same value in every row that can be used. Leave it out.`);

function checkVaries(columns: Input["columns"], names: Record<string, string>) {
  for (const [key, name] of Object.entries(names)) {
    const c = columns[key]!;
    if (c.every((v) => v === c[0])) throw constant(name);
  }
}
function enough(used: number, least: number) {
  if (used < least) throw new AppError(422, "TOO_FEW", used ? `Only ${used} rows have a value in every variable you chose. This analysis needs at least ${least}.` : "No row has a value in every variable you chose.");
}

/** Reads what a test needs from the cleaned data. Rows with a missing value in one of the variables are left out. */
export async function prepare(db: Sql, variables: Active[], kind: Input["kind"], answers: Answers): Promise<Prepared> {
  const find = (key: string) => {
    const v = variables.find((x) => x.name === answers[key]);
    if (!v) throw new AppError(422, "GONE", "A variable of this analysis no longer exists.");
    return v;
  };
  const optional = (key: string) => (answers[key] ? find(key) : undefined);
  const chosen = (): Active[] => ((answers.x as string[] | undefined) ?? []).map((n) => variables.find((v) => v.name === n)!);
  const x = (list: string[]) => list.map((sql, i) => `${sql} as x${i}`);
  const read = (columns: string[], where: string) => db.numbers(`select ${columns.join(", ")} ${FROM} where ${where} order by _at`);
  const option = (key: string) => answers[key] as number;
  const code = (ones: Code["ones"] = {}, levels: Code["levels"] = []): { code: Code } => ({ code: { names: Object.fromEntries(Object.entries(answers).filter((e): e is [string, string] => typeof e[1] === "string")), ones, levels } });

  if (kind === "power") return { kind, rows: 0, used: 0, notes: [], ...code(), input: { kind, columns: {}, options: { design: Number(answers.design), effect: option("effect"), alpha: option("alpha"), n: option("n"), k: answers.design === "2" ? option("k") : 2 } } };
  const rows = await count(db);
  switch (kind) {
    case "compare": {
      const [y, g] = [find("y"), find("g")];
      const all = await levelsOf(db, g, known([y.name, g.name]));
      const levels = all.filter((l) => l.n >= 3);
      if (levels.length < 2) throw new AppError(422, "TOO_FEW", `At least two groups of ${g.name} need three cases with a value of ${y.name}.`);
      if (levels.length > 12) throw new AppError(422, "TOO_MANY_LEVELS", `${g.name} has ${levels.length} groups. Compare at most 12.`);
      const columns = await read([`${number(y.name)} as y`, `cast(case ${ident(g.name)} ${levels.map((l, i) => `when ${literal(l.value)} then ${i}`).join(" ")} end as double) as g`], `${known([y.name])} and ${ident(g.name)} in (${levels.map((l) => literal(l.value)).join(", ")})`);
      levels.forEach((l, i) => { const own = columns.y!.filter((_, k) => columns.g![k] === i); if (own.every((v) => v === own[0])) throw new AppError(422, "CONSTANT", `${y.name} has the same value for every case in the group ${show(g, l.value)}, so its spread cannot be judged.`); });
      // "Yes" and "No" say nothing without the name of the variable.
      const plain = levels.every((l) => /^(\d+|yes|no|y|n|true|false|ya|tidak)$/i.test(show(g, l.value)));
      const call = (value: Cell) => (plain ? `${g.name}: ${show(g, value)}` : show(g, value));
      const small = all.filter((l) => l.n < 3);
      return { kind, ...code({}, levels.map((l) => l.value)), input: { kind, columns, options: { k: levels.length } }, rows, used: columns.y!.length, outcome: named(y), by: named(g), levels: levels.map((l) => call(l.value)), notes: small.length ? [`${small.map((l) => show(g, l.value)).join(", ")} ${small.length === 1 ? "has" : "have"} fewer than three cases and ${small.length === 1 ? "was" : "were"} left out.`] : [] };
    }
    case "paired": {
      const [a, b] = [find("a"), find("b")];
      const columns = await read([`${number(a.name)} as a`, `${number(b.name)} as b`], known([a.name, b.name]));
      enough(columns.a!.length, 4);
      const first = columns.a![0]! - columns.b![0]!;
      if (columns.a!.every((v, i) => Math.abs(v - columns.b![i]! - first) < 1e-12 * Math.max(1, Math.abs(first)))) throw new AppError(422, "CONSTANT", "The difference is the same in every row, so there is nothing to test.");
      return { kind, ...code(), input: { kind, columns, options: {} }, rows, used: columns.a!.length, notes: [], a: named(a), b: named(b) };
    }
    case "correlation": {
      const list = chosen();
      const columns = await read(x(list.map((v) => `coalesce(${number(v.name)}, 'nan'::double)`)), "true");
      for (const [i, v] of list.entries()) { const c = columns[`x${i}`]!.filter((n) => !Number.isNaN(n)); enough(c.length, 4); if (c.every((n) => n === c[0])) throw constant(v.name); }
      return { kind, ...code(), input: { kind, columns, options: {} }, rows, used: rows, notes: [], variables: list.map(named) };
    }
    case "linear": {
      const [y, list] = [find("y"), chosen()];
      const where = known([y.name, ...list.map((v) => v.name)]);
      const { terms, sql, references } = await expand(db, list, where);
      const columns = await read([`${number(y.name)} as y`, ...x(sql)], where);
      enough(columns.y!.length, terms.length + 3);
      checkVaries(columns, { y: y.name, ...Object.fromEntries(terms.map((t, i) => [`x${i}`, t.label])) });
      return { kind, ...code(), input: { kind, columns, options: {} }, rows, used: columns.y!.length, notes: [], outcome: named(y), terms, references };
    }
    case "logistic": {
      const [y, list] = [find("y"), chosen()];
      const where = known([y.name, ...list.map((v) => v.name)]);
      const { one, zero } = await twoValues(db, y, where);
      const { terms, sql, references } = await expand(db, list, where);
      const columns = await read([`${flag(y.name, one)} as y`, ...x(sql)], where);
      enough(columns.y!.length, terms.length + 3);
      checkVaries(columns, Object.fromEntries(terms.map((t, i) => [`x${i}`, t.label])));
      return { kind, ...code({ y: one }), input: { kind, columns, options: { cut: option("cut") } }, rows, used: columns.y!.length, notes: [], outcome: named(y), event: show(y, one), other: show(y, zero), terms, references };
    }
    case "did": {
      const [y, treated, post, unit, time] = [find("y"), find("treated"), find("post"), optional("unit"), optional("time")];
      const where = known([y, treated, post, ...(unit ? [unit] : []), ...(time ? [time] : [])].map((v) => v.name));
      const [t, p] = [await twoValues(db, treated, where), await twoValues(db, post, where)];
      const rank = (v: Active) => `cast(dense_rank() over (order by ${ident(v.name)}) - 1 as double)`;
      const columns = await read([`${number(y.name)} as y`, `${flag(treated.name, t.one)} as treated`, `${flag(post.name, p.one)} as post`, ...(unit && time ? [`${rank(unit)} as unit`, `${rank(time)} as time`] : [])], where);
      enough(columns.y!.length, 8);
      if (unit) {
        const [mixed] = await db.rows(`select ${ident(unit.name)} as value ${FROM} where ${where} group by 1 having count(distinct ${ident(treated.name)}) > 1 limit 1`);
        if (mixed) throw new AppError(422, "NOT_FIXED", `${treated.name} changes within ${unit.name} ${mixed.value}. It has to say which group a case belongs to, before the change as well as after it.`);
      }
      const at = time ?? post;
      const averages = await db.rows(`select ${ident(at.name)} as at, max(${flag(post.name, p.one)}) as post, count(distinct ${ident(post.name)}) as kinds, avg(${number(y.name)}) filter (where ${flag(treated.name, t.one)} = 1) as treated, avg(${number(y.name)}) filter (where ${flag(treated.name, t.one)} = 0) as others ${FROM} where ${where} group by 1 order by ${time ? "1" : "2"}`);
      if (averages.length > 400) throw new AppError(422, "TOO_MANY_PERIODS", `${at.name} has ${averages.length} different values. Use a coarser period, such as months.`);
      const whole = averages.filter((r) => r.treated !== null && r.others !== null);
      return {
        kind, ...code({ treated: t.one, post: p.one }), input: { kind, columns, options: {} }, rows, used: columns.y!.length, notes: [], outcome: named(y), ...(unit && { unit: named(unit) }), treated: [show(treated, t.one), show(treated, t.zero)],
        periods: whole.map((r) => (time ? show(time, r.at!) : r.post ? "After" : "Before")), change: whole.findIndex((r) => r.post === 1), means: { treated: whole.map((r) => Number(r.treated)), others: whole.map((r) => Number(r.others)) },
        oneDate: averages.every((r) => Number(r.kinds) === 1),
      };
    }
    case "psm": {
      const [y, t, unit, post, list] = [find("y"), find("t"), optional("unit"), optional("post"), chosen()];
      const where = known([y, t, ...list, ...(unit ? [unit] : []), ...(post ? [post] : [])].map((v) => v.name));
      const { one } = await twoValues(db, t, where);
      const { terms, sql, references } = await expand(db, list, where);
      const after = post && (await twoValues(db, post, where)).one;
      let columns: Input["columns"];
      if (!unit) columns = await read([`${number(y.name)} as y`, `${flag(t.name, one)} as t`, ...x(sql)], where);
      else {
        // One row for each case: matching rows of the same case with each other would count it many times over.
        const [mixed] = await db.rows(`select ${ident(unit.name)} as value ${FROM} where ${where} group by 1 having count(distinct ${ident(t.name)}) > 1 limit 1`);
        if (mixed) throw new AppError(422, "NOT_FIXED", `${t.name} changes within ${unit.name} ${mixed.value}. It has to say whether a case was ever treated.`);
        const [then, before] = post ? [`filter (where ${flag(post.name, after!)} = 1)`, `filter (where ${flag(post.name, after!)} = 0)`] : ["", ""];
        const outcome = post ? `avg(${number(y.name)}) ${then} - avg(${number(y.name)}) ${before}` : `avg(${number(y.name)})`;
        columns = await db.numbers(`select * from (select ${outcome} as y, max(${flag(t.name, one)}) as t, ${x(sql.map((s) => `avg(${s}) ${before}`)).join(", ")} ${FROM} where ${where} group by ${ident(unit.name)} order by min(_at)) where y is not null and x0 is not null`);
      }
      enough(columns.y!.length, terms.length + 6);
      checkVaries(columns, { t: t.name, ...Object.fromEntries(terms.map((term, i) => [`x${i}`, term.label])) });
      return { kind, ...code({ t: one, ...(after !== undefined && { post: after }) }), input: { kind, columns, options: { caliper: 0.2 } }, rows, used: await count(db, where), notes: [], outcome: named(y), treated: show(t, one), terms, references, panel: Boolean(unit), change: Boolean(post), ...(unit && { unit: unit.name }) };
    }
    default: {
      const list = chosen();
      const columns = await read(x(list.map((v) => number(v.name))), known(list.map((v) => v.name)));
      const used = columns.x0!.length;
      enough(used, Math.max(10, kind === "kmeans" ? (answers.k as number) * 5 : list.length + 2));
      checkVaries(columns, Object.fromEntries(list.map((v, i) => [`x${i}`, v.name])));
      return { kind, ...code(), input: { kind, columns, options: kind === "kmeans" ? { k: option("k") } : kind === "pca" ? { components: Math.min(option("components") ?? 0, list.length) } : {} }, rows, used, notes: [], variables: list.map(named) };
    }
  }
}
