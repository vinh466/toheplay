// Pinned Mulberry32 output for fixed seeds: the first draws of nextUint32 from rngFromSeed(seed). Pinned from the
// first run in Node; the rules test proves they are the published algorithm's, and the conformance kit (K10) checks
// them in browsers. A change of algorithm shows here. Spec: docs/architecture/contracts/game-contract.md §9.

export interface RngVector {
  readonly seed: number;
  readonly values: readonly number[];
}

export const MULBERRY32_VECTORS: readonly RngVector[] = [
  { seed: 0, values: [1144304738, 1416247, 958946056, 627933444, 2007157716] },
  { seed: 1, values: [2693262067, 11749833, 2265367787, 4213581821, 4159151403] },
  { seed: 42, values: [2581720956, 1925393290, 3661312704, 2876485805, 750819978] },
  { seed: 2654435769, values: [1541420728, 454851044, 2900350524, 3942498910, 436270539] },
  { seed: 4294967295, values: [3850105811, 813802916, 3073704848, 4054706436, 3630262831] },
];
