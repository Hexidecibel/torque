<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { state, run, startRun, stopRun, clearRun, draftPrompt, composer } from '../lib/api'
import { planFocus } from '../lib/tour'
import { go, openRef, isOpen, useListNav, paneRef, isMobile } from '../lib/router'
import { fleetStatus, type Asset } from '../lib/fleet'
import Icon from '../components/Icon.vue'
import TracePanel from '../components/TracePanel.vue'
import PlanPanel from '../components/PlanPanel.vue'
import FleetMap from '../components/FleetMap.vue'
import PaneDetail from '../components/PaneDetail.vue'

const box = ref<HTMLTextAreaElement | null>(null)
const mapFailed = ref(false)
const max = computed(() => state.value?.limits.maxPromptChars ?? 600)
const tooLong = computed(() => composer.value.length > max.value)
// The counter stays out of the way until the request gets close to the limit.
const nearLimit = computed(() => composer.value.length > max.value - 100)
const canRun = computed(() => composer.value.trim().length >= 3 && !tooLong.value && run.status !== 'running')
const presets = computed(() => state.value?.presets ?? [])
const assets = computed(() => state.value?.assets ?? [])

// Open items straight from the records, worst first.
const attention = computed(() => {
  const out: { a: Asset; issue: string; chip: string; status: string }[] = []
  for (const a of assets.value) {
    if (a.oos) out.push({ a, issue: a.oos.reason, chip: 'bad', status: `OOS ${a.oos.daysDown}d` })
  }
  for (const a of assets.value) {
    for (const i of a.inspections)
      if (i.state === 'overdue') out.push({ a, issue: i.label, chip: 'orange', status: `${-i.daysUntilDue}d overdue` })
  }
  for (const a of assets.value) {
    for (const p of a.pm) if (p.state === 'overdue') out.push({ a, issue: `${p.code} ${p.label}`, chip: 'warn', status: 'PM overdue' })
  }
  return out.slice(0, 8)
})

useListNav(() => (run.plan ? [] : attention.value.map((r) => ({ kind: 'asset' as const, id: r.a.id }))))

function submit() {
  if (!canRun.value) return
  void startRun(composer.value.trim())
}
// The fade on the chip row is a "scrolls sideways" cue; drop it once the end is in view.
const chipsEnd = ref(false)
function onChips(e: Event) {
  const el = e.target as HTMLElement
  chipsEnd.value = el.scrollLeft + el.clientWidth >= el.scrollWidth - 2
}
function usePreset(text: string) {
  composer.value = text
  void nextTick(() => box.value?.focus())
}
// The request box grows with its text; CSS caps it (6 lines on a phone).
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
  } else if (e.key === 'Escape' && run.status === 'running') {
    stopRun()
  }
}
function newRun() {
  clearRun()
  composer.value = ''
  void nextTick(() => box.value?.focus())
}
watch(
  draftPrompt,
  (v) => {
    if (v) {
      composer.value = v
      draftPrompt.value = ''
      void nextTick(() => {
        box.value?.focus()
        box.value?.setSelectionRange(v.length, v.length)
      })
    }
  },
  { immediate: true },
)
const idle = computed(() => run.status === 'idle')
</script>

