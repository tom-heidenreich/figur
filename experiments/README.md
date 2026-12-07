# experiments

Compares variants of pipeline stages on a dataset split (via the testbed).

```bash
bun install
bun run index.ts <experiment> [--timeout s]   # experiments: dummy, association
```

An experiment has a base configuration of stages (`Partial<Stages>`) and variants that override some of them.
The given stages run in pipeline order; the outputs of the other stages come from the dataset.
Each variant is stored in `runs/<experiment>/<variant>/<hash>/` (hash of dataset, split, stage ids and params):
`spec.json`, `result.json` (per-case status and evaluation counts, totals), and per case `trace.json` (stage outputs, images omitted) and `evaluation.json`.

## association

Extraction (PDFFigures 2.0) + association on the dev split of `association_v1`; the execution output comes from the dataset.

Prerequisites:
- the dataset built with its `run_all.sh` (thesis repo, `data/association_v1`; override the path with `ASSOCIATION_V1`)
- `../tools/pdffigures2/build.sh` (builds the PDFFigures jar from a pinned commit in Docker) and Java 17+ (override the jar with `PDFFIGURES2_JAR`)

Evaluation (`testbed/src/evaluators/association.ts`) per annotation unit (single-panel figure or panel):
`tp` the expected output was predicted, `wrong` only other outputs, `fn` nothing predicted for an associated unit, `fp`/`tn` something/nothing predicted for a `not_generated` or `no_code_artifact` unit, `unknown` and `partial` units are excluded.
A prediction for a whole figure counts for each of its panels.
precision = tp / (tp + wrong + fp), recall = tp / (tp + wrong + fn), accuracy = (tp + tn) / scored units, extractionRecall = annotated figures found by the extraction / annotated figures.

## extraction

Extraction alone (PDFFigures 2.0, pdf-parse) on the dev split, against the figures listed in the annotation (every figure of the paper with number and page).
Evaluation (`testbed/src/evaluators/extraction.ts`): by figure number, recall = found / annotated figures, precision = found / extracted figures with a number, pageAccuracy = found on the annotated page / found;
by page (also for pdf-parse, which outputs no figure numbers), pageRecall and pagePrecision with min(#annotated, #extracted) matches per page.
Crops aren't evaluated: the annotation has no bounding boxes.
