import { z } from "zod";
import path from "node:path";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { defineVariant } from "#core/stages/variant";
import type { Figure } from "#core/domain/figure";

/**
 * Extracts figures with PDFFigures 2.0 (https://github.com/allenai/pdffigures2).
 * Needs the jar built by `tools/pdffigures2/build.sh` (or PDFFIGURES2_JAR) and Java 17+.
 *
 * Figures are returned in reading order (page, then top to bottom) and carry the
 * figure number from the caption as `ref.figureId` and the words PDFFigures found
 * inside the figure region as `text`.
 */
export const pdffigures2Extraction = defineVariant({
  id: "extraction/pdffigures2",
  params: z.object({
    java: z.string().default("java"),
    dpi: z.number().int().positive().default(150),
    includeTables: z.boolean().default(false),
  }),
  create:
    ({ java, dpi, includeTables }) =>
    async ({ input }, { logger, signal }) => {
      if (input.document.format !== "pdf") {
        throw new Error("Document format not supported yet!");
      }

      const jar =
        process.env.PDFFIGURES2_JAR ??
        path.join(import.meta.dir, "../../../../tools/pdffigures2/pdffigures2.jar");
      const dir = await mkdtemp(path.join(tmpdir(), "figur-pdffigures2-"));
      try {
        const proc = Bun.spawn(
          [
            java,
            "-cp",
            jar,
            "org.allenai.pdffigures2.FigureExtractorBatchCli",
            input.document.path,
            "-i",
            String(dpi),
            "-m",
            `${dir}/`,
            "-d",
            `${dir}/`,
          ],
          { stdin: "ignore", stdout: "pipe", stderr: "pipe", signal },
        );
        // read the pipes while waiting, so a full pipe can't block the process
        const [exitCode, stdout, stderr] = await Promise.all([
          proc.exited,
          proc.stdout.text(),
          proc.stderr.text(),
        ]);
        if (exitCode !== 0) {
          throw new Error(`pdffigures2 exited with ${exitCode}: ${stdout}${stderr}`);
        }

        const files = await readdir(dir);
        const dataFile = files.find((f) => f.endsWith(".json"));
        if (!dataFile) throw new Error("pdffigures2 wrote no figure data");
        const data = FigureDataSchema.parse(
          await Bun.file(path.join(dir, dataFile)).json(),
        );

        const figures: Figure[] = [];
        for (const f of sortReadingOrder(data)) {
          if (f.figType === "Table" && !includeTables) continue;
          if (!f.renderURL) {
            logger.warn(`${f.figType} ${f.name} has no rendered image, skipping`);
            continue;
          }
          figures.push({
            name: `${f.figType}${f.name}`,
            data: await Bun.file(f.renderURL).bytes(),
            ref: { figureId: f.name, page: f.page + 1, caption: f.caption },
            text: f.imageText,
          });
        }
        return { extractedFigures: figures };
      } finally {
        await rm(dir, { recursive: true, force: true });
      }
    },
});

// Format of PDFFigures' figure data file (only the fields used here).
const FigureDataSchema = z.array(
  z.object({
    name: z.string(),
    figType: z.enum(["Figure", "Table"]),
    page: z.number().int(), // 0-based
    caption: z.string(),
    imageText: z.array(z.string()).default([]),
    regionBoundary: z.object({ x1: z.number(), y1: z.number() }),
    renderURL: z.string().optional(),
  }),
);

type FigureData = z.infer<typeof FigureDataSchema>[number];

function sortReadingOrder(figures: FigureData[]): FigureData[] {
  return [...figures].sort(
    (a, b) =>
      a.page - b.page ||
      a.regionBoundary.y1 - b.regionBoundary.y1 ||
      a.regionBoundary.x1 - b.regionBoundary.x1,
  );
}
