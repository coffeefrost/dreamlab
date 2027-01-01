# Declarative field graph v2 — quaternion transforms

Reproduce: `node field-graph-v2.test.mjs`.

V1 remains byte-for-byte unchanged. V2 adds explicit normalized xyzw quaternion rotation, uniform scale and translation for full 3D transformations. Strict finite parsed JSON and original bounded tree grammar retained. All 277 supplied checks passed independently, including five mesh rotations with zero listed indexed topology defects and .614–.747% analytic volume error. Separate independent review checked 100 nested X/Y rotation samples against handwritten axes and scale and 40 legacy field/bounds samples matched. Quaternion-sign equivalence also checked.

Conservative rotated enclosure uses numerical padding; exact world-boundary objects may be rejected, even identity rotation. Nested AABBs are conservative, not tight or a certified floating-point interval enclosure. A valid thin CSG wall may disappear below sample resolution; no minimum resulting-feature or meshing-completeness claim. Input is bounded data only. No live browser, prompt semantics, physical motion, or performance superiority established.
