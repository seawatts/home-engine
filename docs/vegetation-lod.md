# Vegetation level of detail

The original scene used one instanced mesh for every leaf on the site, which prevented effective per-tree frustum culling. The replacement groups leaves by tree and short hedge segment. Each group has separate computed bounding volumes and two geometry levels with identical instance transforms and colors: the original curved leaf, and a two-triangle diamond.

Quality-dependent distance thresholds have hysteresis. Detail changes mark the cached directional shadow map dirty. Diagnostics report active near/far batches and theoretical leaf triangles before camera/frustum culling, not measured whole-frame throughput. The additional instance buffers and draw calls are a trade-off. Both tiers retain the same leaf count and material; this is geometric LOD, not texture impostors or a photogrammetric tree replacement. Compare frame statistics and visual quality on the target iPhone before claiming a speedup.
