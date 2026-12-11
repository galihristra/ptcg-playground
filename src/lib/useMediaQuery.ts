import { useCallback, useSyncExternalStore } from 'react'

/** Whether a CSS media query matches, kept in sync as the window resizes. False where matchMedia is missing (tests). */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      if (typeof window.matchMedia !== 'function') return () => {}
      const mql = window.matchMedia(query)
      mql.addEventListener('change', onChange)
      return () => mql.removeEventListener('change', onChange)
    },
    [query],
  )
  return useSyncExternalStore(
    subscribe,
    () => typeof window.matchMedia === 'function' && window.matchMedia(query).matches,
    () => false,
  )
}

/** Matches Tailwind's `lg` breakpoint, where the builder shows the deck and the card search side by side. */
export const DESKTOP_QUERY = '(min-width: 1024px)'
