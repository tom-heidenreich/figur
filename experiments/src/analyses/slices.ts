// Exploratory analysis: flowR slice per expected output of the dev split.
// Formerly paper-scraper/get_figure_slices.ts. Output: runs/analyses/slices/<project>/<script>_<marker>.R
//
// Usage: bun run src/analyses/slices.ts [--project zenodo/52]
import {
  FlowrAnalyzerBuilder,
  type SlicingCriterion,
} from "@eagleoutice/flowr";
import path from "node:path";
import { mkdir, rm } from "node:fs/promises";
import { associationRunnableDataset } from "#testbed/index";
import { associationV1Root } from "#experiments/datasets";
import { reconstructSlice } from "#experiments/analyses/flowr";

const outDir = path.join(
  import.meta.dir,
  "..",
  "..",
  "runs",
  "analyses",
  "slices",
);
const analyzer = await new FlowrAnalyzerBuilder()
  .setEngine("tree-sitter")
  .build();

const dataset = associationRunnableDataset({ root: associationV1Root });
for await (const sample of dataset.samples("dev")) {
  const dir = path.join(outDir, sample.id);
  await rm(dir, { recursive: true, force: true });
  await mkdir(dir, { recursive: true });

  analyzer.reset();
  analyzer.addRequest({
    request: "project",
    content: sample.value.input.artifact.path,
  });

  for (const [name, output] of Object.entries(sample.groundTruth.outputs)) {
    const script = output.script.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const result = await analyzer.query({
      type: "static-slice",
      criteria: [`${output.slicingCriterion}(/${script}$)` as SlicingCriterion],
      inlineFull: true,
    });
    await Bun.write(path.join(dir, `${name}.R`), reconstructSlice(result));
    console.log(sample.id, output.script, output.slicingCriterion);
  }
}
