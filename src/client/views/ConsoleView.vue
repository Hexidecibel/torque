<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { state, run, startRun, stopRun, clearRun, draftPrompt } from '../lib/api'
import { onLinkClick } from '../lib/router'
import { money2 } from '../lib/format'
import Icon from '../components/Icon.vue'
import TracePanel from '../components/TracePanel.vue'
import PlanPanel from '../components/PlanPanel.vue'

const isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)
const mod = isMac ? '⌘' : 'Ctrl'

const prompt = ref('')
const box = ref<HTMLTextAreaElement | null>(null)
const max = computed(() => state.value?.limits.maxPromptChars ?? 600)
const tooLong = computed(() => prompt.value.length > max.value)
const canRun = computed(() => prompt.value.trim().length >= 3 && !tooLong.value && run.status !== 'running')
const chips = computed(() => state.value?.presets.filter((p) => p.chip) ?? [])
const more = computed(() => state.value?.presets.filter((p) => !p.chip) ?? [])
const spend = computed(() => state.value!.spend)
const live = computed(() => spend.value.mode === 'live')

// Records that need attention, straight from the data: a quiet nudge that the
// agent works on real (seeded) facts, not on whatever the prompt claims.
const attention = computed(() => {
  const out: { id: string; text: string; tone: 'bad' | 'warn' }[] = []
  for (const a of state.value?.assets ?? []) {
    if (a.oos) out.push({ id: a.id, text: `Out of service ${a.oos.daysDown} day${a.oos.daysDown === 1 ? '' : 's'}: ${a.oos.reason}`, tone: 'bad' })
  }
  for (const a of state.value?.assets ?? []) {
    for (const i of a.inspections) {
      if (i.state === 'overdue') out.push({ id: a.id, text: `${i.label} ${-i.daysUntilDue} days overdue`, tone: 'bad' })
    }
  }
  return out.slice(0, 5)
})

function submit() {
  if (!canRun.value) return
  void startRun(prompt.value.trim())
}
function usePreset(text: string) {
  prompt.value = text
  void startRun(text)
}
function onKey(e: KeyboardEvent) {
  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
    e.preventDefault()
    submit()
  } else if (e.key === 'Escape' && run.status === 'running') {
    stopRun()
  }
}
function newRun() {
  clearRun()
  prompt.value = ''
  void nextTick(() => box.value?.focus())
}

watch(draftPrompt, (v) => {
  if (v) {
    prompt.value = v
    draftPrompt.value = ''
    void nextTick(() => box.value?.focus())
  }
}, { immediate: true })
onMounted(() => {
  if (run.prompt && !prompt.value) prompt.value = run.prompt
})
</script>

