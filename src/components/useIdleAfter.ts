import { useEffect, useState } from 'react'

/** True once `ready` has been true and the browser has had an idle moment (at most 3 s later): for work that can wait. */
export function useIdleAfter(ready: boolean): boolean {
  const [idle, setIdle] = useState(false)
  useEffect(() => {
    if (!ready || idle) return
    // Safari has no requestIdleCallback.
    if (typeof window.requestIdleCallback !== 'function') {
      const id = setTimeout(() => setIdle(true), 500)
      return () => clearTimeout(id)
    }
    const id = window.requestIdleCallback(() => setIdle(true), { timeout: 3000 })
    return () => window.cancelIdleCallback(id)
  }, [ready, idle])
  return idle
}
