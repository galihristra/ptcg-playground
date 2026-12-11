import { useSyncExternalStore } from 'react'

/**
 * A tiny hash router. Hash URLs (`#/decks/abc`) work on any static host without
 * server rewrites, and the app only has a couple of screens.
 */
export type Route = { name: 'home' } | { name: 'deck'; id: string } | { name: 'notFound'; path: string }

export const paths = {
  home: () => '/',
  deck: (id: string) => `/decks/${encodeURIComponent(id)}`,
}

/** Turns a location hash (`#/decks/abc`, `#/`, or '') into a route. */
export function parseRoute(hash: string): Route {
  const path = hash.replace(/^#/, '').replace(/\/+$/, '') || '/'
  if (path === '/') return { name: 'home' }
  const deck = /^\/decks\/([^/]+)$/.exec(path)
  if (deck) {
    try {
      return { name: 'deck', id: decodeURIComponent(deck[1]) }
    } catch {
      return { name: 'notFound', path }
    }
  }
  return { name: 'notFound', path }
}

/** Goes to `path` (e.g. `paths.deck(id)`). `replace` swaps the current history entry instead of adding one. */
export function navigate(path: string, { replace = false }: { replace?: boolean } = {}) {
  const hash = `#${path}`
  if (window.location.hash === hash) return
  if (replace) {
    window.history.replaceState(window.history.state, '', hash)
    // replaceState doesn't fire hashchange, so tell subscribers ourselves.
    window.dispatchEvent(new HashChangeEvent('hashchange'))
  } else {
    window.location.hash = hash
  }
}

type Guard = () => boolean
let guard: Guard | null = null
const listeners = new Set<() => void>()
/** The hash the app is showing. Lags `location.hash` only while a guard is deciding. */
let current = typeof window === 'undefined' ? '' : window.location.hash

/**
 * Registers `fn` to run before the route changes (links, back/forward, `navigate`).
 * Returning false keeps the current route. Returns an unregister function.
 */
export function setLeaveGuard(fn: Guard): () => void {
  guard = fn
  return () => {
    if (guard === fn) guard = null
  }
}

function onHashChange() {
  const next = window.location.hash
  if (next === current) return
  if (guard && !guard()) {
    // Put the old URL back without another hashchange.
    window.history.replaceState(window.history.state, '', current || window.location.pathname + window.location.search)
    return
  }
  current = next
  for (const l of listeners) l()
}

const subscribe = (onChange: () => void) => {
  if (listeners.size === 0) {
    current = window.location.hash
    window.addEventListener('hashchange', onHashChange)
  }
  listeners.add(onChange)
  return () => {
    listeners.delete(onChange)
    if (listeners.size === 0) window.removeEventListener('hashchange', onHashChange)
  }
}

const getHash = () => {
  // Pick up changes made while nobody was listening (first render, tests).
  if (listeners.size === 0) current = window.location.hash
  return current
}

export function useRoute(): Route {
  const hash = useSyncExternalStore(subscribe, getHash, () => '')
  return parseRoute(hash)
}
