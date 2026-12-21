// ATTACK: the Active Pokémon of the player whose turn it is attacks, then the turn ends.
// Same convention as the other handlers: an invalid action returns the same state reference.

import { currentPlayer, opponentOf, topCard } from '../selectors'
import type { Action, GameState } from '../types'
import { knockOut } from './board'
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
  const defender = state.mode === 'versus' ? state.players[opponentOf(player)].active : null
  let next = state
  if (defender && damage > 0) {
    const total = defender.damage + damage
    next = appendLog(next, `${name} used ${used.name}: ${damage} damage to ${topCard(defender).card.name} (${total} total).`, player)
    next = updateSlot(next, defender.id, (slot) => ({ ...slot, damage: total }))
    const hp = topCard(defender).card.hp
    if (hp !== undefined && total >= hp) next = knockOut(next, { type: 'KNOCK_OUT', target: defender.id })
  } else {
    const note = damage > 0 ? ` for ${damage} damage` : ''
    next = appendLog(next, `${name} used ${used.name}${note}.`, player)
  }
  return endTurn(next)
}
