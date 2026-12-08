import { join } from "node:path";

/**
 * TODO do not use hardcoded paths
 */
export const associationV1Root =
  process.env.ASSOCIATION_V1 ??
  join(import.meta.dir, "..", "..", "..", "thesis", "data", "association_v1");
