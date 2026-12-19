<script setup lang="ts">
// Tool data as tables: objects as key/value rows, lists of objects as a grid.
import { computed } from 'vue'
import { HIDDEN_FIELDS, humanize, meterField, toReadable } from '../../lib/format'
import Linkify from '../Linkify.vue'

const props = defineProps<{ data: unknown }>()
type Row = Record<string, unknown>
const isObj = (v: unknown): v is Row => !!v && typeof v === 'object' && !Array.isArray(v)
const scalar = (v: unknown) =>
  v === null || v === undefined ? '—' : typeof v === 'object' ? toReadable(v).trim().replace(/\n\s*/g, ' · ') : String(v)
const entries = computed(() => (isObj(props.data) ? Object.entries(props.data).filter(([k]) => !HIDDEN_FIELDS.has(k)) : []))
const gridOf = (v: unknown) => {
  if (!Array.isArray(v) || !v.length || !v.every(isObj)) return null
  const cols = [...new Set(v.flatMap((r) => Object.keys(r)))].slice(0, 7)
  return { cols, rows: v as Row[] }
}
</script>

<template>
  <div class="dv">
    <template v-if="isObj(data)">
      <template v-for="[k, v] in entries" :key="k">
        <div v-if="gridOf(v)" class="dvg">
          <div class="label">
            {{ humanize(k) }} <span class="count">{{ (v as unknown[]).length }}</span>
          </div>
          <div class="tbl-wrap">
            <table class="tbl">
              <thead>
                <tr>
                  <th v-for="c in gridOf(v)!.cols" :key="c">{{ humanize(c) }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="(r, i) in gridOf(v)!.rows" :key="i">
                  <td v-for="c in gridOf(v)!.cols" :key="c" class="clip"><Linkify :text="meterField(c, r[c]) ?? scalar(r[c])" /></td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </template>
      <dl class="kv dvkv">
        <template v-for="[k, v] in entries" :key="k">
          <template v-if="!gridOf(v)"
            ><dt>{{ humanize(k) }}</dt>
            <dd><Linkify :text="Array.isArray(v) && !v.length ? 'none' : (meterField(k, v) ?? scalar(v))" /></dd
          ></template>
        </template>
      </dl>
    </template>
    <div v-else-if="gridOf(data)" class="tbl-wrap">
      <table class="tbl">
        <thead>
          <tr>
            <th v-for="c in gridOf(data)!.cols" :key="c">{{ humanize(c) }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(r, i) in gridOf(data)!.rows" :key="i">
            <td v-for="c in gridOf(data)!.cols" :key="c" class="clip"><Linkify :text="meterField(c, r[c]) ?? scalar(r[c])" /></td>
          </tr>
        </tbody>
      </table>
    </div>
    <div v-else class="muted"><Linkify :text="scalar(data)" /></div>
  </div>
</template>
