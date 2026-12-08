import {
  FlowrAnalyzerBuilder,
  Identifier,
  type NodeId,
} from "@eagleoutice/flowr";
import { PlotCreate } from "@eagleoutice/flowr/dataflow/environments/default-builtin-config";
import path from "node:path";
import { mkdir, rm } from "node:fs/promises";
import { parseArgs } from "node:util";
import { associationRunnableDataset } from "#testbed/index";
import { associationV1Root } from "#experiments/datasets";
import { getIdentifier, reconstructSlice } from "#experiments/analyses/flowr";

const { values } = parseArgs({
  args: Bun.argv.slice(2),
  options: { project: { type: "string" } },
});

const link = [{ type: "link-to-last-call" as const, callName: PlotCreate }];
const scales = [
  "scale_y_continuous",
  "scale_x_continuous",
  "scale_x_discrete",
  "scale_fill_manual",
  "scale_color_manual",
  "scale_fill_gradientn",
  "scale_size",
  // currently only scales used in the dev set. If this is actually a useful signal all ggplot2 scales need to be added
];
const roles = {
  scaleName: scales.map((name) => ({
    package: "ggplot2",
    name,
    argName: "name",
    argIdx: 0,
    resolveValue: true,
    linkTo: link,
  })),
};

// labs(), xlab(), ylab(), ggtitle() (get_labs() only reads labels, so it is left out).
// One category per label key, because a result entry does not say which argument it was read from.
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
const labelRoles = Object.fromEntries(
  Object.entries(labelSources).map(([key, sources]) => [
    `label:${key}`,
    sources.map((source) => ({
      package: "ggplot2",
      ...source,
      resolveValue: true,
      ignoreIf: "arg-missing" as const,
      linkTo: link,
    })),
  ]),
);
const categories = { ...roles, ...labelRoles };

/** missing, or an empty string like `xlab('')` that hides the text instead of setting one */
function isEmptyText(text: string | undefined): text is undefined {
  return text === undefined || /^\s*(''|"")?\s*$/.test(text);
}

type PlotSignal = {
  plot: NodeId;
  functionName: string;
  package: string;
  /** package of every part (addons, device calls); may differ from the root's, e.g. ggrepel on a ggplot */
  partPackages: string[];
  /** every `scale_*` call among the plot's parts, not only the ones in `scales` */
  scaleCalls: string[];
  /** resolved `name` arguments of the scale calls (from the `scaleName` role) */
  scaleNames: string[];
  /** label key (`title`, `x`, `fill`, ...) -> texts from labs()/xlab()/ylab()/ggtitle() linked to the plot */
  labels: Record<string, string[]>;
};

/**
 * flowR qualifies a call with the package it resolves to (attached via `library()` or written `pkg::`).
 * An unqualified name is a function of the packages R attaches on startup, for plots that is `graphics` or `grDevices` (device calls).
 */
function packageOf(id: Identifier): string {
  return Identifier.getNamespace(id) ?? "base";
}

const outDir = path.join(
  import.meta.dir,
  // TODO avoid hardcoding paths
  "..",
  "..",
  "runs",
  "analyses",
  "signals",
);
const analyzer = await new FlowrAnalyzerBuilder()
  .setEngine("tree-sitter")
  .build();

const signals = new Map<string, PlotSignal[]>();

