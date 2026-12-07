import { join } from "node:path";

/**
 * Root of the association dataset (thesis repo, `data/association_v1`, built with its
 * `run_all.sh`). Override with ASSOCIATION_V1; the default assumes figur and thesis
 * are checked out next to each other.
 */
export const associationV1Root =
  process.env.ASSOCIATION_V1 ??
  join(import.meta.dir, "..", "..", "..", "thesis", "data", "association_v1");
