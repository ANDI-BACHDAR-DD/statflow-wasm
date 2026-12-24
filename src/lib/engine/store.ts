import { create } from "zustand";
import { createWorkspaceFromFile, saveWorkspace } from "@/app/dashboard/actions";
import { findDataset } from "@/lib/datasets";
import type { Variable } from "@/lib/datasets/types";
import { AppError } from "@/lib/errors";
import type { RecipeStep } from "@/lib/recipe";
import { readFile, startEngine, type Engine } from "./client";
import type { Column } from "./compile";
import { checkSize, formatOf } from "./decode";
import { forgetFile, storedFile, storeFile, type StoredFile } from "./files";
import { guessVariables, missingColumns, type Loaded, type Source } from "./load";
import { withoutRareCategories } from "./profile";
import { clean, describeRaw, type Cleaned } from "./run";

export type OpenedWorkspace = { id: string; title: string; description: string | null; datasetName: string; datasetSlug: string | null; rowCount: number; variables: Variable[]; recipe: RecipeStep[]; isSample: boolean };

type Phase =
  | { at: "idle" }
  | { at: "starting"; megabytes: number }
  | { at: "reading"; name: string }
  | { at: "ready" }
  /** Another device, or a browser that kept no copy: the workspace is here, and its data is not. */
  | { at: "needs-file"; problem?: string }
  | { at: "failed"; problem: string };
/** "sample": changes work, and are gone after a reload. */
type Saving = "saved" | "pending" | "saving" | "failed" | "sample";

type State = {
  phase: Phase;
  workspace?: OpenedWorkspace;
  variables: Column[];
  recipe: RecipeStep[];
  rowCount: number;
  notes: string[];
  /** The file as a script has to read it. */
  source?: Source;
  cleaned?: Cleaned;
  /** Counts the runs of the recipe, so the grid knows when its rows are old. */
  version: number;
  busy: boolean;
  /** Something was changed since the workspace was opened. */
  edited: boolean;
  problem?: string;
  saving: Saving;
};
export const useStudio = create<State>(() => ({ phase: { at: "idle" }, variables: [], recipe: [], rowCount: 0, notes: [], version: 0, busy: false, edited: false, saving: "saved" }));
const { setState: set, getState: get } = useStudio;

const messageOf = (error: unknown) => (error instanceof AppError ? error.message : "Something went wrong while working on the data. Reload the page and try again.");
const withoutSummary = ({ summary: _, ...v }: Variable): Column => v;

const engine = () => startEngine((bytes) => { if (get().phase.at === "starting") set({ phase: { at: "starting", megabytes: bytes / 1024 / 1024 } }); });

/** Asks which sheet to open when an Excel file has more than one. */
export class SheetChoice extends Error {
  constructor(readonly sheets: string[]) { super("This file has more than one sheet"); }
}

async function read(file: StoredFile): Promise<{ db: Engine; loaded: Loaded; source: Source }> {
  const format = formatOf(file.name);
  checkSize(format, file.blob.size);
  set({ phase: { at: "starting", megabytes: 0 } });
  const [db, decoded] = await Promise.all([engine(), readFile({ blob: file.blob, format, ...(file.sheet && { sheet: file.sheet }) })]);
  if (decoded.kind === "sheets") throw new SheetChoice(decoded.sheets);
  set({ phase: { at: "reading", name: file.name } });
  const loaded = await db.load(decoded);
  return {
    db, loaded,
    source: {
      name: file.name.replace(/^.*[\\/]/, ""), format, separators: loaded.separators, renamed: loaded.renamed, ...(file.sheet && { sheet: file.sheet }),
      ...(decoded.kind === "csv" ? { delimiter: decoded.delimiter } : decoded.skip && { skip: decoded.skip }),
    },
  };
}

