import type { Figure } from "@figur/core";
import type { Evaluator } from "#testbed/evaluator";
import type {
  AnnotatedFigure,
  AssociationGroundTruth,
} from "#testbed/datasets/associationRunnable";

/**
 * Evaluates the extraction output (s1) against the figures listed in the annotation
 * (every figure of the paper, with number and page). Crops can't be evaluated: the
 * annotation has no bounding boxes.
 *
 * By figure number (only for extracted figures that have one):
 *   found         annotated figure extracted at least once
 *   missed        annotated figure not extracted
 *   unknownId     extracted figure whose number isn't annotated (false detection or wrong number)
 *   duplicates    further extractions of an already found figure
 *   pageMismatch  found, but on another page than annotated
 *   noId          extracted figure without a number (e.g. pdf-parse)
 * By page (for every extraction with a page, comparable across variants):
 *   pageMatched   sum over pages of min(#annotated, #extracted)
 */
export const extractionEvaluator: Evaluator<AssociationGroundTruth> = {
  name: "extraction/figures",
  evaluate(sample, output) {
    const annotated = sample.groundTruth.figures;
    if (!annotated) return { counts: { notAnnotated: 1 } };
    const { counts, details } = evaluateFigures(
      annotated,
      output.s1?.extractedFigures ?? [],
    );
    return { counts, details };
  },
  summarize(t) {
    const ratio = (a: number, b: number) => (b === 0 ? null : a / b);
    const found = t.found ?? 0;
    const extracted = t.extracted ?? 0;
    return {
      recall: ratio(found, t.figuresAnnotated ?? 0),
      precision: ratio(found, extracted - (t.noId ?? 0)),
      pageAccuracy: ratio(found - (t.pageMismatch ?? 0), found),
      pageRecall: ratio(t.pageMatched ?? 0, t.figuresAnnotated ?? 0),
      pagePrecision: ratio(t.pageMatched ?? 0, extracted),
    };
  },
};

export function evaluateFigures(annotated: AnnotatedFigure[], extracted: Figure[]) {
  const byId = new Map(annotated.map((f) => [f.figureId, f]));
  const seen = new Set<string>();

  const extractedDetails = extracted.map((f) => {
    const id = f.ref?.figureId;
    const page = f.ref?.page;
    let match: "found" | "duplicate" | "unknownId" | "noId";
    if (id === undefined) match = "noId";
    else if (!byId.has(id)) match = "unknownId";
    else if (seen.has(id)) match = "duplicate";
    else {
      seen.add(id);
      match = "found";
    }
    const pageCorrect =
      match === "found" ? page === byId.get(id!)!.page : undefined;
    return { name: f.name, figureId: id, page, match, pageCorrect };
  });

  const count = (m: string) => extractedDetails.filter((d) => d.match === m).length;

  // page-level matching
  const perPage = (pages: (number | undefined)[]) => {
    const m = new Map<number, number>();
    for (const p of pages) if (p !== undefined) m.set(p, (m.get(p) ?? 0) + 1);
    return m;
  };
  const annotatedPerPage = perPage(annotated.map((f) => f.page));
  const extractedPerPage = perPage(extracted.map((f) => f.ref?.page));
  let pageMatched = 0;
  for (const [page, n] of annotatedPerPage)
    pageMatched += Math.min(n, extractedPerPage.get(page) ?? 0);

  return {
    counts: {
      figuresAnnotated: annotated.length,
      extracted: extracted.length,
      found: count("found"),
      missed: annotated.length - seen.size,
      unknownId: count("unknownId"),
      duplicates: count("duplicate"),
      noId: count("noId"),
      pageMismatch: extractedDetails.filter((d) => d.pageCorrect === false).length,
      pageMatched,
    },
    details: {
      annotated: annotated.map((f) => ({
        figureId: f.figureId,
        page: f.page,
        found: seen.has(f.figureId),
      })),
      extracted: extractedDetails,
    },
  };
}
