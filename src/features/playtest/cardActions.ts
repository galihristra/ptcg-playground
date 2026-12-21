// What the player can do with the selected card, as plain data. Pure, so it can be tested without React.

import { allPokemonInPlay, currentPlayer, findInPlay, locate, topCard } from '../../lib/playtest/selectors'
import type { Action, GameState, SpecialCondition } from '../../lib/playtest/types'
import { effectFor } from '../../lib/playtest/effects/run'
import { isBasicPokemon } from '../../lib/types'

export type CardAction = {
  label: string
  tone?: 'primary' | 'danger'
} & (
  | { run: Action }
  /** Needs a Pokémon in play as the target: the screen asks the player to pick one. */
  | { pick: 'EVOLVE' | 'ATTACH' }
  /** Opens the attack dialog for the Active Pokémon of the player whose turn it is. */
  | { open: 'ATTACK' }
  /** Plays a Trainer and resolves its effect in the effect dialog. */
  | { open: 'EFFECT' }
)

const CONDITIONS: { value: SpecialCondition; label: string }[] = [
  { value: 'asleep', label: 'Asleep' },
  { value: 'confused', label: 'Confused' },
  { value: 'paralyzed', label: 'Paralyzed' },
]

/**
 * Every action works on the owner's side. For a Pokémon in play on the other side (in versus), the
 * markers and Knock Out are what an attack needs, and "Switch to Active" is what Boss's Orders does.
 * `viewer` is the player using the screen; it defaults to the card's owner.
 */