const dataset = associationRunnableDataset({ root: associationV1Root });
for await (const sample of dataset.samples("dev")) {
  if (values.project && sample.id !== values.project) continue;

  analyzer.reset();
  analyzer.addRequest({
    request: "project",
    content: sample.value.input.artifact.path,
  });

  const dependencyResult = await analyzer.query({
    type: "dependencies",
    enabledCategories: ["visualize", ...Object.keys(categories)],
    additionalCategories: Object.fromEntries(
      Object.entries(categories).map(([k, functions]) => [k, { functions }]),
    ),
  });
  const visualizations = dependencyResult.visualize;
  console.log(visualizations);

  const byId = new Map(visualizations.map((v) => [v.nodeId, v]));
  const allParts = new Set(visualizations.flatMap((v) => v.parts ?? []));
  // scaleName entries are reported for every scale call; only those with a value had a name
  const scaleNameById = new Map(
    (dependencyResult.scaleName ?? []).flatMap((t) =>
      isEmptyText(t.value) ? [] : [[t.nodeId, t.value] as const],
    ),
  );

  // plot node id -> label key -> texts. A label call is linked to the plot it is added to.
  const labelsByPlot = new Map<NodeId, Record<string, string[]>>();
  for (const key of Object.keys(labelSources)) {
    for (const entry of dependencyResult[`label:${key}`] ?? []) {
      // an unresolvable label (e.g. a variable) keeps its lexeme so it is still visible
      const text = entry.value ?? entry.lexemeOfArgument;
      if (isEmptyText(text)) continue;
      for (const plot of entry.linkedIds ?? []) {
        const labels = labelsByPlot.get(plot) ?? {};
        (labels[key] ??= []).push(text);
        labelsByPlot.set(plot, labels);
      }
    }
  }

  const plots: PlotSignal[] = [];
  for (const visualization of visualizations) {
    if (
      visualization.nodeId === undefined ||
      allParts.has(visualization.nodeId)
    )
      continue;

    const parts = (visualization.parts ?? [])
      .map((id) => byId.get(id))
      .filter((p) => p !== undefined);
    const scaleParts = parts.filter((p) =>
      getIdentifier(p.functionName).startsWith("scale_"),
    );
    plots.push({
      plot: visualization.nodeId,
      functionName: getIdentifier(visualization.functionName),
      package: packageOf(visualization.functionName),
      partPackages: parts.map((p) => packageOf(p.functionName)),
      scaleCalls: scaleParts.map((p) => getIdentifier(p!.functionName)),
      scaleNames: scaleParts.flatMap((p) => {
        const name = scaleNameById.get(p!.nodeId);
        return name === undefined ? [] : [name];
      }),
      labels: labelsByPlot.get(visualization.nodeId) ?? {},
    });
  }
  signals.set(sample.id, plots);
}

const summary = [...signals].map(([project, plots]) => ({
  project,
  plots: plots.length,
  scaleCalls: plots.reduce((n, p) => n + p.scaleCalls.length, 0),
  plotsWithScales: plots.filter((p) => p.scaleCalls.length > 0).length,
  namedScales: plots.reduce((n, p) => n + p.scaleNames.length, 0),
  plotsWithNamedScale: plots.filter((p) => p.scaleNames.length > 0).length,
  labels: plots.reduce((n, p) => n + Object.values(p.labels).flat().length, 0),
  plotsWithLabels: plots.filter((p) => Object.keys(p.labels).length > 0).length,
}));
console.table(summary);
// Plots are counted by the package of their root call; calls (roots and parts) by their own package,
// so an addon from another package (ggrepel, patchwork, ...) shows up even though its plot is a ggplot.
const packages = [
  ...new Set(
    [...signals.values()].flat().flatMap((p) => [p.package, ...p.partPackages]),
  ),
].sort();
const packageSummary = packages.map((pkg) => {
  const all = [...signals.values()].flat();
  const users = [...signals]
    .filter(([, plots]) =>
      plots.some((p) => p.package === pkg || p.partPackages.includes(pkg)),
    )
    .map(([project]) => project);
  return {
    package: pkg,
    plots: all.filter((p) => p.package === pkg).length,
    calls: all.reduce(
      (n, p) =>
        n + [p.package, ...p.partPackages].filter((x) => x === pkg).length,
      0,
    ),
    projects: users.length,
    usedBy: users.join(", "),
  };
});
console.table(packageSummary);

await mkdir(outDir, { recursive: true });
await Bun.write(
  path.join(outDir, "signals.json"),
  JSON.stringify(
    { summary, packageSummary, plots: Object.fromEntries(signals) },
    null,
    2,
  ),
);
