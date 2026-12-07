import { describe, expect, test } from "bun:test";
import type { Figure, FigureRef, PipelineState } from "@figur/core";
import {
  associationEvaluator,
  outcomeOf,
  type AssociationSample,
} from "#testbed/evaluators/association";

const img = (name: string, ref?: FigureRef): Figure => ({
  name,
  data: new Uint8Array(),
  ref,
});

const input: PipelineState["input"] = {
  id: "zenodo/1",
  document: { path: "paper.pdf", format: "pdf" },
  artifact: { path: "artifact" },
  outputDir: "",
};

const sample: AssociationSample = {
  id: "zenodo/1",
  value: { input },
  groundTruth: {
    outputs: {
      "1_1": { script: "a.R", slicingCriterion: "10@print" },
      "1_2": { script: "a.R", slicingCriterion: "20@print" },
      "1_3": { script: "a.R", slicingCriterion: "30@print" },
    },
    units: [
      { figureId: "1", status: "associated", slice: { script: "a.R", slicingCriterion: "10@print" } },
      { figureId: "2", status: "not_generated" },
      { figureId: "3", panelId: "a", status: "associated", slice: { script: "a.R", slicingCriterion: "20@print" } },
      { figureId: "3", panelId: "b", status: "associated", slice: { script: "a.R", slicingCriterion: "30@print" } },
      { figureId: "4", status: "unknown" },
      { figureId: "5", status: "associated", slice: { script: "a.R", slicingCriterion: "30@print" } },
    ],
  },
};

describe("outcomeOf", () => {
  const associated = sample.groundTruth.units![0]!;
  test("associated units", () => {
    expect(outcomeOf(associated, ["a.R|10@print"])).toBe("tp");
    expect(outcomeOf(associated, ["a.R|20@print"])).toBe("wrong");
    expect(outcomeOf(associated, [])).toBe("fn");
  });
  test("not generated and excluded units", () => {
    expect(outcomeOf({ figureId: "2", status: "not_generated" }, [])).toBe("tn");
    expect(outcomeOf({ figureId: "2", status: "no_code_artifact" }, ["x"])).toBe("fp");
    expect(outcomeOf({ figureId: "4", status: "unknown" }, ["x"])).toBe("excluded");
    expect(outcomeOf({ figureId: "4", status: "partial" }, [])).toBe("excluded");
  });
});

test("evaluates pairs per unit, whole-figure predictions apply to every panel", () => {
  const f1 = img("Figure1", { figureId: "1" });
  const f2 = img("Figure2", { figureId: "2" });
  const f3 = img("Figure3", { figureId: "3" }); // whole multi-panel figure
  const t1 = img("Table1"); // no ref
  const output: PipelineState = {
    input,
    s1: { extractedFigures: [f1, f2, f3, t1] },
    s2: { generatedFigures: [img("1_1"), img("1_2"), img("1_3")] },
    s3: [
      { publishedFigure: f1, generatedFigure: img("1_1") }, // tp
      { publishedFigure: f2, generatedFigure: img("1_2") }, // fp
      { publishedFigure: f3, generatedFigure: img("1_3") }, // 3/a wrong, 3/b tp
      { publishedFigure: t1, generatedFigure: img("1_1") }, // spurious
    ],
  };

  const { counts } = associationEvaluator.evaluate(sample, output);
  expect(counts).toMatchObject({
    units: 6,
    tp: 2,
    wrong: 1,
    fn: 1, // figure 5 not extracted
    fp: 1,
    tn: 0,
    excluded: 1,
    pairs: 4,
    spurious: 1,
    figuresAnnotated: 5,
    figuresExtracted: 3,
  });
  expect(associationEvaluator.summarize(counts)).toEqual({
    precision: 2 / 4,
    recall: 2 / 4,
    accuracy: 2 / 5,
    extractionRecall: 3 / 5,
  });
});

test("projects without annotation are only counted", () => {
  const { counts } = associationEvaluator.evaluate(
    { ...sample, groundTruth: { outputs: {} } },
    { input },
  );
  expect(counts).toEqual({ notAnnotated: 1 });
});
