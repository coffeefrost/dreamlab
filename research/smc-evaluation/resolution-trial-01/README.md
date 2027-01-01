# Narrow resolution diagnostic — retired cactus trial

The original n32 mesh passed its frozen structural tests, but independent field-vs-mesh checks found an unintended lower branch-to-pot bridge (16/35 sampled false-occupied points, repeated with two opposing rays; signed field positive). The original mesh's Euler characteristic was 0. No planned object geometry or initial pass score was changed.

The separate experimental core changes exactly `MAX_N=32` to `MAX_N=64`; all other source and vertex/triangle caps are unchanged. Predetermined n48 and n64, same input and padded bounds:

| Resolution | Faces | Bytes (mesh buffers) | Euler | Fixed gap points outside |
|---|---:|---:|---:|---:|
| 32 | 22,680 | 408,240 | 0 | 0/2 |
| 48 | 51,308 | 923,568 | 2 | 2/2 |
| 64 | 90,976 | 1,637,592 | 2 | 2/2 |

Independent rereun of n48 matched the mesh statistics exactly and confirmed the two points using an alternate barycentric vertical-ray calculation. Both candidate levels had one component and zero listed indexed topology errors. n48 extraction observed ~0.78s and n64 ~2.10s, peak complete-process RSS ~166/263 MiB respectively (single runs, not a comparative benchmarking claim). Two fixed points were rechecked; not all 16 original discrepancy points. This diagnoses a particular sampling defect, does not prove full topology/geometry fidelity or solve arbitrary thin features. No product default changed.

## Reproduce

From `research/smc-evaluation`:

```sh
work=$(mktemp -d)
cp field-graph-v2.mjs field-mesh.core.mjs blind-trial-01/withheld-object-{plans,receipt}.json resolution-trial-01/*.mjs "$work"/
(cd "$work" && node withheld-visual-gap-diagnostic.mjs && node field-mesh-resolution-experiment.mjs 48 && node field-mesh-resolution-experiment.mjs 64)
```

The resolution runner uses exclusive creation for new receipts; the fresh directory avoids overwriting frozen evidence. Original analytic baseline, planner output and evaluation remain unchanged. Browser/display/GPU behavior not shown.
