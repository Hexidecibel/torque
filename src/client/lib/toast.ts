import { reactive } from 'vue'

export interface Toast { id: number; kind: 'ok' | 'bad' | 'warn' | 'info'; title: string; body?: string }
export const toasts = reactive<Toast[]>([])
let seq = 0

export function toast(kind: Toast['kind'], title: string, body?: string, ms = 5000) {
  const t = { id: ++seq, kind, title, body }
  toasts.push(t)
  if (toasts.length > 4) toasts.shift()
  setTimeout(() => dismiss(t.id), ms)
}
export function dismiss(id: number) {
  const i = toasts.findIndex((t) => t.id === id)
  if (i >= 0) toasts.splice(i, 1)
}
