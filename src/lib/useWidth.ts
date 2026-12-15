import { useLayoutEffect, useRef, useState } from 'react'

/** Measures an element's content width so SVG charts can draw at 1:1 pixel scale (text keeps its real size). */
export function useWidth<T extends HTMLElement>(fallback = 320) {
  const ref = useRef<T>(null)
  const [width, setWidth] = useState(fallback)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const update = () => setWidth(Math.max(120, Math.round(el.clientWidth)))
    // ResizeObserver reports the initial size right after observe(), so no synchronous setState here.
    const ro = new ResizeObserver(update)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return [ref, width] as const
}
