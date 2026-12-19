<script setup lang="ts">
// Home is the one moment: describe a problem, watch the AI check the records,
// get a plan, approve it. Everything else lives under Fleet.
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { state, run, startRun, stopRun, clearRun, draftPrompt, composer } from '../lib/api'
import { planFocus } from '../lib/tour'
import { paneRef, isMobile } from '../lib/router'
import { revealed } from '../lib/show'
import { unitIcon } from '../../shared/showcards'
import Icon from '../components/Icon.vue'
import Help from '../components/Help.vue'
import StepCards from '../components/StepCards.vue'
import PlanPanel from '../components/PlanPanel.vue'
import PaneDetail from '../components/PaneDetail.vue'

const box = ref<HTMLTextAreaElement | null>(null)
const max = computed(() => state.value?.limits.maxPromptChars ?? 600)
const tooLong = computed(() => composer.value.length > max.value)
// The counter stays out of the way until the request gets close to the limit.
const nearLimit = computed(() => composer.value.length > max.value - 100)
const canRun = computed(() => composer.value.trim().length >= 3 && !tooLong.value && run.status !== 'running')

// One-tap problems: the recorded runs, as unit + problem.
const problems = computed(() =>
  (state.value?.presets ?? [])
    .filter((p) => p.chip)
    .map((p) => {
      const a = state.value?.assets.find((x) => x.id === p.assetId)
      const unit = a?.unit ?? p.assetId
      const rest = p.label.startsWith(unit) ? p.label.slice(unit.length).trim() : p.label
      return { id: p.id, prompt: p.prompt, unit, problem: rest.charAt(0).toUpperCase() + rest.slice(1), icon: unitIcon(a?.type) }
    }),
)

function submit() {
  if (!canRun.value) return
  void startRun(composer.value.trim())
}
function runProblem(prompt: string) {
  if (run.status === 'running') return
  composer.value = prompt
  void startRun(prompt)
}
// The request box grows with its text; CSS caps it.
function grow() {
  const el = box.value
  if (!el) return
  el.style.height = 'auto'
  el.style.height = `${el.scrollHeight + 2}px`
}
watch(composer, () => void nextTick(grow))
watch(isMobile, () => void nextTick(grow))
onMounted(grow)
function onKey(e: KeyboardEvent) {
  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
    e.preventDefault()
    submit()
  }
}
function onStageKey(e: KeyboardEvent) {
  if (e.key === 'Escape' && run.status === 'running') stopRun()
}
function newRun() {
  clearRun()
  composer.value = ''
  void nextTick(() => box.value?.focus())
}
watch(
  draftPrompt,
  (v) => {
    if (!v) return
    if (run.status !== 'idle' && run.status !== 'running') clearRun()
    composer.value = v
    draftPrompt.value = ''
    void nextTick(() => {
      box.value?.focus()
      box.value?.setSelectionRange(v.length, v.length)
    })
  },
  { immediate: true },
)
const idle = computed(() => run.status === 'idle')
const running = computed(() => run.status === 'running')
const showPlan = computed(() => !!run.plan && revealed.value)
// Below the wide layout the plan takes the stage once it is ready; the steps fold to one line.
const wide = ref(typeof matchMedia === 'function' && matchMedia('(min-width: 1101px)').matches)
if (typeof matchMedia === 'function') matchMedia('(min-width: 1101px)').addEventListener('change', (e) => (wide.value = e.matches))
const fold = computed(() => showPlan.value && (!wide.value || planFocus.value))
</script>

<template>
  <div class="view console" :class="{ detail: !!paneRef, pfocus: planFocus, idle, running, hasplan: showPlan }" @keydown="onStageKey">
    <PaneDetail>
      <div v-if="idle" class="home">
        <h1 class="hh">
          What's wrong?<Help label="How it works"
            >Describe a problem. The AI checks the unit's records and drafts a repair plan. Nothing is saved until a person approves
            it.</Help
          >
        </h1>
        <ul class="probs" aria-label="Try one">
          <li v-for="p in problems" :key="p.id">
            <button class="prob" type="button" :title="p.prompt" @click="runProblem(p.prompt)">
              <span class="pic"><Icon :name="p.icon" :size="20" /></span>
              <span class="pt"
                ><span class="pu">{{ p.unit }}</span
                ><span class="pp">{{ p.problem }}</span></span
              >
              <Icon name="arrowRight" :size="16" class="pgo" />
            </button>
          </li>
        </ul>
        <form class="compose" data-tour="composer" @submit.prevent="submit">
          <label class="sr" for="prompt">Describe the problem</label>
          <div class="field" data-tour="field">
            <textarea
              id="prompt"
              ref="box"
              v-model="composer"
              class="input"
              rows="1"
              :maxlength="max + 50"
              placeholder="Or describe it: unit and problem"
              @keydown="onKey"
            />
            <button class="btn primary go run" type="submit" :disabled="!canRun" aria-label="Run" title="Run (Ctrl+Enter)" data-tour="run">
              <Icon name="play" :size="14" /><span class="bl">Run</span>
            </button>
          </div>
          <div v-if="nearLimit" class="cnt mono" :class="{ 'bad-t': tooLong }" aria-live="polite">{{ composer.length }}/{{ max }}</div>
        </form>
      </div>

      <div v-else class="stage">
        <div class="scol">
          <StepCards :fold="fold" />
        </div>
        <div class="pcol">
          <PlanPanel v-if="showPlan" />
          <div v-else-if="running || (run.plan && !revealed)" class="panel drafting" aria-busy="true">
            <div class="panel-h">Plan <span class="chip pending">Drafting</span></div>
            <div class="panel-b wait">
              <div class="skel sk2" />
              <div class="skel sk3" />
              <div class="skel sk4" />
              <div class="skel sk4" />
            </div>
          </div>
          <div v-else class="panel">
            <div class="panel-h">
              Plan <span class="chip bad">{{ run.outcome === 'plan_invalid' ? 'Invalid' : 'None' }}</span>
            </div>
            <div class="empty">Nothing was written.</div>
          </div>
        </div>
        <div v-if="running || !showPlan || !isMobile" class="sbar">
          <button v-if="running" class="btn stop" type="button" title="Stop (Esc)" @click="stopRun">
            <Icon name="stop" :size="13" />Stop
          </button>
          <button v-else class="btn newreq" :class="isMobile ? 'primary' : 'sm ghost'" type="button" @click="newRun">
            <Icon name="plus" :size="14" />New request
          </button>
        </div>
      </div>
    </PaneDetail>
  </div>
