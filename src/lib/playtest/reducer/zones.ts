// Handlers for setup, generic card movement, and turn bookkeeping.
// Convention: an invalid action returns the same state reference. Where the player would want to
// know why nothing happened, the handler returns a new state that differs only by a log line.

import { flipCoin, mulberry32, shuffle } from '../rng'
import { currentPlayer, findInPlay, locate } from '../selectors'
import { OPENING_HAND_SIZE, PRIZE_COUNT, createGame, createVersusGame, emptyTurnCounts } from '../setup'
import type { Action, GameState } from '../types'
import { ZONE_LABEL, appendLog, drawCards, isPlayer, placeCard, plural, takeCard, withPlayer } from './helpers'

type Of<T extends Action['type']> = Extract<Action, { type: T }>

const withNotes = (text: string, notes: string[]) => (notes.length > 0 ? `${text} (${notes.join('; ')}).` : `${text}.`)

export function mulligan(state: GameState, action: Of<'MULLIGAN'>): GameState {
  const player = action.player ?? 0
  if (state.phase !== 'setup' || !isPlayer(state, player)) return state
  const { hand, deck, mulligans } = state.players[player]
  const shuffled = shuffle([...deck, ...hand], state.rng)
  const reset = { ...withPlayer(state, player, { deck: shuffled.cards, hand: [], mulligans: mulligans + 1 }), rng: shuffled.seed }
  const { state: next, drawn } = drawCards(reset, player, OPENING_HAND_SIZE)
  return appendLog(next, `Mulligan ${mulligans + 1}: shuffled the hand into the deck and drew ${drawn}.`, player)
}

export function placeOpening(state: GameState, action: Of<'PLACE_OPENING'>): GameState {
  if (state.phase !== 'setup') return state
  const uids = [action.active, ...action.bench]
  const owner = locate(state, action.active)?.owner
  if (owner === undefined) return state
  const p = state.players[owner]
  const inHand = new Set(p.hand.map((c) => c.uid))
  if (new Set(uids).size !== uids.length || uids.some((uid) => !inHand.has(uid))) return state
  if (p.active) return appendLog(state, 'The Active Spot is already occupied, so nothing was placed.', owner)

  let next = state
  uids.forEach((uid, i) => {
    const taken = takeCard(next, uid)
    if (taken) next = placeCard(taken.state, owner, taken.card, i === 0 ? 'active' : 'bench').state
  })
  const after = next.players[owner]
  const active = after.active?.stack[0].card.name
  const bench = after.bench.slice(-action.bench.length).map((s) => s.stack[0].card.name)
  return appendLog(
    next,
    action.bench.length > 0 ? `Placed ${active} as the Active Pokémon and ${bench.join(', ')} on the Bench.` : `Placed ${active} as the Active Pokémon.`,
    owner,
  )
}

export function startGame(state: GameState, action: Of<'START_GAME'>): GameState {
  if (state.phase !== 'setup') return state
  let next: GameState = { ...state, phase: 'playing', turn: 1 }
  const short: string[] = []
  state.players.forEach((p, i) => {
    const count = Math.min(PRIZE_COUNT, p.deck.length)
    if (count < PRIZE_COUNT) short.push(state.mode === 'versus' ? `${p.name} has only ${plural(count, 'card')} left for Prize cards` : `Only ${plural(count, 'card')} left in the deck, so set ${plural(count, 'Prize card')}`)
    next = withPlayer(next, i, {
      deck: p.deck.slice(count),
      prizes: [...p.prizes, ...p.deck.slice(0, count)],
      goingFirst: i === 0 ? action.goingFirst : !action.goingFirst,
      turnCounts: emptyTurnCounts(),
    })
  })

  if (state.mode === 'solo') {
    const order = action.goingFirst ? 'first' : 'second'
    return appendLog(
      next,
      short.length > 0 ? `Game started, going ${order}. ${short[0]}. Turn 1.` : `Game started, going ${order}. Set ${PRIZE_COUNT} Prize cards. Turn 1.`,
    )
  }

  const first = currentPlayer(next)
  next = appendLog(
    next,
    `Game started. ${next.players[first].name} goes first. Both players set ${PRIZE_COUNT} Prize cards${short.length ? ` (${short.join('; ')})` : ''}. Turn 1.`,
    first,
  )
  // Each mulligan lets the opponent draw an extra card. Drawing is left to the player: it is optional.
  next.players.forEach((p, i) => {
    if (p.mulligans > 0) {
      const other = next.players[i === 0 ? 1 : 0]
      next = appendLog(next, `${p.name} took ${plural(p.mulligans, 'mulligan')}: ${other.name} may draw up to ${plural(p.mulligans, 'extra card')}.`, i === 0 ? 1 : 0)
    }
  })
  return next
}

