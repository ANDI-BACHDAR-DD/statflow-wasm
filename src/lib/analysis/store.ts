import { create } from "zustand";
import { startEngine } from "@/lib/engine/client";
import { useStudio } from "@/lib/engine/store";
import { AppError } from "@/lib/errors";
import type { Origin } from "@/lib/publish/code";
import type { Kind, Values } from "@/lib/stats/tests/types";
import { agreement, type Computed } from "./compute";
import { findAnalysis, firstAnswers, type Active, type Answers } from "./define";
import { computeInWorker, runInPython, warmUpPython } from "./engines";
import { prepare, type Prepared } from "./prepare";
import type { TestName } from "./report";

/** What Python says about a result. */
export type Second = { at: "waiting" } | { at: "agrees"; compared: number; versions: string } | { at: "differs"; different: string[]; versions: string } | { at: "unavailable" };
export type Result = {
  prepared: Prepared; computed: Computed; values: Values; second: Second; test?: TestName;
  /** What the result was calculated from, to notice when it is no longer up to date. */
  answers: Answers; version: number;
  /** The file and the steps behind it, for the scripts. */
  origin?: Origin;
  /** The tests of this result that were saved. */
  saved?: string[];
};
type State = {
  workspace?: string;
  kind: Kind;
  answers: Partial<Record<Kind, Answers>>;
  results: Partial<Record<Kind, Result>>;
  busy: boolean;
  problem?: string;
};
export const useAnalysis = create<State>(() => ({ kind: "compare", answers: {}, results: {}, busy: false }));
const { setState: set, getState: get } = useAnalysis;

/** Forms and results belong to one workspace, and live as long as the tab does. */
export function enter(workspace: string) {
  if (get().workspace !== workspace) set({ workspace, kind: "compare", answers: {}, results: {}, busy: false, problem: undefined });
  warmUpPython();
}
export const choose = (kind: Kind) => set({ kind, problem: undefined });
export const answersOf = (state: State, kind: Kind, variables: Active[]): Answers => state.answers[kind] ?? firstAnswers(kind, variables);
export const setAnswers = (kind: Kind, answers: Answers) => set({ answers: { ...get().answers, [kind]: answers }, problem: undefined });
export function switchTest(kind: Kind, test: TestName) {
  const result = get().results[kind];
  if (result) set({ results: { ...get().results, [kind]: { ...result, test } } });
}

export function markSaved(kind: Kind, testType: string) {
  const result = get().results[kind];
  if (result) set({ results: { ...get().results, [kind]: { ...result, saved: [...(result.saved ?? []), testType] } } });
}

let round = 0;

/** Runs one analysis: TypeScript first, which takes a moment, and then Python, which may still have to be downloaded. */
export async function run(kind: Kind, variables: Active[], answers: Answers): Promise<void> {
  const mine = ++round;
  const { workspace } = get();
  const { version, source, variables: columns, cleaned } = useStudio.getState();
  const origin: Origin | undefined = source && cleaned && { source, variables: columns, recipe: cleaned.steps.filter((s) => s.step.enabled && !s.problem).map((s) => s.step) };
  const current = () => mine === round && get().workspace === workspace;
  set({ busy: true, problem: undefined });
  try {
    const prepared = await prepare(await startEngine(), variables, kind, answers);
    const computed = await computeInWorker(prepared.input);
    if (!current()) return;
    const old = get().results[kind];
    // A test that was chosen by hand stays chosen while the question is the same.
    const same = old && old.answers.y === answers.y && old.answers.g === answers.g && old.answers.a === answers.a && old.answers.b === answers.b;
    const result: Result = { prepared, computed, values: computed.values, second: { at: "waiting" }, ...(same && old.test && { test: old.test }), answers, version, ...(origin && { origin }) };
    set({ busy: false, results: { ...get().results, [kind]: result } });

    const reply = await runInPython({ ...prepared.input, options: computed.options });
    const shown = get().results[kind];
    if (shown?.computed !== computed) return;
    let next: Partial<Result>;
    if ("problem" in reply) {
      console.warn(`Python could not repeat this analysis: ${reply.problem}`);
      next = { second: { at: "unavailable" } };
    } else {
      const { compared, different } = agreement(computed.values, reply.values);
      // Where the two disagree, the established library is believed, and the page says so.
      next = different.length ? { second: { at: "differs", different, versions: reply.versions }, values: { ...computed.values, ...reply.values } } : { second: { at: "agrees", compared, versions: reply.versions } };
    }
    set({ results: { ...get().results, [kind]: { ...shown, ...next } } });
  } catch (error) {
    if (!current() || (error instanceof AppError && error.code === "REPLACED")) return;
    set({ busy: false, problem: error instanceof AppError ? error.message : `${findAnalysis(kind).name} could not be calculated. Reload the page and try again.` });
  }
}
