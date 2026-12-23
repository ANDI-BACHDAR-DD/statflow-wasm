import catalog from "./catalog.json";
import type { Dataset } from "./types";

/** The four built-in datasets, written by scripts/datasets/generate.py. All of them are simulated. */
export const DATASETS = catalog as unknown as Dataset[];

export const findDataset = (slug: string | null | undefined) => DATASETS.find((d) => d.slug === slug);
