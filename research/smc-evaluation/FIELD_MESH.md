# Bounded implicit-field mesh extraction

This original experimental kernel accepts a trusted, synchronous developer-provided scalar field (negative inside), bounds in finite coordinates and a regular resolution of 2–32. It subdivides each cell into six compatible tetrahedra, samples at grid points and emits indexed Float32 vertices/Uint32 triangle indices. No generated code or prompt handling. No renderer integration.

Reproduce with `node field-mesh.test.mjs` (verified Node 24.24.0).

| Fixture | Grid | Triangles | Approximate volume error | Indexed Euler characteristic |
|---|---:|---:|---:|---|
| Sphere | 16³ | 2,044 | 2.758% | 2 |
| Sphere | 32³ | 8,176 | 0.688% | 2 |
| Hollow shell | 16³ | 5,284 | 0.737% | 2 + 2 |
| Hollow shell | 32³ | 21,280 | 0.185% | 2 + 2 |
| Through-bore sphere | 16³ | 4,860 | 1.950% | 0 |
| Through-bore sphere | 32³ | 19,952 | 0.462% | 0 |

All six had zero boundary edge, nonmanifold edge, winding, vertex-link, degenerate and unused-vertex errors in the tested indexed mesh. Independent edge-map/connected-component review reproduced the topology; six invalid configuration checks and the removed/flipped triangle controls passed. Exact sample values at zero and sampled boundary clipping fail closed. Tested reference fixtures only; possible sub-grid holes or unintended self-intersection remain outside the asserted scope. No mixed-resolution seam proof and no real renderer latency claim. Reported sample CPU timings varied across separate observations; not a fair performance comparison or GPU FPS benchmark.
