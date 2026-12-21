// Pokémon Checkup, run between turns: Poison, Burn, Asleep and Paralysis, then Knock Outs.
// Every step writes its own log line, so the outcome is visible and undo takes it all back.

import { flipCoin } from '../rng'
import { currentPlayer, opponentOf, topCard } from '../selectors'
import type { GameState, PokemonInPlay } from '../types'
import { knockOutAtHp } from './board'
import { appendLog, updateSlot } from './helpers'

/**
 * Applies Checkup to each Active Pokémon, the player whose turn is ending first. `did` is false when
 * no Active Pokémon had anything to check, in which case the state is unchanged.
 *
 * - Poisoned: 10 damage. Burned: 20 damage, then a coin flip; heads removes Burned.
 * - Asleep: a coin flip; heads wakes the Pokémon.
 * - Paralyzed: removed at the end of its owner's turn, if it was Paralyzed before that turn began.
 */
export function runCheckup(state: GameState): { state: GameState; did: boolean } {
  if (state.phase !== 'playing') return { state, did: false }
  const ending = currentPlayer(state)
  const order = state.mode === 'solo' ? [0] : [ending, opponentOf(ending)]
  let next = state
  let did = false

  for (const player of order) {
    const start = next.players[player].active
    if (!start) continue
    const name = topCard(start).card.name
    const log = (text: string) => {
      next = appendLog(next, `Pokémon Checkup: ${text}`, player)
      did = true
    }
    const patch = (fn: (slot: PokemonInPlay) => PokemonInPlay) => {
      next = updateSlot(next, start.id, fn)
    }
    const damage = () => next.players[player].active?.damage ?? 0
    const flip = () => {
      const result = flipCoin(next.rng)
      next = { ...next, rng: result.seed }
      return result.heads
    }

    if (start.poisoned) {
      patch((s) => ({ ...s, damage: s.damage + 10 }))
      log(`${name} is Poisoned and took 10 damage (${damage()} total).`)
    }
    if (start.burned) {
      patch((s) => ({ ...s, damage: s.damage + 20 }))
      const heads = flip()
      if (heads) patch((s) => ({ ...s, burned: false }))
      log(`${name} is Burned and took 20 damage (${damage()} total). Coin flip: ${heads ? 'heads, it is no longer Burned' : 'tails, it is still Burned'}.`)
    }
    if (start.condition === 'asleep') {
      const heads = flip()
      if (heads) patch((s) => ({ ...s, condition: null, conditionSinceTurn: null }))
      log(`${name} is Asleep. Coin flip: ${heads ? 'heads, it woke up' : 'tails, it is still Asleep'}.`)
    }
    if (start.condition === 'paralyzed' && player === ending && start.conditionSinceTurn !== null && start.conditionSinceTurn < state.turn) {
      patch((s) => ({ ...s, condition: null, conditionSinceTurn: null }))
      log(`${name} is no longer Paralyzed.`)
    }
  }
  return did ? { state: knockOutAtHp(next), did } : { state, did }
}

/** POKEMON_CHECKUP: runs Checkup now, for when automatic Checkup is off. Says so when there is nothing to check. */
export function pokemonCheckup(state: GameState): GameState {
  if (state.phase !== 'playing') return state
  const { state: next, did } = runCheckup(state)
  return did ? next : appendLog(state, 'Pokémon Checkup: nothing to check.')
}
