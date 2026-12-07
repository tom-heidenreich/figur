import { mkdir, rm } from "node:fs/promises";
import { join } from "node:path";
import {
  runStages,
  type Logger,
  type PipelineState,
  type StageName,
  type Stages,
} from "@figur/core";
import type { Dataset, Sample, Split } from "#testbed/dataset";
import type { Evaluator } from "#testbed/evaluator";
import { consoleLogger, prefixed } from "#testbed/logger";
import { serializeTrace, writeJson } from "#testbed/store";
import { hashRunSpec } from "#testbed/utils/hash";

export type RunSpec<G> = {
  dataset: Dataset<PipelineState, G>;
  split: Split;
  /** run in pipeline order; outputs of the other stages come from the dataset */
  stages: Partial<Stages>;
  evaluator?: Evaluator<G>;
};

export type RunOptions = {
  outDir: string; // the run is stored in `<outDir>/<hash>`
  concurrency?: number;
  caseTimeoutMs?: number; // aborts ctx.signal; stages have to honor it
  logger?: Logger;
};

export type CaseStatus = "ok" | "failed" | "timeout";

export type CaseResult = {
  caseId: string;
  status: CaseStatus;
  failedStage?: StageName;
  error?: string;
  durationMs: number;
  /** evaluator counts, only for successful cases */
  counts?: Record<string, number>;
};

export type RunResult = {
  runDir: string;
  cases: CaseResult[];
  /** evaluator counts summed over all successful cases */
  totals: Record<string, number>;
};

export async function runConfig<G>(
  spec: RunSpec<G>,
  opts: RunOptions,
): Promise<RunResult> {
  const logger = opts.logger ?? consoleLogger;

  const hash = hashRunSpec(spec);
  const runDir = join(opts.outDir, hash);
  await writeJson(join(runDir, "spec.json"), describeSpec(spec));

  const results: CaseResult[] = [];
  const totals: Record<string, number> = {};

  const samples = spec.dataset.samples(spec.split);
  for await (const sample of samples) {
    const result = await runCase({
      sample,
      stages: spec.stages,
      evaluator: spec.evaluator,
      logger,
      runDir,
      timeoutMs: opts.caseTimeoutMs,
    });
    results.push(result);
    for (const [k, v] of Object.entries(result.counts ?? {}))
      totals[k] = (totals[k] ?? 0) + v;
    logger.info(`[${sample.id}] ${result.status}`);
  }

  await writeJson(join(runDir, "result.json"), { cases: results, totals });
  return { runDir, cases: results, totals };
}

type CaseRunOptions<G> = {
  sample: Sample<PipelineState, G>;
  stages: Partial<Stages>;
  evaluator?: Evaluator<G>;
  runDir: string;
  logger: Logger;
  timeoutMs?: number;
};

async function runCase<G>({
  sample,
  stages,
  evaluator,
  runDir,
  logger,
  timeoutMs,
}: CaseRunOptions<G>): Promise<CaseResult> {
  const dir = join(runDir, "cases", sample.id);
  await rm(dir, { recursive: true, force: true }); // cleanup

  const outputDir = join(dir, "output");
  await mkdir(outputDir, { recursive: true });

  const signal = timeoutMs ? AbortSignal.timeout(timeoutMs) : undefined;
  const start = performance.now();
  const res = await runStages(stages, sample.value, {
    logger: prefixed(logger, sample.id),
    signal,
  });
  const durationMs = performance.now() - start;
  await writeJson(join(dir, "trace.json"), serializeTrace(res.trace));

  if (res.ok) {
    if (!evaluator) return { caseId: sample.id, status: "ok", durationMs };
    const evaluation = evaluator.evaluate(sample, res.output);
    await writeJson(join(dir, "evaluation.json"), evaluation);
    return {
      caseId: sample.id,
      status: "ok",
      durationMs,
      counts: evaluation.counts,
    };
  }

  const record = res.trace[res.failedStage];
  return {
    caseId: sample.id,
    status: signal?.aborted ? "timeout" : "failed",
    failedStage: res.failedStage,
    error: record && "error" in record ? record.error.message : undefined,
    durationMs,
  };
}

function describeSpec<G>(spec: RunSpec<G>) {
  return {
    dataset: { name: spec.dataset.name, version: spec.dataset.version },
    split: spec.split,
    stages: Object.fromEntries(
      Object.entries(spec.stages).map(([name, stage]) => [
        name,
        { id: stage.id, params: stage.params },
      ]),
    ),
    evaluator: spec.evaluator?.name,
  };
}
