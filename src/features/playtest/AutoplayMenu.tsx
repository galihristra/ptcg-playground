import type { AutomationKey } from '../../lib/playtest/types'
import { btn } from './ui'
import type { Board } from './useBoard'

const OPTIONS: { key: AutomationKey; label: string; hint: string }[] = [
  { key: 'turnDraw', label: 'Draw at the start of each turn', hint: 'Including the first turn.' },
  { key: 'checkup', label: 'Pokémon Checkup between turns', hint: 'Poison, Burn, Asleep and Paralysis.' },
  { key: 'knockOuts', label: 'Knock Out at 0 HP', hint: 'After attacks, damage and Checkup.' },
  { key: 'confusion', label: 'Coin flip for a Confused attacker', hint: 'Tails: the attack fails, 30 damage to itself.' },
]

/** The header's Autoplay pop-up: which routine steps the game does by itself. Every step is logged and can be undone. */
export function AutoplayMenu({ b }: { b: Board }) {
  const { automation } = b.game
  const onCount = OPTIONS.filter((o) => automation[o.key]).length
  return (
    <details className="relative">
      <summary className={`${btn} cursor-pointer list-none`} title="What the game does by itself">
        Autoplay <span className="text-slate-400">{onCount}/{OPTIONS.length}</span>
      </summary>
      <div className="absolute right-0 z-30 mt-1 w-72 rounded-lg border border-slate-700 bg-slate-900 p-3 shadow-xl">
        <p className="mb-2 text-xs text-slate-400">Automatic steps are written to the log and can be undone. Everything can still be done by hand.</p>
        <ul className="space-y-2">
          {OPTIONS.map((o) => (
            <li key={o.key}>
              <label className="flex items-start gap-2 text-xs text-slate-200">
                <input
                  type="checkbox"
                  className="mt-0.5 accent-amber-400"
                  checked={automation[o.key]}
                  onChange={(e) => b.dispatch({ type: 'SET_AUTOMATION', key: o.key, value: e.target.checked })}
                />
                <span>
                  {o.label}
                  <span className="block text-[11px] text-slate-400">{o.hint}</span>
                </span>
              </label>
            </li>
          ))}
        </ul>
      </div>
    </details>
  )
}
