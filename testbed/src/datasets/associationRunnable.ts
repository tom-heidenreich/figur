import type { PipelineState } from "#core/pipeline";
import type { Figure } from "#core/domain/figure";
import type { Dataset } from "#testbed/dataset";
import path from "node:path";
import * as z from "zod";
import { LineSplitter } from "#core/utils/streams";

// Adapter for the association dataset `association_v1` (thesis repo,
// `data/association_v1`). It only reads what the dataset's `run_all.sh` built
// (`out/manifest.jsonl`, the expected outputs, `data/annotations/annotations.jsonl`);
// the dev/eval split is decided by the dataset.

const ManifestEntrySchema = z.object({
  source: z.string(),
  id: z.number().int(),
  split: z.enum(["dev", "eval"]),
  paper: z.object({ doi: z.string(), path: z.string(), sha256: z.string() }),
  artifactPath: z.string(),
  expectedOutputsPath: z.string(),
});

const ExpectedOutputSchema = z.object({
  script: z.string(),
  scriptIndex: z.number().int(),
  outputIndex: z.number().int(),
  marker: z.number().int(),
  slicingCriterion: z.string(),
  path: z.string(),
});

const StatusSchema = z.enum([
  "associated",
  "partial",
  "no_code_artifact",
  "not_generated",
  "unknown",
]);

const SliceSchema = z.object({
  script: z.string(),
  slicingCriterion: z.string(),
});

const PanelSchema = z.object({
  id: z.string(),
  label: z.string().optional(),
  status: StatusSchema,
  note: z.string().optional(),
  slice: SliceSchema.optional(),
});

const AnnotationSchema = z.object({
  project: z.object({ source: z.string(), id: z.number().int() }),
  paper_doi: z.string(),
  figures: z
    .array(
      z.object({
        id: z.string(),
        caption: z.string(),
        page: z.number().int(),
        status: StatusSchema,
        note: z.string().optional(),
        slice: SliceSchema.optional(),
        panels: z.array(PanelSchema).optional(),
      }),
    )
    .optional(), // not annotated yet
});

type Annotation = z.infer<typeof AnnotationSchema>;

/** A comparison unit: a single-panel figure or one panel of a multi-panel figure. */
export type AssociationUnit = {
  figureId: string;
  panelId?: string;
  status: z.infer<typeof StatusSchema>;
  slice?: z.infer<typeof SliceSchema>;
};

/** A figure of the paper as annotated; the annotation lists every figure. */
export type AnnotatedFigure = {
  figureId: string;
  page: number; // 1-based
  panelIds?: string[];
};

export type AssociationGroundTruth = {
  /** undefined if the project isn't annotated yet */
  figures?: AnnotatedFigure[];
  /** undefined if the project isn't annotated yet */
  units?: AssociationUnit[];
  /** generated figure name (as in `s2.generatedFigures`) -> its output */
  outputs: Record<string, z.infer<typeof SliceSchema>>;
};

export function associationRunnableDataset({
  root,
}: {
  /** path of `association_v1` */
  root: string;
}): Dataset<PipelineState, AssociationGroundTruth> {
  return {
    name: "association",
    version: "v1",
    async *samples(split) {
      const annotations = new Map<string, Annotation>();
      for await (const a of readJsonl(
        path.join(root, "data", "annotations", "annotations.jsonl"),
        AnnotationSchema,
      ))
        annotations.set(`${a.project.source}/${a.project.id}`, a);

      for await (const entry of readJsonl(
        path.join(root, "out", "manifest.jsonl"),
        ManifestEntrySchema,
      )) {
        if (entry.split !== split) continue;
        const id = `${entry.source}/${entry.id}`;

        const generatedFigures: Figure[] = [];
        const outputs: AssociationGroundTruth["outputs"] = {};
        for await (const o of readJsonl(
          path.join(root, entry.expectedOutputsPath),
          ExpectedOutputSchema,
        )) {
          // same naming as the ssoc execution variant: <script>_<marker>
          const name = `${o.scriptIndex}_${o.marker}`;
          generatedFigures.push({
            name,
            data: await Bun.file(path.join(root, o.path)).bytes(),
          });
          outputs[name] = {
            script: o.script,
            slicingCriterion: o.slicingCriterion,
          };
        }

        yield {
          id,
          value: {
            input: {
              id,
              document: {
                path: path.join(root, entry.paper.path),
                format: "pdf",
              },
              artifact: { path: path.join(root, entry.artifactPath) },
              outputDir: "",
            },
            // no s1: extraction is processing, it has to run as a stage
            s2: { generatedFigures },
          },
          groundTruth: {
            figures: toFigures(annotations.get(id)),
            units: toUnits(annotations.get(id)),
            outputs,
          },
        };
      }
    },
  };
}

function toFigures(a: Annotation | undefined): AnnotatedFigure[] | undefined {
  return a?.figures?.map((f) => ({
    figureId: f.id,
    page: f.page,
    panelIds: f.panels && f.panels.length > 0 ? f.panels.map((p) => p.id) : undefined,
  }));
}

function toUnits(a: Annotation | undefined): AssociationUnit[] | undefined {
  if (!a?.figures) return undefined;
  return a.figures.flatMap((f) =>
    f.panels && f.panels.length > 0
      ? f.panels.map((p) => ({
          figureId: f.id,
          panelId: p.id,
          status: p.status,
          slice: p.slice,
        }))
      : [{ figureId: f.id, status: f.status, slice: f.slice }],
  );
}

async function* readJsonl<T>(file: string, schema: z.ZodType<T>) {
  for await (const line of Bun.file(file)
    .stream()
    .pipeThrough(new TextDecoderStream())
    .pipeThrough(new LineSplitter())) {
    if (line.trim() === "") continue;
    yield await schema.parseAsync(JSON.parse(line));
  }
}
