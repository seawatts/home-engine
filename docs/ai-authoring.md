# Local AI authoring (initial offline slice)

Refs #23 and #25. OpenRouter is the only hosted inference provider. Reconstruction, scene packaging and viewer rendering are local. Never put property source images, prompts, credentials, private scenes or intermediate files in Git or public output.

The initial command plans and deduplicates exact text-to-image jobs. It performs **no network requests**, reads no API keys, and produces a redacted estimate. It does not yet implement generation, image edits, live provider integration, pricing discovery, or a provider-side hard cap.

Create a JSON file outside the checkout (illustrative model and price only, not a current quote):

```json
{
  "budgetMicros": 0,
  "reviewedPrices": { "example/image-model": 10000 },
  "jobs": [
    { "model": "example/image-model", "prompt": "Fictional living room, natural daylight" }
  ]
}
```

Run `node scripts/plan-images.mjs /absolute/local/path/plan.json`.
Exit 0 = within planning budget, 2 = exceeds budget, 1 = invalid. One USD is 1,000,000 microdollars. No spending is authorized by a dry-run result. The CLI uses only verified records from its private local cache; caller-provided cache-hit claims are ignored. Use `node --test tests/image-plan.test.mjs tests/image-cache.test.mjs` locally.

OpenRouter documents its direct image endpoint at https://openrouter.ai/blog/tutorials/image-generation/ (inline base64 outputs and optional usage cost). Actual model capability and price must be verified before enabling requests. Estimates alone cannot guarantee provider billing; future execution requires explicit authorization, a dedicated capped key or equivalent verified provider constraint, persistent reservations for uncertain in-flight requests, no retries, and usage reconciliation. Default authorization remains $0. No automatic top-ups or paid calls.

A capture-only reconstruction or generated 2D picture does not meet the epic's AI-generated walkable 3D acceptance criteria.

## Private persistent cache

The cache lives at `~/.cache/home-engine/images-v1`. Create it locally with `mkdir -p ~/.cache/home-engine/images-v1 && chmod 700 ~/.cache/home-engine/images-v1`. The offline planner never creates or writes this directory. Missing cache is a miss; corrupted, unsafe or conflicting records stop planning rather than silently recharging.

The future provider adapter can use `openImageCache().store` (await the cache first and require a non-null instance). Each immutable JSON record binds a request hash to exact image bytes, a content SHA-256, format, provider request ID and actual integer microdollar usage. Records are limited to 16 MiB decoded image bytes, private files, and atomically published without replacement. Signature screening is not a full image decode. Actual provider billing reconciliation, crash-safe reservations before network requests and provider-side caps are still required before inference is enabled. Cache integrity is not a proof of provider provenance against deliberate local tampering. No private inputs or results belong in the public deployment.
