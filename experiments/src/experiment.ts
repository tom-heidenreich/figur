import { join } from "node:path";
import { type PipelineState, type Stages } from "@figur/core";
import {
  runConfig,
  type Dataset,
  type Evaluator,
  type RunOptions,
  type RunResult,
  type Split,
} from "@figur/testbed";

export type Experiment<G> = {
  name: string;
  dataset: Dataset<PipelineState, G>;
  split: Split;
  /** stages per variant, run in pipeline order; the others come from the dataset */
  variants: Record<string, Partial<Stages>>;
  evaluator?: Evaluator<G>;
};

export function defineExperiment<G>(def: {
  name: string;
  dataset: Dataset<PipelineState, G>;
  split: Split;
  base: Partial<Stages>;
  /** each variant overrides stages of `base` */
  variants: Record<string, Partial<Stages>>;
  evaluator?: Evaluator<G>;
}): Experiment<G> {
  return {
    ...def,
    variants: Object.fromEntries(
      Object.entries(def.variants).map(([key, variantOverride]) => [
        key,
        { ...def.base, ...variantOverride },
      ]),
    ),
  };
}

type ExperimentOptions = { runsDir: string } & Omit<RunOptions, "outDir">;

export async function runExperiment<G>(
  exp: Experiment<G>,
  { runsDir, ...runOptions }: ExperimentOptions,
): Promise<Record<string, RunResult>> {
  const results: Record<string, RunResult> = {};
  for (const [label, stages] of Object.entries(exp.variants)) {
    // TODO: concurrency
    results[label] = await runConfig(
      {
        dataset: exp.dataset,
        split: exp.split,
        stages,
        evaluator: exp.evaluator,
      },
      { ...runOptions, outDir: join(runsDir, exp.name, label) },
    );
  }
  return results;
}

export function summarize<G>(
  exp: Experiment<G>,
  results: Record<string, RunResult>,
) {
  return Object.entries(results).map(([label, { cases, totals }]) => ({
    variant: label,
    cases: cases.length,
    ok: cases.filter((c) => c.status === "ok").length,
    failed: cases.filter((c) => c.status === "failed").length,
    timeout: cases.filter((c) => c.status === "timeout").length,
    meanMs: +(
      cases.reduce((sum, c) => sum + c.durationMs, 0) / (cases.length || 1)
    ).toFixed(2),
    ...Object.fromEntries(
      Object.entries(exp.evaluator?.summarize(totals) ?? {}).map(([k, v]) => [
        k,
        v === null ? null : +v.toFixed(3),
      ]),
    ),
  }));
}
