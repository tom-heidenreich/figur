import type { Identifier } from "@eagleoutice/flowr";
import type { StaticSliceResult } from "@eagleoutice/flowr/queries/catalog/static-slice-query/static-slice-query-format";

export function reconstructSlice(sliceResult: StaticSliceResult): string {
  const code = sliceResult.reconstruct?.code;
  if (!code) return "";
  if (Array.isArray(code)) return code.join("\n");
  return code;
}

export function getIdentifier(id: Identifier): string {
  if (Array.isArray(id)) return id[0];
  return id;
}
