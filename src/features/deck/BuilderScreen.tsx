import { useEffect, useState } from 'react'
import { paths, setLeaveGuard } from '../../lib/router'
import { DESKTOP_QUERY, useMediaQuery } from '../../lib/useMediaQuery'
import { DECK_SIZE, totalCards } from '../../lib/validation'
import { selectDirty, useActiveDeck, useDeckStore } from '../../store/deckStore'
import { useUiStore } from '../../store/uiStore'
import { CardBrowser } from '../browser/CardBrowser'
import { CardDrawer } from '../browser/CardDrawer'
import { DeckPanel } from './DeckPanel'
import { useDeckEntries } from './useDeckActions'

/** The deck builder for the deck in the URL. Shows a "not found" page for an unknown id. */
export function BuilderScreen({ deckId }: { deckId: string }) {
  const exists = useDeckStore((s) => !!s.decks[deckId])
  const activeId = useDeckStore((s) => s.activeId)

  // The URL decides which deck is being edited.
  useEffect(() => {
    if (exists) useDeckStore.getState().selectDeck(deckId)
  }, [deckId, exists])

  useUnsavedChangesGuard()

  if (!exists) return <DeckNotFound />
  // Wait one effect for the store to catch up, so the panels never flash the previous deck.
  if (activeId !== deckId) return null
  return <Builder />
}

/**
 * While the builder is open: asks before leaving with unsaved changes (in-app links, back/forward,
 * closing the tab), and saves on Ctrl/Cmd+S.
 */
function useUnsavedChangesGuard() {
  useEffect(() => {
    const unguard = setLeaveGuard(() => {
      const s = useDeckStore.getState()
      if (!selectDirty(s)) return true
      if (!window.confirm(`Discard unsaved changes to “${s.draft?.name || 'Untitled'}”?`)) return false
      s.discardChanges()
      return true
    })
    const onUnload = (e: BeforeUnloadEvent) => {
      if (selectDirty(useDeckStore.getState())) e.preventDefault()
    }
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault()
        useDeckStore.getState().saveDeck()
      }
    }
    window.addEventListener('beforeunload', onUnload)
    window.addEventListener('keydown', onKey)
    return () => {
      unguard()
      window.removeEventListener('beforeunload', onUnload)
      window.removeEventListener('keydown', onKey)
    }
  }, [])
}

function DeckNotFound() {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
      <h1 className="text-base font-semibold">Deck not found</h1>
      <p className="text-sm text-slate-400">It may have been deleted, or it was saved in another browser.</p>
      <a href={`#${paths.home()}`} className="rounded-md bg-amber-400 px-3 py-1.5 text-sm font-semibold text-slate-950 hover:bg-amber-300">
        Back to my decks
      </a>
    </div>
  )
}

function Builder() {
  const [sheetOpen, setSheetOpen] = useState(false)
  const deck = useActiveDeck()
  const total = totalCards(useDeckEntries())
  const toast = useUiStore((s) => s.toast)
  const desktop = useMediaQuery(DESKTOP_QUERY)

  return (
    <div className="flex h-full flex-col">
      <header className="flex items-center gap-4 border-b border-slate-800 bg-slate-950 px-4 py-2">
        <a href={`#${paths.home()}`} className="rounded-md px-2 py-1 text-sm text-slate-300 hover:bg-slate-800 hover:text-slate-100">
          <span aria-hidden>←</span> My decks
        </a>
        <h1 className="text-base font-semibold">
          Deck Builder <span className="font-normal text-slate-500">· Pokémon TCG Standard</span>
        </h1>
        <span className="ml-auto text-xs text-slate-500">Card data: TCGdex</span>
      </header>

      <div className="flex min-h-0 flex-1">
        {/* Desktop: the deck's cards fill the left */}
        <main className="hidden min-w-0 flex-1 lg:block">
          <DeckPanel />
        </main>

        {/* Card search: full width on mobile, a narrow right-hand column with smaller images on desktop */}
        <div className="flex min-w-0 flex-1 flex-col pb-12 lg:w-[26rem] lg:flex-none lg:shrink-0 lg:border-l lg:border-slate-800 lg:pb-0 xl:w-[30rem] 2xl:w-[36rem]">
          <CardBrowser compact={desktop} />
        </div>
      </div>

      {/* Mobile: bottom sheet */}
      <div className="lg:hidden">
        {sheetOpen && <button type="button" aria-label="Close deck" className="fixed inset-0 z-20 bg-black/60" onClick={() => setSheetOpen(false)} />}
        <div className={`fixed inset-x-0 bottom-0 z-30 flex flex-col rounded-t-2xl border-t border-slate-700 bg-slate-950 shadow-2xl ${sheetOpen ? 'h-[82dvh]' : 'h-12'}`}>
          <button
            type="button"
            aria-expanded={sheetOpen}
            aria-controls="deck-sheet"
            onClick={() => setSheetOpen((v) => !v)}
            className="flex h-12 shrink-0 items-center justify-between px-4 text-sm"
          >
            <span className="truncate font-semibold">{deck.name || 'Untitled'}</span>
            <span className="flex items-center gap-2 tabular-nums">
              <span className={total === DECK_SIZE ? 'text-emerald-300' : total > DECK_SIZE ? 'text-red-300' : ''}>
                {total} / {DECK_SIZE}
              </span>
              <span aria-hidden>{sheetOpen ? '▾' : '▴'}</span>
            </span>
          </button>
          {sheetOpen && (
            <div id="deck-sheet" className="min-h-0 flex-1">
              <DeckPanel />
            </div>
          )}
        </div>
      </div>

      <CardDrawer />

      <div aria-live="assertive" className="pointer-events-none fixed inset-x-0 bottom-16 z-50 flex justify-center px-4 lg:bottom-6">
        {toast && <div className="rounded-lg bg-slate-100 px-4 py-2 text-sm font-medium text-slate-900 shadow-lg">{toast.message}</div>}
      </div>
    </div>
  )
}
