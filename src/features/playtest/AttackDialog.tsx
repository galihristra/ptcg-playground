import { useState } from 'react'
import { applicableBonuses, attackNotes, basicEnergyType, defenderOf, energyStatus, finalDamage, parseDamage, typeMatchup } from '../../lib/playtest/attacks'
import { currentPlayer, topCard } from '../../lib/playtest/selectors'
import type { CardAttack } from '../../lib/types'
import { EnergyCost, EnergyIcon } from './EnergyIcon'
import { btn, primaryBtn } from './ui'
import type { Board } from './useBoard'

const MODIFIER_HINT = {
  '+': 'The damage can go up: see the text, then adjust it.',
  '×': 'The damage is multiplied: see the text, then adjust it.',
  '-': 'The damage can go down: see the text, then adjust it.',
} as const

const damageLabel = (damage: CardAttack['damage']) => (damage === undefined || damage === '' || damage === 0 ? null : String(damage).replace(/x$/, '×'))

/**
 * The attacks of the Active Pokémon of the player whose turn it is. Choosing one shows how much
 * damage it does to the opponent's Active Pokémon, adjustable before use. Using it ends the turn.
 */
export function AttackDialog({ b }: { b: Board }) {
  const { game } = b
  const player = currentPlayer(game)
  const active = game.players[player]?.active
  const [chosen, setChosen] = useState<number | null>(null)
  const [base, setBase] = useState(0)
  const [weakness, setWeakness] = useState(false)
  const [resistance, setResistance] = useState(0)

  const attacks = active ? (topCard(active).card.attacks ?? []) : []
  if (!active || attacks.length === 0) return null

  const card = topCard(active).card
  const defender = defenderOf(game)
  const defenderCard = defender ? topCard(defender).card : null
  const matchup = defenderCard ? typeMatchup(card, defenderCard) : { weakness: false, resistance: 0 }
  const notes = attackNotes(game)
  const energy = active.attached.filter((c) => c.card.category === 'Energy')
  const hp = card.hp

  // Card effects such as Black Belt's Training add damage to attacks that do damage, before Weakness and Resistance.
  const bonuses = applicableBonuses(game.players[player].turnCounts.attackBonuses, card, defenderCard)
  const bonusTotal = bonuses.reduce((sum, b) => sum + b.amount, 0)
  const choose = (index: number) => {
    setChosen(index)
    const printed = parseDamage(attacks[index].damage).base
    setBase(printed > 0 ? printed + bonusTotal : printed)
    setWeakness(matchup.weakness)
    setResistance(matchup.resistance)
  }

  const total = finalDamage(base, weakness, resistance)
  const defenderLeft = defender && defenderCard?.hp !== undefined ? defenderCard.hp - defender.damage : null
  // With no Pokémon to take it, the damage goes nowhere, so it isn't logged either.
  const placed = game.mode === 'versus' && !defender ? 0 : total
  const use = () => chosen !== null && b.dispatch({ type: 'ATTACK', index: chosen, damage: placed })

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center p-2 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label={`Attacks of ${card.name}`}>
      <button type="button" aria-label="Close" className="absolute inset-0 bg-black/60" onClick={b.closeAttack} />
      <div className="relative flex max-h-[90dvh] w-full max-w-lg flex-col gap-3 overflow-y-auto rounded-xl border border-slate-800 bg-slate-950 p-4 shadow-2xl">
        <header className="flex items-start gap-2">
          <div className="mr-auto">
            <h2 className="text-base font-semibold">
              {game.mode === 'versus' && <span className="text-slate-400">{game.players[player].name} · </span>}
              {card.name}
            </h2>
            <p className="text-xs text-slate-400">
              {hp ? `${Math.max(0, hp - active.damage)} / ${hp} HP` : 'Active Pokémon'}
              {card.types?.length ? ` · ${card.types.join(' / ')}` : ''}
            </p>
          </div>
          <button type="button" className={btn} onClick={b.closeAttack}>
            Close
          </button>
        </header>

        <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-400">
          <span>Attached:</span>
          {energy.length === 0 && <span>no Energy</span>}
          {energy.map((c) => {
            const type = basicEnergyType(c.card)
            return type ? (
              <EnergyIcon key={c.uid} type={type} />
            ) : (
              <span key={c.uid} className="rounded bg-emerald-800 px-1.5 py-0.5 font-semibold text-emerald-50">
                {c.card.name}
              </span>
            )
          })}
        </div>

        {notes.length > 0 && (
          <ul className="space-y-1 rounded-lg border border-amber-700/60 bg-amber-950/40 p-2 text-xs text-amber-200">
            {notes.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        )}

        <ul className="space-y-2">
          {attacks.map((a, i) => {
            const status = energyStatus(a.cost, active.attached)
            // What Special Energy provides depends on its text, so 'unknown' stays usable.
            const disabled = status === 'short'
            const isChosen = chosen === i
            const dmg = damageLabel(a.damage)
            const modifier = parseDamage(a.damage).modifier
            return (
              <li key={`${a.name}-${i}`} className={`rounded-lg border ${isChosen ? 'border-amber-400 bg-slate-900' : 'border-slate-800 bg-slate-900/50'}`}>
                <button
                  type="button"
                  aria-pressed={isChosen}
                  disabled={disabled}
                  className={`block w-full p-3 text-left ${disabled ? 'cursor-not-allowed' : ''}`}
                  onClick={() => choose(i)}
                >
                  {/* Only the attack is dimmed: the reason below stays easy to read. */}
                  <span className={`flex items-center gap-2 ${disabled ? 'opacity-45' : ''}`}>
                    <EnergyCost cost={a.cost} />
                    <span className="mr-auto text-sm font-semibold text-slate-100">{a.name}</span>
                    {dmg && <span className="text-lg font-bold tabular-nums text-slate-100">{dmg}</span>}
                  </span>
                  {a.effect && <span className={`mt-1.5 block text-sm leading-snug text-slate-300 ${disabled ? 'opacity-45' : ''}`}>{a.effect}</span>}
                  {disabled && <span className="mt-1.5 block text-[11px] font-medium text-red-400">Not enough Energy attached</span>}
                  {status === 'unknown' && <span className="mt-1.5 block text-[11px] font-medium text-amber-300">Check the Special Energy attached</span>}
                </button>

                {isChosen && (
                  <div className="space-y-2 border-t border-slate-800 p-3">
                    {game.mode === 'versus' && !defender ? (
                      <p className="text-xs text-slate-400">The opponent has no Active Pokémon, so no damage is placed.</p>
                    ) : (
                      <>
                        <p className="text-xs text-slate-400">
                          {defender && defenderCard ? (
                            <>
                              Damage to <span className="font-semibold text-slate-200">{defenderCard.name}</span>
                              {defenderLeft !== null && ` (${Math.max(0, defenderLeft)} HP left)`}
                            </>
                          ) : (
                            'Solo: the damage is only written to the log.'
                          )}
                        </p>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button type="button" className={btn} aria-label="10 less damage" disabled={base <= 0} onClick={() => setBase(Math.max(0, base - 10))}>
                            −10
                          </button>
                          <span className="min-w-10 text-center text-sm font-semibold tabular-nums" aria-label="Base damage">
                            {base}
                          </span>
                          <button type="button" className={btn} aria-label="10 more damage" onClick={() => setBase(base + 10)}>
                            +10
                          </button>
                          {defender && (
                            <>
                              <button type="button" aria-pressed={weakness} className={weakness ? primaryBtn : btn} onClick={() => setWeakness(!weakness)}>
                                Weakness ×2
                              </button>
                              <button type="button" aria-pressed={resistance > 0} className={resistance > 0 ? primaryBtn : btn} onClick={() => setResistance(resistance > 0 ? 0 : matchup.resistance || 30)}>
                                Resistance −{resistance || matchup.resistance || 30}
                              </button>
                            </>
                          )}
                        </div>
                        {modifier && <p className="text-[11px] text-slate-400">{MODIFIER_HINT[modifier]}</p>}
                        {bonuses.length > 0 && parseDamage(a.damage).base > 0 && (
                          <p className="text-[11px] text-emerald-300">Includes {bonuses.map((x) => `+${x.amount} from ${x.source}`).join(', ')}.</p>
                        )}
                        {(weakness || resistance > 0) && (
                          <p className="text-xs text-slate-300">
                            Total: <span className="font-semibold tabular-nums">{total}</span>
                          </p>
                        )}
                        {defenderLeft !== null && total > 0 && total >= defenderLeft && <p className="text-xs font-semibold text-red-300">{game.automation.knockOuts ? `This Knocks Out ${defenderCard?.name}.` : `This reaches ${defenderCard?.name}’s HP. Knock it Out by hand.`}</p>}
                      </>
                    )}
                    <button type="button" className={`${primaryBtn} w-full py-2 text-sm`} onClick={use}>
                      Use {a.name}
                    </button>
                  </div>
                )}
              </li>
            )
          })}
        </ul>

        <p className="text-[11px] leading-relaxed text-slate-500">
          Choose an attack to see its damage. Using it ends your turn, so do the attack’s other effects yourself first (discarding Energy, Special Conditions, damage to the Bench). Close this to add damage, retreat or use other actions.
        </p>
      </div>
    </div>
  )
}
