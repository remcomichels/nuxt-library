import { readonly, shallowRef } from 'vue'
import type { Ref } from 'vue'

export interface ToastOptions {
  title: string
  text?: string
  /** `loading` stays until you show a new message with the same id. */
  type?: 'success' | 'warning' | 'error' | 'loading'
  /** A button. The message closes when it is used. */
  action?: { label: string, onClick: () => void }
  /** Seconds until it closes, instead of the `duration` of the component. 0 stays until closed. */
  duration?: number
  /** Give your own id to replace a message that is already showing. */
  id?: string
}

export interface ToastItem extends ToastOptions {
  id: string
}

// Shared by the whole page, newest first.
const toasts = shallowRef<ToastItem[]>([])
let count = 0

function show(options: ToastOptions | string): string {
  const toast = typeof options === 'string' ? { title: options } : options
  // On the server this list is shared by all visitors, so nothing may get in.
  if (typeof window === 'undefined') return toast.id ?? ''
  const item = { ...toast, id: toast.id ?? `toast-${++count}` }
  const isShowing = toasts.value.some(({ id }) => id === item.id)
  toasts.value = isShowing
    ? toasts.value.map(other => other.id === item.id ? item : other)
    : [item, ...toasts.value]
  return item.id
}

/** Closes one message, or all of them without an id. */
function dismiss(id?: string): void {
  toasts.value = id === undefined ? [] : toasts.value.filter(toast => toast.id !== id)
}

/** `show('Saved')` or `show({ title, text, type, … })` returns the id of the message. */
export function useToast(): {
  toasts: Readonly<Ref<readonly ToastItem[]>>
  show: typeof show
  dismiss: typeof dismiss
} {
  return { toasts: readonly(toasts) as Readonly<Ref<readonly ToastItem[]>>, show, dismiss }
}
