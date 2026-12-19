<script setup lang="ts">
import { state } from '../lib/api'
import { onLinkClick } from '../lib/router'

// Set at build time; the About page shows no source link without it.
const sourceUrl: string | undefined = import.meta.env.VITE_SOURCE_URL
</script>

<template>
  <div class="page about">
    <h1>About</h1>
    <p>
      Torque is my take on one question: how do you let a model do real work in a maintenance system, where a wrong answer means a bus goes
      out with bad brakes or someone orders a $6,000 pump twice? The model reads and drafts. Code checks the facts. A person applies.
      Everything runs on made-up data for a fictional county fleet, in a private sandbox per visitor.
    </p>

    <h2>Decisions</h2>
    <dl>
      <dt>No write tools</dt>
      <dd>
        The model gets six read-only tools and can only return a plan. Text in a record can change what it proposes, not what gets written.
      </dd>
      <dt>Code decides the facts</dt>
      <dd>Overdue inspections, warranty, stock, fitment and PO routing are recomputed from the records. Disagreements show as flags.</dd>
      <dt>Checked twice</dt>
      <dd>
        Permissions and stock are checked at draft time and again on Apply, for whoever clicks it. If the records a plan read have changed
        since, or it's over 30 minutes old, Apply asks for a re-plan. POs route on catalog price, not the model's estimate, and whoever
        applied the plan can't approve its PO.
      </dd>
      <dt>No silent retries</dt>
      <dd>
        A plan that fails schema validation stops the run. A retry that happens to pass would hide the drift the evals exist to catch.
      </dd>
      <dt>Evals graded by code</dt>
      <dd>A dozen scenarios with checks against the seed data, stored per model and prompt version.</dd>
      <dt>Spend ceiling</dt>
      <dd>
        Prompt caching, per-run caps, a daily budget and a per-network limit. Over any of them it plays recorded runs. Live runs need an
        invite.
      </dd>
    </dl>

    <h2>Stack</h2>
    <p class="mono small">
      {{ state?.model }} · prompt {{ state?.promptVersion }} · TypeScript, Hono, Vue 3, SSE trace, MapLibre · in-memory sandbox · strict CSP
    </p>

    <h2>Next</h2>
    <p>
      Let a reviewer edit plan lines before Apply and feed the edits into the evals. Run evals in CI with a score floor. Put the same Apply
      boundary in front of a real write API.
    </p>

    <p class="links">
      <a href="/" class="btn primary" @click="onLinkClick($event, '/')">Try it</a>
      <a href="/evals" class="btn" @click="onLinkClick($event, '/evals')">Evals</a>
      <a v-if="sourceUrl" :href="sourceUrl" class="btn" target="_blank" rel="noopener">Source</a>
    </p>
  </div>
</template>

<style scoped>
.about {
  max-width: 680px;
  line-height: 1.55;
}
h1 {
  font-size: 16px;
  font-weight: 600;
  margin: 0 0 8px;
}
h2 {
  font-size: 12px;
  font-weight: 600;
  color: var(--text-3);
  text-transform: uppercase;
  letter-spacing: 0.04em;
  margin: 18px 0 6px;
}
p {
  margin: 0 0 8px;
  color: var(--text-2);
}
dl {
  margin: 0;
  display: grid;
  grid-template-columns: 150px 1fr;
  gap: 6px 14px;
}
dt {
  font-weight: 600;
}
dd {
  margin: 0;
  color: var(--text-2);
}
.small {
  font-size: 12px;
}
.links {
  display: flex;
  gap: 8px;
  margin-top: 16px;
}
@media (max-width: 640px) {
  dl {
    grid-template-columns: 1fr;
  }
  dd {
    margin-bottom: 6px;
  }
}
</style>
