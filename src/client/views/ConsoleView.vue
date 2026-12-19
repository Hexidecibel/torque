<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { state, run, startRun, stopRun, clearRun, draftPrompt, composer } from '../lib/api'
import { go, openRef, isOpen, useListNav, paneRef, refKey } from '../lib/router'
import { fleetStatus, type Asset } from '../lib/fleet'
import Icon from '../components/Icon.vue'
import TracePanel from '../components/TracePanel.vue'
import PlanPanel from '../components/PlanPanel.vue'
import FleetMap from '../components/FleetMap.vue'
import SplitPane from '../components/SplitPane.vue'
import PaneDetail from '../components/PaneDetail.vue'

const box = ref<HTMLTextAreaElement | null>(null)
const mapFailed = ref(false)
const max = computed(() => state.value?.limits.maxPromptChars ?? 600)
const tooLong = computed(() => composer.value.length > max.value)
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
    for (const i of a.inspections) if (i.state === 'overdue') out.push({ a, issue: i.label, chip: 'orange', status: `${-i.daysUntilDue}d overdue` })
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
function usePreset(text: string) {
  composer.value = text
  void nextTick(() => box.value?.focus())
}
function prefill(a: Asset) {
  composer.value = `${a.unit}: `
  void nextTick(() => {
    box.value?.focus()
    box.value?.setSelectionRange(composer.value.length, composer.value.length)
  })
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
  composer.value = ''
  void nextTick(() => box.value?.focus())
}
watch(draftPrompt, (v) => {
  if (v) {
    composer.value = v
    draftPrompt.value = ''
    void nextTick(() => {
      box.value?.focus()
      box.value?.setSelectionRange(v.length, v.length)
    })
  }
}, { immediate: true })
const idle = computed(() => run.status === 'idle')
</script>

<template>
  <div class="view console">
    <SplitPane :reveal="paneRef ? refKey(paneRef) : run.plan?.planId" :label="['Request and trace', 'Plan']">
      <template #top>
        <aside class="agent">
          <div class="panel" data-tour="composer">
            <div class="panel-h">
              Request
              <span class="sp" />
              <button v-if="!idle && run.status !== 'running'" class="btn sm ghost" type="button" @click="newRun"><Icon name="plus" :size="13" />New</button>
            </div>
            <form class="panel-b compose" @submit.prevent="submit">
              <label class="sr" for="prompt">Request</label>
              <textarea
                id="prompt" ref="box" v-model="composer" class="input" rows="3" :maxlength="max + 50"
                placeholder="Unit and problem, e.g. Bus 22 no heat" :disabled="run.status === 'running'" @keydown="onKey"
              />
              <div class="row">
                <span class="dim mono" :class="{ 'bad-t': tooLong }">{{ composer.length }}/{{ max }}</span>
                <span class="sp" />
                <button v-if="run.status === 'running'" class="btn" type="button" @click="stopRun"><Icon name="stop" :size="13" />Stop</button>
                <button v-else class="btn primary run" type="submit" :disabled="!canRun" title="Run (Ctrl+Enter)" data-tour="run"><Icon name="play" :size="13" />Run</button>
              </div>
              <div v-if="idle" class="chips" aria-label="Suggested requests">
                <button v-for="p in presets" :key="p.id" class="sugg" type="button" :title="p.prompt" @click="usePreset(p.prompt)">{{ p.label }}</button>
              </div>
            </form>
          </div>

          <TracePanel v-if="!idle" />

          <button v-if="!mapFailed" class="minimap panel" :class="{ busy: run.status !== 'idle' }" type="button" aria-label="Open fleet map" title="Fleet map" @click="go('/map')">
            <FleetMap :assets="assets" mini @failed="mapFailed = true" />
            <span class="mm-label">Fleet map · {{ assets.filter((a) => fleetStatus(a) !== 'ok').length }} need attention</span>
          </button>
        </aside>
      </template>
      <template #bottom>
        <section class="main">
          <PaneDetail>
          <PlanPanel v-if="run.plan" />
          <div v-else-if="run.status === 'running'" class="panel" aria-busy="true">
            <div class="panel-h">Draft WO <span class="chip pending">Reading records</span></div>
            <div class="panel-b wait"><div class="skel sk2" /><div class="skel sk3" /><div class="skel sk4" /><div class="skel sk4" /><div class="skel sk4" /></div>
          </div>
          <div v-else-if="run.status === 'error' || run.status === 'done'" class="panel">
            <div class="panel-h">Draft WO <span class="chip bad">{{ run.outcome === 'plan_invalid' ? 'Invalid plan' : 'No plan' }}</span></div>
            <div class="empty">Nothing was written.<button class="btn sm" type="button" @click="newRun">New request</button></div>
          </div>
          <div v-else class="panel">
            <div class="panel-h">Needs attention <span class="count">{{ attention.length }}</span></div>
            <div class="tbl-wrap">
              <table class="tbl">
                <thead><tr><th>Asset</th><th>Issue</th><th>Status</th><th class="hide-sm">Dept</th><th /></tr></thead>
                <tbody>
                  <tr
                    v-for="(r, i) in attention" :key="i" class="click" :class="{ on: isOpen({ kind: 'asset', id: r.a.id }) }" :data-ref="`asset:${r.a.id}`" tabindex="0"
                    @click="openRef({ kind: 'asset', id: r.a.id })" @keydown.enter.self="openRef({ kind: 'asset', id: r.a.id })"
                  >
                    <td class="mono nowrap">{{ r.a.id }}</td>
                    <td class="clip">{{ r.issue }}</td>
                    <td><span class="chip" :class="r.chip">{{ r.status }}</span></td>
                    <td class="hide-sm muted clip">{{ r.a.department }}</td>
                    <td class="num"><button class="btn sm ghost" type="button" :aria-label="`New request for ${r.a.id}`" title="New request" @click.stop="prefill(r.a)"><Icon name="plus" :size="13" /></button></td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
          </PaneDetail>
        </section>
      </template>
    </SplitPane>
  </div>