<template>
  <div class="view console" :class="{ detail: !!paneRef, pfocus: planFocus, idle, running: run.status === 'running', hasplan: !!run.plan }">
    <aside class="agent">
      <div class="panel cpanel" data-tour="composer">
        <div class="panel-h ch">
          Request
          <span class="sp" />
          <button v-if="!idle && run.status !== 'running'" class="btn sm ghost" type="button" @click="newRun">
            <Icon name="plus" :size="13" />New
          </button>
        </div>
        <form class="compose" @submit.prevent="submit">
          <label class="sr" for="prompt">Request</label>
          <div class="field" data-tour="field">
            <textarea
              id="prompt"
              ref="box"
              v-model="composer"
              class="input"
              rows="1"
              :maxlength="max + 50"
              placeholder="Unit and problem, e.g. Bus 22 no heat"
              :disabled="run.status === 'running'"
              @keydown="onKey"
            />
            <button v-if="run.status === 'running'" class="btn go stop" type="button" aria-label="Stop" title="Stop (Esc)" @click="stopRun">
              <Icon name="stop" :size="13" /><span class="bl">Stop</span>
            </button>
            <button
              v-else
              class="btn primary go run"
              type="submit"
              :disabled="!canRun"
              aria-label="Run"
              title="Run (Ctrl+Enter)"
              data-tour="run"
            >
              <Icon name="play" :size="13" /><span class="bl">Run</span>
            </button>
          </div>
          <div v-if="nearLimit" class="cnt mono" :class="{ 'bad-t': tooLong }" aria-live="polite">{{ composer.length }}/{{ max }}</div>
          <div v-if="idle" class="chips" :class="{ end: chipsEnd }" aria-label="Suggested requests" @scroll.passive="onChips">
            <button v-for="p in presets" :key="p.id" class="sugg" type="button" :title="p.prompt" @click="usePreset(p.prompt)">
              {{ p.label }}
            </button>
          </div>
          <div v-else-if="run.status !== 'running'" class="mnew">
            <button class="btn primary newreq" type="button" @click="newRun"><Icon name="plus" :size="15" />New request</button>
          </div>
        </form>
      </div>

      <TracePanel v-if="!idle && !isMobile" />

      <button
        v-if="!mapFailed"
        class="minimap panel"
        :class="{ busy: run.status !== 'idle' }"
        type="button"
        aria-label="Open fleet map"
        title="Fleet map"
        @click="go('/map')"
      >
        <FleetMap :assets="assets" mini @failed="mapFailed = true" />
        <span class="mm-label">Fleet map · {{ assets.filter((a) => fleetStatus(a) !== 'ok').length }} need attention</span>
      </button>
    </aside>

    <section class="main">
      <PaneDetail>
        <div v-if="!idle" class="cscroll">
          <TracePanel v-if="isMobile && !planFocus" />
          <PlanPanel v-if="run.plan" />
          <div v-else-if="run.status === 'running'" class="panel" aria-busy="true">
            <div class="panel-h">Draft WO <span class="chip pending">Reading records</span></div>
            <div class="panel-b wait">
              <div class="skel sk2" />
              <div class="skel sk3" />
              <div class="skel sk4" />
              <div class="skel sk4" />
              <div class="skel sk4" />
            </div>
          </div>
          <div v-else class="panel">
            <div class="panel-h">
              Draft WO <span class="chip bad">{{ run.outcome === 'plan_invalid' ? 'Invalid plan' : 'No plan' }}</span>
            </div>
            <div class="empty">Nothing was written.<button class="btn sm" type="button" @click="newRun">New request</button></div>
          </div>
        </div>
        <div v-else class="panel tpanel att">
          <div class="panel-h">
            Needs attention <span class="count">{{ attention.length }}</span><span class="sp" /><span class="dim hint"
              >Select a row to open the unit</span
            >
          </div>
          <div class="tbox">
            <table class="tbl rows2 list">
              <thead>
                <tr>
                  <th>Asset</th>
                  <th>Issue</th>
                  <th>Status</th>
                  <th class="hide-sm">Dept</th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="(r, i) in attention"
                  :key="i"
                  class="click"
                  :class="{ on: isOpen({ kind: 'asset', id: r.a.id }) }"
                  :data-ref="`asset:${r.a.id}`"
                  tabindex="0"
                  @click="openRef({ kind: 'asset', id: r.a.id })"
                  @keydown.enter.self="openRef({ kind: 'asset', id: r.a.id })"
                >
                  <td class="mcell">
                    <div class="ml1">
                      <span class="mid">{{ r.a.id }}</span><span class="mt muted">{{ r.a.department }}</span>
                    </div>
                    <div class="ml2">
                      <span class="chip" :class="r.chip">{{ r.status }}</span><span class="clip1">{{ r.issue }}</span>
                    </div>
                  </td>
                  <td class="mono nowrap">{{ r.a.id }}</td>
                  <td class="clip m2 grow" :title="r.issue">
                    <span class="lc2">{{ r.issue }}</span>
                  </td>
                  <td class="nowrap">
                    <span class="chip" :class="r.chip">{{ r.status }}</span>
                  </td>
                  <td class="hide-sm muted clip">{{ r.a.department }}</td>
                </tr>
              </tbody>
            </table>
            <div v-if="!attention.length" class="tempty">Nothing overdue or out of service</div>
          </div>
        </div>
      </PaneDetail>
    </section>
  </div>
</template>

