<script setup lang="ts">
// The chrome around any detail: back, breadcrumbs of the stack, open-full, close.
import { computed, provide } from 'vue'
import { stack, backRef, closeDetail, openFull, popTo, refKey, type ERef } from '../../lib/router'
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
// Steps and flags live only in the current run, so they have no full page of their own.
const canFull = computed(() => props.mode !== 'full' && props.r.kind !== 'step' && props.r.kind !== 'flag')
</script>

<template>
  <section class="dframe" :class="mode" :aria-label="KIND_LABEL[r.kind]">
    <header class="dbar panel-h">
      <button v-if="canBack" class="btn ghost icon sm" type="button" aria-label="Back" title="Back" @click="backRef">
        <Icon name="arrowLeft" :size="14" />
      </button>
      <ol class="dcrumbs">
        <li class="dkind">{{ KIND_LABEL[r.kind] }}</li>
        <li v-for="(c, i) in crumbs" :key="refKey(c)" :class="{ last: i === crumbs.length - 1 }">
          <button v-if="i < crumbs.length - 1" type="button" @click="popTo(i)">{{ refTitle(c) }}</button>
          <span v-else>{{ refTitle(c) }}</span>
        </li>
      </ol>
      <span class="sp" />
      <button
        v-if="canFull"
        class="btn ghost icon sm"
        type="button"
        :aria-label="mode === 'pane' ? 'Expand' : 'Open full page'"
        :title="mode === 'pane' ? 'Expand' : 'Open full page'"
        @click="openFull(r)"
      >
        <Icon :name="mode === 'pane' ? 'expand' : 'external'" :size="14" />
      </button>
      <button v-if="mode !== 'full'" class="btn ghost icon sm" type="button" aria-label="Close" title="Close (Esc)" @click="closeDetail">
        <Icon name="x" :size="14" />
      </button>
    </header>
    <div class="dbody">
      <component :is="BODY[r.kind]" v-if="ok" :id="r.id" :key="refKey(r)" />
      <div v-else class="empty">Not in this session<template v-if="r.kind === 'step' || r.kind === 'flag'"> · run cleared</template></div>
    </div>
  </section>
</template>
