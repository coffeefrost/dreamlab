# SMC independent evaluation tools

Exploratory, dependency-free JavaScript. This folder does not yet integrate any prompt model, game runtime, or physics solver. These tests are reproducible reference checks, not evidence of a live game or a general-purpose generation breakthrough.

Run from this directory with Node.js 24 or compatible modern Node:

```sh
node assembly-validator.test.mjs
node geometry-oracle.test.mjs
node --test stream-evidence.test.mjs
```

Observed on Linux x86_64, Node v24.24.0, 2027-01-01:
- Assembly schema: 19 cases passed. Peer review added minimum dimensions, max hierarchy depth and conservative global extent bounds. This is a **structural** validator only, for bounded JSON parsed by caller. It does not prove matching world-space joint anchors, physical function, collision clearance, mesh validity, feasibility of closed kinematic loops, or arbitrary object generation. Duplicate raw JSON keys are not detected after parsing. Proposed dimensions are metres, local position relative to parent, rotation xyzw, joint anchors part-local, axis part A local, angular limits radians. Max 128 parts, 192 joints, 32 nodes per hierarchy chain, extents 1e-5 to 20 m, conservative 100 m world radius. Limited generic shapes are fixture interchange, not a final expressive language.
- Geometry oracle: 35 analytic checks passed on a separate local reference evaluator. Two deliberate faults detected in the committed self-test; separate peer review also caught incorrect rotation, scaling and omitted cavity. Point values assume the frozen analytic CSG/blend definitions and uniform scaling, not any particular general field or true distance everywhere. No topology/mesh proof.
- Streaming evidence: 12 synthetic trace cases passed. Validates order, stage/revision, stale event handling, visible-pixel bookkeeping and terminal marker. Source-provided evidence and counts are unverified; nonzero reported pixels do not independently prove that a real render occurred. No measured renderer latency or GPU speed. Completion marker is terminal in this trace schema. If frame observation is absent it remains null. Do not count a trace without visible frame as evidence of visible completion.

## Integration gate
Obtain externally supplied prototype source with provenance and license; review it before any execution and adapt its trusted declarative output to the proposed schema/oracle. Keep withheld generalization experiments independent of prompt implementation. Use real, instrumented render captures with device/backend details, frozen tolerances, and negative cases before claiming results. Preserve main and existing game. 

## Additional independently checked experiments

- `node field-mesh.test.mjs`: six actual indexed-mesh topology fixtures at 16³ and 32³, six rejected configurations, two detected damaged-mesh controls. See [FIELD_MESH.md](FIELD_MESH.md). This is a trusted developer-field extractor, not an arbitrary prompt decoder or renderer.
- `node assembly-anchor-oracle.test.mjs`: nine geometric test groups passed, five additional independent probes passed (mixed-axis quaternion composition/sign equivalence, loop edge order, and rotated prismatic alignment). Reports world-space anchor distances, axial/transverse offset and a closed-loop-unverified flag. A noncoincident prismatic anchor can represent valid displacement. The closing-joint list is an order-dependent spanning-forest witness, not all loop edges. Joint B axis, fixed relative orientation, collisions, limits/zero references, dynamics and physical feasibility are not certified.
