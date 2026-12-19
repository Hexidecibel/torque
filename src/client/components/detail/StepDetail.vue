<script setup lang="ts">
import { computed, ref } from 'vue'
import { findStep } from '../../lib/entities'
import { run } from '../../lib/api'
import DataView from './DataView.vue'
import Linkify from '../Linkify.vue'

const props = defineProps<{ id: string }>()
const s = computed(() => findStep(props.id)!)
const raw = ref(false)
const n = computed(() => run.steps.filter((x) => x.kind === 'tool').findIndex((x) => x.key === props.id) + 1)
const json = (v: unknown) => JSON.stringify(v, null, 2)
</script>

<template>
  <div class="det">
    <template v-if="s.kind === 'tool'">
      <div class="dhead">
        <div class="dtitle">
          <span class="mono acc">{{ s.name }}</span><span class="chip" :class="s.isError ? 'bad' : s.done ? 'ok' : 'pending'">{{
            s.isError ? 'Error' : s.done ? 'OK' : 'Running'
          }}</span>
        </div>
        <div class="dim mono">call {{ n }} · {{ s.ms ?? 0 }}ms · {{ run.mode === 'replay' ? 'recorded' : 'live' }}</div>
        <div class="dact">
          <span class="sp" /><button class="btn sm ghost" type="button" :aria-pressed="raw" @click="raw = !raw">
            {{ raw ? 'Table' : 'Raw' }}
          </button>
        </div>
      </div>
      <div class="dsec">
        <div class="label">Arguments</div>
        <pre v-if="raw" class="raw">{{ json(s.input) }}</pre>
        <DataView v-else :data="s.input" />
      </div>
      <div class="dsec">
        <div class="label">Result</div>
        <pre v-if="raw" class="raw">{{ json(s.output) }}</pre>
        <DataView v-else-if="s.done" :data="s.output" />
        <div v-else class="dim">Waiting</div>
      </div>
    </template>
    <div v-else-if="s.kind === 'text'" class="dsec">
      <div class="label">Agent</div>
      <p class="prose"><Linkify :text="s.text" /></p>
    </div>
    <div v-else class="dsec dim">No detail for this step.</div>
  </div>
</template>
