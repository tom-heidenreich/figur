import { inOrderAssociation } from "#core/stages/association/inOrder";
import { pdffigures2Extraction } from "#core/stages/extraction/pdffigures2";
import {
  associationEvaluator,
  associationRunnableDataset,
} from "#testbed/index";
import { defineExperiment } from "#experiments/experiment";
import { associationV1Root } from "#experiments/datasets";

// Extraction runs as a stage because the association builds on the extracted
// figures; the execution output (s2) comes from the dataset.
export const associationExperiment = defineExperiment({
  name: "association",
  dataset: associationRunnableDataset({ root: associationV1Root }),
  split: "dev",
  base: {
    extraction: pdffigures2Extraction.create({}),
    association: inOrderAssociation.create({}),
  },
  variants: {
    baseline: {},
  },
  evaluator: associationEvaluator,
});
