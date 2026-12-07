import { expect, test } from "bun:test";
import type { Figure, FigureRef } from "@figur/core";
import { evaluateFigures, extractionEvaluator } from "#testbed/evaluators/extraction";
import type { AnnotatedFigure } from "#testbed/datasets/associationRunnable";

const fig = (name: string, ref?: FigureRef): Figure => ({ name, data: new Uint8Array(), ref });

const annotated: AnnotatedFigure[] = [
  { figureId: "1", page: 2 },
  { figureId: "2", page: 3, panelIds: ["a", "b"] },
  { figureId: "3", page: 3 },
  { figureId: "4", page: 5 },
];

test("matches by figure number and checks the page", () => {
  const { counts } = evaluateFigures(annotated, [
    fig("Figure1", { figureId: "1", page: 2 }), // found
    fig("Figure2", { figureId: "2", page: 4 }), // found, wrong page
    fig("Figure2b", { figureId: "2", page: 3 }), // duplicate
    fig("Figure7", { figureId: "7", page: 5 }), // unknown number
  ]);
  expect(counts).toEqual({
    figuresAnnotated: 4,
    extracted: 4,
    found: 2,
    missed: 2,
    unknownId: 1,
    duplicates: 1,
    noId: 0,
    pageMismatch: 1,
    pageMatched: 3, // p2: 1, p3: 1 of 2, p5: 1
  });
  expect(extractionEvaluator.summarize(counts)).toEqual({
    recall: 2 / 4,
    precision: 2 / 4,
    pageAccuracy: 1 / 2,
    pageRecall: 3 / 4,
    pagePrecision: 3 / 4,
  });
});

test("extractions without figure number only count by page", () => {
  const { counts } = evaluateFigures(annotated, [
    fig("img_p0-p3", { page: 3 }),
    fig("img_p1-p3", { page: 3 }),
    fig("img_p2-p3", { page: 3 }),
    fig("no-ref"),
  ]);
  expect(counts).toMatchObject({ found: 0, missed: 4, noId: 4, pageMatched: 2 });
  expect(extractionEvaluator.summarize(counts)).toMatchObject({
    recall: 0,
    precision: null,
    pageRecall: 2 / 4,
    pagePrecision: 2 / 4,
  });
});
