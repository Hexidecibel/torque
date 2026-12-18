<script setup lang="ts">
import { state } from '../lib/api'
import { onLinkClick } from '../lib/router'
import Icon from '../components/Icon.vue'

const steps = [
  { icon: 'console', t: 'You describe the problem', b: 'Plain text, like a driver report. It goes to the model as data inside a tagged block, capped at 600 characters.' },
  { icon: 'search', t: 'The agent reads', b: 'Six read-only tools: asset, work order history, PM status, inspections, parts search and a flat-rate labor guide. Each call shows up in the trace as it happens.' },
  { icon: 'doc', t: 'It proposes a plan', b: 'One structured plan through a submit_plan tool. The server validates it with a schema. If it does not parse, you see the failure; there is no quiet retry.' },
  { icon: 'shieldCheck', t: 'Code checks the plan', b: 'Overdue inspections, warranty coverage, stock, part fitment and PO routing are recomputed from the records and compared with what the model claimed.' },
  { icon: 'check', t: 'A person applies it', b: 'Apply is the only write path. It re-runs every check against the role clicking it and the stock as it is right then, and logs the result.' },
]
</script>

<template>
  <div class="page about">
    <div class="eyebrow accent">About Torque</div>
    <h2 class="headline">An AI agent for fleet maintenance that can't change anything on its own.</h2>
    <p class="lede">
      I built Torque as my take on a question I keep coming back to: how do you let a model do real work in an
      operational system, where a wrong answer means a bus goes out with bad brakes or someone orders a $6,000 pump
      twice? My answer is to let the model do the reading and drafting, and keep the decisions and the writes with code and people.
    </p>
    <p class="lede">
      Everything here runs on made-up data for a fictional county fleet. Each visitor gets a private sandbox that resets after two hours.
    </p>

    <h3 class="h3">How a run works</h3>
    <ol class="flow">
      <li v-for="(s, i) in steps" :key="i" class="card">
        <span class="n tnum">{{ i + 1 }}</span>
        <div class="fi"><Icon :name="s.icon" :size="15" /></div>
        <div class="ft">{{ s.t }}</div>
        <p>{{ s.b }}</p>
      </li>
    </ol>

    <h3 class="h3">Decisions I made, and why</h3>
    <div class="decisions">
      <section class="card d">
        <h4>The plan is the only thing that leads to a write</h4>
        <p>
          The model has no write tools at all. It can only hand back a plan, and the plan is a diff you can read before anything happens.
          That makes prompt injection much less interesting: text in a record or a request can change what the model proposes, but not what gets written without a person looking at it.
        </p>
      </section>
      <section class="card d">
        <h4>Code decides the facts</h4>
        <p>
          The model says which inspections are overdue and whether the warranty covers the repair. Then code works it out from the records and flags any disagreement as
          "plan said X, records say Y". I'd rather show the gap than trust the prose.
        </p>
      </section>
      <section class="card d">
        <h4>Check at plan time and again at Apply</h4>
        <p>
          Permissions and stock are checked when the plan is drafted and again when someone clicks Apply. Switch "Acting as" to Technician after a plan comes back and Apply gets refused on the server.
          Purchase orders route to review from the catalog price, never the model's estimate.
        </p>
      </section>
      <section class="card d">
        <h4>Invalid output is a visible failure</h4>
        <p>
          If the plan fails schema validation the run stops and says so. A retry that happens to pass would hide exactly the drift I want the evals to catch.
        </p>
      </section>
      <section class="card d">
        <h4>Evals graded by code</h4>
        <p>
          A dozen scenarios, each with checks against the seeded data: did it catch the overdue brake inspection, did it avoid the expired warranty,
          did it order what's out of stock instead of reserving it. Every run is stored with its model and prompt version.
        </p>
      </section>
      <section class="card d">
        <h4>Cost has a ceiling</h4>
        <p>
          The system prompt and tools are cached, each run is capped on turns and tokens, and there's a daily budget plus a per-network hourly limit.
          When any of those trip, the app switches to recorded runs with a banner instead of throwing an error. Live runs need an invite link.
        </p>
      </section>
    </div>

    <h3 class="h3">Under the hood</h3>
    <ul class="stack">
      <li><b>Model</b> <span class="mono">{{ state?.model }}</span> with tool use and prompt caching, prompt version <span class="mono">{{ state?.promptVersion }}</span></li>
      <li><b>Server</b> TypeScript, Hono on Node, a hand-written agent loop with a streamed trace (SSE)</li>
      <li><b>Client</b> Vue 3, no UI kit, about the size of a large image</li>
      <li><b>Data</b> in memory per session, seeded from a JSON file. Nothing persists past the sandbox.</li>
      <li><b>Safety</b> strict CSP, no HTML rendering of model output, body-size and rate limits, no internals in error messages</li>
    </ul>

    <h3 class="h3">What I'd do next</h3>
    <ul class="stack">
      <li>Let a reviewer edit a plan line before Apply, and feed those edits back into the evals.</li>
      <li>Run the evals in CI on every prompt change, with a score floor that blocks the merge.</li>
      <li>Swap the seed for a read replica and keep the same Apply boundary in front of the real write API.</li>
    </ul>

    <div class="cta">
      <a href="/" class="btn btn-primary btn-lg" @click="onLinkClick($event, '/')"><Icon name="play" :size="15" /> Try it</a>
      <a href="/evals" class="btn btn-lg" @click="onLinkClick($event, '/evals')"><Icon name="flask" :size="15" /> See the evals</a>
    </div>
  </div>
</template>

<style scoped>
.about { max-width: 980px; }
.eyebrow.accent { color: var(--accent-strong); }
.headline { font-size: 28px; line-height: 1.22; letter-spacing: -0.02em; font-weight: 650; margin-top: 8px; color: var(--text); max-width: 26ch; }
.lede { color: var(--text-2); font-size: 15.5px; margin-top: 14px; max-width: 68ch; line-height: 1.6; }
.h3 { font-size: 15px; font-weight: 650; margin: 36px 0 14px; color: var(--text); }
.flow { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(5, 1fr); gap: 10px; }
.flow li { padding: 14px; position: relative; }
.n { position: absolute; top: 12px; right: 14px; font-size: 12px; color: var(--muted); }
.fi { width: 28px; height: 28px; border-radius: 8px; display: grid; place-items: center; background: var(--accent-soft); color: var(--accent-strong); border: 1px solid var(--accent-line); }
.ft { font-weight: 600; color: var(--text); margin-top: 10px; font-size: 13.5px; }
.flow p { color: var(--text-2); font-size: 12.5px; margin-top: 4px; line-height: 1.5; }
.decisions { display: grid; grid-template-columns: repeat(2, 1fr); gap: 12px; }
.d { padding: 16px 18px; transition: border-color var(--t-fast); }
.d:hover { border-color: var(--border-strong); }
.d h4 { font-size: 14px; color: var(--text); font-weight: 600; }
.d p { color: var(--text-2); font-size: 13.5px; margin-top: 6px; line-height: 1.6; }
.stack { margin: 0; padding-left: 18px; color: var(--text-2); font-size: 14px; line-height: 1.7; }
.stack b { color: var(--text); font-weight: 600; margin-right: 4px; }
.cta { display: flex; gap: 10px; margin-top: 32px; flex-wrap: wrap; }
.cta .btn:hover { text-decoration: none; }
@media (max-width: 1000px) { .flow { grid-template-columns: repeat(2, 1fr); } }
@media (max-width: 640px) { .flow, .decisions { grid-template-columns: 1fr; } .headline { font-size: 22px; } }
</style>
