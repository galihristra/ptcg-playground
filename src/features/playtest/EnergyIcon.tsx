// Energy symbols for attack costs and attached Energy. Each type's image is read from
// public/energy/<type>.png, named by the app's type key in lower case (e.g. public/energy/lightning.png,
// public/energy/darkness.png). The images are glossy raster art, so they stay PNG (64x64, enough for
// the 16-20px icons on high-DPI screens). A type without an image (Dragon, Fairy for now) falls back
// to a coloured circle with a letter.

import { useState } from 'react'

const FALLBACK: Record<string, { letter: string; className: string }> = {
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
  Colorless: { letter: '', className: 'bg-slate-100 text-slate-700' },
}

export const energyIconUrl = (type: string) => `${import.meta.env.BASE_URL}energy/${type.toLowerCase()}.png`

export function EnergyIcon({ type, size = 'md' }: { type: string; size?: 'sm' | 'md' }) {
  const [missing, setMissing] = useState(false)
  const dims = size === 'sm' ? 'h-4 w-4 text-[9px]' : 'h-5 w-5 text-[11px]'
  const label = `${type} Energy`
  if (!missing) return <img src={energyIconUrl(type)} alt={label} title={label} className={`inline-block shrink-0 ${dims}`} onError={() => setMissing(true)} />

  const style = FALLBACK[type] ?? { letter: type.slice(0, 1).toUpperCase(), className: 'bg-slate-600 text-white' }
  return (
    <span role="img" aria-label={label} title={label} className={`inline-flex shrink-0 items-center justify-center rounded-full font-bold leading-none shadow ${dims} ${style.className}`}>
      {type === 'Colorless' ? <Star /> : style.letter}
    </span>
  )
}

/** Colorless Energy is shown as a star. */
function Star() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="h-[70%] w-[70%]">
      <path fill="currentColor" d="M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3l-5.9 3.3 1.3-6.6-4.9-4.6 6.6-.8z" />
    </svg>
  )
}

/** An attack's cost as a row of symbols. A free attack says so. */
export function EnergyCost({ cost }: { cost: string[] | undefined }) {
  if (!cost || cost.length === 0) return <span className="text-xs text-slate-500">Free</span>
  return (
    <span className="inline-flex flex-wrap gap-0.5" aria-label={`Cost: ${cost.join(', ')}`}>
      {cost.map((type, i) => (
        <EnergyIcon key={i} type={type} />
      ))}
    </span>
  )
}
