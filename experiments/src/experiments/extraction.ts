import { pdffigures2Extraction } from "#core/stages/extraction/pdffigures2";
import { pdfParseExtraction } from "#core/stages/extraction/pdfParse";
import {
  associationRunnableDataset,
  extractionEvaluator,
} from "#testbed/index";
import { defineExperiment } from "#experiments/experiment";
import { associationV1Root } from "#experiments/datasets";

// Extraction on its own, against the figures listed in the annotation.
export const extractionExperiment = defineExperiment({
  name: "extraction",
  dataset: associationRunnableDataset({ root: associationV1Root }),
  split: "dev",
  base: { extraction: pdffigures2Extraction.create({}) },
  variants: {
    pdffigures2: {},
    // settings as in the tool's former default config; no figure numbers
    "pdf-parse": {
      extraction: pdfParseExtraction.create({
        skipFirstPage: true,
        imageThreshold: 80,
      }),
    },
  },
  evaluator: extractionEvaluator,
});
