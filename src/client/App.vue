<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted } from 'vue'
import { ROUTES, currentPath, go, onLinkClick } from './lib/router'
import { state, loadError, refresh, setRole, resetSandbox, pendingPos, run } from './lib/api'
import type { Role } from '../shared/types'
import Logo from './components/Logo.vue'
import Icon from './components/Icon.vue'
import Toasts from './components/Toasts.vue'
import ConsoleView from './views/ConsoleView.vue'
import WorkOrdersView from './views/WorkOrdersView.vue'
import PartsView from './views/PartsView.vue'
import ReviewView from './views/ReviewView.vue'
import EvalsView from './views/EvalsView.vue'
import AboutView from './views/AboutView.vue'

const views: Record<string, unknown> = {
  '/': ConsoleView, '/work-orders': WorkOrdersView, '/parts': PartsView,
  '/review': ReviewView, '/evals': EvalsView, '/about': AboutView,
}
const view = computed(() => views[currentPath.value] ?? ConsoleView)
const title = computed(() => ROUTES.find((r) => r.path === currentPath.value)?.label ?? 'Console')

const isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)
const mod = isMac ? '⌘' : 'Ctrl'

const roles = computed(() => (state.value ? (Object.keys(state.value.roles) as Role[]) : []))
const live = computed(() => state.value?.spend.mode === 'live')
const openWos = computed(() => state.value?.workOrders.filter((w) => w.closed === null).length ?? 0)

