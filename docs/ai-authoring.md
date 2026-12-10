# Local AI authoring (initial offline slice)

Refs #23 and #25. OpenRouter is the only hosted inference provider. Reconstruction, scene packaging and viewer rendering are local. Never put property source images, prompts, credentials, private scenes or intermediate files in Git or public output.

The initial command plans and deduplicates exact text-to-image jobs. It performs **no network requests**, reads no API keys, and produces a redacted estimate. It does not yet implement generation, image edits, persistent cache writes, pricing discovery, or a provider-side hard cap.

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
Exit 0 = within planning budget, 2 = exceeds budget, 1 = invalid. One USD is 1,000,000 microdollars. No spending is authorized by a dry-run result. The CLI deliberately ignores caller-provided cache-hit claims. Use `node --test tests/image-plan.test.mjs` locally.

OpenRouter documents its direct image endpoint at https://openrouter.ai/blog/tutorials/image-generation/ (inline base64 outputs and optional usage cost). Actual model capability and price must be verified before enabling requests. Estimates alone cannot guarantee provider billing; future execution requires explicit authorization, a dedicated capped key or equivalent verified provider constraint, persistent reservations for uncertain in-flight requests, no retries, verified cache and usage reconciliation. Default authorization remains $0. No automatic top-ups or paid calls.

A capture-only reconstruction or generated 2D picture does not meet the epic's AI-generated walkable 3D acceptance criteria.