<template>
  <div class="page console">
    <!-- Mode banner: replay is a designed state, never an error -->
    <div v-if="!live" class="banner rise" role="status">
      <Icon name="replay" :size="16" />
      <div>
        <div class="bt">{{ spend.reason }}</div>
        <div class="bs">
          Same agent, same guardrails, same Apply path. The model's steps are played back from a recorded run;
          Apply, roles and the review queue all run for real in your sandbox.
        </div>
      </div>
    </div>

    <section v-if="run.status === 'idle'" class="hero rise">
      <div class="eyebrow accent">Approval-gated agent</div>
      <h2 class="headline">Describe a problem with a vehicle. Get a repair plan you can check before anything changes.</h2>
      <p class="sub">
        The agent reads the fleet records with read-only tools and proposes a plan. Code checks it against the records,
        you review the diff, and only Apply writes. <a href="/about" class="how" @click="onLinkClick($event, '/about')">How it works <Icon name="arrowRight" :size="13" /></a>
      </p>
    </section>

    <div class="composer card" :class="{ busy: run.status === 'running' }">
      <label for="prompt" class="sr-only">Describe the problem</label>
      <textarea
        id="prompt" ref="box" v-model="prompt" rows="3" :maxlength="max + 200"
        placeholder="e.g. Bus 14 is grinding from the front brakes at low speed. Put together a repair plan."
        :disabled="run.status === 'running'" :aria-invalid="tooLong" aria-describedby="prompt-help"
        @keydown="onKey"
      />
      <div class="cbar">
        <div id="prompt-help" class="hints">
          <span class="count tnum" :class="{ over: tooLong }">{{ prompt.length }}/{{ max }}</span>
          <span class="kh"><kbd>{{ mod }}</kbd><kbd>Enter</kbd> to run</span>
          <span v-if="live" class="kh"><Icon name="bolt" :size="12" /> Live · this invite has used {{ money2(spend.keySpentUsd) }} of {{ money2(spend.keyCapUsd) }}</span>
          <span v-else class="kh"><Icon name="replay" :size="12" /> Replay · free</span>
        </div>
        <button v-if="run.status === 'running'" class="btn" type="button" @click="stopRun"><Icon name="stop" :size="14" /> Stop</button>
        <button v-else class="btn btn-primary" type="button" :disabled="!canRun" @click="submit"><Icon name="play" :size="14" /> Run agent</button>
      </div>
    </div>

    <template v-if="run.status === 'idle'">
      <div class="chips" role="group" aria-label="Suggested prompts">
        <span class="eyebrow">Try one</span>
        <button v-for="c in chips" :key="c.id" class="chip" type="button" :title="c.prompt" @click="usePreset(c.prompt)">
          <Icon name="sparkle" :size="13" /> {{ c.label }}
        </button>
        <button v-for="c in more" :key="c.id" class="chip quiet" type="button" :title="c.prompt" @click="usePreset(c.prompt)">
          {{ c.label }}
        </button>
      </div>

      <div class="grid3">
        <div class="tile card">
          <div class="ti"><Icon name="search" :size="15" /></div>
          <div class="tt">Reads, never writes</div>
          <p>Six read-only tools: asset, history, PM, inspections, parts, labor guide. The model has no tool that changes a record.</p>
        </div>
        <div class="tile card">
          <div class="ti"><Icon name="shieldCheck" :size="15" /></div>
          <div class="tt">Checked by code</div>
          <p>Overdue inspections, warranty, stock and PO limits are recomputed from the records, not taken from the model.</p>
        </div>
        <div class="tile card">
          <div class="ti"><Icon name="lock" :size="15" /></div>
          <div class="tt">Apply re-checks</div>
          <p>Switch "Acting as" to Technician before Apply and the server refuses it. Big purchases wait for a manager.</p>
        </div>
      </div>

      <div v-if="attention.length" class="attn card">
        <div class="card-head"><div class="card-title"><Icon name="alert" :size="14" /> In the records today</div><span class="muted small">as of {{ state!.org.asOf }}</span></div>
        <ul>
          <li v-for="a in attention" :key="a.id + a.text">
            <span class="badge mono">{{ a.id }}</span>
            <span :class="a.tone === 'bad' ? 'bad' : 'warn'">{{ a.text }}</span>
          </li>
        </ul>
      </div>
    </template>

    <div v-else class="work">
      <TracePanel class="col-trace" />
      <div class="col-plan">
        <PlanPanel v-if="run.plan" :key="run.plan.planId" />
        <div v-else-if="run.status === 'running'" class="card waiting">
          <div class="card-head"><div class="card-title"><Icon name="doc" :size="15" /> Proposed changes</div></div>
          <div class="card-body">
            <span class="skel" style="width: 40%; height: 14px" />
            <span class="skel" style="width: 90%; height: 12px; margin-top: 12px" />
            <span class="skel" style="width: 75%; height: 12px; margin-top: 8px" />
            <span class="skel" style="width: 100%; height: 96px; margin-top: 16px; border-radius: 10px" />
            <p class="muted small wait-copy">The plan appears here once the agent has read what it needs. Nothing is written until you click Apply.</p>
          </div>
        </div>
        <div v-else class="card">
          <div class="empty">
            <div class="empty-icon"><Icon :name="run.outcome === 'no_plan' ? 'info' : 'alert'" :size="18" /></div>
            <h3>{{ run.outcome === 'no_plan' ? 'No changes proposed' : run.outcome === 'plan_invalid' ? 'No plan to apply' : 'This run did not finish' }}</h3>
            <p v-if="run.outcome === 'no_plan'">The agent answered without proposing record changes. Try naming a vehicle and what's wrong with it.</p>
            <p v-else-if="run.outcome === 'plan_invalid'">The model's plan failed schema validation, so there is nothing safe to apply. The details are in the trace.</p>
            <p v-else>{{ run.error || 'Something went wrong. Try again.' }}</p>
            <button class="btn btn-primary" type="button" @click="submit()" :disabled="!canRun">Try again</button>
          </div>
        </div>
        <button v-if="run.status !== 'running'" class="btn btn-ghost new" type="button" @click="newRun"><Icon name="reset" :size="14" /> New request</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.console { max-width: 1320px; }
