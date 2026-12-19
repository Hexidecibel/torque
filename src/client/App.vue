<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { ROUTES, currentPath, go, onLinkClick, subCrumb, fullRef, paneRef, isMobile } from './lib/router'
import { refTitle } from './lib/entities'
import { state, loadError, refresh, setRole, resetSandbox, pendingPos, run } from './lib/api'
import { tour, startTour, shouldAutoStart, planFocus, welcome } from './lib/tour'
import type { Role } from '../shared/schemas'
import Logo from './components/Logo.vue'
import Icon from './components/Icon.vue'
import Help from './components/Help.vue'
import Toasts from './components/Toasts.vue'
import Tour from './components/Tour.vue'
import Welcome from './components/Welcome.vue'
import Drawer from './components/Drawer.vue'
import Tooltip from './components/Tooltip.vue'
import DetailPage from './views/DetailPage.vue'
import ConsoleView from './views/ConsoleView.vue'
import WorkOrdersView from './views/WorkOrdersView.vue'
import MapView from './views/MapView.vue'
import PartsView from './views/PartsView.vue'
import ReviewView from './views/ReviewView.vue'
import EvalsView from './views/EvalsView.vue'
import AboutView from './views/AboutView.vue'

const views: Record<string, unknown> = {
  '/': ConsoleView,
  '/work-orders': WorkOrdersView,
  '/map': MapView,
  '/parts': PartsView,
  '/review': ReviewView,
  '/evals': EvalsView,
  '/about': AboutView,
}
const view = computed(() => (fullRef.value ? DetailPage : (views[currentPath.value] ?? ConsoleView)))
const title = computed(() => ROUTES.find((r) => r.path === currentPath.value)?.label ?? 'Ask')
const FLEET = ROUTES.filter((r) => r.fleet)
const inFleet = computed(() => FLEET.some((r) => r.path === currentPath.value))
// The Fleet tab returns to the records screen you last used.
const lastFleet = ref('/map')
watch(currentPath, (p) => {
  if (FLEET.some((r) => r.path === p)) lastFleet.value = p
})

const crumbs = computed(() => {
  const out = [title.value]
  if (fullRef.value) out.push(refTitle(fullRef.value))
  else if (currentPath.value === '/' && run.plan) {
    out.push(run.plan.plan.assetId)
    out.push(run.applyResult?.created.workOrderId ?? 'Draft')
  } else if (subCrumb.value) out.push(subCrumb.value)
  return out
})

const roles = computed(() => (state.value ? (Object.keys(state.value.roles) as Role[]) : []))
const ROLE_SHORT: Record<Role, string> = { technician: 'Tech', parts_clerk: 'Parts', fleet_manager: 'Mgr', shop_manager: 'Shop' }
const live = computed(() => state.value?.spend.mode === 'live')
const MODE_TEXT: Record<string, string> = {
  no_invite: 'Recorded runs · live mode is invite-only',
  daily_cap: 'Recorded runs · daily budget used',
  key_cap: 'Recorded runs · invite budget used',
  ip_limit: 'Recorded runs · hourly limit reached',
  no_api_key: 'Recorded runs',
}
const modeText = computed(() => {
  const s = state.value?.spend
  if (!s) return ''
  if (s.mode === 'live') return s.keyCapUsd ? `Live · $${s.keySpentUsd.toFixed(2)} of $${s.keyCapUsd.toFixed(2)}` : 'Live'
  return MODE_TEXT[s.reasonCode ?? ''] ?? 'Recorded runs'
})
const openWos = computed(() => state.value?.workOrders.filter((w) => w.closed === null).length ?? 0)
function countFor(path: string) {
  if (path === '/review') return pendingPos.value.length || null
  if (path === '/work-orders') return openWos.value || null
  return null
}

function onRole(e: Event) {
  void setRole((e.target as HTMLSelectElement).value as Role)
}
function onReset() {
  if (run.status === 'running') return
  void resetSandbox()
}

