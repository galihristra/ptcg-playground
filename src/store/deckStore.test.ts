import { beforeEach, describe, expect, it } from 'vitest'
import { pokemon } from '../lib/testUtils'
import { selectDirty, useDeckStore } from './deckStore'

const active = () => {
  const s = useDeckStore.getState()
  return s.decks[s.activeId]
}

describe('deckStore', () => {
  beforeEach(() => {
    localStorage.clear()
    const s = useDeckStore.getState()
    for (const id of Object.keys(s.decks)) {
      s.selectDeck(id)
      useDeckStore.getState().deleteDeck()
    }
  })

  it('adds, counts and removes cards', () => {
    const card = pokemon('Pikachu')
    const { addCard, removeCard } = useDeckStore.getState()
    addCard(card)
    addCard(card)
    expect(active().entries[card.id].count).toBe(2)
    removeCard(card.id)
    expect(active().entries[card.id].count).toBe(1)
    removeCard(card.id)
    expect(active().entries[card.id]).toBeUndefined()
  })

  it('persists decks to localStorage', () => {
    const card = pokemon('Eevee')
    useDeckStore.getState().addCard(card)
    const saved = JSON.parse(localStorage.getItem('poke-deckbuilder:decks')!)
    expect(saved.state.decks[saved.state.activeId].entries[card.id].card.name).toBe('Eevee')
  })

  it('duplicates into an independent deck and deletes back', () => {
    const card = pokemon('Snorlax')
    useDeckStore.getState().addCard(card)
    const originalId = active().id
    useDeckStore.getState().duplicateDeck()
    expect(active().id).not.toBe(originalId)
    expect(active().name).toContain('(copy)')
    useDeckStore.getState().clearDeck()
    expect(useDeckStore.getState().decks[originalId].entries[card.id].count).toBe(1)
    useDeckStore.getState().deleteDeck()
    expect(active().id).toBe(originalId)
  })

  it('refreshCards swaps card snapshots in every deck without touching counts', () => {
    const basic = pokemon('Seedling')
    const stale = pokemon('Sprout', { stage: 'Stage1' })
    const fresh = { ...stale, evolveFrom: 'Seedling' }
    useDeckStore.getState().addCard(basic)
    useDeckStore.getState().addCard(stale)
    useDeckStore.getState().addCard(stale)
    const firstId = active().id
    const before = active()
    useDeckStore.getState().duplicateDeck()

    useDeckStore.getState().refreshCards([fresh])

    const { decks } = useDeckStore.getState()
    for (const deck of Object.values(decks)) {
      expect(deck.entries[stale.id]).toEqual({ card: fresh, count: 2 })
      expect(deck.entries[basic.id].card).toBe(basic)
    }
    expect(decks[firstId].updatedAt).toBe(before.updatedAt)
  })

  it('refreshCards is a no-op for cards no deck contains', () => {
    useDeckStore.getState().addCard(pokemon('Seedling'))
    const before = useDeckStore.getState().decks
    useDeckStore.getState().refreshCards([pokemon('Stranger')])
    expect(useDeckStore.getState().decks).toBe(before)
  })
})

describe('deckStore by id', () => {
  beforeEach(() => localStorage.clear())

  it('newDeck and duplicateDeck return the new id', () => {
    const id = useDeckStore.getState().newDeck()
    expect(useDeckStore.getState().activeId).toBe(id)
    const copy = useDeckStore.getState().duplicateDeck(id)
    expect(useDeckStore.getState().decks[copy].name).toBe('New deck (copy)')
    expect(useDeckStore.getState().activeId).toBe(copy)
  })

  it('deleting another deck keeps the active one', () => {
    const other = useDeckStore.getState().newDeck()
    const active = useDeckStore.getState().newDeck()
    useDeckStore.getState().deleteDeck(other)
    expect(useDeckStore.getState().decks[other]).toBeUndefined()
    expect(useDeckStore.getState().activeId).toBe(active)
  })

  it('renames a deck by id', () => {
    const id = useDeckStore.getState().newDeck()
    useDeckStore.getState().newDeck()
    useDeckStore.getState().renameDeck('Renamed', id)
    expect(useDeckStore.getState().decks[id].name).toBe('Renamed')
  })
})

describe('deckStore drafts', () => {
  beforeEach(() => localStorage.clear())
  const st = () => useDeckStore.getState()

  it('edits the draft, not the saved deck, until saveDeck', () => {
    const id = st().newDeck()
    st().selectDeck(id)
    const card = pokemon('Draftmon')
    st().addCard(card)
    st().renameDeck('Drafted')
    expect(selectDirty(st())).toBe(true)
    expect(st().decks[id].entries[card.id]).toBeUndefined()
    expect(JSON.parse(localStorage.getItem('poke-deckbuilder:decks')!).state.draft).toBeUndefined()

    st().saveDeck()
    expect(selectDirty(st())).toBe(false)
    expect(st().decks[id].name).toBe('Drafted')
    expect(st().decks[id].entries[card.id].count).toBe(1)
  })

  it('discardChanges restores the saved deck', () => {
    const id = st().newDeck()
    st().selectDeck(id)
    st().addCard(pokemon('Gone'))
    st().discardChanges()
    expect(selectDirty(st())).toBe(false)
    expect(Object.keys(st().draft!.entries)).toHaveLength(0)
  })

  it('re-selecting the same deck keeps the draft; another deck starts fresh', () => {
    const a = st().newDeck()
    const b = st().newDeck()
    st().selectDeck(a)
    st().renameDeck('Edited')
    st().selectDeck(a)
    expect(st().draft!.name).toBe('Edited')
    st().selectDeck(b)
    expect(selectDirty(st())).toBe(false)
    expect(st().draft!.id).toBe(b)
  })

  it('refreshCards keeps a dirty draft dirty', () => {
    const id = st().newDeck()
    st().selectDeck(id)
    const card = pokemon('Fresh')
    st().addCard(card)
    st().refreshCards([{ ...card, hp: 999 }])
    expect(selectDirty(st())).toBe(true)
    expect(st().draft!.entries[card.id].card.hp).toBe(999)
  })

  it('deleting the drafted deck drops the draft', () => {
    const id = st().newDeck()
    st().selectDeck(id)
    st().addCard(pokemon('X'))
    st().deleteDeck(id)
    expect(st().draft).toBeNull()
  })
})
