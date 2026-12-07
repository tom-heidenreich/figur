import { inOrderAssociation } from "#core/stages/association/inOrder";
import { associationRunnableDataset } from "#testbed/index";
import { defineExperiment } from "#experiments/experiment";
import { associationV1Root } from "#experiments/datasets";

export const associationExperiment = defineExperiment({
  name: "association",
  dataset: associationRunnableDataset({ root: associationV1Root }),
  split: "dev",
  base: inOrderAssociation.create({}),
  variants: {
    baseline: {},
  },
});
