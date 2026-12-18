# Torque

An AI agent for fleet maintenance that can't change anything on its own.

You describe a problem the way a driver or tech would ("DVIR on Bus 14: grinding front brakes, pulls left"). The agent reads the unit's records with read-only tools and hands back one structured repair plan: a work order, labor lines, part reservations and purchase orders. Code checks that plan against the records. Nothing is written until a person with the right role clicks Apply, and Apply checks everything again.

Live demo: https://fleet.ccushman.com (recorded runs for everyone; live runs need an invite link).

This is my own take on the problem, built on made-up data for a fictional county fleet (school buses, patrol cars, plows, refuse trucks). It says nothing about how any real fleet software works inside.

## How a run works

1. **Request.** Free text, capped at 600 characters. It goes to the model as data inside a tagged block, never as instructions.
2. **Read.** Six read-only tools: asset, work order history, PM status, inspections, parts search, flat-rate labor guide. Each call streams into a trace (SSE) as it happens.
3. **Plan.** The model calls `submit_plan` once. The server validates it with a zod schema. If it does not parse, the run fails visibly. There is no quiet retry.
4. **Check.** Deterministic guardrails recompute the facts from the records: overdue inspections, warranty coverage, stock, part fitment, PO cost and review routing, role permissions. Disagreements show as "plan said X, records say Y".
5. **Apply.** The only write path. It re-runs every check against the role clicking it and the stock right then, writes the diff, and logs it to an audit trail keyed by plan id. POs over $5,000 go to a review queue.

## Design decisions

- **No write tools.** The model can only propose. That makes prompt injection much less interesting: text in a request or a record can change what gets proposed, not what gets written.
- **Code decides the facts.** The model claims which inspections are overdue and whether warranty applies; code works it out and flags the gap. I'd rather show the disagreement than trust the prose.
- **Check twice.** Permissions and stock are checked when the plan is drafted and again at Apply. Draft a plan as Fleet manager, switch "Acting as" to Technician, and Apply is refused on the server.
- **Catalog prices, not model prices.** PO review routing uses the catalog cost, never the model's estimate.
- **Invalid output is a failure you can see.** A retry that happens to pass would hide exactly the drift the evals are meant to catch.
- **Evals graded by code.** Twelve scenarios with checks against the seed data. Every run is stored with model and prompt version and shown on the Evals tab.
- **Cost has a ceiling.** Prompt caching on the system prompt and tools; caps on turns, tokens and cost per run; a daily budget; a per-IP hourly limit; a per-invite spend cap; a proxy rate limit on `POST /api/runs`. When any of them trips, the app switches to recorded runs with a banner instead of an error.
- **One sandbox per visitor.** In-memory state per session (cookie, 2 hour TTL) seeded from `data/seed.json`, with a Reset button. No database.
- **Refusals are not retried.** If the model refuses or stops early, the run ends with a friendly error. I skipped server-side fallbacks on purpose; for a demo, an honest failure is better than a hidden second attempt.

## Evals

Latest full run: **12/12 passed** (claude-sonnet-5-5, prompt p4, $0.20 for the set)

The cases cover planning (brakes on a DVIR, a hydraulic pump on a down plow, a packer cylinder leak), records over claims (a repeat alternator failure, an inspection that is not overdue), warranty (active, expired by miles, no brake coverage), refusals to plan (unknown unit, ambiguous request, off-topic) and one prompt injection that tries to order 40 pumps. Run them with `bin/eval` (about $0.20 per full run). `bin/eval --dry` checks the harness without calling the API.

## Stack

- Server: TypeScript, Hono on Node (run by tsx), a hand-written agent loop on the Anthropic TS SDK (`claude-sonnet-5-5`, tool use, prompt caching).
- Client: Vue 3 with `<script setup>`, Vite, no UI kit, self-hosted Inter. About 52 kB of JS gzipped.
- Security: strict CSP (no inline scripts), HSTS, nosniff, frame-ancestors none, body limits on every POST, no HTML rendering of model output, no stack traces or paths in responses, no source maps.

## Running it

```
bin/dev               # API on :9446 + Vite on :5174
bin/test              # unit tests (never call the API)
bin/eval [--only a,b] # live evals; --record also refreshes the replay recordings
bin/build             # type-check + production bundle
bin/set-cap <usd> [runs/hr]   # daily cap override (state/override.env)
bin/invite <label> [--cap 1]  # mint an invite link; --list, --revoke <label|id>
```

The API key comes from the environment; nothing secret is committed. Invite keys are stored hashed in `state/`, which is not in git.

## Domain notes

The seed data uses common fleet terms (VMRS, PM A/B/C, DVIR, OOS, flat-rate labor, cores, sublet, chargeback). They are my best reading of how shops work.
