import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { pokemon } from './lib/testUtils'
import { useDeckStore } from './store/deckStore'

// Keep the builder hermetic: no card search or Standard data requests.
vi.mock('./features/browser/CardBrowser', () => ({ CardBrowser: () => <div>card browser</div> }))
vi.mock('./features/useStandardData', () => {
  const empty = new Set<string>()
  return {
    useStandardData: () => ({ data: undefined }),
    useValidationContext: () => ({ reprintNames: empty, aceSpecNames: empty, ready: false }),
  }
})

const go = (hash: string) =>
  act(() => {
    window.location.hash = hash
    window.dispatchEvent(new HashChangeEvent('hashchange'))
  })

const renderApp = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <App />
    </QueryClientProvider>,
  )

/** Leaves exactly the given decks in the store. */
function seed(...names: string[]): string[] {
  const store = useDeckStore.getState()
  const old = Object.keys(store.decks)
  const ids = names.map((name, i) => {
    const id = useDeckStore.getState().newDeck()
    useDeckStore.getState().renameDeck(name, id)
    useDeckStore.setState((s) => ({ decks: { ...s.decks, [id]: { ...s.decks[id], updatedAt: 1_000 + i } } }))
    return id
  })
  for (const id of old) useDeckStore.getState().deleteDeck(id)
  return ids
}

