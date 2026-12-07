import type { Experiment } from "#experiments/experiment";
import { dummyExperiment } from "#experiments/experiments/dummy";
import { associationExperiment } from "#experiments/experiments/association";
import { extractionExperiment } from "#experiments/experiments/extraction";

// heterogeneous dataset types, so the list is typed loosely
export const experiments: readonly Experiment<any>[] = [
  dummyExperiment,
  associationExperiment,
  extractionExperiment,
];
