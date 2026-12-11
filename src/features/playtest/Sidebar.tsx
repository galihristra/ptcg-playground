import type { ReactNode } from 'react'
import type { GameState, Warning } from '../../lib/playtest/types'
import { box } from './ui'

function Zone({ title, children, className = '' }: { title: string; children: ReactNode; className?: string }) {
  return (
    <section aria-label={title} className={`${box} p-2 ${className}`}>
      <h2 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400">{title}</h2>
      {children}
    </section>
  )
}

/** The warnings and the game log, newest entry first. */
export function Sidebar({ game, warnings }: { game: GameState; warnings: Warning[] }) {
  const versus = game.mode === 'versus'
  const nameOf = (player: number) => game.players[player]?.name ?? ''
  return (
    <>
      <Zone title={`Warnings · ${warnings.length}`} className="shrink-0">
        {warnings.length === 0 ? (
          <p className="text-xs text-slate-500">Nothing unusual.</p>
        ) : (
          <ul className="max-h-40 space-y-1 overflow-y-auto text-xs text-amber-300" aria-live="polite">
            {warnings.map((w, i) => (
              <li key={`${w.player}-${w.code}-${i}`} className="flex gap-1.5">
                <span aria-hidden>!</span>
                <span>
                  {versus && <span className="font-semibold">{nameOf(w.player)}: </span>}
                  {w.message}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Zone>
      <Zone title="Log" className="flex min-h-0 flex-1 flex-col">
        <ol className="min-h-0 flex-1 space-y-1 overflow-y-auto text-xs text-slate-300">
          {game.log
            .slice()
            .reverse()
            .map((entry) => (
              <li key={entry.n} className="flex gap-2">
                <span className="w-6 shrink-0 text-right tabular-nums text-slate-600">{entry.n}</span>
                <span>
                  {versus && entry.player !== undefined && <span className={entry.player === 0 ? 'font-semibold text-sky-300' : 'font-semibold text-rose-300'}>{nameOf(entry.player)}: </span>}
                  {entry.text}
                </span>
              </li>
            ))}
        </ol>
      </Zone>
    </>
  )
}