.banner {
  display: flex; gap: 12px; align-items: flex-start; padding: 12px 14px; margin-bottom: 18px;
  border: 1px solid var(--border-strong); border-radius: 10px; background: var(--surface);
  box-shadow: inset 3px 0 0 var(--muted);
}
.banner > svg { color: var(--text-2); margin-top: 2px; flex: none; }
.bt { font-weight: 600; color: var(--text); }
.bs { color: var(--text-2); font-size: 13px; margin-top: 2px; }

.hero { margin: 8px 0 22px; max-width: 820px; }
.eyebrow.accent { color: var(--accent-strong); }
.headline { font-size: 26px; line-height: 1.25; letter-spacing: -0.02em; font-weight: 650; margin-top: 8px; color: var(--text); }
.sub { margin-top: 10px; color: var(--text-2); font-size: 15px; max-width: 70ch; }
.how { display: inline-flex; align-items: center; gap: 4px; font-weight: 600; white-space: nowrap; }

.composer { padding: 4px; transition: border-color var(--t-fast), box-shadow var(--t-fast); }
.composer:focus-within { border-color: var(--accent-line); box-shadow: 0 0 0 4px rgba(45, 212, 191, 0.08); }
.composer.busy { border-color: var(--accent-line); }
.composer textarea {
  width: 100%; resize: vertical; min-height: 84px; max-height: 260px; padding: 12px 14px;
  background: transparent; border: 0; color: var(--text); font: inherit; font-size: 15px; line-height: 1.5;
}
.composer textarea:focus-visible { outline: none; box-shadow: none; }
.composer textarea:disabled { color: var(--text-2); }
.cbar { display: flex; align-items: center; gap: 10px; padding: 6px 8px 6px 14px; border-top: 1px solid var(--border); }
.hints { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; font-size: 12px; color: var(--muted); flex: 1; }
.kh { display: inline-flex; align-items: center; gap: 4px; }
.count.over { color: var(--bad); font-weight: 600; }
.cbar .btn { margin-left: auto; }

.chips { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin: 16px 0 26px; }
.chips .eyebrow { margin-right: 4px; }
.chip {
  display: inline-flex; align-items: center; gap: 6px; height: 32px; padding: 0 12px; border-radius: 99px;
  border: 1px solid var(--border-strong); background: var(--surface); color: var(--text); font: inherit; font-size: 13px; font-weight: 500;
  cursor: pointer; transition: background var(--t-fast), border-color var(--t-fast), color var(--t-fast);
}
.chip svg { color: var(--accent); }
.chip:hover { background: var(--surface-3); border-color: var(--accent-line); }
.chip.quiet { color: var(--text-2); }

.grid3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; }
.tile { padding: 16px; transition: border-color var(--t-fast); }
.tile:hover { border-color: var(--border-strong); }
.ti { width: 28px; height: 28px; border-radius: 8px; display: grid; place-items: center; background: var(--accent-soft); color: var(--accent-strong); border: 1px solid var(--accent-line); }
.tt { font-weight: 600; margin-top: 10px; color: var(--text); }
.tile p { color: var(--text-2); font-size: 13px; margin-top: 4px; }

.attn { margin-top: 16px; }
.attn ul { list-style: none; margin: 0; padding: 6px 16px 10px; }
.attn li { display: flex; gap: 10px; align-items: center; padding: 6px 0; font-size: 13px; }
.attn .bad { color: #fca5a5; } .attn .warn { color: #fcd34d; }
.small { font-size: 12px; }

.work { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.08fr); gap: 16px; margin-top: 16px; align-items: start; }
.col-plan { display: flex; flex-direction: column; gap: 10px; position: sticky; top: calc(var(--topbar) + 16px); }
.wait-copy { margin-top: 14px; }
.new { align-self: flex-start; }

@media (max-width: 1100px) {
  .work { grid-template-columns: 1fr; }
  .col-plan { position: static; }
}
@media (max-width: 720px) {
  .grid3 { grid-template-columns: 1fr; }
  .headline { font-size: 21px; }
  .sub { font-size: 14px; }
  .hints .kh:nth-child(2) { display: none; }
}
</style>
