import { z } from "zod";
import path from "node:path";
import {
  FlowrAnalyzerBuilder,
  type FlowrAnalyzer,
  type NodeId,
  type SlicingCriterion,
} from "@eagleoutice/flowr";
import { PlotCreate } from "@eagleoutice/flowr/dataflow/environments/default-builtin-config";
import { defineVariant } from "#core/stages/variant";
import type { Figure, FigurePair } from "#core/domain/figure";
import type { Logger } from "#core/utils/logger";

export const ggplot2LabelAssociation = defineVariant({
  id: "association/ggplot2-label",
  params: z.object({
    minScore: z.number().min(0).max(1).default(0.5),
    minTokenLength: z.number().int().positive().default(2),
  }),
  create:
    ({ minScore, minTokenLength }) =>
    async ({ input, s1, s2 }, { logger }) => {
      const analyzer = await new FlowrAnalyzerBuilder()
        .setEngine("tree-sitter")
        .build();
      analyzer.addRequest({ request: "project", content: input.artifact.path });

      const labels = await labelsByPlot(analyzer);
      const published = s1.extractedFigures.map((figure) => ({
        figure,
        words: publishedWords(figure, minTokenLength),
      }));
      const scripts = new Map<number, string>();

      const pairs: FigurePair[] = [];
      for (const generatedFigure of s2.generatedFigures) {
        const tokens = await generatedTokens(
          analyzer,
          input.artifact.path,
          generatedFigure,
          labels,
          scripts,
          minTokenLength,
          logger,
        );
        if (tokens.size === 0) {
          logger.info(
            `${generatedFigure.name}: no label texts, not associated`,
          );
          continue;
        }

        const scored = published
          .map(({ figure, words }) => {
            const matched = [...tokens].filter((t) => words.has(t)).length;
            return { figure, matched, score: matched / tokens.size };
          })
          .filter((s) => s.matched > 0 && s.score >= minScore)
          .sort((a, b) => b.score - a.score || b.matched - a.matched);
        logger.debug(
          generatedFigure.name,
          [...tokens],
          scored.map((s) => `${s.figure.name}: ${s.score.toFixed(2)}`),
        );

        const [best, second] = scored;
        if (!best) {
          logger.info(
            `${generatedFigure.name}: no published figure matches its labels`,
          );
          continue;
        }
        if (
          second &&
          second.score === best.score &&
          second.matched === best.matched
        ) {
          logger.warn(
            `${generatedFigure.name}: labels match ${best.figure.name} and ${second.figure.name} equally, not associated`,
          );
          continue;
        }
        pairs.push({ publishedFigure: best.figure, generatedFigure });
      }
      return pairs;
    },
});

// Label sources: labs() per key, plus xlab(), ylab(), ggtitle().
const labsKeys = [
  "title",
  "subtitle",
  "caption",
  "tag",
  "alt",
  "alt_insight",
  "label",
  "x",
  "y",
  "colour",
  "color",
  "fill",
  "size",
  "shape",
  "linetype",
  "alpha",
];
const labelSources: Record<
  string,
  { name: string; argName: string; argIdx?: number }[]
> = Object.fromEntries(
  labsKeys.map((key) => [key, [{ name: "labs", argName: key }]]),
);
labelSources.x!.push({ name: "xlab", argName: "label", argIdx: 0 });
labelSources.y!.push({ name: "ylab", argName: "label", argIdx: 0 });
labelSources.title!.push({ name: "ggtitle", argName: "label", argIdx: 0 });
labelSources.subtitle!.push({
  name: "ggtitle",
  argName: "subtitle",
  argIdx: 1,
});

const link = [{ type: "link-to-last-call" as const, callName: PlotCreate }];
const labelCategories = Object.fromEntries(
  Object.entries(labelSources).map(([key, sources]) => [
    `label:${key}`,
    {
      functions: sources.map((source) => ({
        package: "ggplot2",
        ...source,
        resolveValue: true,
        ignoreIf: "arg-missing" as const,
        linkTo: link,
      })),
    },
  ]),
);

