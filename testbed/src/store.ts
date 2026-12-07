import { mkdir } from "node:fs/promises";
import { dirname} from "node:path";
import { type Trace } from "@figur/core";

export async function writeJson(path: string, value: unknown): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  await Bun.write(path, JSON.stringify(value, omitBinary, 2) + "\n");
}

// Figure data (images) would otherwise be written as arrays of numbers
function omitBinary(_key: string, value: unknown): unknown {
  if (value instanceof Uint8Array) return `<${value.byteLength} bytes>`;
  if (
    typeof value === "object" &&
    value !== null &&
    "type" in value &&
    value.type === "Buffer" &&
    "data" in value &&
    Array.isArray(value.data)
  )
    return `<${value.data.length} bytes>`; // Buffer#toJSON runs before the replacer
  return value;
}

// Error objects don't survive JSON.stringify
export function serializeTrace(trace: Trace): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [stage, record] of Object.entries(trace)) {
    if ("error" in record) {
      const { name, message, stack } = record.error;
      out[stage] = { ...record, error: { name, message, stack } };
    } else {
      out[stage] = record;
    }
  }
  return out;
}
