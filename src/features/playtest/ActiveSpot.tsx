import { EmptySpot } from './CardFace'
import { PokemonView } from './PokemonView'
import { pokemonProps, type Board } from './useBoard'

export function ActiveSpot({ b, player, height }: { b: Board; player: number; height: string }) {
  const p = b.game.players[player]
  const label = `${b.game.mode === 'versus' ? `${p.name} · ` : ''}Active Spot`
  return (
    <section aria-label={label}>
      {p.active ? <PokemonView style={{ height }} {...pokemonProps(b, player, p.active)} /> : <EmptySpot style={{ height }} label="Active Spot" />}
    </section>
  )
}