export function actionsFor(game: GameState, uid: string, viewer?: number): CardAction[] {
  const loc = locate(game, uid)
  if (!loc) return []
  const { card } = loc.card
  const player = game.players[loc.owner]
  const isOpponent = viewer !== undefined && viewer !== loc.owner
  const out: CardAction[] = []
  const move = (label: string, to: 'hand' | 'discard' | 'deck', position?: 'top' | 'bottom', tone?: CardAction['tone']) =>
    out.push({ label, tone, run: { type: 'MOVE', uid, to, ...(position ? { position } : {}) } })

  // A Pokémon in play: markers, switching and Knock Out act on the whole Pokémon.
  if (loc.where === 'stack') {
    const slot = findInPlay(game, uid)
    if (!slot || topCard(slot).uid !== uid) return []
    if (canOpenAttacks(game, uid)) out.push({ label: 'Attack…', tone: 'primary', open: 'ATTACK' })
    if (loc.zone === 'bench') {
      if (!player.active) out.push({ label: 'Promote to Active', tone: 'primary', run: { type: 'PROMOTE', benchTarget: slot.id } })
      else if (isOpponent) out.push({ label: 'Switch to Active (card effect)', tone: 'primary', run: { type: 'SWITCH', benchTarget: slot.id } })
      else {
        out.push({ label: 'Switch with Active', tone: 'primary', run: { type: 'RETREAT', benchTarget: slot.id } })
        out.push({ label: 'Switch (card effect, not a retreat)', run: { type: 'SWITCH', benchTarget: slot.id } })
      }
    }
    for (const amount of [10, 50, 100]) out.push({ label: `+${amount}`, run: { type: 'ADD_DAMAGE', target: slot.id, amount } })
    if (slot.damage > 0) out.push({ label: '−10', run: { type: 'ADD_DAMAGE', target: slot.id, amount: -10 } })
    for (const c of CONDITIONS) {
      const on = slot.condition === c.value
      out.push({ label: on ? `Clear ${c.label}` : c.label, run: { type: 'SET_CONDITION', target: slot.id, condition: on ? null : c.value } })
    }
    out.push({ label: slot.poisoned ? 'Clear Poison' : 'Poison', run: { type: 'TOGGLE_POISON', target: slot.id } })
    out.push({ label: slot.burned ? 'Clear Burn' : 'Burn', run: { type: 'TOGGLE_BURN', target: slot.id } })
    move(slot.stack.length > 1 ? 'Devolve (top card to hand)' : 'Return to hand', 'hand')
    out.push({ label: 'Knock Out', tone: 'danger', run: { type: 'KNOCK_OUT', target: slot.id } })
    return out
  }

  if (loc.where === 'attached') {
    move('Discard', 'discard', undefined, 'primary')
    out.push({ label: 'Move to another Pokémon…', pick: 'ATTACH' })
    move('To hand', 'hand')
    return out
  }

  if (loc.zone === 'prizes') return [{ label: 'Take this Prize', tone: 'primary', run: { type: 'TAKE_PRIZE', uid } }]

  // A loose card in the hand, deck, discard pile, Lost Zone or Stadium spot.
  const inHand = loc.zone === 'hand'
  const anyInPlay = player.active !== null || player.bench.length > 0
  if (card.category === 'Pokemon') {
    if (isBasicPokemon(card) || !inHand) {
      if (!player.active) out.push({ label: 'To Active Spot', tone: 'primary', run: { type: 'MOVE', uid, to: 'active' } })
      out.push({ label: 'To Bench', tone: player.active ? 'primary' : undefined, run: inHand ? { type: 'PLAY_TO_BENCH', uid } : { type: 'MOVE', uid, to: 'bench' } })
    }
    if (!isBasicPokemon(card) && anyInPlay) out.push({ label: 'Evolve a Pokémon…', tone: 'primary', pick: 'EVOLVE' })
  } else if (card.category === 'Energy' || card.trainerType === 'Tool') {
    if (anyInPlay) out.push({ label: 'Attach to…', tone: 'primary', pick: 'ATTACH' })
  } else if (inHand) {
    const hasEffect = card.trainerType !== 'Stadium' && effectFor(card) !== null
    if (hasEffect) out.push({ label: 'Play with effect…', tone: 'primary', open: 'EFFECT' })
    out.push({
      label: card.trainerType === 'Stadium' ? 'Play Stadium' : hasEffect ? 'Play (effect by hand)' : 'Play',
      tone: hasEffect ? undefined : 'primary',
      run: { type: 'PLAY_TRAINER', uid },
    })
  }
  if (!inHand) move('To hand', 'hand', undefined, out.length === 0 ? 'primary' : undefined)
  if (loc.zone !== 'discard') move('Discard', 'discard')
  move('Top of deck', 'deck', 'top')
  move('Bottom of deck', 'deck', 'bottom')
  return out
}

/**
 * What double-clicking a card in the hand does: its main action. Evolving or attaching goes straight
 * to the Pokémon when only one fits (the one it evolves from, or the only Pokémon in play); otherwise
 * the screen asks for a target. Null when the card is not in the hand or cannot be played right now.
 */
export function defaultAction(game: GameState, uid: string): CardAction | null {
  const loc = locate(game, uid)
  if (!loc || loc.where !== 'zone' || loc.zone !== 'hand') return null
  const action = actionsFor(game, uid).find((a) => a.tone === 'primary')
  if (!action) return null
  if (!('pick' in action)) return action
  const inPlay = allPokemonInPlay(game, loc.owner)
  const { evolveFrom } = loc.card.card
  const targets = action.pick === 'EVOLVE' && evolveFrom ? inPlay.filter((slot) => topCard(slot).card.name === evolveFrom) : inPlay
  if (targets.length !== 1) return action
  return { label: action.label, tone: action.tone, run: { type: action.pick, uid, target: targets[0].id } }
}

/** True for the top card of the Active Pokémon of the player whose turn it is, during play, when it has attacks. */
export function canOpenAttacks(game: GameState, uid: string): boolean {
  if (game.phase !== 'playing') return false
  const active = game.players[currentPlayer(game)]?.active
  return active !== null && active !== undefined && topCard(active).uid === uid && (topCard(active).card.attacks?.length ?? 0) > 0
}
