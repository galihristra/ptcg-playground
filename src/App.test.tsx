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
})
