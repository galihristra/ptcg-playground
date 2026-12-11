import { afterEach, describe, expect, it } from 'vitest'
import { navigate, parseRoute, paths } from './router'

describe('parseRoute', () => {
  it('treats an empty hash and "#/" as home', () => {
    expect(parseRoute('')).toEqual({ name: 'home' })
    expect(parseRoute('#')).toEqual({ name: 'home' })
    expect(parseRoute('#/')).toEqual({ name: 'home' })
  })

  it('reads a deck id, ignoring a trailing slash', () => {
    expect(parseRoute('#/decks/abc-123')).toEqual({ name: 'deck', id: 'abc-123' })
    expect(parseRoute('#/decks/abc-123/')).toEqual({ name: 'deck', id: 'abc-123' })
  })

  it('round-trips ids through paths.deck', () => {
    const id = 'weird id/with?chars'
    expect(parseRoute(`#${paths.deck(id)}`)).toEqual({ name: 'deck', id })
  })

  it('flags anything else as not found', () => {
    expect(parseRoute('#/decks')).toEqual({ name: 'notFound', path: '/decks' })
    expect(parseRoute('#/decks/a/b')).toMatchObject({ name: 'notFound' })
    expect(parseRoute('#/decks/%E0%A4%A')).toMatchObject({ name: 'notFound' })
  })
})

describe('navigate', () => {
  afterEach(() => window.history.replaceState(null, '', '#/'))

  it('replace mode updates the hash and notifies listeners synchronously', () => {
    let calls = 0
    const onChange = () => calls++
    window.addEventListener('hashchange', onChange)
    navigate('/decks/x', { replace: true })
    window.removeEventListener('hashchange', onChange)
    expect(window.location.hash).toBe('#/decks/x')
    expect(calls).toBe(1)
  })
})
