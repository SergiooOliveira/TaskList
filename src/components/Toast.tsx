import { useEffect, useRef, useState } from 'react'

let push: ((text: string) => void) | null = null
// Only where the browser can show it: an unopened popover is hidden.
const popover = typeof HTMLElement !== 'undefined' && 'showPopover' in HTMLElement.prototype ? 'manual' : undefined

// A short confirmation at the bottom of the screen; does nothing until <ToastHost/> is mounted.
export const toast = (message: string) => push?.(message)

// One toast at a time: a new one replaces the last and restarts the timer. Tap to dismiss.
export function ToastHost() {
  const [msg, setMsg] = useState<{ text: string } | null>(null)
  const host = useRef<HTMLDivElement>(null)
  useEffect(() => {
    push = (text) => setMsg({ text })
    return () => { push = null }
  }, [])
  useEffect(() => {
    // Re-enter the top layer so the toast shows above an open sheet or dialog.
    if (popover) try { host.current?.hidePopover(); host.current?.showPopover() } catch { /* not connected yet */ }
    if (!msg) return
    const t = setTimeout(() => setMsg(null), 2500)
    return () => clearTimeout(t)
  }, [msg])
  return (
    <div ref={host} popover={popover} className="toast-host" role="status" aria-live="polite">
      {msg && <button type="button" className="toast" onClick={() => setMsg(null)}>{msg.text}</button>}
    </div>
  )
}
