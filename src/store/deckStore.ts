import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { Card } from '../lib/types'
import type { DeckEntry } from '../lib/validation'

export interface Deck {
  id: string
  name: string
  /** Keyed by card id. Full Card objects are kept so validation works offline. */
  entries: Record<string, DeckEntry>
  updatedAt: number
}

interface DeckState {
  decks: Record<string, Deck>
  activeId: string
  /**
   * Unsaved edits to the deck open in the builder (not persisted). Card and name edits go here
   * while it belongs to the active deck; `saveDeck` writes it back, `discardChanges` drops it.
   * It is the saved Deck object itself until something changes, so `draft !== decks[draft.id]` means dirty.
   */
  draft: Deck | null
  addCard: (card: Card) => void
  removeCard: (cardId: string) => void
  setCount: (cardId: string, count: number) => void
  clearDeck: () => void
  /** Renames deck `id`, or the active deck. */
  renameDeck: (name: string, id?: string) => void
  /** Copies deck `id` (or the active deck), makes the copy active and returns its id. */
  duplicateDeck: (id?: string) => string
  /** Adds an empty deck, makes it active and returns its id. */
  newDeck: () => string
  /** Deletes deck `id` (or the active deck). Deleting the last deck leaves a fresh empty one. */
  deleteDeck: (id?: string) => void
  /** Makes `id` the active deck and opens a draft of it (keeping one that is already open for `id`). */
  selectDeck: (id: string) => void
  /** Writes the draft back to the saved decks. */
  saveDeck: () => void
  /** Throws away unsaved edits. */
  discardChanges: () => void
  replaceEntries: (entries: DeckEntry[], name?: string) => void
  /** Swaps in fresher snapshots of cards already saved, in every deck. Counts and deck order are untouched. */
  refreshCards: (cards: Card[]) => void
}

const newId = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : Math.random().toString(36).slice(2)

function emptyDeck(name = 'New deck'): Deck {
  return { id: newId(), name, entries: {}, updatedAt: Date.now() }
}

function initial(): Pick<DeckState, 'decks' | 'activeId' | 'draft'> {
  const deck = emptyDeck('My deck')
  return { decks: { [deck.id]: deck }, activeId: deck.id, draft: null }
}

/** True when the draft has edits that aren't saved. */
export const selectDirty = (s: Pick<DeckState, 'decks' | 'draft'>) => !!s.draft && s.draft !== s.decks[s.draft.id]

