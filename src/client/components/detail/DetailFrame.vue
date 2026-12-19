<script setup lang="ts">
// The chrome around any detail: back, breadcrumbs of the stack, close.
// Desktop drawer: Back (when drilled in) on the left, X on the right.
// Phone: one control on the left, Back when drilled in, else Close; a swipe
// down on the header also closes.
import { computed, provide } from 'vue'
import { stack, backRef, closeDetail, popTo, refKey, type ERef } from '../../lib/router'
import { exists, refTitle, KIND_LABEL } from '../../lib/entities'
import Icon from '../Icon.vue'
import AssetDetail from './AssetDetail.vue'
import WoDetail from './WoDetail.vue'
import PartDetail from './PartDetail.vue'
import PoDetail from './PoDetail.vue'
import PersonDetail from './PersonDetail.vue'
import VmrsDetail from './VmrsDetail.vue'
import PlanDetail from './PlanDetail.vue'
import StepDetail from './StepDetail.vue'
import FlagDetail from './FlagDetail.vue'

const props = defineProps<{ r: ERef; mode: 'drawer' | 'pane' | 'full' }>()
provide('inDetail', true)
const BODY = {
  asset: AssetDetail,
  wo: WoDetail,
  part: PartDetail,
  po: PoDetail,
  tech: PersonDetail,
  vmrs: VmrsDetail,
  plan: PlanDetail,
  step: StepDetail,
  flag: FlagDetail,
}
const ok = computed(() => exists(props.r))
const crumbs = computed(() => (props.mode === 'full' ? [props.r] : stack.value))
const canBack = computed(() => props.mode === 'full' || stack.value.length > 1)
const lead = computed(() => (canBack.value ? 'back' : props.mode === 'pane' ? 'close' : null))
const trailX = computed(() => props.mode === 'drawer')
function onLead() {
  if (lead.value === 'back') backRef()
  else closeDetail()
}

let y0: number | null = null
const touchStart = (e: TouchEvent) => (y0 = props.mode === 'pane' ? e.touches[0].clientY : null)
function touchEnd(e: TouchEvent) {
  if (y0 !== null && e.changedTouches[0].clientY - y0 > 60) closeDetail()
  y0 = null
}
</script>

<template>
  <section class="dframe" :class="mode" :aria-label="KIND_LABEL[r.kind]">
    <header class="dbar panel-h" @touchstart.passive="touchStart" @touchend="touchEnd">
      <button
        v-if="lead"
        class="btn ghost icon sm dlead"
        type="button"
        :aria-label="lead === 'back' ? 'Back' : 'Close'"
        :title="lead === 'back' ? 'Back' : 'Close (Esc)'"
        @click="onLead"
      >
        <Icon name="arrowLeft" :size="16" />
      </button>
      <ol class="dcrumbs">
        <li class="dkind">{{ KIND_LABEL[r.kind] }}</li>
        <li v-for="(c, i) in crumbs" :key="refKey(c)" :class="{ last: i === crumbs.length - 1 }">
          <button v-if="i < crumbs.length - 1" type="button" @click="popTo(i)">{{ refTitle(c) }}</button>
          <span v-else>{{ refTitle(c) }}</span>
        </li>
      </ol>
      <span class="sp" />
      <button v-if="trailX" class="btn ghost icon sm" type="button" aria-label="Close" title="Close (Esc)" @click="closeDetail">
        <Icon name="x" :size="14" />
      </button>
    </header>
    <div class="dbody">
      <component :is="BODY[r.kind]" v-if="ok" :id="r.id" :key="refKey(r)" />
      <div v-else class="empty">Not in this session<template v-if="r.kind === 'step' || r.kind === 'flag'"> · run cleared</template></div>
    </div>
  </section>
</template>
