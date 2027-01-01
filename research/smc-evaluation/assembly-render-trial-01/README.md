# Assembly Render Trial 01 — private, source-only

An isolated CPU research trial, not a production release. No downloaded assets,
generated meshes, dependencies, API keys, or browser files. All imported
application modules are vendored here at the original relative paths, unchanged.
Node.js v24.24.0 was used; other versions/platforms are unverified.

## Reproduce offline

In a freshly extracted directory, verify the manifest and run:
```sh
sha256sum -c SHA256SUMS
node --version
node --test assembly-render-demo/assembly-render.test.mjs
```
The test writes `assembly-render-demo/assembly-render-receipt.json` exclusively;
use a fresh extraction for each run. The original frozen receipt is preserved
under `evidence/original-assembly-render-receipt.json`. This package also
contains a separately produced verification receipt in `evidence/`, never
overwriting the original. Peak RSS can vary; geometry hashes, part IDs, counts,
pose observations and assertions should be the same. No installation or network
access is needed. No timeout/quantity promise beyond this fixed test.

## Dependency map

- assembly-render-demo/assembly-render.core.mjs: validator, joint controller,
  anchor oracle, scalar graph, dense allocation extractor.
- assembly-joint-controller.mjs: validator and projector.
- assembly-projection.mjs: validator and anchor oracle.
- assembly-anchor-oracle.mjs: validator.
- assembly-render-demo/assembly-render.test.mjs: bridge, original dense
  inspector and Node standard modules.
- Field graph, dense extractor, original inspector and validator are standalone.

Manifest pins every exact source, including the transitive projector and
original baseline inspector, docs and both receipts.

## Scope and known limits

Validation/geometry/CPU-buffer evidence only. Generic local box, sphere,
Y-cylinder and Y-capsule descriptors, up to eight parts; capped 16/32 grids
and aggregate local mesh cache, not a total process-memory guarantee.
One direct-leaf joint, declared zero reference; no physics, collisions,
closed-loop solver, arbitrary object semantics, text compiler, browser,
rendering, actual GPU timing or live AI. Local mesh hashes remain unchanged
during the tested hinge and slide poses; world positions are numeric CPU
transforms. Tiny unsupported extents fail rather than enlarge. Fixed regular
sampling can miss thin features; exact-zero, bounds, and resource conditions
can reject. Not universal topology/fidelity, runtime safety or portability proof.
