import type { Experiment } from "#experiments/experiment";
import { dummyExperiment } from "#experiments/experiments/dummy";
import { associationExperiment } from "#experiments/experiments/association";

// heterogeneous dataset types, so the list is typed loosely
export const experiments: readonly Experiment<any, any>[] = [
  dummyExperiment,
  associationExperiment,
];
