# Isolated assembly render bridge

A validated assembly's generic box/sphere/cylinder/capsule full local extents
are mapped to local field descriptors. The Z-axis graph cylinder/capsule
is rotated -90° around X for the assembly Y axis. Capsule end-center segment
half-length = (full Y extent - full diameter)/2, supported by the assembly
validator's Y>=diameter contract. Smaller extents that the field compiler
doesn't accommodate are rejected; no silent enlargement.

Two meshes (16/32) per part are created at initialization, with fixed padded
local boxes, up to eight parts and aggregate cached mesh caps. Output is local
and world-position indexed buffers, not renderer or browser evidence. The
existing single-joint controller/anchor oracle are used unchanged; only
direct-leaf single-joint reference motions are supported, no collision,
dynamics, closed-loop solver or freedom to move arbitrary assemblies. Pose
updates transform existing per-part local vertices; no re-meshing. Buffer
copies protect private cache against caller mutation. Tests below establish
finite scoped geometry/transform behavior, not safety certification.