// Phone tab bar: Ask, Fleet (the records, with a strip to switch between them), More.
const fleetCount = computed(() => pendingPos.value.length || null)
const moreOpen = ref(false)
const inMore = computed(() => currentPath.value === '/about')
function moreGo(path: string) {
  moreOpen.value = false
  go(path)
}
function moreTour() {
  moreOpen.value = false
  void startTour()
}
function moreReset() {
  moreOpen.value = false
  onReset()
}
function focusPrompt() {
  if (currentPath.value !== '/') go('/')
  requestAnimationFrame(() => document.getElementById('prompt')?.focus())
}
function onKey(e: KeyboardEvent) {
  if (tour.active || welcome.value) return
  const t = e.target as HTMLElement | null
  const typing = !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault()
    focusPrompt()
  } else if (e.key === '/' && !typing && !e.metaKey && !e.ctrlKey) {
    e.preventDefault()
    focusPrompt()
  }
}

// Phone keyboard: while it is open the tab bar steps aside and the shell shrinks to the
// visible area, so the docked request box stays above the keys (iOS does not resize).
const kb = ref(false)
const vvh = ref<number | null>(null)
function onViewport() {
  const vv = window.visualViewport
  if (!vv) return
  kb.value = isMobile.value && window.innerHeight - vv.height > 140
  vvh.value = kb.value ? Math.round(vv.height) : null
  if (kb.value) window.scrollTo(0, 0)
}
// A detail on a phone is a pushed screen with its own Back: the tab bar steps aside.
// So it does while the tour walks the plan, which needs the height.
const pushed = computed(() => isMobile.value && (!!paneRef.value || planFocus.value))

onMounted(() => {
  void refresh()
  window.addEventListener('keydown', onKey)
  window.visualViewport?.addEventListener('resize', onViewport)
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKey)
  window.visualViewport?.removeEventListener('resize', onViewport)
})
const stopAuto = watch(state, (s) => {
  if (!s) return
  stopAuto()
  if (shouldAutoStart() && currentPath.value === '/') setTimeout(() => (welcome.value = !tour.active), 300)
})
</script>

