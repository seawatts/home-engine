# Engineering roadmap

- [ ] Foundation: complete module boundaries, dependency lockfile, CI, device smoke tests, property package isolation, benchmark captures.
- [ ] Asset pipeline: approved licensed scans and GLB models, hashed same-origin assets, KTX2/Meshopt conversion and LODs.
- [ ] Lighting: ambient occlusion, contact shadows, local probes, baked day/night indirect lightmaps and invalidation.
- [ ] Architecture: measured geometry and photo-matched millwork, fixtures, stairs, furnishings, exterior.
- [ ] Environment: terrain, water, vegetation, atmospheric scattering, geographic sun.
- [ ] Capture: property packages from plans, LiDAR, overlapping photos, registered meshes and splats.
- [ ] Cinematic: progressive path tracing with device capability gates.

Targets (not measured): 60 FPS performance mode, 30+ FPS ultra mode. Track frame time, draw calls, triangles, texture memory and visual comparisons. Keep changes scoped, test before merge, retain rollback. No AI renovation UI; chat-driven edits to data packages.
