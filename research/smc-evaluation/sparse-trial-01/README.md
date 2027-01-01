# Optional sparse-brick extractor experiment — HOLD

For validated v2 field graphs only. Ideal exact arithmetic field operators preserve the 1-Lipschitz property; center-sign pruning of a brick is justified under that ideal bound with a strict separation margin. This implementation uses an empirical floating-point margin and does not establish formally certified numerical bounds for rotations/hypot/cancellation. It evaluates actual boundary samples and crossing-edge values and preserves row-major active-cell traversal. No arbitrary callback support.

Ten predeclared mesh cases matched dense indexed position and index bytes and topology exactly; independent reviewer froze six additional cases pre-candidate, reproduced three exact successful meshes and three isolated failure categories. Independent count accounting matched active/pruned lattice vertices and actual field calls, including brick centers. Ten case reductions ranged 4.23–58.34%; cactus48 117,649→61,461. An ordinary simultaneous-failure case exposed diagnostic precedence difference (dense GRID_ZERO, sparse BOUNDARY_INSIDE): both reject, full error category parity is not established. Baseline n32 cactus fidelity defect is preserved, not solved by sparse extraction. No production default changed.

## Paired CPU observations

Five measured alternating-order pairs after a separate warm pair per fixture; compile+extract timed, byte/topology checks outside timer. Independent arithmetic and all five pinned source hashes per receipt verified.

| Fixture | Dense p50 | Sparse p50 | Median paired change | Sparse faster |
|---|---:|---:|---:|---:|
| Sphere32 | 112.67 ms | 76.97 ms | −31.69% | 4/5 |
| Shell16 | 27.61 ms | 27.59 ms | +12.66% | 1/5 |
| Stool32 | 205.40 ms | 179.87 ms | −41.41% | 3/5 |
| Cactus48 | 577.46 ms | 454.99 ms | −14.14% | 5/5 |

All 20 measured and four warm pairs had exact buffers and topology. Median paired change is **not** the ratio of independent p50s. Thirteen of 20 measured runs faster, seven slower; machine variability significant and results not a universal improvement. CPU only, no real GPU/display frame timing. Joint peak RSS includes both algorithms, warmups and checks, not an algorithm-specific memory measurement. Four fixture timings from one session; do not promote globally.

## Reproduce

Stage sources and original retired trial files together, preserving exact hashes. From research/smc-evaluation:

```sh
work=$(mktemp -d)
cp field-graph-v2.mjs field-mesh.core.mjs resolution-trial-01/field-mesh-resolution-experiment.core.mjs resolution-trial-01/field-mesh-resolution-48-receipt.json blind-trial-01/withheld-object-{plans,receipt}.json sparse-trial-01/*.mjs "$work"/
(cd "$work" && for i in $(seq 0 9); do node field-mesh-sparse-experiment.mjs "$i"; done)
(cd "$work" && for i in $(seq 0 3); do node field-mesh-sparse-timing.mjs "$i"; done)
```

Fresh directory avoids overwriting immutable diagnostic receipts. The aggregated evidence index embeds all 14 parsed receipts and each original receipt's SHA/size; original receipt bytes are retained privately. Current results do not certify safe pruning in floating arithmetic, all invalid-input error ordering, thin features at a coarse sampling grid, arbitrary input, or production readiness.
