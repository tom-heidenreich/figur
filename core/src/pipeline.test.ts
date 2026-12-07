import { expect, test } from "bun:test";
import { runStages, type PipelineState } from "#core/pipeline";
import { dummyExtraction } from "#core/stages/extraction/dummy";
import { inOrderAssociation } from "#core/stages/association/inOrder";

const logger = { debug() {}, info() {}, warn() {}, error() {} };
const input: PipelineState["input"] = {
  id: "case",
  document: { path: "paper.pdf", format: "pdf" },
  artifact: { path: "artifact" },
  outputDir: "",
};
const generated = (name: string) => ({ name, data: new Uint8Array() });

test("runs the given stages and takes the other outputs from the state", async () => {
  const res = await runStages(
    {
      extraction: dummyExtraction.create({ figures: 2 }),
      association: inOrderAssociation.create({}),
    },
    { input, s2: { generatedFigures: [generated("1_1"), generated("1_2"), generated("1_3")] } },
    { logger },
  );
  expect(res.ok).toBe(true);
  if (!res.ok) return;
  expect(res.output.s1?.extractedFigures).toHaveLength(2);
  expect(res.output.s3?.map((p) => p.generatedFigure.name)).toEqual(["1_1", "1_2"]);
  expect(Object.keys(res.trace)).toEqual(["extraction", "association"]);
});

test("a stage fails if an earlier output is missing", async () => {
  const res = await runStages(
    { association: inOrderAssociation.create({}) },
    { input },
    { logger },
  );
  expect(res).toMatchObject({ ok: false, failedStage: "association" });
});
