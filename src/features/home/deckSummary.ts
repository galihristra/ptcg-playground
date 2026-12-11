import { imageUrl } from '../../lib/types'
import type { Deck } from '../../store/deckStore'

/**
 * Image for a deck's thumbnail: the Pokémon it runs the most copies of (first added wins a tie),
 * falling back to any card with a scan. Undefined for an empty deck or one with no scans.
 */
export function deckThumbnail(deck: Deck): string | undefined {
  const entries = Object.values(deck.entries).filter((e) => e.count > 0 && e.card.image)
  const pokemon = entries.filter((e) => e.card.category === 'Pokemon')
  const pool = pokemon.length > 0 ? pokemon : entries
  let best = pool[0]
  for (const e of pool) if (e.count > best.count) best = e
  return best ? imageUrl(best.card, 'low') : undefined
}

export type DeckSort = { key: 'name' | 'updatedAt'; dir: 'asc' | 'desc' }

export function sortDecks(decks: Deck[], { key, dir }: DeckSort): Deck[] {
  const sign = dir === 'asc' ? 1 : -1
  return [...decks].sort((a, b) => {
    const diff = key === 'name' ? (a.name || 'Untitled').localeCompare(b.name || 'Untitled') : a.updatedAt - b.updatedAt
    return sign * diff || a.id.localeCompare(b.id)
  })
}

const dateFormat = new Intl.DateTimeFormat(undefined, { year: 'numeric', month: 'long', day: '2-digit' })

export function formatModified(ts: number): string {
  return dateFormat.format(ts)
}
