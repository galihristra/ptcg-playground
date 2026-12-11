import { describe, expect, it } from 'vitest'
import { pokemon, trainer } from '../../lib/testUtils'
import type { Deck } from '../../store/deckStore'
import { deckThumbnail, sortDecks } from './deckSummary'

const deck = (over: Partial<Deck> = {}): Deck => ({ id: 'd', name: 'Deck', entries: {}, updatedAt: 0, ...over })

describe('deckThumbnail', () => {
  it('uses the Pokémon with the most copies', () => {
    const a = pokemon('A', { image: 'https://img/a' })
    const b = pokemon('B', { image: 'https://img/b' })
    const t = trainer('T', { image: 'https://img/t' })
    const d = deck({ entries: { [a.id]: { card: a, count: 1 }, [b.id]: { card: b, count: 3 }, [t.id]: { card: t, count: 4 } } })
    expect(deckThumbnail(d)).toBe('https://img/b/low.webp')
  })

  it('skips cards without a scan and falls back to non-Pokémon', () => {
    const a = pokemon('A')
    const t = trainer('T', { image: 'https://img/t' })
    expect(deckThumbnail(deck({ entries: { [a.id]: { card: a, count: 4 }, [t.id]: { card: t, count: 1 } } }))).toBe('https://img/t/low.webp')
  })

  it('is undefined for an empty deck', () => {
    expect(deckThumbnail(deck())).toBeUndefined()
  })
})

describe('sortDecks', () => {
  const list = [deck({ id: '1', name: 'Zoroark', updatedAt: 1 }), deck({ id: '2', name: 'Arceus', updatedAt: 3 }), deck({ id: '3', name: '', updatedAt: 2 })]

  it('sorts by last modified', () => {
    expect(sortDecks(list, { key: 'updatedAt', dir: 'desc' }).map((d) => d.id)).toEqual(['2', '3', '1'])
    expect(sortDecks(list, { key: 'updatedAt', dir: 'asc' }).map((d) => d.id)).toEqual(['1', '3', '2'])
  })

  it('sorts by name, treating a blank name as Untitled', () => {
    expect(sortDecks(list, { key: 'name', dir: 'asc' }).map((d) => d.id)).toEqual(['2', '3', '1'])
  })
})