type Label = { nodeId: NodeId; plots: readonly NodeId[]; text: string };

/** Every label call with a statically resolved text, with the plots it is linked to. */
async function labelsByPlot(analyzer: FlowrAnalyzer): Promise<Label[]> {
  const result = await analyzer.query({
    type: "dependencies",
    enabledCategories: Object.keys(labelCategories),
    additionalCategories: labelCategories,
  });
  return Object.keys(labelCategories).flatMap((category) =>
    (result[category] ?? []).flatMap((entry) =>
      // unresolved texts (e.g. variables) are left out: their lexeme isn't in the figure
      entry.value === undefined || entry.nodeId === undefined
        ? []
        : [
            {
              nodeId: entry.nodeId,
              plots: entry.linkedIds ?? [],
              text: entry.value,
            },
          ],
    ),
  );
}

/** Label tokens of the plots in the backward slice of the generated figure's print. */
async function generatedTokens(
  analyzer: FlowrAnalyzer,
  artifactPath: string,
  figure: Figure,
  labels: Label[],
  scripts: Map<number, string>,
  minTokenLength: number,
  logger: Logger,
): Promise<Set<string>> {
  const m = /^(\d+)_(\d+)$/.exec(figure.name);
  if (!m) {
    logger.warn(`${figure.name}: not named <script>_<marker>, skipping`);
    return new Set();
  }
  const scriptIndex = Number(m[1]);
  const marker = m[2]!;

  let script = scripts.get(scriptIndex);
  if (script === undefined) {
    script = await scriptOf(artifactPath, scriptIndex);
    scripts.set(scriptIndex, script);
  }
  const lines = (await Bun.file(path.join(artifactPath, script)).text()).split(
    "\n",
  );
  const line = lines.findIndex((l) => l.includes(`analyzer out ${marker}:`));
  if (line < 0) {
    logger.warn(`${figure.name}: marker ${marker} not found in ${script}`);
    return new Set();
  }

  const escaped = script.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const { slice } = await analyzer.query({
    type: "static-slice",
    criteria: [`${line + 1}@print(/${escaped}$)` as SlicingCriterion],
    noReconstruction: true,
  });
  const inSlice = (id: NodeId) => slice.result.has(id);

  return new Set(
    labels
      .filter((l) => inSlice(l.nodeId) || l.plots.some(inSlice))
      .flatMap((l) => tokenize(l.text, minTokenLength)),
  );
}

/** The R script `run<i>.sh` runs (`SCRIPT=${1:-"<script>"}` in ssoc-data). */
async function scriptOf(
  artifactPath: string,
  scriptIndex: number,
): Promise<string> {
  const run = await Bun.file(
    path.join(artifactPath, `run${scriptIndex}.sh`),
  ).text();
  const m = /SCRIPT=\$\{1:-"([^"]+)"\}/.exec(run);
  if (!m) throw new Error(`run${scriptIndex}.sh names no script`);
  return m[1]!;
}

/**
 * Tokens of the published figure's words. Words split by the PDF's text layer
 * (e.g. rotated axis labels come out in fragments) are also matched across fragments,
 * through the concatenation of all words.
 */
function publishedWords(figure: Figure, minTokenLength: number) {
  const words = figure.text ?? [];
  const tokens = new Set(words.flatMap((w) => tokenize(w, minTokenLength)));
  const joined = words.map(normalize).join("");
  return {
    has: (token: string) =>
      tokens.has(token) || (token.length >= 4 && joined.includes(token)),
  };
}

function normalize(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "");
}

function tokenize(text: string, minTokenLength: number): string[] {
  return text
    .split(/[^\p{L}\p{N}]+/u)
    .map(normalize)
    .filter((t) => t.length >= minTokenLength);
}
