import type { PipelineState } from "@figur/core";
import type { Sample } from "#testbed/dataset";

export type Evaluation = {
  /** summed over all cases of a run */
  counts: Record<string, number>;
  /** stored per case for inspection */
  details?: unknown;
};

/** Compares the pipeline output of a case with the sample's ground truth. */
export type Evaluator<G> = {
  name: string;
  evaluate(sample: Sample<PipelineState, G>, output: PipelineState): Evaluation;
  /** derived metrics (e.g. precision) from the summed counts */
  summarize(totals: Record<string, number>): Record<string, number | null>;
};
