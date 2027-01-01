# Semantic Matter Compiler — research checkpoint (2027-01-01)

Status: exploratory research, not an implemented feature or a claim of a breakthrough. This branch is deliberately separate from the current game. No external model weights, dependency changes, runtime permissions, or API credentials are included.

## Hypothesis

A persistent typed assembly graph can connect prompt semantics to mathematical geometry, material intent, and physical behavior. The graph is authoritative; generated meshes are replaceable render artifacts. A bounded, validated graph language can support arbitrary combinations of primitives and operators without an object-category template library. A prompt-to-graph model is separate from deterministic geometry and simulation, so success of either layer can be measured independently.

## Three independently researched lanes

### Geometry

- [Fidget](https://github.com/mkeeter/fidget) (MPL-2.0): Rust implicit fields, interval evaluation, gradients and adaptive mesh extraction; WASM interpreter is available, native SIMD JIT isn't available in WASM. Experimental, not a prompt engine. [API docs](https://docs.rs/fidget/latest/fidget/).
- [Tessellation](https://github.com/larsbrubaker/tessellation) is a smaller MIT/Apache-licensed candidate with a [WASM demo](https://larsbrubaker.github.io/tessellation/). Do not assume production capability.
- [ShapeAssembly](https://github.com/rkjones4/shapeAssembly) and [CAPRI-Net](https://fenggenyu.github.io/capri.html) illustrate symbolic editability and CSG reconstruction, but not category-free text-to-functional-object generation. Verify dataset/weight/code licenses independently; [Text2CAD](https://github.com/SadilKhan/Text2CAD/blob/main/LICENSE) uses noncommercial terms. Do not incorporate these weights into a commercial product.

Proposed minimum: finite DAG of explicit operators and transforms per editable part. Use smooth unions where appropriate and hard subtraction for functional holes. Avoid global fusion of parts that need to move independently. Existing mesh-based rendering is a useful output path, not the authoritative structure.

### Constraints and simulation

- [CadQuery assemblies](https://cadquery.readthedocs.io/en/stable/assy.html) and [CadQuery license](https://github.com/CadQuery/cadquery/blob/master/LICENSE): possible offline parametric B-rep experiment; solver may yield local/underconstrained solutions. Underlying [OCCT licensing](https://occt3d.com/dev/doc/overview/html/occt_public_license.html) requires separate review before distribution.
- [Rapier JS joints](https://rapier.rs/docs/user_guides/javascript/joints/) and [rigid bodies](https://rapier.rs/docs/user_guides/javascript/rigid_bodies/): CPU/WASM joint physics (Rapier Apache-2.0); use its current maintained source, not archived JS repo.
- [MuJoCo](https://github.com/google-deepmind/mujoco) is a possible independent CPU simulator for validation, not another mandatory engine.

Use explicit stable part IDs, dimensions/units, connector frames, joint types, degrees of freedom and limits. Solve geometry, tessellate per part, then test declared intended motion in simulation. Require edits, attach/detach, and save/load to be atomic; invalid attachments must leave prior state unchanged. A low residual alone is not evidence of physical function.

### Progressive streaming

- [isosurface](https://github.com/mikolalysenko/isosurface) (MIT) provides JavaScript surface nets and marching cubes.
- [Three.js dynamic geometry](https://threejs.org/manual/pages/how-to-update-things.html) and [BufferAttribute](https://threejs.org/docs/pages/BufferAttribute.html) provide bounded geometry buffers and update ranges.
- [Transferable objects](https://developer.mozilla.org/en-US/docs/Web/API/Web_Workers_API/Transferable_objects) enable worker-to-render transfer without unnecessary copies.
- [OpenVDB](https://github.com/AcademySoftwareFoundation/openvdb) provides ideas for sparse grids; the [NanoVDB FAQ](https://github.com/AcademySoftwareFoundation/openvdb/blob/master/doc/nanovdb/FAQ.md) notes fixed topology despite mutable values. [Transvoxel](https://transvoxel.org/) addresses mixed-resolution mesh seams; implementation licenses need independent checking.

Use sparse bounded field bricks on a shared integer lattice, revision IDs, dirty-brick remeshing in workers, cancellation, coarse silhouette first, then atomic mesh replacement. Verify same-resolution seams before mixed-resolution work. Keep renderer responsive during refinement. A first nonempty raster frame is different from first field/mesh availability; distinguish native runtime from software-renderer proxy.

## Test contract (proposed; not yet run)

1. Freeze evaluator and safe withheld prompts independently *before* generation. Suggested test families: rounded enclosure with hinge, organizer with slide/stop, two-link adjustable reading light/cradle, hollow irregular organic volume, curved handle attached to an unrelated body. Actual withheld wording/dimensions must not appear in generation instructions.
2. Test geometry finite values, inside/outside points, holes open at two resolutions, required attachment continuity, winding and watertightness where intended. Measure errors and count rejected invalid graphs.
3. Simulate fixed-step intended hinge/slide/other motion; report limits, clearance, unintended overlaps, numerical tolerances and maximum residual. Exercise topology and connector changes, not only poses.
4. Resize a component, verify dependent connectors, unaffected part IDs/geometry, undo/redo, reattach, compatible cross-object recombination, invalid attachment atomicity, save/load. Report failed cases; don't silently repair after inspecting withheld tests.
5. Compare identical input/replay against monolithic and staged geometry outputs. Record first accepted graph fragment, first semantically valid visible part, first nonempty raster, completion, p50/p95 mesh and frame times, CPU memory, geometry counts, seam/quality errors and cancellation. Data must identify CPU/device/browser/backend. CPU software-raster proxies do not establish GPU or real-device FPS.
6. Bound graph size, depth, mesh limits, memory, time and input types. No execution of arbitrary generated code. Keep old source and accepted results restorable.

## Implementation boundary

Independent evaluator and geometry/physics/streaming experiments belong on separate branches. Prompt-to-graph implementation is separate; accept only source and tests that can be reproduced. Record external code origin, license and version before integration. Do not claim arbitrary imagination, real-time graphics, novelty, manufacturing-grade simulation, or superiority until evidenced by appropriate withheld tests.

The first milestone is an editable nontrivial assembly that can be generated, shown, manipulated, disassembled and recombined through generic graph operations — not a new architecture slide deck.