function badgeFor(path: string) {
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

function focusPrompt() {
  if (currentPath.value !== '/') go('/')
  requestAnimationFrame(() => document.getElementById('prompt')?.focus())
}

function onKey(e: KeyboardEvent) {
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

onMounted(() => {
  void refresh()
  window.addEventListener('keydown', onKey)
})
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
</script>

<template>
  <a class="skip-link" href="#main">Skip to content</a>
  <div class="shell">
    <aside class="sidebar" aria-label="Primary">
      <a href="/" class="brand" @click="onLinkClick($event, '/')"><Logo :size="28" wordmark /></a>
      <nav class="nav">
        <a
          v-for="r in ROUTES" :key="r.path" :href="r.path" class="nav-item"
          :class="{ active: currentPath === r.path }" :aria-current="currentPath === r.path ? 'page' : undefined"
          @click="onLinkClick($event, r.path)"
        >
          <Icon :name="r.icon" :size="16" />
          <span>{{ r.label }}</span>
          <span v-if="badgeFor(r.path)" class="count tnum" :class="{ warn: r.path === '/review' }">{{ badgeFor(r.path) }}</span>
        </a>
      </nav>
      <div class="side-foot">
        <div class="sandbox">
          <div class="eyebrow">Your sandbox</div>
          <p class="muted">Private to this browser for 2 hours. Changes never touch anyone else's data.</p>
          <button class="btn btn-sm reset" type="button" :disabled="run.status === 'running'" @click="onReset">
            <Icon name="reset" :size="14" /> Reset sandbox
          </button>
        </div>
        <div class="hint muted"><kbd>/</kbd> or <kbd>{{ mod }}</kbd><kbd>K</kbd> to ask</div>
      </div>
    </aside>

    <div class="main-col">
      <header class="topbar">
        <a href="/" class="brand-sm" aria-label="Torque home" @click="onLinkClick($event, '/')"><Logo :size="26" /></a>
        <h1 class="top-title">{{ title }}</h1>
        <div class="top-right">
          <span
            v-if="state" class="pill" :class="live ? 'live' : 'replay'"
            :title="live ? 'Runs go to the live model and cost real money' : state.spend.reason"
          >
            <span class="pd" />
            <span>{{ live ? 'Live' : 'Replay' }}</span>
          </span>
          <span v-else class="skel" style="width: 70px; height: 26px; border-radius: 99px" />
          <label v-if="state" class="role">
            <span class="role-label">Acting as</span>
            <select class="select role-select" :value="state.role" aria-label="Acting as role" @change="onRole">
              <option v-for="r in roles" :key="r" :value="r">{{ state.users.find((u) => u.role === r)?.name }} · {{ state.roles[r].label }}</option>
            </select>
          </label>
          <span v-else class="skel" style="width: 220px; height: 34px" />
          <button class="btn btn-ghost icon-btn reset-sm" type="button" aria-label="Reset sandbox" title="Reset sandbox" :disabled="run.status === 'running'" @click="onReset">
            <Icon name="reset" :size="16" />
          </button>
        </div>
      </header>
      <nav class="mnav" aria-label="Sections">
        <a
          v-for="r in ROUTES" :key="r.path" :href="r.path" class="mnav-item"
          :class="{ active: currentPath === r.path }" :aria-current="currentPath === r.path ? 'page' : undefined"
          @click="onLinkClick($event, r.path)"
        >
          {{ r.label }}<span v-if="badgeFor(r.path) && r.path === '/review'" class="count tnum warn">{{ badgeFor(r.path) }}</span>
        </a>
      </nav>

      <main id="main" tabindex="-1">
        <div v-if="loadError && !state" class="page">
          <div class="card fail">
            <div class="empty">
              <div class="empty-icon"><Icon name="alert" :size="18" /></div>
              <h3>Torque could not load</h3>
              <p>{{ loadError }}</p>
              <button class="btn btn-primary" type="button" @click="refresh">Try again</button>
            </div>
          </div>
        </div>
        <div v-else-if="!state" class="page" aria-busy="true" aria-label="Loading">
          <span class="skel" style="width: 280px; height: 22px; margin-bottom: 18px" />
          <span class="skel" style="width: 100%; height: 132px; margin-bottom: 16px; border-radius: 12px" />
          <div class="skel-row">
            <span class="skel" style="height: 88px; border-radius: 10px" />
            <span class="skel" style="height: 88px; border-radius: 10px" />
            <span class="skel" style="height: 88px; border-radius: 10px" />
          </div>
        </div>
        <component :is="view" v-else />
      </main>
    </div>
  </div>
  <Toasts />
</template>

<style scoped>
.shell { display: flex; min-height: 100vh; min-height: 100dvh; }
.sidebar {
  position: sticky; top: 0; height: 100vh; height: 100dvh;
  width: var(--sidebar); flex: none;
  display: flex; flex-direction: column;
  padding: 16px 12px; border-right: 1px solid var(--border);
  background: linear-gradient(180deg, #0d1013 0%, #0b0d10 100%);
}
.brand { display: inline-flex; padding: 4px 8px 18px; border-radius: 8px; }
.brand:hover { text-decoration: none; }
.nav { display: flex; flex-direction: column; gap: 2px; }
.nav-item {
  display: flex; align-items: center; gap: 10px;
  height: 34px; padding: 0 10px; border-radius: 8px;
  color: var(--text-2); font-weight: 500; font-size: 13.5px;
  transition: background var(--t-fast), color var(--t-fast);
}
.nav-item:hover { background: var(--surface-2); color: var(--text); text-decoration: none; }
.nav-item.active { background: var(--surface-3); color: var(--text); box-shadow: inset 0 0 0 1px var(--border-strong); }
.nav-item.active svg { color: var(--accent); }
.count {
  margin-left: auto; min-width: 20px; height: 18px; padding: 0 6px; border-radius: 99px;
  display: inline-grid; place-items: center; font-size: 11px; font-weight: 600;
  background: var(--surface-3); color: var(--text-2); border: 1px solid var(--border-strong);
}
.count.warn { background: var(--warn-soft); color: #fcd34d; border-color: rgba(251, 191, 36, 0.35); }
.side-foot { margin-top: auto; display: flex; flex-direction: column; gap: 14px; }
.sandbox { padding: 12px; border: 1px solid var(--border); border-radius: 10px; background: var(--surface); display: flex; flex-direction: column; gap: 6px; }
.sandbox p { font-size: 12.5px; }
.reset { margin-top: 6px; align-self: flex-start; }
.hint { font-size: 12px; display: flex; align-items: center; gap: 4px; padding: 0 6px; }

.main-col { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.topbar {
  position: sticky; top: 0; z-index: 20;
  height: var(--topbar); display: flex; align-items: center; gap: 14px;
  padding: 0 24px; border-bottom: 1px solid var(--border);
  background: rgba(11, 13, 16, 0.82); backdrop-filter: saturate(140%) blur(12px);
}
.brand-sm { display: none; }
.top-title { font-size: 14px; font-weight: 600; color: var(--text); }
.top-right { margin-left: auto; display: flex; align-items: center; gap: 10px; }
.pill {
  display: inline-flex; align-items: center; gap: 7px; height: 26px; padding: 0 10px; border-radius: 99px;
  font-size: 12px; font-weight: 600; border: 1px solid var(--border-strong); background: var(--surface);
  cursor: default;
}
.pill .pd { width: 7px; height: 7px; border-radius: 50%; }
.pill.live { color: var(--accent-strong); border-color: var(--accent-line); background: var(--accent-soft); }
.pill.live .pd { background: var(--accent); animation: pulse-ring 2s infinite; }
.pill.replay { color: var(--text-2); }
.pill.replay .pd { background: var(--muted); }
.role { display: flex; align-items: center; gap: 8px; }
.role-label { font-size: 12px; color: var(--muted); white-space: nowrap; }
.role-select { max-width: 260px; }
.reset-sm { display: none; }

.mnav { display: none; }
main { flex: 1; outline: none; }
.skel-row { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; }
.fail { max-width: 520px; margin: 40px auto; }

@media (max-width: 1023px) {
  .sidebar { display: none; }
  .brand-sm { display: inline-flex; }
  .reset-sm { display: inline-flex; }
  .topbar { padding: 0 14px; gap: 10px; }
  .top-title { display: none; }
  .mnav {
    display: flex; gap: 4px; overflow-x: auto; scrollbar-width: none;
    padding: 8px 12px; border-bottom: 1px solid var(--border); background: var(--bg);
    position: sticky; top: var(--topbar); z-index: 19;
  }
  .mnav::-webkit-scrollbar { display: none; }
  .mnav-item {
    display: inline-flex; align-items: center; gap: 6px; flex: none;
    height: 30px; padding: 0 12px; border-radius: 99px; font-size: 13px; font-weight: 500;
    color: var(--text-2); border: 1px solid transparent;
  }
  .mnav-item:hover { text-decoration: none; background: var(--surface-2); }
  .mnav-item.active { color: var(--text); background: var(--surface-3); border-color: var(--border-strong); }
  .mnav-item .count { margin-left: 0; }
}
@media (max-width: 560px) {
  .role-label { display: none; }
  .role-select { max-width: 170px; font-size: 13px; }
  .skel-row { grid-template-columns: 1fr; }
}
</style>
