import type { Split } from "#testbed/dataset";

/**
 * Passes through only the elements belonging to `split`.
 *
 * Assignment is deterministic per element: `md5(seed + key(element))` is mapped
 * to [0, 1) and the element is in "dev" iff that value is < `devRatio`. This
 * keeps the split stable regardless of element order and when elements are
 * added to or removed from the dataset.
 */
export class DevEvalSplitter<T> extends TransformStream<T, T> {
  constructor({
    devRatio,
    seed,
    split,
    key,
  }: {
    devRatio: number;
    seed: string;
    split: Split;
    key: (element: T) => string;
  }) {
    if (devRatio < 0 || devRatio > 1)
      throw new RangeError("devRatio must be between 0 and 1");
    super({
      transform(element, controller) {
        const isDev = hashToUnitInterval(seed, key(element)) < devRatio;
        if ((split === "dev") === isDev) controller.enqueue(element);
      },
    });
  }
}

function hashToUnitInterval(seed: string, value: string): number {
  const digest = new Bun.CryptoHasher("md5")
    .update(seed)
    .update("\0")
    .update(value)
    .digest();
  return digest.readUInt32BE(0) / 2 ** 32;
}
