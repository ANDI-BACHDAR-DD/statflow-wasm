import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { asServer, asUser } from "@/lib/db/client";
import { analysisRuns, profiles, sharedReports, workspaces } from "@/lib/db/schema";
import { DATASETS } from "@/lib/datasets";
import { seedDemo, stableId } from "@/lib/demo/seed";
import { newWorkspace, workspaceContent } from "@/lib/workspace-input";
import { createFromDataset, createWorkspace, deleteWorkspace, listWorkspaces, loadWorkspace, renameWorkspace, saveContent } from "@/lib/workspaces";
import { admin, DENIED, failsWith, signUp } from "./support/fixtures";

let demo: string, owner: string, stranger: string, own: string;
const visit = (session: string) => ({ id: demo, session });
const addRun = (workspace: string) => sql`insert into statflow.analysis_runs (workspace_id, test_type, title, statistical_results) values (${workspace}, 'PAIRED_T_TEST', 'A result', '{}')`;
const token = () => randomUUID().replaceAll("-", "");

beforeAll(async () => {
  [demo, owner, stranger] = [await signUp({ demo: true, name: "Demo Researcher" }), await signUp(), await signUp()];
  await seedDemo({ userId: demo });
  own = await createFromDataset(owner, "clinical-trial");
});
afterAll(() => admin.end());

describe("another person's work", () => {
  test("is invisible, also with a query that forgets the owner", async () => {
    await asUser(owner, (tx) => tx.execute(addRun(own)));
    const seen = await asUser(stranger, async (tx) => [(await tx.select().from(workspaces)).length, (await tx.select().from(analysisRuns)).length, (await tx.select().from(sharedReports)).length]);
    expect(seen).toEqual([0, 0, 0]);
    expect(await loadWorkspace(stranger, own)).toBeNull();
    expect(await asUser(stranger, async (tx) => (await tx.select({ id: profiles.id }).from(profiles)).map((p) => p.id))).toEqual([stranger]);
  });

  test("cannot be changed, deleted or added to", async () => {
    expect(await deleteWorkspace(stranger, own)).toBe(false);
    expect(await asUser(stranger, (tx) => tx.execute(sql`update statflow.workspaces set title = 'Mine now' returning id`))).toHaveLength(0);
    expect(await failsWith(asUser(stranger, (tx) => tx.execute(addRun(own))))).toBe(DENIED);
    expect(await failsWith(asUser(stranger, (tx) => tx.execute(sql`insert into statflow.shared_reports (workspace_id, share_token) values (${own}, ${token()})`)))).toBe(DENIED);
    expect(await failsWith(asUser(stranger, (tx) => tx.execute(sql`insert into statflow.workspaces (owner_id, title, dataset_name, row_count, variable_schema) values (${owner}, 'Planted', 'x.csv', 1, '[]')`)))).toBe(DENIED);
    expect((await loadWorkspace(owner, own))!.title).toBe(DATASETS[0]!.title);
  });

  test("a query without a user sees nothing", async () => {
    expect(await asServer(async (tx) => {
      await tx.execute(sql`set local role statflow_member`);
      return (await tx.select().from(workspaces)).length;
    })).toBe(0);
  });
});

describe("the owner", () => {
  test("can rename and delete, but not hand a workspace over or mark it as a sample", async () => {
    const id = await createFromDataset(owner, "customer-survey");
    await asUser(owner, (tx) => tx.execute(sql`update statflow.workspaces set title = 'Thesis chapter 3' where id = ${id}`));
    expect((await loadWorkspace(owner, id))!.title).toBe("Thesis chapter 3");
    expect(await failsWith(asUser(owner, (tx) => tx.execute(sql`update statflow.workspaces set owner_id = ${stranger} where id = ${id}`)))).toBe(DENIED);
    expect(await failsWith(asUser(owner, (tx) => tx.execute(sql`update statflow.workspaces set is_sample = true where id = ${id}`)))).toBe(DENIED);
    expect(await deleteWorkspace(owner, id)).toBe(true);
  });

  test("cannot rewrite a result", async () => {
    expect(await failsWith(asUser(owner, (tx) => tx.execute(sql`update statflow.analysis_runs set statistical_results = '{"p": 0.01}'`)))).toBe(DENIED);
  });

  test("finds the new workspace first, with its codebook and starting steps", async () => {
    const id = await createFromDataset(owner, "customer-survey");
    expect((await listWorkspaces(owner))[0]!.id).toBe(id);
    const workspace = await loadWorkspace(owner, id);
    expect(workspace!.variableSchema).toHaveLength(25);
    expect(workspace!.cleaningRecipe).toMatchObject([{ type: "REVERSE_SCORE", columns: ["trust_4", "loyalty_4"] }]);
    await expect(createFromDataset(owner, "no-such-thing")).rejects.toMatchObject({ code: "NO_DATASET" });
  });
});

