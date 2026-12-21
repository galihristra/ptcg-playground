import type { CSSProperties } from 'react'
import { basicEnergyType } from '../../lib/playtest/attacks'
import { topCard } from '../../lib/playtest/selectors'
import type { PokemonInPlay } from '../../lib/playtest/types'
import { CardFace } from './CardFace'
import { EnergyIcon } from './EnergyIcon'
import type { OnMenu } from './useBoard'

interface PokemonProps {
  slot: PokemonInPlay
  style: CSSProperties
  selectedUid: string | null
  /** True while the player is choosing a target for Evolve or Attach. */
  targetable: boolean
  onSelect: (uid: string) => void
  onTarget: (slotId: string) => void
  onMenu: OnMenu
}

/** A Pokémon in play: its top card, with damage, Special Conditions and attached cards drawn over it. */
export function PokemonView({ slot, style, selectedUid, targetable, onSelect, onTarget, onMenu }: PokemonProps) {
  const top = topCard(slot)
  const hp = top.card.hp
  const conditions = [slot.condition, slot.poisoned ? 'poisoned' : null, slot.burned ? 'burned' : null].filter((c): c is string => c !== null)
  return (
    <div className="relative aspect-[5/7] shrink-0" style={style}>
      <button
        type="button"
        aria-pressed={selectedUid === top.uid}
        aria-label={`${top.card.name}${slot.damage ? `, ${slot.damage} damage` : ''}${conditions.length ? `, ${conditions.join(', ')}` : ''}`}
        title={hp ? `${top.card.name}: ${Math.max(0, hp - slot.damage)} / ${hp} HP` : top.card.name}
        onClick={() => (targetable ? onTarget(slot.id) : onSelect(top.uid))}
        onContextMenu={(e) => onMenu(top.uid, e)}
        className={`relative block h-full w-full rounded-lg ring-2 transition ${targetable ? 'animate-pulse ring-emerald-400' : selectedUid === top.uid ? 'ring-amber-400' : 'ring-transparent hover:ring-slate-500'}`}
      >
        <CardFace card={top.card} />
        {slot.damage > 0 && <span className="absolute -right-1 -top-1 rounded-full bg-red-600 px-1.5 text-xs font-bold leading-5 text-white shadow">{slot.damage}</span>}
        {conditions.length > 0 && (
          <span className="absolute inset-x-1 top-1 flex flex-wrap gap-0.5">
            {conditions.map((c) => (
              <span key={c} className="rounded bg-fuchsia-700 px-1 text-[10px] font-semibold capitalize text-white">
                {c}
              </span>
            ))}
          </span>
        )}
      </button>
      {slot.attached.length > 0 && (
        <ul className="absolute inset-x-0 bottom-0 flex flex-wrap-reverse items-end justify-start gap-px">
          {slot.attached.map((c) => {
            // Basic Energy shows as its type symbol; anything else (Special Energy, Tools) as a name tag.
            const energyType = basicEnergyType(c.card)
            const selected = selectedUid === c.uid
            return (
              <li key={c.uid} className="flex min-w-0 max-w-full">
                <button
                  type="button"
                  aria-pressed={selected}
                  aria-label={`${c.card.name}, attached to ${top.card.name}`}
                  onClick={() => onSelect(c.uid)}
                  onContextMenu={(e) => onMenu(c.uid, e)}
                  className={
                    energyType
                      ? `flex rounded-full shadow ${selected ? 'ring-2 ring-amber-400' : ''}`
                      : `block max-w-full truncate rounded px-1 text-[10px] font-semibold leading-4 shadow ${selected ? 'bg-amber-400 text-slate-950' : c.card.category === 'Energy' ? 'bg-emerald-800 text-emerald-50' : 'bg-sky-800 text-sky-50'}`
                  }
                >
                  {energyType ? <EnergyIcon type={energyType} size="sm" /> : c.card.name.replace(/ Energy$/, '')}
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