describe('routing', () => {
  beforeEach(() => {
    localStorage.clear()
    window.history.replaceState(null, '', '#/')
  })
  afterEach(cleanup)

  it('shows the saved decks on first visit, newest first', () => {
    seed('Older deck', 'Newer deck')
    renderApp()
    expect(screen.getByRole('heading', { name: /my decks/i })).toBeTruthy()
    expect(screen.queryByText('card browser')).toBeNull()
    const links = screen.getAllByRole('link').map((a) => a.textContent)
    expect(links).toEqual(['Newer deck', 'Older deck'])
  })

  it('sorts by name when the Name header is clicked', () => {
    seed('Bravo', 'Alpha', 'Charlie')
    renderApp()
    fireEvent.click(screen.getByRole('button', { name: 'Name' }))
    expect(screen.getAllByRole('link').map((a) => a.textContent)).toEqual(['Alpha', 'Bravo', 'Charlie'])
  })

  it('"New deck" creates a deck and opens it in the builder', async () => {
    seed('Existing')
    renderApp()
    fireEvent.click(screen.getByRole('button', { name: /new deck/i }))
    // Setting location.hash fires hashchange asynchronously.
    expect(await screen.findByText('card browser')).toBeTruthy()
    const { activeId, decks } = useDeckStore.getState()
    expect(Object.keys(decks)).toHaveLength(2)
    expect(window.location.hash).toBe(`#/decks/${activeId}`)
    expect((screen.getByLabelText('Deck name') as HTMLInputElement).value).toBe('New deck')
  })

  it('opens the deck named in the URL and makes it active', () => {
    const [first, second] = seed('First', 'Second')
    useDeckStore.getState().selectDeck(second)
    window.history.replaceState(null, '', `#/decks/${first}`)
    renderApp()
    expect(useDeckStore.getState().activeId).toBe(first)
    expect((screen.getByLabelText('Deck name') as HTMLInputElement).value).toBe('First')
  })

  it('a deck row links to its builder route', () => {
    const [id] = seed('Lugia')
    renderApp()
    expect(screen.getByRole('link', { name: 'Lugia' }).getAttribute('href')).toBe(`#/decks/${id}`)
    go(`#/decks/${id}`)
    expect((screen.getByLabelText('Deck name') as HTMLInputElement).value).toBe('Lugia')
  })

  it('"My decks" goes back to the list', () => {
    const [id] = seed('Lugia')
    window.history.replaceState(null, '', `#/decks/${id}`)
    renderApp()
    expect(screen.getByRole('link', { name: /my decks/i }).getAttribute('href')).toBe('#/')
    go('#/')
    expect(screen.getByRole('link', { name: 'Lugia' })).toBeTruthy()
  })

  it('shows "Deck not found" for an unknown id', () => {
    seed('Lugia')
    window.history.replaceState(null, '', '#/decks/nope')
    renderApp()
    expect(screen.getByRole('heading', { name: /deck not found/i })).toBeTruthy()
  })

  it('redirects unknown paths to the list', () => {
    seed('Lugia')
    window.history.replaceState(null, '', '#/something/else')
    renderApp()
    expect(window.location.hash).toBe('#/')
    expect(screen.getByRole('link', { name: 'Lugia' })).toBeTruthy()
  })

  it('row menu duplicates and deletes a deck', () => {
    const card = pokemon('Mew')
    const [id] = seed('Mew box')
    useDeckStore.getState().selectDeck(id)
    useDeckStore.getState().addCard(card)
    useDeckStore.getState().saveDeck()
    renderApp()

    fireEvent.click(screen.getByRole('button', { name: 'Actions for Mew box' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Duplicate' }))
    expect(screen.getByRole('link', { name: 'Mew box (copy)' })).toBeTruthy()

    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
    fireEvent.click(screen.getByRole('button', { name: 'Actions for Mew box' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete' }))
    expect(confirm).toHaveBeenCalledOnce()
    expect(screen.queryByRole('link', { name: 'Mew box' })).toBeNull()
    expect(screen.getByRole('link', { name: 'Mew box (copy)' })).toBeTruthy()
    confirm.mockRestore()
  })

  it('deleting from the builder returns to the list', async () => {
    const card = pokemon('Mew')
    const [keep, gone] = seed('Keep', 'Gone')
    useDeckStore.getState().selectDeck(gone)
    useDeckStore.getState().addCard(card)
    window.history.replaceState(null, '', `#/decks/${gone}`)
    renderApp()
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
    fireEvent.click(screen.getAllByRole('button', { name: 'Delete' })[0])
    confirm.mockRestore()
    expect(await screen.findByRole('link', { name: 'Keep' })).toBeTruthy()
    expect(window.location.hash).toBe('#/')
    expect(Object.keys(useDeckStore.getState().decks)).toEqual([keep])
  })

  it('has no deck picker in the builder', () => {
    const [id] = seed('Lugia', 'Other')
    window.history.replaceState(null, '', `#/decks/${id}`)
    renderApp()
    expect(screen.queryByLabelText('Saved decks')).toBeNull()
    expect(screen.queryByRole('combobox', { name: /saved decks/i })).toBeNull()
  })
})

describe('builder layout', () => {
  beforeEach(() => {
    localStorage.clear()
  })
  afterEach(cleanup)

  it('shows the deck cards as image tiles with copy controls', () => {
    const card = pokemon('Mew', { image: 'https://assets.example/sv05/151' })
    const [id] = seed('Mew box')
    useDeckStore.getState().selectDeck(id)
    useDeckStore.getState().addCard(card)
    useDeckStore.getState().addCard(card)
    window.history.replaceState(null, '', `#/decks/${id}`)
    const { container } = renderApp()

    const pokemonGroup = screen.getAllByRole('region', { name: 'Pokémon' })[0]
    expect(pokemonGroup.querySelector('img')?.getAttribute('src')).toBe('https://assets.example/sv05/151/low.webp')
    expect(screen.getAllByLabelText('2 in deck').length).toBeGreaterThan(0)

    fireEvent.click(screen.getAllByRole('button', { name: 'Remove one Mew' })[0])
    expect(useDeckStore.getState().draft?.entries[card.id].count).toBe(1)
    // Deck on the left, card search on the right.
    const deck = container.querySelector('main')!
    expect(deck.compareDocumentPosition(screen.getByText('card browser')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })
})

describe('manual save', () => {
  const nameInput = () => screen.getByLabelText('Deck name') as HTMLInputElement
  const saveBtn = () => screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement
  const discardBtn = () => screen.getByRole('button', { name: 'Discard changes' }) as HTMLButtonElement

  let id: string
  beforeEach(() => {
    localStorage.clear()
    ;[id] = seed('Lugia')
    window.history.replaceState(null, '', `#/decks/${id}`)
  })
  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('keeps edits unsaved until Save is pressed', () => {
    renderApp()
    expect(saveBtn().disabled).toBe(true)
    fireEvent.change(nameInput(), { target: { value: 'Lugia v2' } })
    expect(screen.getByText('Unsaved changes')).toBeTruthy()
    expect(useDeckStore.getState().decks[id].name).toBe('Lugia')

    fireEvent.click(saveBtn())
    expect(useDeckStore.getState().decks[id].name).toBe('Lugia v2')
    expect(saveBtn().disabled).toBe(true)
    expect(JSON.parse(localStorage.getItem('poke-deckbuilder:decks')!).state.decks[id].name).toBe('Lugia v2')
  })

  it('Ctrl+S saves', () => {
    renderApp()
    fireEvent.change(nameInput(), { target: { value: 'Saved by key' } })
    fireEvent.keyDown(window, { key: 's', ctrlKey: true })
    expect(useDeckStore.getState().decks[id].name).toBe('Saved by key')
  })

  it('Discard changes reverts to the saved deck', () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    renderApp()
    fireEvent.change(nameInput(), { target: { value: 'Oops' } })
    fireEvent.click(discardBtn())
    expect(nameInput().value).toBe('Lugia')
    expect(discardBtn().disabled).toBe(true)
  })

  it('asks before leaving with unsaved changes, and stays when cancelled', () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    renderApp()
    fireEvent.change(nameInput(), { target: { value: 'Draft' } })
    go('#/')
    expect(confirm).toHaveBeenCalledOnce()
    expect(window.location.hash).toBe(`#/decks/${id}`)
    expect(nameInput().value).toBe('Draft')
  })

  it('discards the draft when leaving is confirmed', () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    renderApp()
    fireEvent.change(nameInput(), { target: { value: 'Draft' } })
    go('#/')
    expect(screen.getByRole('link', { name: 'Lugia' })).toBeTruthy()
    go(`#/decks/${id}`)
    expect(nameInput().value).toBe('Lugia')
  })

  it('leaves without asking when nothing changed', () => {
    const confirm = vi.spyOn(window, 'confirm')
    renderApp()
    go('#/')
    expect(confirm).not.toHaveBeenCalled()
    expect(screen.getByRole('link', { name: 'Lugia' })).toBeTruthy()
  })
})
