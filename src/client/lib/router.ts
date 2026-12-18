// A six-page app does not need vue-router: a ref on location.pathname and
// pushState is enough, and keeps the bundle small.
import { ref } from 'vue'

export interface RouteDef { path: string; label: string; icon: string }
export const ROUTES: RouteDef[] = [
  { path: '/', label: 'Console', icon: 'console' },
  { path: '/work-orders', label: 'Work Orders', icon: 'clipboard' },
  { path: '/parts', label: 'Parts', icon: 'package' },
  { path: '/review', label: 'Review Queue', icon: 'inbox' },
  { path: '/evals', label: 'Evals', icon: 'flask' },
  { path: '/about', label: 'About', icon: 'info' },
]

const known = (p: string) => (ROUTES.some((r) => r.path === p) ? p : '/')
export const currentPath = ref(known(location.pathname))

export function go(path: string) {
  const p = known(path)
  if (p !== location.pathname) history.pushState({}, '', p)
  currentPath.value = p
  window.scrollTo({ top: 0 })
  const main = document.getElementById('main')
  main?.focus({ preventScroll: true })
}

export function onLinkClick(e: MouseEvent, path: string) {
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return
  e.preventDefault()
  go(path)
}

window.addEventListener('popstate', () => {
  currentPath.value = known(location.pathname)
})
