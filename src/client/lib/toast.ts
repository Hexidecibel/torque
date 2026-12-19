import { reactive } from 'vue'
import type { ERef } from './router'

// kind: ok = applied, warn = needs review, bad = blocked or failed, info = neutral.
export interface ToastAction {
  label: string
  ref?: ERef
  path?: string
}
export interface Toast {
  id: number
  kind: 'ok' | 'bad' | 'warn' | 'info'
  title: string
  body?: string
  action?: ToastAction
  ms: number
}
export const toasts = reactive<Toast[]>([])
let seq = 0

export function toast(kind: Toast['kind'], title: string, body?: string, opts: { action?: ToastAction; ms?: number } = {}) {
  const t: Toast = { id: ++seq, kind, title, body, action: opts.action, ms: opts.ms ?? 4500 }
  toasts.unshift(t)
  while (toasts.length > 3) toasts.pop()
}
export function dismiss(id: number) {
  const i = toasts.findIndex((t) => t.id === id)
  if (i >= 0) toasts.splice(i, 1)
}