/** Opens a file as a new workspace and returns its id. Only the codebook goes to the server. */
export async function openNewFile(file: StoredFile): Promise<string> {
  // What was open before is gone from the database, so nothing on the page may still point to it.
  set({ phase: { at: "idle" }, workspace: undefined, cleaned: undefined, notes: [], recipe: [], variables: [] });
  try {
    const { db, loaded, source } = await read(file);
    const variables: Column[] = await guessVariables(db, loaded);
    const cleaned = await clean(db, variables, []);
    // Without steps and missing codes, the cleaned data is the file.
    const described = variables.map((v, i): Variable => ({ ...v, summary: cleaned.variables[i]!.summary }));
    const title = file.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim().slice(0, 120).padEnd(2, " ") || "Untitled";
    const datasetName = (file.sheet ? `${file.name}, sheet ${file.sheet}` : file.name).slice(0, 200);
    const content = { title: title.trim().length < 2 ? "Untitled" : title, description: null, datasetName, datasetSlug: null, rowCount: loaded.rowCount, variables: withoutRareCategories(described), recipe: [] };
    const made = await createWorkspaceFromFile(content);
    if (!made.ok) throw new AppError(409, "NOT_SAVED", made.error);
    const kept = await storeFile(made.id, file);
    set({
      phase: { at: "ready" }, workspace: { id: made.id, isSample: false, ...content }, variables, recipe: [], rowCount: loaded.rowCount, source, cleaned, version: get().version + 1, saving: "saved", problem: undefined, edited: false,
      notes: [...loaded.notes, ...(kept ? [] : ["This browser could not keep a copy of the file. You will be asked for it when you come back."])],
    });
    return made.id;
  } catch (error) {
    set({ phase: { at: "idle" } });
    throw error instanceof SheetChoice ? error : new AppError(422, "NOT_OPENED", messageOf(error));
  }
}

/** Loads the data of a saved workspace: a built-in dataset from the site, or the copy this browser kept. */
export async function openWorkspace(workspace: OpenedWorkspace): Promise<void> {
  const current = get();
  if (current.workspace?.id === workspace.id && !["idle", "failed"].includes(current.phase.at)) return;
  set({ phase: { at: "starting", megabytes: 0 }, workspace, variables: workspace.variables.map(withoutSummary), recipe: workspace.recipe, rowCount: workspace.rowCount, notes: [], cleaned: undefined, problem: undefined, edited: false, saving: workspace.isSample ? "sample" : "saved" });
  try {
    const dataset = findDataset(workspace.datasetSlug);
    let file: StoredFile | undefined;
    if (dataset) {
      // Parquet where there is one: a quarter of the download.
      const source = dataset.files.at(-1)!;
      const response = await fetch(source.path);
      if (!response.ok) throw new AppError(502, "DATASET", "The dataset could not be downloaded. Check your connection and try again.");
      file = { name: source.path, blob: await response.blob() };
    } else file = await storedFile(workspace.id);
    if (get().workspace !== workspace) return;
    if (!file) return set({ phase: { at: "needs-file" } });
    await fill(file, workspace);
  } catch (error) {
    if (get().workspace === workspace) set({ phase: { at: "failed", problem: messageOf(error) } });
  }
}

/** Gives a workspace its file back. It has to hold the variables of the codebook, or the steps would mean something else. */
export async function reopenFile(file: StoredFile): Promise<void> {
  const workspace = get().workspace;
  if (!workspace) return;
  try {
    await fill(file, workspace);
    if (get().phase.at === "ready") await storeFile(workspace.id, file);
  } catch (error) {
    if (error instanceof SheetChoice) {
      set({ phase: { at: "needs-file" } });
      throw error;
    }
    set({ phase: { at: "needs-file", problem: messageOf(error) } });
  }
}

async function fill(file: StoredFile, workspace: OpenedWorkspace) {
  const { db, loaded, source: opened } = await read(file);
  if (get().workspace !== workspace) return;
  const lost = missingColumns(loaded, workspace.variables);
  if (lost.length) return set({ phase: { at: "needs-file", problem: `This is a different file. It has no column called ${lost.slice(0, 3).join(", ")}${lost.length > 3 ? ` and ${lost.length - 3} more` : ""}.` } });
  const typeOf = new Map(loaded.columns.map((c) => [c.name, c.type]));
  const variables = get().variables.map((v) => ({ ...v, type: typeOf.get(v.name)! }));
  const cleaned = await clean(db, variables, get().recipe);
  if (get().workspace !== workspace) return;
  // A built-in dataset is opened as Parquet, and offered to people as CSV.
  const source: Source = workspace.datasetSlug ? { name: `${workspace.datasetSlug}.csv`, format: "csv", delimiter: ",", separators: false, renamed: false } : opened;
  set({ phase: { at: "ready" }, variables, rowCount: loaded.rowCount, notes: loaded.notes, source, cleaned, version: get().version + 1 });
}

