import { useSyncExternalStore } from 'react'
import { CircleAlert, Info, X } from 'lucide-react'
import { currentToasts, dismissToast, subscribeToasts } from './toastStore'

export function Toaster() {
  const toasts = useSyncExternalStore(subscribeToasts, currentToasts)
  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-4 z-50 grid justify-items-center gap-2 px-4">
      {toasts.map((toast) => (
        <div
          key={toast.id}
          role={toast.tone === 'error' ? 'alert' : 'status'}
          data-testid="toast"
          className="card toast-in pointer-events-auto flex w-full max-w-sm items-center gap-3 px-4 py-3 text-sm font-medium"
        >
          {toast.tone === 'error' ? <CircleAlert className="size-5 shrink-0 text-danger" aria-hidden /> : <Info className="size-5 shrink-0 text-accent-strong" aria-hidden />}
          <span className="flex-1">{toast.text}</span>
          <button type="button" className="btn btn-ghost btn-icon min-h-8 min-w-8 p-1" aria-label="Dismiss" onClick={() => dismissToast(toast.id)}>
            <X className="size-4" aria-hidden />
          </button>
        </div>
      ))}
    </div>
  )
}
