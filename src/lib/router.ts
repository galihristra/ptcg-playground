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

const subscribe = (onChange: () => void) => {
  window.addEventListener('hashchange', onChange)
  return () => window.removeEventListener('hashchange', onChange)
}

const getHash = () => window.location.hash

export function useRoute(): Route {
  const hash = useSyncExternalStore(subscribe, getHash, () => '')
  return parseRoute(hash)
}
