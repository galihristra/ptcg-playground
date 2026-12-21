// The playtest engine: (state, action) => state. Pure and deterministic; it never throws.
// Invalid actions return the same state reference (see reducer/zones.ts for the logging rule).

import { attack } from './reducer/attack'
import { appendLog } from './reducer/helpers'
import { pokemonCheckup } from './reducer/checkup'
import { addDamage, attach, evolve, knockOut, playToBench, playTrainer, promote, retreat, setCondition, switchActive, toggleBurn, togglePoison } from './reducer/board'
import {
  addAttackBonus,
  coinFlip,
  discardHand,
  draw,
  drawMulliganBonus,
  endTurn,
  handToDeck,
  move,
  mulligan,
  placeOpening,
  putOnBottom,
  reset,
  setAutomation,
  shuffleDeck,
  skipPendingPrizes,
  startGame,
  takePendingPrizes,
  takePrize,
} from './reducer/zones'
import type { Action, GameState } from './types'

/** Applies the actions in order. A nested BATCH, START_GAME, RESET or END_TURN is skipped: an effect never changes the game's frame. */
function batch(state: GameState, action: Extract<Action, { type: 'BATCH' }>): GameState {
  if (!Array.isArray(action.actions)) return state
  const banned = new Set<Action['type']>(['BATCH', 'START_GAME', 'RESET', 'END_TURN'])
  return action.actions.reduce((s, a) => (banned.has(a.type) ? s : reduce(s, a)), state)
}

export function reduce(state: GameState, action: Action): GameState {
  switch (action.type) {
    case 'MULLIGAN':
      return mulligan(state, action)
    case 'PLACE_OPENING':
      return placeOpening(state, action)
    case 'START_GAME':
      return startGame(state, action)
    case 'DRAW':
      return draw(state, action)
    case 'MOVE':
      return move(state, action)
    case 'SHUFFLE_DECK':
      return shuffleDeck(state, action)
    case 'PUT_ON_BOTTOM':
      return putOnBottom(state, action)
    case 'TAKE_PRIZE':
      return takePrize(state, action)
    case 'TAKE_PENDING_PRIZES':
      return takePendingPrizes(state, action)
    case 'SKIP_PENDING_PRIZES':
      return skipPendingPrizes(state, action)
    case 'DRAW_MULLIGAN_BONUS':
      return drawMulliganBonus(state, action)
    case 'DISCARD_HAND':
      return discardHand(state, action)
    case 'HAND_TO_DECK':
      return handToDeck(state, action)
    case 'NOTE':
      return typeof action.text === 'string' && action.text.trim() !== '' ? appendLog(state, action.text.trim(), action.player) : state
    case 'ADD_ATTACK_BONUS':
      return addAttackBonus(state, action)
    case 'BATCH':
      return batch(state, action)
    case 'POKEMON_CHECKUP':
      return pokemonCheckup(state)
    case 'SET_AUTOMATION':
      return setAutomation(state, action)
    case 'FLIP_COIN':
      return coinFlip(state)
    case 'ATTACK':
      return attack(state, action)
    case 'END_TURN':
      return endTurn(state)
    case 'RESET':
      return reset(state, action)
    case 'PLAY_TO_BENCH':
      return playToBench(state, action)
    case 'EVOLVE':
      return evolve(state, action)
    case 'ATTACH':
      return attach(state, action)
    case 'PLAY_TRAINER':
      return playTrainer(state, action)
    case 'RETREAT':
      return retreat(state, action)
    case 'SWITCH':
      return switchActive(state, action)
    case 'PROMOTE':
      return promote(state, action)
    case 'KNOCK_OUT':
      return knockOut(state, action)
    case 'ADD_DAMAGE':
      return addDamage(state, action)
    case 'SET_CONDITION':
      return setCondition(state, action)
    case 'TOGGLE_POISON':
      return togglePoison(state, action)
    case 'TOGGLE_BURN':
      return toggleBurn(state, action)
    default:
      action satisfies never
      return state
  }
}
