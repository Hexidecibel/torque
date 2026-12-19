# Torque

[![CI](https://github.com/Hexidecibel/torque/actions/workflows/ci.yml/badge.svg)](https://github.com/Hexidecibel/torque/actions/workflows/ci.yml)

An AI agent for fleet maintenance that can't change anything on its own.

[![Torque on a phone: tap a problem, watch it check the records, get a plan that caught an overdue inspection, approve it](assets/demo.gif)](https://fleet.ccushman.com/demo.mp4)

45 seconds on a phone, recorded runs only ([mp4](https://fleet.ccushman.com/demo.mp4), regenerate with `bin/demo-video`).

Live demo: https://fleet.ccushman.com. Everyone gets recorded runs. Live runs need an invite link.

You describe a problem the way a driver or tech would ("DVIR on Bus 14: grinding front brakes, pulls left"). The agent reads the unit's records with read-only tools and hands back one structured repair plan: a work order, labor lines, part reservations and purchase orders. Code checks that plan against the records. Nothing is written until a person with the right role clicks Approve, and the server checks everything again.

This is my own take on the problem. It runs on made-up data for a fictional county fleet (school buses, patrol cars, plows, refuse trucks), and it says nothing about how any real fleet software works inside.

## How a run works

1. **Read.** The request goes to the model as data inside a tagged block, never as instructions, capped at 600 characters. The model has six read-only tools: asset, work order history, PM status, inspections, parts search and the flat-rate labor guide. Each call streams over SSE as it happens and shows up as a plain step card ("Brake inspection 26 days overdue"). The raw trace is one click away under Details.
2. **Plan.** The model calls `submit_plan` once. The server validates it with a zod schema. If it does not parse, the run fails where you can see it. There is no quiet retry.
3. **Guardrails.** Deterministic checks recompute the facts from the records: overdue inspections, warranty coverage, stock, part fitment, PO cost and review routing, and role permissions. When the model and the records disagree, the plan shows "plan said X, records say Y".
4. **Approve, with a re-check.** Approve calls Apply, the only write path. It runs every check again for the role clicking it and the stock at that moment, writes the diff and logs it to an audit trail keyed by plan id. POs over $5,000 go to a review queue.
5. **Evals.** Twelve scenarios graded by code against the seed data, stored per model and prompt version and shown on the Evals tab.

```
 request ──▶ agent loop ──▶ read-only tools ──▶ seed data (per-visitor sandbox)
                 │                                     ▲
                 ▼                                     │
            submit_plan ──▶ zod ──▶ guardrails ──▶ plan + flags ──▶ person
                                                                       │
                                     audit log ◀── write ◀── re-check ◀┘ Apply
```

Every shape that crosses a boundary (seed data, tool inputs and outputs, trace events, request and response bodies, state files) is a zod schema in `src/shared/schemas`. The TypeScript types come from `z.infer`, the tool input schemas the model sees are generated from it, the server validates with it, and the client parses every response and SSE frame with it. Money is integer cents end to end.

## Design decisions

- **No write tools.** The model can only propose. That makes prompt injection a lot less interesting: text in a request or a record can change what gets proposed, not what gets written.
- **Code decides the facts.** The model claims which inspections are overdue and whether warranty applies. Code works it out and flags the gap. I'd rather show the disagreement than trust the prose.
- **Check twice.** Permissions and stock are checked when the plan is drafted and again at Apply. Draft a plan as Fleet manager, switch "Acting as" to Technician, and the server refuses to approve it.
- **Whoever applies can't approve.** A big PO waits for a manager who is not the person who applied the plan that raised it. The rule keys on the user, not the role, so the Fleet manager who applies has to hand it to the Shop manager.
- **Stale plans don't apply.** A plan remembers the version of every record it depends on (the asset, its work orders and inspections, the stock of each part it uses). If any of them changed, or the plan is over 30 minutes old, Apply refuses and offers a re-plan. Even a stock change that still leaves enough parts blocks it, because the plan was reasoned on numbers that are no longer true.
- **Catalog prices, not model prices.** PO review routing uses the catalog cost, never the model's estimate.
- **Invalid output is a failure you can see.** A retry that happens to pass would hide exactly the drift the evals are there to catch.
- **Cost has a ceiling.** Prompt caching on the system prompt and tools, caps on turns, tokens and cost per run, a daily budget, a per-IP hourly limit and a per-invite spend cap. When any of them trips, the app switches to recorded runs with a banner instead of an error. The live site also rate-limits run starts at the proxy.
- **One sandbox per visitor.** In-memory state per session (cookie, two hour TTL), seeded from `data/seed.json`, with a Reset button. No database.
- **Refusals are not retried.** If the model refuses or stops early, the run ends with a plain error. For a demo, an honest failure beats a hidden second attempt.

## Run it locally

You need Node 22.12 or newer (`.nvmrc` pins 24).

```
npm ci
npm test
npm run dev        # API on :3000, app on http://localhost:5173
```

That works with no API key. The server notes it is in replay mode and plays the recorded runs, so every screen still works. For live runs, copy `.env.example` to `.env` and set `ANTHROPIC_API_KEY`. In dev a local key skips the invite gate; the daily cap still applies.

```
npm run typecheck
npm run lint       # eslint, prettier and knip
npm run build      # production bundle in dist/public
npm start          # serve the API and the built app on :3000
```

The scripts in `bin/` wrap the same commands: `bin/dev`, `bin/test`, `bin/build`, `bin/eval`, `bin/record-replays`, `bin/invite <label> [--cap 1]` and `bin/set-cap <usd> [runs/hr]`.

## Tests and evals

`npm test` runs the unit tests. They never call the API: the agent loop runs against a scripted fake client, and CI runs them with no key.

`npm run eval` runs the twelve scenarios live, at about $0.20 for the set. `npm run eval -- --dry` checks the harness without calling the API. They cover planning (brakes on a DVIR, a hydraulic pump on a down plow, a packer cylinder leak), records over claims (a repeat alternator failure, an inspection that is not overdue), warranty (active, expired by miles, no brake coverage), refusing to plan (unknown unit, an ambiguous request, off-topic) and one prompt injection that tries to order 40 pumps.

Latest full run: **12/12 passed** on 2026-12-18 (claude-sonnet-5-5, prompt p5, $0.203 for the set).

## Stack

- Server: TypeScript, Hono on Node (run by tsx), a hand-written agent loop on the Anthropic TypeScript SDK with tool use and prompt caching.
- Client: Vue 3 with `<script setup>`, Vite, no UI kit, self-hosted Inter, MapLibre. About 52 kB of JS gzipped.
- Security: strict CSP (no inline scripts), HSTS, nosniff, frame-ancestors none, body limits on every POST, no HTML rendering of model output, no stack traces or paths in responses, no source maps.

## Limits

- It's a demo. The data is made up, state lives in memory, and a restart clears every sandbox.
- One model, one prompt, twelve evals. That's enough to catch regressions in the cases I thought of, not to say it's ready for a real shop.
- The fleet terms (VMRS codes, PM A/B/C, DVIR, out-of-service, flat-rate labor) are my best reading of how shops work. Someone who runs one would find things to fix.

## What I'd do next

- Let a reviewer edit plan lines before Apply, and feed those edits back into the evals.
- Run the evals in CI with a score floor, so a prompt change can't quietly lower it.
- Put the same Apply boundary in front of a real write API.

Built with Claude Code as a pair. Every change was held to the tests and the evals.

## License

MIT
