# OpenRouter key preflight (not execution authorization)

Refs #25. Official GET /api/v1/key schema: https://openrouter.ai/docs/api/api-reference/api-keys/get-current-key . Key creation/update documentation specifies that a null limit_reset means no recurring reset and include_byok_in_limit controls whether BYOK usage counts.

The isolated metadata adapter accepts only explicitly positive authorized cap and batch reserve in integer microdollars. It rejects unlimited or recurring keys, management keys, missing/invalid balances, keys excluding BYOK usage, oversized configured caps and insufficient conservative headroom. Only numeric limit/headroom/reservation are returned. It makes one fixed-origin metadata GET, not a generation request, and has no CLI entrypoint or integration with the planner yet.

This is not proof of dedicated-key ownership, current provider enforcement, exact billing, or exclusive use. The operator must verify a dedicated capped key, approved spend, no concurrent clients, provider pricing and current billing behavior. Future integration must couple this check with the durable spending ledger before any single paid request and handle ambiguous costs without automatic retry. Default spending remains zero; no key creation, changes, credits, or inference performed.

Fixture-only tests: node --test tests/key-preflight.test.mjs. Run the complete local release gate before merging. No actual provider account credentials or live API responses used.
