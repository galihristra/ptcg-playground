import { lazy, Suspense, useEffect } from 'react'
import { BuilderScreen } from './features/deck/BuilderScreen'
import { HomeScreen } from './features/home/HomeScreen'
import { navigate, paths, useRoute } from './lib/router'
import { useUiStore } from './store/uiStore'

// Loaded on demand so the deck builder bundle doesn't grow.
const PlaytestScreen = lazy(() => import('./features/playtest/PlaytestScreen'))

export default function App() {
  const route = useRoute()
  const view = useUiStore((s) => s.view)

  // Unknown paths fall back to the deck list.
  useEffect(() => {
    if (route.name === 'notFound') navigate(paths.home(), { replace: true })
  }, [route.name])

  if (view === 'playtest') {
    return (
      <Suspense fallback={<p className="p-6 text-sm text-slate-400">Loading playtest…</p>}>
        <PlaytestScreen />
      </Suspense>
    )
  }

  if (route.name === 'deck') return <BuilderScreen key={route.id} deckId={route.id} />
  return <HomeScreen />
}
