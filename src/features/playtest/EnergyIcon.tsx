// Energy symbols drawn as small coloured circles, for attack costs and attached Energy.

const STYLE: Record<string, { letter: string; className: string }> = {
  Grass: { letter: 'G', className: 'bg-green-600 text-white' },
  Fire: { letter: 'R', className: 'bg-red-600 text-white' },
  Water: { letter: 'W', className: 'bg-sky-500 text-white' },
  Lightning: { letter: 'L', className: 'bg-yellow-400 text-slate-950' },
  Psychic: { letter: 'P', className: 'bg-purple-600 text-white' },
  Fighting: { letter: 'F', className: 'bg-orange-700 text-white' },
  Darkness: { letter: 'D', className: 'bg-slate-800 text-slate-100 ring-1 ring-slate-500' },
  Metal: { letter: 'M', className: 'bg-slate-400 text-slate-950' },
  Dragon: { letter: 'N', className: 'bg-amber-600 text-white' },
  Fairy: { letter: 'Y', className: 'bg-pink-500 text-white' },
  Colorless: { letter: 'C', className: 'bg-slate-100 text-slate-700' },
}

export function EnergyIcon({ type, size = 'md' }: { type: string; size?: 'sm' | 'md' }) {
  const style = STYLE[type] ?? { letter: type.slice(0, 1).toUpperCase(), className: 'bg-slate-600 text-white' }
  const dims = size === 'sm' ? 'h-4 w-4 text-[9px]' : 'h-5 w-5 text-[11px]'
  return (
    <span role="img" aria-label={`${type} Energy`} title={`${type} Energy`} className={`inline-flex shrink-0 items-center justify-center rounded-full font-bold leading-none shadow ${dims} ${style.className}`}>
      {style.letter}
    </span>
  )
}

/** An attack's cost as a row of symbols. A free attack shows a dash. */
export function EnergyCost({ cost }: { cost: string[] | undefined }) {
  if (!cost || cost.length === 0) return <span className="text-xs text-slate-500" title="No Energy cost">Free</span>
  return (
    <span className="inline-flex flex-wrap gap-0.5" aria-label={`Cost: ${cost.join(', ')}`}>
      {cost.map((type, i) => (
        <EnergyIcon key={i} type={type} />
      ))}
    </span>
  )
}