describe("the database refuses", () => {
  test("a codebook large enough to hold raw rows", async () => {
    const rows = JSON.stringify(Array.from({ length: 6000 }, (_, i) => ({ patient: i, name: "x".repeat(80) })));
    expect(await failsWith(asUser(owner, (tx) => tx.execute(sql`update statflow.workspaces set variable_schema = ${rows}::text::jsonb where id = ${own}`)))).toBe("23514");
  });

  test("a share token that could be guessed", async () => {
    expect(await failsWith(asUser(owner, (tx) => tx.execute(sql`insert into statflow.shared_reports (workspace_id, share_token) values (${own}, 'thesis')`)))).toBe("23514");
  });
});

describe("the shared demo account", () => {
  test("opens with four workspaces and five analyses, in the order of the catalog", async () => {
    const list = await listWorkspaces(visit("a"));
    expect(list.map((w) => w.datasetSlug)).toEqual(DATASETS.map((d) => d.slug));
    expect(list.map((w) => w.runs)).toEqual([1, 2, 1, 1]);
  });

  test("its samples cannot be changed or deleted by a visitor", async () => {
    const sample = stableId(`demo-workspace:${demo}:clinical-trial`);
    expect(await deleteWorkspace(visit("a"), sample)).toBe(false);
    expect(await asUser(visit("a"), (tx) => tx.execute(sql`update statflow.workspaces set title = 'Vandalized' returning id`))).toHaveLength(0);
    expect(await failsWith(asUser(visit("a"), (tx) => tx.execute(addRun(sample))))).toBe(DENIED);
    expect(await asUser(visit("a"), (tx) => tx.execute(sql`delete from statflow.analysis_runs returning id`))).toHaveLength(0);
    expect(await asUser(visit("a"), (tx) => tx.execute(sql`update statflow.profiles set full_name = 'Somebody' returning id`))).toHaveLength(0);
  });

  test("visitors do not see each other's workspaces", async () => {
    const id = await createFromDataset(visit("a"), "minimum-wage");
    expect(await loadWorkspace(visit("a"), id)).not.toBeNull();
    expect(await loadWorkspace(visit("b"), id)).toBeNull();
    expect(await listWorkspaces(visit("b"))).toHaveLength(4);
    expect(await deleteWorkspace(visit("b"), id)).toBe(false);
    expect(await failsWith(asUser(visit("b"), (tx) => tx.execute(addRun(id))))).toBe(DENIED);
    expect(await failsWith(asUser(visit("b"), (tx) => tx.execute(sql`insert into statflow.workspaces (owner_id, session_key, title, dataset_name, row_count, variable_schema) values (${demo}, 'a', 'Planted', 'x.csv', 1, '[]')`)))).toBe(DENIED);
  });

  test("is rebuilt once when old, keeps its ids, and leaves visitors' work for a day", async () => {
    const mine = await createFromDataset(visit("c"), "clinical-trial");
    const before = (await listWorkspaces(visit("z"))).map((w) => w.id);
    expect(await seedDemo({ userId: demo, olderThanMinutes: 60 })).toBe(false);
    const later = new Date(Date.now() + 2 * 3_600_000);
    const all = await Promise.all([1, 2, 3].map(() => seedDemo({ userId: demo, olderThanMinutes: 60, now: later })));
    expect(all.filter(Boolean)).toHaveLength(1);
    expect((await listWorkspaces(visit("z"))).map((w) => w.id)).toEqual(before);
    expect(await loadWorkspace(visit("c"), mine)).not.toBeNull();
    await seedDemo({ userId: demo, now: new Date(Date.now() + 25 * 3_600_000) });
    expect(await loadWorkspace(visit("c"), mine)).toBeNull();
  });

  test("its login cannot be changed, and other accounts are not affected", async () => {
    await expect(admin`update auth.users set encrypted_password = 'x' where id = ${demo}`).rejects.toThrow("cannot be changed");
    await expect(admin`update auth.users set email = 'x@example.com' where id = ${demo}`).rejects.toThrow("cannot be changed");
    await admin`update auth.users set encrypted_password = 'x' where id = ${owner}`;
  });
});

