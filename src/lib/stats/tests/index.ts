import { did, psm } from "./causal";
import { compare, paired } from "./compare";
import { correlations, linear, logistic } from "./models";
import { kmeans, pca, reliability } from "./multivariate";
import { powerValues } from "./power";
import type { Input, Kind, Values } from "./types";

const TESTS: Record<Kind, (input: Input) => Values> = { compare, paired, correlation: correlations, linear, logistic, did, psm, reliability, pca, kmeans, power: powerValues };

/** The engine that answers at once. Pure functions of their input, so they run in a worker, on a server and in the tests. */
export const runTest = (input: Input): Values => TESTS[input.kind](input);
