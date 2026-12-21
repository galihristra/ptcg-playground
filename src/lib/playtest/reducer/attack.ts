// ATTACK: the Active Pokémon of the player whose turn it is attacks, then the turn ends.
// Same convention as the other handlers: an invalid action returns the same state reference.

import { currentPlayer, opponentOf, topCard } from '../selectors'
import type { Action, GameState } from '../types'
import { flipCoin } from '../rng'
import { knockOutAtHp } from './board'
import { appendLog, updateSlot } from './helpers'
import { endTurn } from './zones'

type Of<T extends Action['type']> = Extract<Action, { type: T }>

export function attack(state: GameState, action: Of<'ATTACK'>): GameState {
  if (state.phase !== 'playing') return state
  const damage = action.damage ?? 0
  if (!Number.isInteger(damage) || damage < 0 || damage % 10 !== 0) return state
  const player = currentPlayer(state)
  const attacker = state.players[player]?.active
  const used = attacker && topCard(attacker).card.attacks?.[action.index]
  if (!attacker || !used) return state

  const name = topCard(attacker).card.name
  let next = state
  if (attacker.condition === 'confused' && state.automation.confusion) {
    const flip = flipCoin(state.rng)
    next = { ...next, rng: flip.seed }
    if (!flip.heads) {
      const total = attacker.damage + 30
      next = updateSlot(next, attacker.id, (slot) => ({ ...slot, damage: total }))
      next = appendLog(next, `${name} is Confused and tried to use ${used.name}. Coin flip: tails, the attack failed and ${name} took 30 damage (${total} total).`, player)
      return endTurn(knockOutAtHp(next))
    }
    next = appendLog(next, `${name} is Confused. Coin flip: heads, the attack goes ahead.`, player)
  }
  const defender = state.mode === 'versus' ? state.players[opponentOf(player)].active : null
  if (defender && damage > 0) {
    const total = defender.damage + damage
    next = appendLog(next, `${name} used ${used.name}: ${damage} damage to ${topCard(defender).card.name} (${total} total).`, player)
    next = updateSlot(next, defender.id, (slot) => ({ ...slot, damage: total }))
    next = knockOutAtHp(next)
  } else {
    const note = damage > 0 ? ` for ${damage} damage` : ''
    next = appendLog(next, `${name} used ${used.name}${note}.`, player)
  }
  return endTurn(next)
}
