// Pure helpers for attacking: reading a card's printed damage, checking the attached Energy against
// an attack's cost, Weakness and Resistance, and the rules that forbid an attack right now.
// Nothing here blocks an attack: like warnings, these only tell the player what looks wrong.

import { hasRuleBox, isBasicEnergy, isPokemonEx, type Card, type CardAttack } from '../types'
import { currentPlayer, opponentOf, ownTurn, topCard } from './selectors'
import type { AttackBonus, CardInstance, GameState, PokemonInPlay } from './types'

export const ENERGY_TYPES = ['Grass', 'Fire', 'Water', 'Lightning', 'Psychic', 'Fighting', 'Darkness', 'Metal', 'Dragon', 'Fairy', 'Colorless'] as const

export type PrintedDamage = {
  /** The number printed, 0 when there is none. */
  base: number
  /** '+', '×' or '-' when the attack's text changes the damage. */
  modifier: '+' | '×' | '-' | null
}

/** Reads TCGdex damage values such as 60, '60', '30+', '20×', '20x' or '100-'. */
export function parseDamage(damage: CardAttack['damage']): PrintedDamage {
  if (typeof damage === 'number') return { base: damage, modifier: null }
  const match = /^\s*(\d+)\s*([+×x*-])?\s*$/.exec(damage ?? '')
  if (!match) return { base: 0, modifier: null }
  const sign = match[2]
  return { base: Number(match[1]), modifier: sign === undefined ? null : sign === '+' || sign === '-' ? sign : '×' }
}

/** The type a basic Energy card provides, read from its name ('Fire Energy', 'Basic Fire Energy'). */
export function basicEnergyType(card: Card): string | null {
  if (!isBasicEnergy(card)) return null
  return ENERGY_TYPES.find((t) => t !== 'Colorless' && card.name.includes(t)) ?? null
}

/**
 * Whether the attached Energy pays for `cost`. 'unknown' when Special Energy is attached and the
 * basic Energy alone does not pay for it: what Special Energy provides depends on its text.
 */
export function energyStatus(cost: string[] | undefined, attached: CardInstance[]): 'ok' | 'short' | 'unknown' {
  const needed = cost ?? []
  const energy = attached.filter((c) => c.card.category === 'Energy')
  const basics = energy.map((c) => basicEnergyType(c.card)).filter((t): t is string => t !== null)
  const hasSpecial = basics.length < energy.length

  const pool = [...basics]
  let colorless = 0
  let missing = false
  for (const type of needed) {
    if (type === 'Colorless') {
      colorless++
      continue
    }
    const i = pool.indexOf(type)
    if (i >= 0) pool.splice(i, 1)
    else missing = true
  }
  if (!missing && pool.length >= colorless) return 'ok'
  return hasSpecial ? 'unknown' : 'short'
}

const modifierOf = (card: Card, list: 'weaknesses' | 'resistances', attackerTypes: string[]) => card[list]?.find((m) => attackerTypes.includes(m.type)) ?? null

/** The defender's Weakness and Resistance that the attacker's types hit, when the card data has them. */
export function typeMatchup(attacker: Card, defender: Card): { weakness: boolean; resistance: number } {
  const types = attacker.types ?? []
  const weak = modifierOf(defender, 'weaknesses', types)
  const resist = modifierOf(defender, 'resistances', types)
  const amount = resist ? Math.abs(parseInt(resist.value ?? '', 10)) : 0
  return { weakness: weak !== null, resistance: resist ? (Number.isFinite(amount) && amount > 0 ? amount : 30) : 0 }
}

/** Damage after Weakness (×2), then Resistance. Never below 0. */
export function finalDamage(base: number, weakness: boolean, resistance: number): number {
  return Math.max(0, (weakness ? base * 2 : base) - resistance)
}

/** What to know before the Active Pokémon of the player whose turn it is attacks: rules that forbid it right now, and Confusion. */
export function attackNotes(state: GameState): string[] {
  const player = currentPlayer(state)
  const p = state.players[player]
  const out: string[] = []
  if (state.phase !== 'playing' || !p?.active) return out
  if (ownTurn(state, player) === 1 && p.goingFirst) out.push('The player going first can’t attack on their first turn.')
  if (p.active.condition === 'asleep') out.push(`${topCard(p.active).card.name} is Asleep and can’t attack.`)
  if (p.active.condition === 'paralyzed') out.push(`${topCard(p.active).card.name} is Paralyzed and can’t attack.`)
  if (p.active.condition === 'confused') {
    const name = topCard(p.active).card.name
    out.push(
      state.automation.confusion
        ? `${name} is Confused: a coin is flipped when it attacks. On tails the attack does nothing and it takes 30 damage.`
        : `${name} is Confused: flip a coin first. On tails the attack does nothing and it takes 30 damage.`,
    )
  }
  return out
}

/** The Pokémon that would take the damage: the opponent's Active Pokémon in versus, nothing in solo. */
export function defenderOf(state: GameState): PokemonInPlay | null {
  if (state.mode !== 'versus') return null
  return state.players[opponentOf(currentPlayer(state))]?.active ?? null
}

const isV = (card: Card) => card.category === 'Pokemon' && / V(STAR|MAX)?$/.test(card.name)

/** The card-effect bonuses this turn that apply to an attack by `attacker` on `defender` (the opponent's Active Pokémon, or none in solo). */
export function applicableBonuses(bonuses: AttackBonus[], attacker: Card, defender: Card | null): AttackBonus[] {
  return bonuses.filter((b) => {
    if (b.attackerNoRuleBox && hasRuleBox(attacker)) return false
    if (b.against === 'any') return true
    // In solo there is no defender to check, so the bonus is offered and the player decides.
    if (!defender) return true
    return b.against === 'ex' ? isPokemonEx(defender) : isPokemonEx(defender) || isV(defender)
  })
}
