# Floor-scoped and proximity asset streaming

Detailed glTF requests are tagged with their owning floor. A two-slot scheduler only starts jobs on currently visible floors, including both floors during stair traversal. In-flight requests finish rather than being cancelled on navigation, and concurrent requests share decoded source resources. Failed loads preserve the stand-ins. During walking, nearby jobs are prioritized and distant instances evict to their stand-ins; the last lease releases the source. Overview still eagerly loads visible floors.

Walking quality policies (meters, horizontal distance to the instance origin):

| Quality | Load radius | Retain radius |
| --- | ---: | ---: |
| Performance | 4 | 6 |
| Balanced (default) | 6 | 9 |
| Ultra | 8 | 12 |

Changing graphics quality re-evaluates streaming immediately, including when standing still. The retention band avoids repeatedly decoding near a boundary. The read-only diagnostics expose the selected streaming quality and counts. These are initial tuning values, not measured device budgets. This is distance-based instance selection, not geometric model LOD or portal visibility; static structures and materials are unaffected.

Regression coverage includes floor changes, concurrency, proximity, eviction, quality changes and late decode completion. The new quality tests are authored but not executed in the unavailable local checkout. Real-device memory, frame time, and visual pop-in measurements remain necessary.
