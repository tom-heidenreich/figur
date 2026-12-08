import { inOrderAssociation } from "#core/stages/association/inOrder";
import { ggplot2LabelAssociation } from "#core/stages/association/ggplot2Label";
import { pdffigures2Extraction } from "#core/stages/extraction/pdffigures2";
import {
  associationEvaluator,
  associationRunnableDataset,
} from "#testbed/index";
import { defineExperiment } from "#experiments/experiment";
import { associationV1Root } from "#experiments/datasets";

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
    ggplot2Label: { association: ggplot2LabelAssociation.create({}) },
  },
  evaluator: associationEvaluator,
});