</template>

<style scoped>
.console { display: grid; grid-template-columns: minmax(0, 1fr) 380px; gap: 10px; padding: 10px 12px 40px; align-items: start; }
.main { min-width: 0; grid-column: 1; grid-row: 1; }
.agent { display: flex; flex-direction: column; gap: 10px; min-width: 0; position: sticky; top: calc(var(--top) + 10px); grid-column: 2; grid-row: 1; }
.compose { display: flex; flex-direction: column; gap: 8px; }
.compose textarea { width: 100%; min-height: 64px; }
.row { display: flex; align-items: center; gap: 8px; }
.row .sp { flex: 1; }
.chips { display: flex; flex-wrap: wrap; gap: 4px; }
.sugg {
  height: 22px; padding: 0 7px; font-size: 12px; border-radius: 3px; border: 1px solid var(--line-2);
  background: transparent; color: var(--text-2); cursor: pointer;
}
.sugg:hover { color: var(--text); border-color: var(--text-3); }
.wait { display: flex; flex-direction: column; gap: 8px; }
.minimap { position: relative; display: block; height: 150px; padding: 0; overflow: hidden; cursor: pointer; text-align: left; }
.minimap:hover { border-color: var(--line-2); }
.mm-label {
  position: absolute; left: 6px; bottom: 6px; font-size: 11px; color: var(--text-2); background: rgba(14, 15, 17, .85);
  padding: 2px 6px; border-radius: 3px; pointer-events: none;
}
.panel-h .sp { flex: 1; }
@media (max-width: 1100px) {
  .console { grid-template-columns: 1fr; }
  .agent { position: static; grid-column: 1; grid-row: 1; }
  .main { grid-row: 2; }
}
@media (max-width: 760px) {
  .console { display: block; padding: 0; }
  .agent { gap: 0; }
  .main { min-height: 100%; }
  .minimap { display: none; }
  .compose textarea { min-height: 52px; }
}
</style>
