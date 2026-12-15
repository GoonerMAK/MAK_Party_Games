export type ToastTone = 'info' | 'error'
export type Toast = { id: number; text: string; tone: ToastTone }

const TOAST_MS = 3500
let toasts: Toast[] = []
let nextId = 1
const listeners = new Set<() => void>()

function emit() {
  for (const listener of listeners) listener()
}

export function showToast(text: string, tone: ToastTone = 'info'): void {
  const id = nextId++
  toasts = [...toasts.filter((toast) => toast.text !== text), { id, text, tone }].slice(-3)
  emit()
  setTimeout(() => dismissToast(id), TOAST_MS)
}

export function dismissToast(id: number): void {
  toasts = toasts.filter((toast) => toast.id !== id)
  emit()
}

export function subscribeToasts(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function currentToasts(): Toast[] {
  return toasts
}
