import { useEffect, useMemo, useState } from 'react'
import { getCard } from '../../lib/cards'
import { refreshCards } from '../../lib/playtest/hydrate'
import { totalCards, validateDeck } from '../../lib/validation'
import { useDeckStore, type Deck } from '../../store/deckStore'
import { usePlaytestStore } from '../../store/playtestStore'
import { useUiStore } from '../../store/uiStore'
import { useValidationContext } from '../useStandardData'

const field = 'h-9 w-full rounded-md border border-slate-700 bg-slate-900 px-2 text-sm text-slate-100 focus:border-amber-400'

/** Picks two saved decks and starts a hot-seat game between them. Player 1 starts as the active deck. */
export function VersusDialog({ onClose }: { onClose: () => void }) {
  const decks = useDeckStore((s) => s.decks)
  const activeId = useDeckStore((s) => s.activeId)
  const ctx = useValidationContext()
  const playable = useMemo(
    () => Object.values(decks).filter((d) => totalCards(Object.values(d.entries)) > 0).sort((a, b) => a.name.localeCompare(b.name)),
    [decks],
  )
  const [first, setFirst] = useState(() => (playable.some((d) => d.id === activeId) ? activeId : (playable[0]?.id ?? '')))
  const [second, setSecond] = useState(() => playable.find((d) => d.id !== first)?.id ?? first)
  const [starting, setStarting] = useState(false)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const summary = (id: string) => {
    const deck = decks[id]
    if (!deck) return ''
    const result = validateDeck(Object.values(deck.entries), ctx)
    return `${result.total} cards · ${result.valid ? 'Standard legal' : `${result.errors.length} issue${result.errors.length === 1 ? '' : 's'}`}`
  }

  /** Fills in card data older saved decks are missing (never throws), for both decks. */
  const load = async (deck: Deck) => {
    const fresh = await refreshCards(Object.values(deck.entries), getCard)
    if (fresh.refreshed.length > 0) useDeckStore.getState().refreshCards(fresh.refreshed)
    return { name: deck.name || 'Untitled', entries: fresh.entries }
  }

  const start = async () => {
    const a = decks[first]
    const b = decks[second]
    if (!a || !b) return
    setStarting(true)
    try {
      const [deckA, deckB] = await Promise.all([load(a), load(b)])
      // Mirror matches need two names to tell the sides apart.
      if (deckA.name === deckB.name) {
        deckA.name = `${deckA.name} (1)`
        deckB.name = `${deckB.name} (2)`
      }
      usePlaytestStore.getState().startVersus([deckA, deckB])
      useUiStore.getState().setView('playtest')
    } finally {
      setStarting(false)
    }
  }

  const picker = (label: string, value: string, onChange: (id: string) => void) => (
    <label className="block text-xs text-slate-400">
      {label}
      <select className={`${field} mt-1`} value={value} onChange={(e) => onChange(e.target.value)}>
        {playable.map((d) => (
          <option key={d.id} value={d.id}>
            {d.name || 'Untitled'}
          </option>
        ))}
      </select>
      <span className="mt-1 block text-[11px] text-slate-500">{summary(value)}</span>
    </label>
  )

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Play two decks">
      <button type="button" aria-label="Close dialog" className="absolute inset-0 bg-black/60" onClick={onClose} />
      <div className="relative w-full max-w-md rounded-xl border border-slate-800 bg-slate-950 p-4 shadow-2xl">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-base font-semibold">Play two decks</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-md px-2 py-1 text-slate-300 hover:bg-slate-800">
            ✕
          </button>
        </div>
        <p className="mb-3 text-sm text-slate-400">You play both sides, taking turns. To add an opponent deck, import its list as a new deck first.</p>
        {playable.length === 0 ? (
          <p className="text-sm text-slate-300">Save a deck with cards in it first.</p>
        ) : (
          <div className="space-y-3">
            {picker('Player 1', first, setFirst)}
            {picker('Player 2', second, setSecond)}
            {first === second && <p className="text-xs text-slate-400">Mirror match: both sides use the same list.</p>}
          </div>
        )}
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-md px-4 py-2 text-sm text-slate-300 hover:bg-slate-800">
            Cancel
          </button>
          <button
            type="button"
            disabled={starting || !decks[first] || !decks[second]}
            onClick={() => void start()}
            className="rounded-md bg-amber-400 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-amber-300 disabled:opacity-50"
          >
            {starting ? 'Loading…' : 'Start'}
          </button>
        </div>
      </div>
    </div>
  )
}