<template>
  <a class="skip" href="#main">Skip to content</a>
  <div class="shell" :class="{ pushed, kb }" :style="vvh ? { '--vvh': `${vvh}px` } : undefined">
    <aside class="side" aria-label="Main">
      <a class="brand" href="/" @click="onLinkClick($event, '/')"><Logo wordmark /></a>
      <nav>
        <a
          v-for="r in ROUTES.filter((x) => x.path === '/')"
          :key="r.path"
          :href="r.path"
          class="nav"
          :class="{ on: currentPath === r.path }"
          :aria-current="currentPath === r.path ? 'page' : undefined"
          data-tour="nav-console"
          @click="onLinkClick($event, r.path)"
        >
          <Icon :name="r.icon" :size="15" /><span>{{ r.label }}</span>
        </a>
        <span class="group">Fleet</span>
        <a
          v-for="r in FLEET"
          :key="r.path"
          :href="r.path"
          class="nav"
          :class="{ on: currentPath === r.path }"
          :aria-current="currentPath === r.path ? 'page' : undefined"
          :data-tour="`nav-${r.path.slice(1) || 'console'}`"
          @click="onLinkClick($event, r.path)"
        >
          <Icon :name="r.icon" :size="15" /><span>{{ r.label }}</span>
          <span v-if="countFor(r.path)" class="n">{{ countFor(r.path) }}</span>
        </a>
      </nav>
      <div class="side-foot">
        <a
          href="/about"
          class="nav"
          :class="{ on: currentPath === '/about' }"
          :aria-current="currentPath === '/about' ? 'page' : undefined"
          data-tour="nav-about"
          @click="onLinkClick($event, '/about')"
          ><Icon name="info" :size="15" /><span>About</span></a
        >
        <button class="nav" type="button" @click="startTour()"><Icon name="play" :size="15" /><span>Tour</span></button>
      </div>
    </aside>

    <div class="col">
      <header class="top">
        <span class="mlogo"><Logo /></span>
        <span class="mtitle">{{ fullRef ? refTitle(fullRef) : title }}</span>
        <ol class="crumbs" aria-label="Breadcrumb">
          <li v-for="(c, i) in crumbs" :key="i" :class="{ last: i === crumbs.length - 1, mono: i > 0 }">{{ c }}</li>
        </ol>
        <span class="sp" />
        <template v-if="state">
          <span class="mode" :class="{ live }" data-tour="mode">
            <span class="dot" /><span class="mtext">{{ modeText }}</span
            ><span class="mshort">{{ live ? 'Live' : 'Replay' }}</span>
            <Help label="About replay mode">
              <template v-if="live"
                >Live runs call the model and count against this invite's budget. Over budget, runs fall back to recordings.</template
              >
              <template v-else
                >A run recorded from the live model, streamed again. The plan is re-checked against your sandbox and role, so Apply,
                permissions and the review queue are real.</template
              >
            </Help>
          </span>
          <label class="sr" for="role">Role</label>
          <span class="rolebox">
            <span class="rshort" aria-hidden="true">{{ ROLE_SHORT[state.role] }}</span><Icon name="chevronDown" :size="12" class="rchev" />
            <select id="role" class="input role-select" :value="state.role" title="Acting as" data-tour="role" @change="onRole">
              <option v-for="r in roles" :key="r" :value="r">{{ state.roles[r].label }}</option>
            </select>
          </span>
          <button class="btn ghost icon dsk" type="button" aria-label="Start tour" title="Tour" @click="startTour()">
            <Icon name="help" :size="16" />
          </button>
          <button
            class="btn ghost icon dsk"
            type="button"
            aria-label="Reset sandbox"
            title="Reset sandbox"
            :disabled="run.status === 'running'"
            @click="onReset"
          >
            <Icon name="reset" :size="15" />
          </button>
        </template>
      </header>

      <main id="main" tabindex="-1">
        <div v-if="loadError && !state" class="page">
          <div class="panel empty">
            <Icon name="alert" class="bad-t" />{{ loadError }}<button class="btn sm" type="button" @click="refresh">Retry</button>
          </div>
        </div>
        <div v-else-if="!state" class="page loading" aria-busy="true">
          <div class="skel sk6" />
          <div class="grid">
            <div class="skel sk5" />
            <div class="skel sk5" />
          </div>
        </div>
        <template v-else>
          <nav v-if="isMobile && inFleet && !fullRef" class="fstrip" aria-label="Fleet">
            <a
              v-for="r in FLEET"
              :key="r.path"
              :href="r.path"
              :class="{ on: currentPath === r.path }"
              :aria-current="currentPath === r.path ? 'page' : undefined"
              @click="onLinkClick($event, r.path)"
              >{{ r.short }}<i v-if="countFor(r.path)" class="fn">{{ countFor(r.path) }}</i></a
            >
          </nav>
          <component :is="view" />
        </template>
      </main>
    </div>

    <nav class="tabs" aria-label="Main">
      <a
        href="/"
        :class="{ on: currentPath === '/' }"
        :aria-current="currentPath === '/' ? 'page' : undefined"
        @click="onLinkClick($event, '/')"
      >
        <Icon name="console" :size="18" /><span>Ask</span>
      </a>
      <a
        :href="lastFleet"
        :class="{ on: inFleet }"
        :aria-current="inFleet ? 'page' : undefined"
        data-tour="tab-fleet"
        @click="onLinkClick($event, lastFleet)"
      >
        <Icon name="grid" :size="18" /><span>Fleet</span><i v-if="fleetCount" class="badge">{{ fleetCount }}</i>
      </a>
      <button
        type="button"
        :class="{ on: inMore || moreOpen }"
        :aria-expanded="moreOpen"
        aria-controls="more-menu"
        @click="moreOpen = !moreOpen"
      >
        <Icon name="more" :size="18" /><span>More</span>
      </button>
    </nav>
    <div v-if="moreOpen" class="more-scrim" aria-hidden="true" @click="moreOpen = false" />
    <div v-if="moreOpen" id="more-menu" class="more-menu" role="menu">
      <button type="button" role="menuitem" :class="{ on: currentPath === '/about' }" @click="moreGo('/about')">
        <Icon name="info" :size="15" />About
      </button>
      <button type="button" role="menuitem" @click="moreTour"><Icon name="play" :size="15" />Tour</button>
      <button type="button" role="menuitem" :disabled="run.status === 'running'" @click="moreReset">
        <Icon name="reset" :size="15" />Reset sandbox
      </button>
    </div>
  </div>
  <Drawer />
  <Toasts />
  <Tooltip />
  <Tour />
  <Welcome />
</template>

