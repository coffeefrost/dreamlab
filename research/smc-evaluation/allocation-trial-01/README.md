# Scalar evaluation + dense extraction allocation reduction

Two independently implemented and independently reviewed candidates, original v2 graph / dense mesh files unchanged. No production integration.

- Scalar graph candidate compiles to scalar-coordinate closures rather than per-query temporary coordinate arrays, preserving the same arithmetic and closed validation/grammar. 277 existing checks; 27,951 exact numeric matches across 21 graphs and all three retired planner meshes, plus 32 additional independent values and six query rejections. Custom live JS array iterator behavior is outside parsed-JSON contract.
- Dense allocation candidate reduces per-cell/tet allocations and caches axis coordinates, preserving the identical full lattice sample order, n32 cap, interpolation, edge IDs and winding. Nine exact mesh/sample-call fixtures and eight failure category/order tests passed independently, plus independent anisotropic rotated ellipsoid. No change to geometry semantics, existing cactus n32 defect, or sub-grid completeness.

## Four-way measured comparison

A: v2 + dense. B: scalar + dense. C: v2 + allocation-reduced dense. D: scalar + allocation-reduced dense.

| n32 fixture | A median ms | B median ms | C median ms | D median ms | D vs A median paired reduction |
|---|---:|---:|---:|---:|---:|
| Sphere | 125.65 | 102.26 | 128.90 | 60.81 | 37.63% |
| Stool | 195.12 | 104.66 | 172.14 | 75.21 | 59.87% |
| Ladder | 267.27 | 124.42 | 267.95 | 91.21 | 65.07% |
| Cactus | 165.86 | 128.27 | 132.43 | 104.48 | 50.51% |

Four single-case processes. One separate warm cycle, then five measured cycles with predeclared rotating algorithm order; compile+extract timing, output equality checked outside timer. All 80 measured executions (20 cycles) and 16 warm executions (4 cycles) exactly matched typed buffers and topology; 35,937 field calls each. D faster than A in all 20 measured cycles. Independent audit recomputed statistics, hashes and order. **Cactus was resumed in a separate cloud session after an interrupted first attempt**; old three receipts preserved, no other rerun, no cross-session pooling. Median paired changes differ from ratios of separate medians. C alone mixed; no general standalone speed guarantee. Joint peak process RSS includes all four combinations and checks, not independent memory measurements. These finite CPU fixture observations do not establish arbitrary object performance, real device FPS, geometry correctness, causal estimates or production readiness.

## Reproduce

From research/smc-evaluation stage exact files in a fresh local directory:

```sh
work=$(mktemp -d)
cp geometry-oracle.mjs field-graph.mjs field-graph-v2.mjs field-mesh.core.mjs blind-trial-01/withheld-object-{plans,receipt}.json allocation-trial-01/*.mjs "$work"/
(cd "$work" && node field-graph-v3-scalar.test.mjs && node --test field-mesh-dense-alloc.test.mjs)
(cd "$work" && for i in $(seq 0 3); do node field-mesh-factorial-timing.mjs "$i"; done)
```

The evidence index embeds all five parsed receipts and their original hashes/byte sizes. New receipts use exclusive creation; stage into a fresh directory. Timing harness, reference data, and exact code pinned in private evidence archive. No public image included.
