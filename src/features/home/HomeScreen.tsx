import { useEffect, useMemo, useRef, useState } from 'react'
import { navigate, paths } from '../../lib/router'
import { totalCards } from '../../lib/validation'
import { useDeckStore, type Deck } from '../../store/deckStore'
import { deckThumbnail, formatModified, sortDecks, type DeckSort } from './deckSummary'

/** Landing screen: every saved deck, newest first, with a button to start a new one. */
export function HomeScreen() {
  const decks = useDeckStore((s) => s.decks)
  const [sort, setSort] = useState<DeckSort>({ key: 'updatedAt', dir: 'desc' })
  const list = useMemo(() => sortDecks(Object.values(decks), sort), [decks, sort])

  const createDeck = () => navigate(paths.deck(useDeckStore.getState().newDeck()))

  const sortBy = (key: DeckSort['key']) =>
    setSort((s) => (s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: key === 'name' ? 'asc' : 'desc' }))

  const header = (key: DeckSort['key'], label: string) => {
    const active = sort.key === key
    return (
      <button
        type="button"
        onClick={() => sortBy(key)}
        className={`flex items-center gap-1 font-semibold ${active ? 'text-slate-100' : 'text-slate-400 hover:text-slate-200'}`}
      >
        {label}
        {active && <span aria-hidden>{sort.dir === 'asc' ? '↑' : '↓'}</span>}
      </button>
    )
  }

  return (
    <div className="flex h-full flex-col">
      <header className="flex items-center gap-4 border-b border-slate-800 bg-slate-950 px-4 py-2">
        <h1 className="text-base font-semibold">
          My Decks <span className="font-normal text-slate-500">· Pokémon TCG Standard</span>
        </h1>
        <span className="ml-auto text-xs text-slate-500">Card data: TCGdex</span>
      </header>

      <div className="flex items-center border-b border-slate-800 px-4 py-3">
        <button
          type="button"
          onClick={createDeck}
          className="flex items-center gap-1.5 rounded-md bg-amber-400 px-3 py-1.5 text-sm font-semibold text-slate-950 hover:bg-amber-300"
        >
          <span aria-hidden>+</span> New deck
        </button>
      </div>

      <main className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
        <table className="w-full table-fixed text-sm">
          <caption className="sr-only">Saved decks</caption>
          <thead>
            <tr className="border-b border-slate-800 text-left">
              <th scope="col" className="py-2" aria-sort={sort.key === 'name' ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
                {header('name', 'Name')}
              </th>
              <th scope="col" className="hidden w-24 py-2 font-semibold text-slate-400 sm:table-cell">
                Cards
              </th>
              <th scope="col" className="w-36 py-2 sm:w-48" aria-sort={sort.key === 'updatedAt' ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
                {header('updatedAt', 'Last modified')}
              </th>
              <th scope="col" className="w-10 py-2">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {list.map((deck) => (
              <DeckRow key={deck.id} deck={deck} />
            ))}
          </tbody>
        </table>
      </main>
    </div>
  )
}

function DeckRow({ deck }: { deck: Deck }) {
  const name = deck.name || 'Untitled'
  const thumb = deckThumbnail(deck)
  const total = totalCards(Object.values(deck.entries))
  const open = () => navigate(paths.deck(deck.id))

  return (
    <tr className="border-b border-slate-800/70 hover:bg-slate-900/60">
      <td className="py-1.5">
        <a href={`#${paths.deck(deck.id)}`} className="flex min-w-0 items-center gap-3 rounded focus-visible:outline focus-visible:outline-amber-400">
          <span className="h-9 w-12 shrink-0 overflow-hidden rounded bg-slate-800">
            {thumb && <img src={thumb} alt="" loading="lazy" className="h-full w-full object-cover object-[50%_20%] scale-150" />}
          </span>
          <span className="truncate">{name}</span>
        </a>
      </td>
      <td className="hidden py-1.5 tabular-nums text-slate-400 sm:table-cell">{total}</td>
      <td className="py-1.5 text-slate-300">{formatModified(deck.updatedAt)}</td>
      <td className="py-1.5 text-right">
        <RowMenu name={name} onOpen={open} deck={deck} />
      </td>
    </tr>
  )
}

function RowMenu({ name, deck, onOpen }: { name: string; deck: Deck; onOpen: () => void }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false)
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [open])

  const run = (fn: () => void) => () => {
    setOpen(false)
    fn()
  }
  const item = 'block w-full px-3 py-1.5 text-left text-sm hover:bg-slate-800'
  const empty = Object.keys(deck.entries).length === 0

  return (
    <div ref={ref} className="relative inline-block">
      <button
        type="button"
        aria-label={`Actions for ${name}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="rounded-md px-2 py-1 text-lg leading-none text-slate-400 hover:bg-slate-800 hover:text-slate-100"
      >
        ⋮
      </button>
      {open && (
        <div role="menu" className="absolute right-0 z-20 mt-1 w-36 overflow-hidden rounded-md border border-slate-700 bg-slate-900 py-1 shadow-xl">
          <button type="button" role="menuitem" className={item} onClick={run(onOpen)}>
            Open
          </button>
          <button type="button" role="menuitem" className={item} onClick={run(() => useDeckStore.getState().duplicateDeck(deck.id))}>
            Duplicate
          </button>
          <button
            type="button"
            role="menuitem"
            className={`${item} text-red-300`}
            onClick={run(() => {
              if (empty || window.confirm(`Delete “${name}”?`)) useDeckStore.getState().deleteDeck(deck.id)
            })}
          >
            Delete
          </button>
        </div>
      )}
    </div>
  )
}