export const useDeckStore = create<DeckState>()(
  persist(
    (set, get) => {
      /** Applies `fn` to the active deck: to its draft when one is open, otherwise to the saved deck. */
      const editActive = (fn: (deck: Deck) => Deck) =>
        set((s) => {
          if (s.draft && s.draft.id === s.activeId) {
            const next = fn(s.draft)
            return next === s.draft ? s : { draft: next }
          }
          const deck = s.decks[s.activeId]
          if (!deck) return s
          const next = fn(deck)
          return next === deck ? s : { decks: { ...s.decks, [deck.id]: { ...next, updatedAt: Date.now() } } }
        })
      const editEntries = (fn: (entries: Record<string, DeckEntry>) => Record<string, DeckEntry>) =>
        editActive((deck) => {
          const entries = fn(deck.entries)
          return entries === deck.entries ? deck : { ...deck, entries }
        })

      return {
        ...initial(),
        addCard: (card) =>
          editEntries((entries) => ({ ...entries, [card.id]: { card, count: (entries[card.id]?.count ?? 0) + 1 } })),
        removeCard: (cardId) =>
          editEntries((entries) => {
            const current = entries[cardId]
            if (!current) return entries
            const { [cardId]: _removed, ...rest } = entries
            return current.count > 1 ? { ...rest, [cardId]: { ...current, count: current.count - 1 } } : rest
          }),
        setCount: (cardId, count) =>
          editEntries((entries) => {
            const current = entries[cardId]
            if (!current) return entries
            const { [cardId]: _removed, ...rest } = entries
            return count > 0 ? { ...rest, [cardId]: { ...current, count } } : rest
          }),
        clearDeck: () => editEntries(() => ({})),
        renameDeck: (name, id) => {
          if (id === undefined || id === get().activeId) return editActive((deck) => ({ ...deck, name }))
          set((s) => {
            const deck = s.decks[id]
            if (!deck) return s
            return { decks: { ...s.decks, [deck.id]: { ...deck, name, updatedAt: Date.now() } } }
          })
        },
        duplicateDeck: (id) => {
          const source = get().decks[id ?? get().activeId]
          if (!source) return get().activeId
          const copy: Deck = { ...source, id: newId(), name: `${source.name} (copy)`, updatedAt: Date.now() }
          set((s) => ({ decks: { ...s.decks, [copy.id]: copy }, activeId: copy.id }))
          return copy.id
        },
        newDeck: () => {
          const deck = emptyDeck()
          set((s) => ({ decks: { ...s.decks, [deck.id]: deck }, activeId: deck.id }))
          return deck.id
        },
        deleteDeck: (id) =>
          set((s) => {
            const target = id ?? s.activeId
            if (!s.decks[target]) return s
            const { [target]: _removed, ...rest } = s.decks
            const remaining = Object.values(rest).sort((a, b) => b.updatedAt - a.updatedAt)
            const draft = s.draft?.id === target ? null : s.draft
            if (remaining.length === 0) return initial()
            return { decks: rest, activeId: rest[s.activeId] ? s.activeId : remaining[0].id, draft }
          }),
        // Re-selecting the deck already in the draft (e.g. back from a playtest) keeps its edits.
        selectDeck: (id) => set((s) => (s.decks[id] ? { activeId: id, draft: s.draft?.id === id ? s.draft : s.decks[id] } : s)),
        saveDeck: () =>
          set((s) => {
            if (!selectDirty(s)) return s
            const saved = { ...s.draft!, updatedAt: Date.now() }
            return { decks: { ...s.decks, [saved.id]: saved }, draft: saved }
          }),
        discardChanges: () => set((s) => (s.draft ? { draft: s.decks[s.draft.id] ?? null } : s)),
        replaceEntries: (list, name) =>
          editActive((deck) => {
            const entries = Object.fromEntries(list.filter((e) => e.count > 0).map((e) => [e.card.id, e]))
            return { ...deck, name: name ?? deck.name, entries }
          }),
        refreshCards: (cards) =>
          set((s) => {
            const fresh = new Map(cards.map((c) => [c.id, c]))
            const refresh = (deck: Deck): Deck => {
              if (!Object.keys(deck.entries).some((id) => fresh.has(id))) return deck
              const entries = Object.fromEntries(
                Object.entries(deck.entries).map(([id, e]) => [id, fresh.has(id) ? { ...e, card: fresh.get(id)! } : e]),
              )
              return { ...deck, entries }
            }
            let changed = false
            const decks = Object.fromEntries(
              Object.values(s.decks).map((deck) => {
                const next = refresh(deck)
                if (next !== deck) changed = true
                return [deck.id, next]
              }),
            )
            // A clean draft follows its saved deck; a dirty one is refreshed on its own so it stays dirty.
            let draft = s.draft
            if (draft) draft = draft === s.decks[draft.id] ? (decks[draft.id] ?? null) : refresh(draft)
            if (draft !== s.draft) changed = true
            return changed ? { decks, draft } : s
          }),
      }
    },
    {
      name: 'poke-deckbuilder:decks',
      version: 1,
      // Drafts are deliberately not persisted: unsaved edits don't survive a reload.
      partialize: (s) => ({ decks: s.decks, activeId: s.activeId }),
    },
  ),
)

/** The deck open for editing: its unsaved draft when there is one. */
export const selectActiveDeck = (s: Pick<DeckState, 'decks' | 'draft' | 'activeId'>): Deck =>
  s.draft && s.draft.id === s.activeId ? s.draft : s.decks[s.activeId]

export function useActiveDeck(): Deck {
  return useDeckStore(selectActiveDeck)
}

export function useIsDirty(): boolean {
  return useDeckStore(selectDirty)
}
