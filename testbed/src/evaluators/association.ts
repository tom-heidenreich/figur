import type { FigurePair, PipelineState } from "@figur/core";
import type { Sample } from "#testbed/dataset";
import type { Evaluator } from "#testbed/evaluator";
import type {
  AssociationGroundTruth,
  AssociationUnit,
} from "#testbed/datasets/associationRunnable";

/**
 * Evaluates the association output (s3) per annotation unit (single-panel figure or
 * panel), see `association_v1/docs/ANNOTATION.md`.
 *
 * Predictions for a unit: all pairs whose published figure has the unit's figure id
 * and either no panel id (whole figure, applies to every panel) or the unit's panel id.
 * Generated figures are compared via their output (script + slicing criterion).
 *
 *   annotated `associated`:    tp (predicted its output), wrong (only other outputs), fn (nothing)
 *   `not_generated`, `no_code_artifact`:  fp (anything predicted), tn (nothing)
 *   `unknown`, `partial`:      excluded
 *
 * Also counted: pairs whose published figure matches no annotated figure (`spurious`),
 * and how many annotated figures the extraction found at all (`figuresExtracted`).
 */
export type Outcome = "tp" | "wrong" | "fn" | "fp" | "tn" | "excluded";

export const associationEvaluator: Evaluator<AssociationGroundTruth> = {
  name: "association/units",
  evaluate(sample, output) {
    const { units, outputs } = sample.groundTruth;
    if (!units) return { counts: { notAnnotated: 1 } };

    const pairs = output.s3 ?? [];
    const extracted = output.s1?.extractedFigures ?? [];
    const outputKey = (name: string) => {
      const o = outputs[name];
      return o ? `${o.script}|${o.slicingCriterion}` : `?${name}`;
    };

    const unitDetails = units.map((unit) => {
      const predicted = pairs
        .filter((p) => matches(p, unit))
        .map((p) => p.generatedFigure.name);
      const outcome = outcomeOf(
        unit,
        predicted.map(outputKey),
      );
      return {
        unit: unitId(unit),
        status: unit.status,
        expected: unit.slice ? `${unit.slice.script}|${unit.slice.slicingCriterion}` : undefined,
        predicted: predicted.map((name) => ({ name, output: outputKey(name) })),
        outcome,
      };
    });

    const annotatedFigures = new Set(units.map((u) => u.figureId));
    const spurious = pairs.filter(
      (p) => !annotatedFigures.has(p.publishedFigure.ref?.figureId ?? ""),
    );
    const extractedIds = new Set(extracted.flatMap((f) => f.ref?.figureId ?? []));

    const counts: Record<string, number> = {
      units: units.length,
      tp: 0,
      wrong: 0,
      fn: 0,
      fp: 0,
      tn: 0,
      excluded: 0,
      pairs: pairs.length,
      spurious: spurious.length,
      figuresAnnotated: annotatedFigures.size,
      figuresExtracted: [...annotatedFigures].filter((id) => extractedIds.has(id)).length,
      extractedFigures: extracted.length,
      generatedFigures: output.s2?.generatedFigures.length ?? 0,
    };
    for (const d of unitDetails) counts[d.outcome]!++;

    return {
      counts,
      details: {
        units: unitDetails,
        spurious: spurious.map((p) => ({
          published: p.publishedFigure.name,
          generated: p.generatedFigure.name,
        })),
      },
    };
  },
  summarize(t) {
    const ratio = (a: number, b: number) => (b === 0 ? null : a / b);
    const tp = t.tp ?? 0, wrong = t.wrong ?? 0, fn = t.fn ?? 0, fp = t.fp ?? 0, tn = t.tn ?? 0;
    return {
      precision: ratio(tp, tp + wrong + fp),
      recall: ratio(tp, tp + wrong + fn),
      accuracy: ratio(tp + tn, tp + wrong + fn + fp + tn),
      extractionRecall: ratio(t.figuresExtracted ?? 0, t.figuresAnnotated ?? 0),
    };
  },
};

export function matches(pair: FigurePair, unit: AssociationUnit): boolean {
  const ref = pair.publishedFigure.ref;
  if (ref?.figureId === undefined || ref.figureId !== unit.figureId) return false;
  return ref.panelId === undefined || ref.panelId === unit.panelId;
}

export function outcomeOf(unit: AssociationUnit, predicted: string[]): Outcome {
  switch (unit.status) {
    case "unknown":
    case "partial":
      return "excluded";
    case "associated": {
      if (predicted.length === 0) return "fn";
      const expected = unit.slice && `${unit.slice.script}|${unit.slice.slicingCriterion}`;
      return expected && predicted.includes(expected) ? "tp" : "wrong";
    }
    case "not_generated":
    case "no_code_artifact":
      return predicted.length === 0 ? "tn" : "fp";
  }
}

const unitId = (u: AssociationUnit) =>
  u.panelId === undefined ? u.figureId : `${u.figureId}/${u.panelId}`;

// keep the evaluator's input type visible for tests
export type AssociationSample = Sample<PipelineState, AssociationGroundTruth>;
