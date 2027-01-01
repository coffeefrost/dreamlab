# Retired blind trial 01 — language-to-geometry experiment

Three fixed natural-language prompts and coordinate-based semantic acceptance criteria were prepared by an independent evaluator before an isolated model was given the prompts and generic graph grammar only. The planner's original combined JSON had one extra closing brace; the planner removed that syntax typo only. Therefore **raw strict JSON first-pass was not successful**. The evaluated corrected data is preserved unmodified, and all three object cases passed the predetermined evaluator. Independent rerun reproduced all non-timing results. This trial is now public/retired; never reuse it as a fresh withheld test. No Grok source or user data is included.

| Object | Sign samples | Attachment paths / sampled points | Bounds | Triangles at n32 | Indexed Euler |
|---|---:|---:|---:|---:|---:|
| Stool | 16/16 | 4/4; 72/72 | 6/6 | 26,432 | 2 |
| A-frame ladder | 22/22 | 10/10; 212/212 | 6/6 | 21,208 | -4 |
| Cactus in planter | 17/17 | 3/3; 67/67 | 6/6 | 22,680 | 0 |

All meshes had one connected component, positive approximate signed volume and zero listed indexed topology errors. The gate measures only sampled geometry/bounding boxes, does not certify physical function or visual fidelity. **Quality hold:** cactus's left arm and pot were spuriously joined at n32. Independent ray checks found 16/35 false occupied samples in the narrow gap; analytic field positive. At the final cactus exterior point, 0.04999999999999993 reflects binary floating-point rounding of approximately 0.05; frozen general 0.035 margin passes. Do not conceal the mesh failure or relax frozen criteria. Ladder and stool also have coarse visual edges. No game renderer or live AI integration demonstrated; model-to-JSON relay followed by deterministic compilation is proven only for these bounded examples.

## Reproduce without changing evaluator hash

From the parent `research/smc-evaluation` directory, stage the original adjacent dependencies and retired evaluation source in a fresh local directory:

```sh
work=$(mktemp -d)
cp field-graph-v2.mjs field-mesh.core.mjs blind-trial-01/withheld-object-eval.mjs blind-trial-01/withheld-object-plans.json "$work"/
(cd "$work" && node withheld-object-eval.mjs withheld-object-plans.json > receipt.json)
```

Compare all non-timing receipt fields; elapsed CPU time varies. Exact evaluated JSON SHA-256 147e8ddad272dc77fdb12d606adb3c9ac3230c89aecc40c58ae7a57244d59639. Frozen evaluator SHA-256 ed277e750d0679b4617c7d4f905cc0d79e1508c643513919dec7e0d6a5d4a852. Original receipt SHA-256 6b122b824c523bee5b46cc0ca0cfd3d52a91eaba411dd575d93b1fca1311f84c.

## Prompts (after test; retired)

Coordinates x left/right, y vertical/up, z front/back; units arbitrary. Objects rest at y=0; no ground included.

1. Make a small four-legged wooden step stool. Its rectangular flat top is 3 units wide and 2 units deep, centered at height y=1.7, about 0.3 thick. Four sturdy separate legs are centered around x=±1.1, z=±0.65, reaching the underside from ground with about 0.36 thickness. The space under the top is open so you can see through it from either direction. Make it one connected object, not a solid block.
2. Make an open A-frame stepladder, standing 2.7 units tall, about 2 units wide. Two front rails and two rear rails lean inward from feet at x=±0.85, z=±1.0 at ground toward the top at z≈0, keeping their left/right spacing. Make each rail about 0.26 thick. Three front steps cross the width at y=0.7, 1.4, 2.1, approximately z=-0.77, -0.54, -0.30 respectively; each is about 0.25 thick. A short solid top cap connects front and rear at y=2.55. The spaces between steps and under the A-frame remain visibly open. All rails and steps must join into one connected ladder.
3. Make a small desk cactus in a round planter, centered at x=z=0. The planter is about 1.8 wide and 0.8 tall, resting on ground, with a solid visible base. A rounded upright cactus trunk grows from the planter at x=z=0 to y≈2.6, about 0.7 wide. Its right arm extends sideways at y≈1.4, turns upward at x≈0.75 to y≈2.2, and its left arm extends sideways at y≈1.05, turns upward at x≈-0.75 to y≈1.85. Arms about 0.35 wide, joined smoothly to trunk, with open air gaps between the upright trunk and each upward arm. Both arms and trunk visibly attach to the planter. No separate decoration, no ground plane.
