import { CardBack, CardButton } from './CardFace'
import { cq } from './ui'
import type { Board } from './useBoard'

/** A hand as a fan along the edge of the board. Cards overlap once there are too many to fit side by side. */
export function HandStrip({ b, player, faceUp, playable }: { b: Board; player: number; faceUp: boolean; playable: boolean }) {
  const p = b.game.players[player]
  const label = `${b.game.mode === 'versus' ? `${p.name} · ` : ''}Hand`
  return (
    <section aria-label={label} className={`${cq} relative`}>
      {p.hand.length === 0 ? (
        <p className="flex h-full items-center justify-center text-xs text-slate-500">No cards in hand</p>
      ) : (
        <div className="flex h-full items-end justify-center gap-1.5 px-2" aria-label={faceUp ? undefined : `${p.hand.length} hidden cards`}>
          {p.hand.map((c, i) => (
            <div
              key={c.uid}
              className={`relative min-w-0 ${i === p.hand.length - 1 ? 'shrink-0' : 'shrink'} ${b.selectedUid === c.uid ? 'z-10' : 'hover:z-10'}`}
            >
              {faceUp ? (
                <CardButton instance={c} className="h-[100cqh]" selected={b.selectedUid === c.uid} onSelect={b.select} onMenu={b.openMenu} onPlay={playable ? b.play : undefined} />
              ) : (
                <CardBack className="h-[100cqh]" />
              )}
            </div>
          ))}
        </div>
      )}
      {!faceUp && p.hand.length > 0 && (
        <span className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 rounded bg-slate-950/80 px-1.5 py-0.5 text-[11px] text-slate-200">{p.hand.length} cards</span>
      )}
    </section>
  )
}