<style scoped>
.skip {
  position: absolute;
  left: -999px;
  top: 6px;
  z-index: 100;
  background: var(--surface-2);
  padding: 6px 10px;
  border-radius: var(--r);
}
.skip:focus {
  left: 8px;
}
.shell {
  display: flex;
  height: calc(100dvh - var(--tour-pad, 0px));
  overflow: hidden;
}
.side {
  width: var(--side);
  flex: none;
  height: 100%;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  border-right: 1px solid var(--line);
  background: #0b0c0e;
  padding: 0 8px 8px;
}
.brand {
  display: flex;
  align-items: center;
  height: var(--top);
  padding: 0 6px;
  text-decoration: none;
}
nav {
  display: flex;
  flex-direction: column;
  gap: 1px;
}
.nav {
  display: flex;
  align-items: center;
  gap: 9px;
  height: 28px;
  padding: 0 8px;
  border-radius: var(--r);
  width: 100%;
  color: var(--text-2);
  text-decoration: none;
  font-size: 13px;
  background: none;
  border: 0;
  cursor: pointer;
  text-align: left;
}
.nav:hover {
  background: var(--hover);
  color: var(--text);
}
.nav.on {
  background: var(--surface-2);
  color: var(--text);
  box-shadow: inset 2px 0 0 var(--accent);
}
.nav .n {
  margin-left: auto;
  font-size: 11px;
  color: var(--text-3);
  font-variant-numeric: tabular-nums;
}
.side-foot {
  margin-top: auto;
  border-top: 1px solid var(--line);
  padding-top: 6px;
}
.col {
  flex: 1;
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
}
.top {
  position: relative;
  flex: none;
  z-index: 20;
  height: var(--top);
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 12px 0 16px;
  border-bottom: 1px solid var(--line);
  background: var(--bg);
}
.top .sp {
  flex: 1;
}
.mlogo {
  display: none;
}
.crumbs {
  display: flex;
  align-items: center;
  list-style: none;
  margin: 0;
  padding: 0;
  min-width: 0;
  font-size: 13px;
  color: var(--text-3);
  white-space: nowrap;
  overflow: hidden;
}
.crumbs li + li::before {
  content: '/';
  margin: 0 8px;
  color: var(--line-2);
}
.crumbs li.last {
  color: var(--text);
}
.crumbs li.mono {
  font-family: var(--mono);
  font-size: 12px;
}
.mode {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: var(--text-2);
  margin-right: 4px;
}
.mode .dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--text-3);
}
.mode.live .dot {
  background: var(--ok);
}
.mshort {
  display: none;
}
.role-select {
  width: 132px;
  font-size: 12px;
}
/* main never scrolls for list screens (their table boxes do); text pages
   such as About scroll here */
