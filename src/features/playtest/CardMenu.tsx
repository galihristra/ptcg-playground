import type { CardLocation } from '../../lib/playtest/selectors'
import type { CardAction } from './cardActions'
import type { Menu } from './useBoard'

interface CardMenuProps {
  menu: Menu
  card: CardLocation
  actions: CardAction[]
  onRun: (action: CardAction) => void
  onClose: () => void
}

/** The right-click menu for a card, kept inside the window. */
export function CardMenu({ menu, card, actions, onRun, onClose }: CardMenuProps) {
  return (
    <>
      <div
        className="fixed inset-0 z-50"
        onClick={onClose}
        onContextMenu={(e) => {
          e.preventDefault()
          onClose()
        }}
      />
      <div
        role="menu"
        aria-label={`Actions for ${card.card.card.name}`}
        className="fixed z-50 max-h-[80vh] w-56 overflow-y-auto rounded-lg border border-slate-700 bg-slate-900 py-1 shadow-2xl"
        style={{
          left: Math.max(8, Math.min(menu.x, window.innerWidth - 232)),
          top: Math.max(8, Math.min(menu.y, window.innerHeight - Math.min(actions.length * 30 + 44, window.innerHeight * 0.8) - 8)),
        }}
        onContextMenu={(e) => e.preventDefault()}
      >
        <p className="truncate border-b border-slate-800 px-3 pb-1.5 pt-1 text-xs font-semibold text-slate-300">{card.card.card.name}</p>
        {actions.map((action) => (
          <button
            key={action.label}
            type="button"
            role="menuitem"
            className={`block w-full px-3 py-1.5 text-left text-xs hover:bg-slate-800 ${action.tone === 'primary' ? 'font-semibold text-amber-300' : action.tone === 'danger' ? 'text-red-300' : 'text-slate-100'}`}
            onClick={() => onRun(action)}
          >
            {action.label}
          </button>
        ))}
      </div>
    </>
  )
}
