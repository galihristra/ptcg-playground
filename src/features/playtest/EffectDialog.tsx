import { useState } from 'react'
import { isDone, type EffectRequest } from '../../lib/playtest/effects/run'
import { locate } from '../../lib/playtest/selectors'
import { CardFace } from './CardFace'
import { btn, primaryBtn } from './ui'
import type { Board } from './useBoard'

/** One question of an effect: which cards, which Pokémon, or which option. Keyed by step so the picks reset between questions. */
function Question({ request, onChoose }: { request: EffectRequest; onChoose: (picks: string[]) => void }) {
  const [picks, setPicks] = useState<string[]>([])

  if (request.kind === 'option') {
    return (
      <section className="space-y-2">
        <p className="text-sm font-medium">{request.prompt}</p>
        <div className="flex flex-col gap-1.5">
          {request.options.map((label, i) => (
            <button key={label} type="button" className={`${btn} text-left`} onClick={() => onChoose([String(i)])}>
              {label}
            </button>
          ))}
        </div>
      </section>
    )
  }

  const { min, max } = request
  const single = max === 1 && min === 1
  const toggle = (id: string) => setPicks((p) => (p.includes(id) ? p.filter((x) => x !== id) : max === 1 ? [id] : [...p, id]))
  const ok = picks.length >= min && picks.length <= max
  const countText = min === max ? `${picks.length} of ${max} chosen` : `${picks.length} chosen, up to ${max}`
  const footer = (
    <div className="flex items-center gap-2">
      <span className="mr-auto text-xs text-slate-400">{countText}</span>
      <button type="button" className={primaryBtn} disabled={!ok} onClick={() => onChoose(picks)}>
        {picks.length === 0 && min === 0 ? 'Choose none' : 'Confirm'}
      </button>
    </div>
  )

  if (request.kind === 'pokemon') {
    return (
      <section className="space-y-2">
        <p className="text-sm font-medium">{request.prompt}</p>
        <div className="grid max-h-[50dvh] grid-cols-3 gap-2 overflow-y-auto p-0.5 sm:grid-cols-5">
          {request.options.map((o) => {
            const on = picks.includes(o.slotId)
            const hp = o.card.card.hp
            return (
              <button
                key={o.slotId}
                type="button"
                aria-pressed={single ? undefined : on}
                aria-label={`${o.card.card.name}${o.active ? ', Active' : ', Bench'}${o.damage > 0 ? `, ${o.damage} damage` : ''}`}
                disabled={!single && !on && max > 1 && picks.length >= max}
                onClick={() => (single ? onChoose([o.slotId]) : toggle(o.slotId))}
                className={`flex flex-col gap-1 rounded-lg p-1 text-left disabled:opacity-40 ${on ? 'ring-2 ring-amber-400' : 'ring-1 ring-transparent hover:ring-slate-500'}`}
              >
                <span className="relative block">
                  <CardFace card={o.card.card} />
                  {o.damage > 0 && <span className="absolute right-1 top-1 rounded-full bg-red-600 px-1.5 text-[10px] font-bold text-white">{o.damage}</span>}
                </span>
                <span className="text-[11px] leading-tight text-slate-300">
                  {o.active ? 'Active' : 'Bench'}
                  {hp ? ` · ${Math.max(0, hp - o.damage)}/${hp} HP` : ''}
                  {o.attached > 0 ? ` · ${o.attached} attached` : ''}
                </span>
              </button>
            )
          })}
        </div>
        {!single && footer}
      </section>
    )
  }

  return (
    <section className="space-y-2">
      <p className="text-sm font-medium">{request.prompt}</p>
      {request.options.length === 0 ? (
        <p className="text-xs text-slate-400">No card fits.</p>
      ) : (
        <div className="grid max-h-[50dvh] grid-cols-4 gap-2 overflow-y-auto p-0.5 sm:grid-cols-6">
          {request.options.map((c) => {
            const at = picks.indexOf(c.uid)
            const on = at >= 0
            return (
              <button
                key={c.uid}
                type="button"
                aria-pressed={on}
                disabled={!on && max > 1 && picks.length >= max}
                onClick={() => toggle(c.uid)}
                className={`relative rounded-lg disabled:opacity-40 ${on ? 'ring-2 ring-amber-400' : 'ring-1 ring-transparent hover:ring-slate-500'}`}
              >
                <CardFace card={c.card} />
                {on && request.ordered && <span className="absolute left-1 top-1 rounded-full bg-amber-400 px-1.5 text-[10px] font-bold text-slate-950">{at + 1}</span>}
              </button>
            )
          })}
        </div>
      )}
      {footer}
    </section>
  )
}

/**
 * Plays a Trainer with its effect: asks each question the effect needs, then shows what will happen
 * and applies it as one undoable step. Cancelling leaves the game untouched.
 */
export function EffectDialog({ b }: { b: Board }) {
  const run = b.effect
  if (!run) return null
  const card = locate(b.game, run.uid)?.card.card
  const name = card?.name ?? 'Card'
  const done = isDone(run)
  const preview = run.state.log.slice(b.game.log.length)

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center p-2 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label={`Effect of ${name}`}>
      <button type="button" aria-label="Cancel" className="absolute inset-0 bg-black/60" onClick={b.cancelEffect} />
      <div className="relative flex max-h-[90dvh] w-full max-w-xl flex-col gap-3 overflow-y-auto rounded-xl border border-slate-800 bg-slate-950 p-4 shadow-2xl">
        <header>
          <h2 className="text-base font-semibold">
            {name}
            {run.effect.source === 'text' && <span className="ml-2 rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-medium text-slate-300">read from the card text</span>}
          </h2>
          <p className="mt-1 text-xs text-slate-400">{run.effect.summary}</p>
        </header>

        {!done && run.request && <Question key={`${run.step}:${run.steps.length}`} request={run.request} onChoose={b.chooseEffect} />}

        {done && (
          <section className="space-y-1">
            <p className="text-sm font-medium">This will happen:</p>
            <ul className="list-disc space-y-0.5 pl-5 text-xs text-slate-300">
              {preview.map((e) => (
                <li key={e.n}>{e.text}</li>
              ))}
            </ul>
            {run.notes.map((note) => (
              <p key={note} className="text-xs text-amber-300">
                {note}
              </p>
            ))}
          </section>
        )}

        <footer className="flex justify-end gap-2">
          <button type="button" className={btn} onClick={b.cancelEffect}>
            Cancel
          </button>
          {done && (
            <button type="button" className={primaryBtn} onClick={b.applyEffect}>
              Apply
            </button>
          )}
        </footer>
      </div>
    </div>
  )
}