<style scoped>
.console {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 380px;
  grid-template-rows: minmax(0, 1fr);
  gap: 10px;
  padding: 10px 12px 12px;
}
.main {
  min-width: 0;
  min-height: 0;
  grid-column: 1;
  grid-row: 1;
  display: flex;
  flex-direction: column;
}
.agent {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
  min-height: 0;
  overflow-y: auto;
  grid-column: 2;
  grid-row: 1;
}
.agent > * {
  flex: none;
}
.cscroll {
  flex: 1 1 0;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.cscroll > * {
  flex: none;
}
.compose {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px 12px;
}
.field {
  position: relative;
}
.field textarea {
  display: block;
  width: 100%;
  resize: none;
  overflow-y: auto;
  min-height: 64px;
  max-height: 200px;
  padding-right: 74px;
  padding-bottom: 8px;
}
.go {
  position: absolute;
  right: 6px;
  bottom: 6px;
}
.cnt {
  font-size: 11px;
  color: var(--text-3);
  text-align: right;
  margin-top: -4px;
}
.chips {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}
.sugg {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 24px;
  padding: 0 8px;
  font-size: 12px;
  border-radius: 3px;
  border: 1px solid var(--line-2);
  background: transparent;
  color: var(--text-2);
  cursor: pointer;
  white-space: nowrap;
  flex: none;
}
.sugg:hover {
  color: var(--text);
  border-color: var(--text-3);
}
.mnew {
  display: none;
}
.wait {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.hint {
  font-weight: 400;
  font-size: 11.5px;
}
.minimap {
  position: relative;
  display: block;
  height: 150px;
  padding: 0;
  overflow: hidden;
  cursor: pointer;
  text-align: left;
}
.minimap:hover {
  border-color: var(--line-2);
}
.mm-label {
  position: absolute;
  left: 6px;
  bottom: 6px;
  font-size: 11px;
  color: var(--text-2);
  background: rgba(14, 15, 17, 0.85);
  padding: 2px 6px;
  border-radius: 3px;
  pointer-events: none;
}
.panel-h .sp {
  flex: 1;
}
/* narrow desktop: request on top (capped), the table or plan below */
@media (max-width: 1100px) {
  .console {
    grid-template-columns: 1fr;
    grid-template-rows: auto minmax(0, 1fr);
  }
  .agent {
    grid-column: 1;
    grid-row: 1;
    max-height: 45vh;
  }
  .main {
    grid-column: 1;
    grid-row: 2;
  }
  .minimap {
    display: none;
  }
  /* tour on the plan: the request and trace fold away so the plan gets the height */
  .pfocus .agent {
    display: none;
  }
  .pfocus .main {
    grid-row: 1 / -1;
  }
}
/* phone: the list fills the screen; the request box is docked at the bottom, in thumb reach */
@media (max-width: 760px) {
  .console {
    display: flex;
    flex-direction: column;
    padding: 0;
    gap: 0;
  }
  .agent {
    order: 2;
    flex: none;
    max-height: none;
    overflow: visible;
    gap: 0;
    padding-bottom: var(--sab, 0px);
    background: #0b0c0e;
    border-top: 1px solid var(--line-2);
  }
  .main {
    order: 1;
    flex: 1 1 0;
  }
  .console.detail .agent,
  .console.hasplan .agent {
    display: none;
  }
  .cscroll {
    gap: 0;
  }
  .cpanel {
    border-width: 0;
    border-radius: 0;
    background: transparent;
  }
  .ch {
    display: none;
  }
  .compose {
    padding: 10px 16px;
    gap: 8px;
  }
  .compose .chips {
    order: -1;
  }
  .field {
    display: flex;
    align-items: flex-end;
    gap: 8px;
  }
  .field textarea {
    flex: 1;
    min-height: 44px;
    /* six lines, so a prefilled request reads in full; past that it scrolls without a bar */
    max-height: 162px;
    scrollbar-width: none;
    font-size: 16px;
    line-height: 1.45;
    padding: 10px 12px;
  }
  .go {
    position: static;
    flex: none;
    width: 44px;
    height: 44px;
    padding: 0;
  }
  .go .bl {
    display: none;
  }
  /* while the agent works, Stop is the one action */
  .running .field textarea {
    display: none;
  }
  .running .go {
    flex: 1;
    width: auto;
  }
  .running .go .bl {
    display: inline;
  }
  .cnt {
    margin-top: -4px;
  }
  .chips {
    flex-wrap: nowrap;
    gap: 8px;
    overflow-x: auto;
    overscroll-behavior-x: contain;
    scrollbar-width: none;
    margin: 0 -16px;
    padding: 0 16px;
  }
  .field textarea::-webkit-scrollbar,
  .chips::-webkit-scrollbar {
    display: none;
  }
  /* the row scrolls sideways: fade the right edge so the next chip reads as "more" */
  .chips {
    mask-image: linear-gradient(to right, #000 calc(100% - 40px), transparent);
  }
  .chips.end {
    mask-image: none;
  }
  .sugg {
    height: 44px;
    padding: 0 14px;
    font-size: 14px;
    border-radius: 22px;
  }
  .sugg:active {
    background: var(--hover);
  }
  .mnew {
    display: flex;
  }
  .mnew .btn {
    flex: 1;
  }
  .att {
    flex: 1 1 auto;
    border-width: 0;
    border-radius: 0;
  }
  .hint {
    display: none;
  }
}
</style>