export function draw(state: GameState, action: Of<'DRAW'>): GameState {
  const player = action.player ?? currentPlayer(state)
  if (!Number.isInteger(action.count) || action.count < 1 || !isPlayer(state, player)) return state
  const { state: next, drawn } = drawCards(state, player, action.count)
  if (drawn === 0) return appendLog(state, "Can't draw: the deck is empty.", player)
  return appendLog(next, drawn < action.count ? `Drew ${drawn} of ${action.count}: the deck is now empty.` : `Drew ${plural(drawn, 'card')}.`, player)
}

export function move(state: GameState, action: Of<'MOVE'>): GameState {
  const from = locate(state, action.uid)
  if (!from) return state
  const { owner } = from
  const name = from.card.card.name

  // Already there. The deck is the exception: moving within it re-positions the card.
  const wholePokemon = from.where === 'stack' && findInPlay(state, action.uid)?.stack.length === 1
  if (from.zone === action.to && action.to !== 'deck' && (from.where === 'zone' || wholePokemon)) return state

  if (action.to === 'active' && state.players[owner].active) {
    return appendLog(state, `Can't move ${name} to the Active Spot: it is occupied. Retreat or promote to switch Pokémon.`, owner)
  }

  const taken = takeCard(state, action.uid)
  if (!taken) return state
  const placed = placeCard(taken.state, owner, taken.card, action.to, action.position)
  const where = action.to === 'deck' ? `the ${action.position === 'bottom' ? 'bottom' : 'top'} of the deck` : ZONE_LABEL[action.to]
  return appendLog(placed.state, withNotes(`Moved ${name} from ${ZONE_LABEL[from.zone]} to ${where}`, [...taken.notes, ...placed.notes]), owner)
}

export function shuffleDeck(state: GameState, action: Of<'SHUFFLE_DECK'>): GameState {
  const player = action.player ?? currentPlayer(state)
  if (!isPlayer(state, player)) return state
  const shuffled = shuffle(state.players[player].deck, state.rng)
  return appendLog({ ...withPlayer(state, player, { deck: shuffled.cards }), rng: shuffled.seed }, 'Shuffled the deck.', player)
}

/**
 * Puts the given cards on the bottom of their owner's deck in the order given (the last uid ends up
 * at the very bottom).
 */
export function putOnBottom(state: GameState, action: Of<'PUT_ON_BOTTOM'>): GameState {
  let next = state
  let moved = 0
  const owners = new Set<number>()
  const notes: string[] = []
  for (const uid of new Set(action.uids)) {
    const taken = takeCard(next, uid)
    if (!taken) continue
    next = placeCard(taken.state, taken.from.owner, taken.card, 'deck', 'bottom').state
    notes.push(...taken.notes)
    owners.add(taken.from.owner)
    moved++
  }
  if (moved === 0) return state
  return appendLog(next, withNotes(`Put ${plural(moved, 'card')} on the bottom of the deck`, notes), owners.size === 1 ? [...owners][0] : undefined)
}

export function takePrize(state: GameState, action: Of<'TAKE_PRIZE'>): GameState {
  const from = locate(state, action.uid)
  if (from?.zone !== 'prizes') return state
  const taken = takeCard(state, action.uid)
  if (!taken) return state
  const next = placeCard(taken.state, from.owner, taken.card, 'hand').state
  return appendLog(next, `Took a Prize card: ${taken.card.card.name}. ${plural(next.players[from.owner].prizes.length, 'Prize card')} left.`, from.owner)
}

export function coinFlip(state: GameState): GameState {
  const flip = flipCoin(state.rng)
  return appendLog({ ...state, rng: flip.seed }, `Coin flip: ${flip.heads ? 'heads' : 'tails'}.`)
}

export function endTurn(state: GameState): GameState {
  if (state.phase !== 'playing') return state
  const turn = state.turn + 1
  const next = { ...state, turn, players: state.players.map((p) => ({ ...p, turnCounts: emptyTurnCounts() })) }
  if (state.mode === 'solo') return appendLog(next, `Turn ${turn}.`)
  const player = currentPlayer(next)
  return appendLog(next, `Turn ${turn}.`, player)
}

/** A fresh game from the same decks. Without a seed it takes the next value from the current rng, so it stays pure. */
export function reset(state: GameState, action: Of<'RESET'>): GameState {
  const seed = action.seed === undefined ? mulberry32(state.rng).seed : action.seed >>> 0
  const [a, b] = state.players
  if (state.mode === 'versus' && b) return createVersusGame([{ name: a.name, entries: a.deckEntries }, { name: b.name, entries: b.deckEntries }], seed)
  return createGame(a.deckEntries, seed, a.name)
}
