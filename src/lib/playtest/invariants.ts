// Invariants no action may break: no card is created, lost or duplicated (conservation), and no
// card crosses to the other player's side (ownership).

import { PILE_ZONES, allPokemonInPlay } from './selectors'
import { ownerOfUid } from './setup'
import type { GameState } from './types'

/** Every uid on one player's side: all piles, the Stadium, and every stack and attachment. */
function sideUids(state: GameState, player: number): string[] {
  const p = state.players[player]
  const out: string[] = []
  for (const zone of PILE_ZONES) for (const c of p[zone]) out.push(c.uid)
  if (p.stadium) out.push(p.stadium.uid)
  for (const slot of allPokemonInPlay(state, player)) {
    for (const c of slot.stack) out.push(c.uid)
    for (const c of slot.attached) out.push(c.uid)
  }
  return out
}

/** Every uid currently in the game, on every side. */
export function collectUids(state: GameState): string[] {
  return state.players.flatMap((_, i) => sideUids(state, i))
}

/** Throws when the cards in play are not exactly `initialUids`, or a card is on the wrong side. For tests and dev-mode checks. */
export function assertConservation(state: GameState): void {
  const now = collectUids(state).sort()
  const initial = state.initialUids.slice().sort()
  if (now.length !== initial.length || now.some((uid, i) => uid !== initial[i])) {
    const missing = initial.filter((uid) => !now.includes(uid))
    const extra = now.filter((uid, i) => !initial.includes(uid) || now.indexOf(uid) !== i)
    throw new Error(`Card conservation broken. Missing: [${missing.join(', ')}]. Extra or duplicated: [${extra.join(', ')}].`)
  }
  state.players.forEach((_, i) => {
    const strays = sideUids(state, i).filter((uid) => ownerOfUid(uid) !== i)
    if (strays.length > 0) throw new Error(`Card ownership broken: player ${i} holds [${strays.join(', ')}].`)
  })
}
