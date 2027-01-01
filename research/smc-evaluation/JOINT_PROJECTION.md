# Generic single-joint kinematic control (research)

This is not dynamics, collision detection, manufacturing-grade mechanics, or a multi-joint constraint solver.

`projectJoint(graph,{schema:1,jointId,reference:"input-zero-pose",value})` is an opt-in absolute pose projection for a single explicit fixed, revolute or prismatic joint. The moved part must be a direct leaf child of its parent part. It requires aligned world anchors and zero within declared motion range. Closed loops, multi-joint, invalid reference, unsupported hierarchy and out-of-range commands rejected. Projected graph is separately schema-validated and world anchor residual checked (1e-6 m tolerance). The unrelated parts and input graph remain unchanged.

The pure projector trusts the caller's declared zero reference. Anchor coincidence alone cannot identify if an already rotated pose is falsely attested as zero. `createJointController(zeroReferenceGraph,jointId)` clones and freezes the initial reference inside its closure, always projects absolute values from that same original reference, clones accepted snapshots, and retains last accepted state when rejection occurs. It prevents accidental accumulated commands within a session, not malicious or mistaken initial reference attestation. Near-coincident input can snap within tolerance even at zero/fixed; initial controller snapshot is canonical accepted zero, not an assertion of original byte reversibility.

Reproduce from this directory:
```sh
node assembly-projection.test.mjs
node assembly-joint-controller.test.mjs
```
Projection: 21 scenario groups passed independent rerun; independent nested translated/rotated parent analytical test also passed (anchor residual approximately 2.22e-16m). Controller test passed independent rerun, including repeated same angle idempotency, return to canonical zero, rollback of invalid commands, mutation isolation, fixed/prismatic motions. Existing validator and anchor oracle unchanged. Pose alignment does not establish clearance, collision, load, stability, actual hardware, or physics feasibility.