main {
  flex: 1;
  min-width: 0;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  display: flex;
  flex-direction: column;
}
main > :not(.view) {
  flex: none;
}
.rolebox {
  display: contents;
}
.rshort,
.rchev {
  display: none;
}
main:focus {
  outline: none;
}
.loading {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.loading .grid {
  display: grid;
  grid-template-columns: 1fr 380px;
  gap: 10px;
}
.tabs {
  display: none;
}
@media (max-width: 1100px) {
  .mtext {
    display: none;
  }
  .mshort {
    display: inline;
  }
}
.mtitle {
  display: none;
}
.group {
  margin: 14px 8px 4px;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--text-3);
}
.fstrip {
  display: flex;
  flex-direction: row;
  gap: 4px;
  padding: 8px 16px 8px 8px;
  overflow-x: auto;
  scrollbar-width: none;
  border-bottom: 1px solid var(--line);
  /* on narrow phones the row scrolls: the right edge fades so the cut reads as "more" */
  mask-image: linear-gradient(to right, #000 calc(100% - 16px), transparent);
}
.fstrip a {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 44px;
  padding: 0 10px;
  border-radius: 22px;
  border: 1px solid var(--line-2);
  color: var(--text-2);
  text-decoration: none;
  font-size: 14px;
}
.fstrip a.on {
  color: var(--text);
  border-color: var(--accent);
  background: rgba(255, 255, 255, 0.06);
}
.fn {
  font-style: normal;
  font-size: 12px;
  color: var(--text-3);
}
@media (max-width: 760px) {
  .shell {
    flex-direction: column;
    height: calc(100dvh - var(--tour-pad, 0px));
    min-height: 0;
    overflow: hidden;
    padding-top: env(safe-area-inset-top);
  }
  .col {
    min-height: 0;
    flex: 1;
  }
  .top {
    position: static;
    flex: none;
    height: 48px;
  }
  .shell.kb {
    height: var(--vvh, 100dvh);
  }
  .shell.pushed,
  .shell.kb {
    --sab: env(safe-area-inset-bottom);
  }
  .shell.pushed .tabs,
  .shell.kb .tabs {
    display: none;
  }
  main {
    overscroll-behavior: contain;
  }
  .crumbs,
  .dsk {
    display: none;
  }
  .mtitle {
    display: block;
    font-weight: 600;
    font-size: 16px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    min-width: 0;
  }
  .side {
    display: none;
  }
  .top {
    padding: 0 8px 0 12px;
    gap: 6px;
  }
  .mlogo {
    display: inline-flex;
    margin-right: 4px;
  }
  .mode {
    margin-right: 2px;
  }
  .mode :deep(.help) {
    display: none;
  }
  .crumbs {
    font-size: 12px;
  }
  .rolebox {
    position: relative;
    display: inline-flex;
    align-items: center;
    gap: 3px;
    height: 34px;
    padding: 0 8px 0 10px;
    flex: none;
    border: 1px solid var(--line-2);
    border-radius: 17px;
    font-size: 13px;
    font-weight: 600;
    color: var(--text);
    white-space: nowrap;
  }
  .rolebox:focus-within {
    border-color: var(--accent);
  }
  .rshort {
    display: inline;
  }
  .rchev {
    display: inline-block;
    color: var(--text-3);
  }
  /* the native select sits on top, invisible: tapping opens the OS sheet with the full names */
  .role-select {
    position: absolute;
    inset: -6px 0;
    width: 100%;
    height: calc(100% + 12px);
    opacity: 0;
    font-size: 16px;
    cursor: pointer;
  }
  .loading .grid {
    grid-template-columns: 1fr;
  }
  .tabs {
    display: flex;
    flex-direction: row;
    gap: 0;
    flex: none;
    height: calc(52px + env(safe-area-inset-bottom));
    z-index: 25;
    background: #0b0c0e;
    border-top: 1px solid var(--line);
    padding-bottom: env(safe-area-inset-bottom);
  }
  .tabs a,
  .tabs button {
    position: relative;
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 3px;
    height: 52px;
    color: var(--text-3);
    text-decoration: none;
    font-size: 12px;
    min-width: 0;
    background: none;
    border: 0;
    cursor: pointer;
    padding: 0;
  }
  .tabs a:active,
  .tabs button:active {
    background: var(--hover);
  }
  .tabs a.on,
  .tabs button.on {
    color: var(--text);
    box-shadow: inset 0 2px 0 var(--accent);
  }
  .badge {
    position: absolute;
    top: 5px;
    left: calc(50% + 6px);
    min-width: 17px;
    height: 17px;
    padding: 0 4px;
    border-radius: 8px;
    background: var(--surface-2);
    border: 1px solid var(--line-2);
    color: var(--text-2);
    font: 600 11px/14px var(--sans);
    font-style: normal;
    text-align: center;
  }
  .more-scrim {
    position: fixed;
    inset: 0;
    z-index: 40;
  }
  .more-menu {
    position: fixed;
    right: 6px;
    bottom: calc(58px + env(safe-area-inset-bottom));
    z-index: 41;
    min-width: 200px;
    padding: 4px;
    background: #262a30;
    border: 1px solid #3a3f47;
    border-radius: 6px;
    box-shadow: 0 10px 28px rgba(0, 0, 0, 0.55);
    display: flex;
    flex-direction: column;
  }
  .more-menu button {
    display: flex;
    align-items: center;
    gap: 10px;
    height: 48px;
    padding: 0 14px;
    border: 0;
    background: none;
    color: var(--text);
    cursor: pointer;
    border-radius: 4px;
    font-size: 15px;
    text-align: left;
  }
  .more-menu button:hover,
  .more-menu button.on {
    background: rgba(255, 255, 255, 0.06);
  }
  .more-menu button:disabled {
    opacity: 0.45;
  }
}
</style>