// Changes -----------------------------------------------------------------------------------------------------------

let running = false;
let again = false;

/** Runs the recipe after a change. A change that comes while it runs starts one more round with whatever is newest. */
async function rerun(): Promise<void> {
  if (running) { again = true; return; }
  running = true;
  set({ busy: true });
  try {
    do {
      again = false;
      const { variables, recipe, workspace } = get();
      const db = await engine();
      const cleaned = await clean(db, variables, recipe);
      if (!again && get().workspace === workspace) set({ cleaned, version: get().version + 1, problem: undefined });
    } while (again);
  } catch (error) {
    set({ problem: messageOf(error) });
  } finally {
    running = false;
    set({ busy: false });
  }
}

export function setRecipe(recipe: RecipeStep[]) {
  set({ recipe });
  changed();
}
/** Puts back what the steps and the codebook were before a change. */
export function restore({ recipe, variables }: Pick<State, "recipe" | "variables">) {
  set({ recipe, variables });
  changed();
}
export const addStep = (step: RecipeStep) => setRecipe([...get().recipe, step]);

export function setVariable(name: string, patch: Partial<Column>) {
  set({
    variables: get().variables.map((v) => {
      if (v.name !== name) return v;
      // An option set to undefined is taken out, so that it is not saved as an empty value.
      return Object.fromEntries(Object.entries({ ...v, ...patch }).filter(([, value]) => value !== undefined)) as Column;
    }),
  });
  changed();
}

function changed() {
  set({ edited: true });
  void rerun();
  if (get().saving === "sample") return;
  set({ saving: "pending" });
  clearTimeout(timer);
  timer = setTimeout(() => void save(), 900);
}

let timer: ReturnType<typeof setTimeout> | undefined;

export async function save(): Promise<void> {
  clearTimeout(timer);
  const { workspace, variables, recipe, rowCount } = get();
  if (!workspace || workspace.isSample) return;
  set({ saving: "saving" });
  try {
    const described = await describeRaw(await engine(), variables);
    const result = await saveWorkspace(workspace.id, { rowCount, variables: withoutRareCategories(described), recipe });
    if (get().workspace?.id !== workspace.id) return;
    const newest = get().variables === variables && get().recipe === recipe;
    set({ saving: !result.ok ? "failed" : newest ? "saved" : "pending" });
  } catch {
    set({ saving: "failed" });
  }
}

/** Keeps a changed sample as a workspace of the visitor's own. The data is already loaded, so only the id changes. */
export async function keepCopy(): Promise<string> {
  const { workspace, variables, recipe, rowCount } = get();
  if (!workspace) throw new AppError(409, "NOTHING_OPEN", "Open a workspace first.");
  const described = withoutRareCategories(await describeRaw(await engine(), variables));
  const content = { title: `${workspace.title} (copy)`.slice(0, 120), description: workspace.description, datasetName: workspace.datasetName, datasetSlug: workspace.datasetSlug, rowCount, variables: described, recipe };
  const made = await createWorkspaceFromFile(content);
  if (!made.ok) throw new AppError(409, "NOT_SAVED", made.error);
  set({ workspace: { id: made.id, isSample: false, ...content }, edited: false, saving: "saved" });
  return made.id;
}

/** After a workspace was deleted, its file has no reason to stay in the browser. */
export async function forgetWorkspace(id: string) {
  if (get().workspace?.id === id) set({ phase: { at: "idle" }, workspace: undefined, cleaned: undefined });
  await forgetFile(id);
}