describe("a shared report", () => {
  const read = (t: string) => asServer(async (tx) => (await tx.execute<{ r: Record<string, unknown> | null }>(sql`select statflow_private.shared_report(${t}) as r`))[0]!.r);

  test("opens with its link, and closes when switched off or expired", async () => {
    const t = token();
    await asUser(owner, (tx) => tx.execute(sql`insert into statflow.shared_reports (workspace_id, share_token) values (${own}, ${t})`));
    const report = await read(t);
    expect(report).toMatchObject({ title: DATASETS[0]!.title, author: "Test User" });
    expect(JSON.stringify(report)).not.toContain("@example.com");
    expect(await read(token())).toBeNull();
    await asUser(owner, (tx) => tx.execute(sql`update statflow.shared_reports set expires_at = now() - interval '1 second' where share_token = ${t}`));
    expect(await read(t)).toBeNull();
    await asUser(owner, (tx) => tx.execute(sql`update statflow.shared_reports set expires_at = null, is_active = false where share_token = ${t}`));
    expect(await read(t)).toBeNull();
  });

  test("a member cannot call the function, and the browser roles reach nothing", async () => {
    expect(await failsWith(asUser(owner, (tx) => tx.execute(sql`select statflow_private.shared_report('x')`)))).toBe(DENIED);
    for (const role of ["anon", "authenticated"]) {
      expect(await failsWith(admin.begin(async (tx) => { await tx.unsafe(`set local role ${role}`); await tx`select * from statflow.workspaces`; }))).toBe(DENIED);
    }
  });
});

test("every table has row-level security on", async () => {
  const open = await admin`select relname from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname in ('statflow', 'statflow_private') and c.relkind = 'r' and not c.relrowsecurity`;
  expect(open).toHaveLength(0);
  expect(await asServer(async (tx) => (await tx.select({ n: workspaces.id }).from(workspaces).where(eq(workspaces.ownerId, demo))).length)).toBeGreaterThan(3);
});

describe("what the studio saves", () => {
  const [trial] = DATASETS;
  const content = { rowCount: 240, variables: trial!.variables, recipe: [{ id: "a", type: "DROP_MISSING" as const, enabled: true, columns: ["crp_week12"] }] };

  test("goes to the owner's workspace and to nobody else's", async () => {
    const id = await createWorkspace(owner, { ...content, title: "My file", description: null, datasetName: "mine.csv", datasetSlug: null });
    expect(await saveContent(owner, id, { ...content, recipe: [] })).toBe(true);
    expect(await renameWorkspace(owner, id, "Renamed")).toBe(true);
    expect(await saveContent(stranger, id, content)).toBe(false);
    expect(await renameWorkspace(stranger, id, "Taken")).toBe(false);
    expect(await loadWorkspace(owner, id)).toMatchObject({ title: "Renamed", datasetSlug: null, cleaningRecipe: [] });
    expect(await deleteWorkspace(owner, id)).toBe(true);
  });

  test("never changes a sample, but a visitor can keep a copy of it", async () => {
    const actor = visit("copying");
    const sample = (await listWorkspaces(actor)).find((w) => w.isSample)!;
    expect(await saveContent(actor, sample.id, content)).toBe(false);
    const copy = await createWorkspace(actor, { ...content, title: "Copy", description: null, datasetName: "x.csv", datasetSlug: trial!.slug });
    expect(await saveContent(actor, copy, content)).toBe(true);
    expect(await saveContent(visit("someone else"), copy, content)).toBe(false);
  });

  test("every built-in codebook is accepted, and rows of data are refused", () => {
    for (const d of DATASETS) expect(workspaceContent.safeParse({ rowCount: d.rowCount, variables: d.variables, recipe: [] }).success, d.slug).toBe(true);
    const [first, ...rest] = trial!.variables;
    const refused = [
      { ...content, rows: trial!.preview },
      { ...content, variables: [{ ...first, values: ["P001", "P002"] }, ...rest] },
      { ...content, variables: [{ ...first, summary: { missing: 0, counts: Array.from({ length: 240 }, (_, i) => [`P${i}`, 1]) } }] },
      { ...content, variables: [first, first] },
      { ...content, recipe: [{ id: "x", type: "RUN_SQL", enabled: true, sql: "drop table raw" }] },
      { ...content, rowCount: Number.NaN },
    ];
    for (const [i, input] of refused.entries()) expect(workspaceContent.safeParse(input).success, String(i)).toBe(false);
    expect(newWorkspace.safeParse({ ...content, title: "x".repeat(121), description: null, datasetName: "a.csv", datasetSlug: null }).success).toBe(false);
  });
});
