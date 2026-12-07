import type { RunSpec } from "#testbed/run";

export function hashRunSpec<G>(spec: RunSpec<G>) {
  const hasher = new Bun.CryptoHasher("md5")
    .update(spec.dataset.name)
    .update(spec.dataset.version)
    .update(spec.split);
  for (const [name, stage] of Object.entries(spec.stages))
    hasher.update(name).update(stage.id).update(JSON.stringify(stage.params ?? {}));
  return hasher.digest("hex");
}