</template>

<style scoped>
.console {
  display: flex;
  flex-direction: column;
  min-height: 0;
}
/* ---------- home ---------- */
.home {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 18px;
  width: 100%;
  max-width: 760px;
  margin: 0 auto;
  padding: min(12vh, 96px) 20px 24px;
}
.hh {
  margin: 0;
  font-size: 30px;
  font-weight: 650;
  letter-spacing: -0.02em;
  display: flex;
  align-items: center;
  gap: 8px;
}
.probs {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}
.prob {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  min-height: 64px;
  padding: 10px 14px;
  border: 1px solid var(--line-2);
  border-radius: 10px;
  background: var(--surface);
  color: var(--text);
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition:
    border-color 0.15s,
    background 0.15s;
}
.prob:hover {
  border-color: var(--accent);
  background: var(--surface-2);
}
.pic {
  flex: none;
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  border-radius: 50%;
  background: var(--surface-2);
  color: var(--accent);
}
.pt {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}
.pu {
  font-weight: 600;
  font-size: 15px;
}
.pp {
  color: var(--text-2);
  font-size: 14px;
}
.pgo {
  flex: none;
  color: var(--text-3);
}
.prob:hover .pgo {
  color: var(--accent);
}
.compose {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.field {
  position: relative;
}
.field textarea {
  display: block;
  width: 100%;
  resize: none;
  overflow-y: auto;
  min-height: 56px;
  max-height: 200px;
  padding: 14px 92px 12px 14px;
  font-size: 15px;
  border-radius: 10px;
}
.go {
  position: absolute;
  right: 8px;
  bottom: 8px;
  height: 40px;
  padding: 0 16px;
  gap: 6px;
  display: inline-flex;
  align-items: center;
}
.cnt {
  font-size: 11px;
  color: var(--text-3);
  text-align: right;
}
/* ---------- the run ---------- */
.stage {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  display: grid;
  grid-template-columns: minmax(320px, 420px) minmax(0, 1fr);
  grid-template-rows: auto 1fr;
  align-items: start;
  gap: 12px;
  padding: 12px;
}
.sbar {
  grid-column: 1 / -1;
  grid-row: 1;
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}
.scol {
  grid-column: 1;
  grid-row: 2;
  min-width: 0;
}
.pcol {
  grid-column: 2;
  grid-row: 2;
  min-width: 0;
}
.wait {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
/* narrow desktop / tablet: one column, steps then plan */
@media (max-width: 1100px) {
  .stage {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: auto auto auto;
    max-width: 760px;
    width: 100%;
    margin: 0 auto;
  }
  .scol,
  .pcol {
    grid-column: 1;
  }
  .scol {
    grid-row: 2;
  }
  .pcol {
    grid-row: 3;
  }
}
/* ---------- phone ---------- */
@media (max-width: 760px) {
  .home {
    padding: 20px 16px calc(12px + var(--sab, 0px));
    gap: 14px;
  }
  .hh {
    font-size: 24px;
  }
  .probs {
    grid-template-columns: minmax(0, 1fr);
    gap: 8px;
  }
  .prob {
    min-height: 60px;
  }
  /* the request box sits at the bottom, in thumb reach */
  .compose {
    margin-top: auto;
  }
  .field textarea {
    font-size: 16px;
    max-height: 162px;
    scrollbar-width: none;
    padding-right: 64px;
  }
  .field textarea::-webkit-scrollbar {
    display: none;
  }
  .go {
    width: 44px;
    height: 44px;
    padding: 0;
    justify-content: center;
    right: 6px;
    bottom: 6px;
  }
  .go .bl {
    display: none;
  }
  .stage {
    display: flex;
    flex-direction: column;
    gap: 0;
    padding: 0;
  }
  .scol,
  .pcol {
    flex: none;
  }
  .hasplan .pcol {
    flex: 1 0 auto;
    display: flex;
    flex-direction: column;
  }
  .sbar {
    order: 3;
    margin-top: auto;
    position: sticky;
    bottom: 0;
    padding: 10px 16px calc(10px + var(--sab, 0px));
    background: #0b0c0e;
    border-top: 1px solid var(--line-2);
  }
  .sbar .btn {
    flex: 1;
    height: 44px;
    justify-content: center;
  }
  .drafting {
    border-width: 0;
    border-radius: 0;
  }
}
</style>
