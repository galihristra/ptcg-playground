import { useEffect, useMemo, useState, type MouseEvent, type ReactNode } from 'react'
import { currentPlayer, findSlot, locate, opponentOf, ownTurn, stadiumInPlay, topCard } from '../../lib/playtest/selectors'
import type { Action, CardInstance, GameState, PokemonInPlay } from '../../lib/playtest/types'
import { computeWarnings } from '../../lib/playtest/warnings'
import { imageUrl, type Card } from '../../lib/types'
import { validateDeck } from '../../lib/validation'
import { usePlaytestGame, usePlaytestStore } from '../../store/playtestStore'
import { useUiStore } from '../../store/uiStore'
import { useValidationContext } from '../useStandardData'
import { actionsFor, defaultAction, type CardAction } from './cardActions'

type Pile = 'deck' | 'discard' | 'lostZone'
type Pending = { kind: 'EVOLVE' | 'ATTACH'; uid: string }
type OpenPile = { player: number; pile: Pile }
/** The right-click menu: which card it is for and where the pointer was. */
type Menu = { uid: string; x: number; y: number }
type OnMenu = (uid: string, event: MouseEvent) => void

const PILE_TITLE: Record<Pile, string> = { deck: 'Deck (top card first)', discard: 'Discard pile', lostZone: 'Lost Zone' }

/** Marker actions keep the Pokémon selected so damage can be added several times in a row. */
const KEEPS_SELECTION: Action['type'][] = ['ADD_DAMAGE', 'SET_CONDITION', 'TOGGLE_POISON', 'TOGGLE_BURN']

const btn = 'rounded-md bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-100 hover:bg-slate-700 disabled:opacity-40'
const primaryBtn = 'rounded-md bg-amber-400 px-2.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-300 disabled:opacity-40'
const dangerBtn = 'rounded-md bg-red-900/70 px-2.5 py-1.5 text-xs font-medium text-red-100 hover:bg-red-800'
const toneClass = (tone: CardAction['tone']) => (tone === 'primary' ? primaryBtn : tone === 'danger' ? dangerBtn : btn)

function subtitle(card: Card): string {
  if (card.category === 'Pokemon') return [card.stage, card.hp ? `${card.hp} HP` : ''].filter(Boolean).join(' · ')
  if (card.category === 'Trainer') return card.trainerType ?? 'Trainer'
  return 'Energy'
}

/** The card image over a plain text face, which stays visible until the image has loaded (or if there is none). */
function CardFace({ card }: { card: Card }) {
  const [loaded, setLoaded] = useState(false)
  const [broken, setBroken] = useState(false)
  const src = broken ? undefined : imageUrl(card, 'low')
  return (
    <span className="relative block aspect-[5/7] w-full overflow-hidden rounded-lg bg-slate-800">
      <span className="flex h-full flex-col items-center justify-center gap-1 p-1 text-center">
        <span className="text-xs font-semibold leading-tight text-slate-100">{card.name}</span>
        <span className="text-[10px] leading-tight text-slate-400">{subtitle(card)}</span>
      </span>
      {src && (
        <img
          src={src}
          alt=""
          loading="lazy"
          decoding="async"
          className={`absolute inset-0 h-full w-full object-cover ${loaded ? '' : 'opacity-0'}`}
          onLoad={() => setLoaded(true)}
          onError={() => setBroken(true)}
        />
      )}
    </span>
  )
}

interface CardButtonProps {
  instance: CardInstance
  selected: boolean
  width: string
  onSelect: (uid: string) => void
  onMenu: OnMenu
  /** Double-click: play the card. Only cards in the hand have it. */
  onPlay?: (uid: string) => void
}

function CardButton({ instance, selected, width, onSelect, onMenu, onPlay }: CardButtonProps) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      aria-label={`${instance.card.name}, ${subtitle(instance.card)}`}
      onClick={() => onSelect(instance.uid)}
      onDoubleClick={onPlay && (() => onPlay(instance.uid))}
      onContextMenu={(e) => onMenu(instance.uid, e)}
      className={`${width} shrink-0 rounded-lg ring-2 transition ${selected ? 'ring-amber-400' : 'ring-transparent hover:ring-slate-500'}`}
    >
      <CardFace card={instance.card} />
    </button>
  )
}

interface PokemonProps {
  slot: PokemonInPlay
  width: string
  selectedUid: string | null
  /** True while the player is choosing a target for Evolve or Attach. */
  targetable: boolean
  onSelect: (uid: string) => void
  onTarget: (slotId: string) => void
  onMenu: OnMenu
}

function PokemonView({ slot, width, selectedUid, targetable, onSelect, onTarget, onMenu }: PokemonProps) {
  const top = topCard(slot)
  const hp = top.card.hp
  const conditions = [slot.condition, slot.poisoned ? 'poisoned' : null, slot.burned ? 'burned' : null].filter((c): c is string => c !== null)
  return (
    <div className={`${width} shrink-0`}>
      <button
        type="button"
        aria-pressed={selectedUid === top.uid}
        aria-label={`${top.card.name}${slot.damage ? `, ${slot.damage} damage` : ''}${conditions.length ? `, ${conditions.join(', ')}` : ''}`}
        onClick={() => (targetable ? onTarget(slot.id) : onSelect(top.uid))}
        onContextMenu={(e) => onMenu(top.uid, e)}
        className={`relative block w-full rounded-lg ring-2 transition ${targetable ? 'ring-emerald-400' : selectedUid === top.uid ? 'ring-amber-400' : 'ring-transparent hover:ring-slate-500'}`}
      >
        <CardFace card={top.card} />
        {slot.damage > 0 && <span className="absolute right-1 top-1 rounded-full bg-red-600 px-1.5 text-xs font-bold text-white shadow">{slot.damage}</span>}
        {conditions.length > 0 && (
          <span className="absolute inset-x-1 bottom-1 flex flex-wrap gap-0.5">
            {conditions.map((c) => (
              <span key={c} className="rounded bg-fuchsia-700 px-1 text-[10px] font-semibold capitalize text-white">
                {c}
              </span>
            ))}
          </span>
        )}
      </button>
      <p className="mt-1 truncate text-[11px] text-slate-400">
        {hp ? `${Math.max(0, hp - slot.damage)} / ${hp} HP` : top.card.name}
        {slot.stack.length > 1 ? ` · on ${slot.stack[slot.stack.length - 2].card.name}` : ''}
      </p>
      {slot.attached.length > 0 && (
        <ul className="mt-1 flex flex-wrap gap-1">
          {slot.attached.map((c) => (
            <li key={c.uid}>
              <button
                type="button"
                aria-pressed={selectedUid === c.uid}
                onClick={() => onSelect(c.uid)}
                onContextMenu={(e) => onMenu(c.uid, e)}
                className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${selectedUid === c.uid ? 'bg-amber-400 text-slate-950' : c.card.category === 'Energy' ? 'bg-emerald-900 text-emerald-100' : 'bg-sky-900 text-sky-100'}`}
              >
                {c.card.name.replace(/ Energy$/, '')}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function Zone({ title, label, children, className = '' }: { title: string; label?: string; children: ReactNode; className?: string }) {
  return (
    <section aria-label={label ?? title} className={`rounded-xl border border-slate-800 bg-slate-900/50 p-2 ${className}`}>
      <h2 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400">{title}</h2>
      {children}
    </section>
  )
}

/**
 * The bar of actions for the selected card. It can open on top of the card that was just clicked, so it
 * lets clicks through for a moment: the second click of a double-click must reach the card, not a button here.
 */
function ActionBar({ children }: { children: ReactNode }) {
  const [live, setLive] = useState(false)
  useEffect(() => {
    const timer = window.setTimeout(() => setLive(true), 400)
    return () => window.clearTimeout(timer)
  }, [])
  return (
    <div
      role="region"
      aria-label="Card actions"
      className={`fixed inset-x-0 bottom-0 z-30 border-t border-slate-700 bg-slate-950/95 px-3 py-2 shadow-2xl backdrop-blur ${live ? '' : 'pointer-events-none'}`}
    >
      {children}
    </div>
  )
}

/** A face-down card, for the hand that is hidden from the player at the screen. */
function CardBack({ width }: { width: string }) {
  return <span aria-hidden className={`${width} block aspect-[5/7] shrink-0 rounded-lg border border-indigo-400/30 bg-gradient-to-br from-indigo-900 to-slate-900`} />
}

interface SideProps {
  game: GameState
  player: number
  /** The player at the bottom of the screen. Equal to `player` for that side. */
  viewer: number
  /** The far side in versus: drawn in reverse order (Active nearest the middle) and smaller. */
  far: boolean
  showHand: boolean
  selectedUid: string | null
  pending: Pending | null
  openPile: OpenPile | null
  setOpenPile: (pile: OpenPile | null) => void
  select: (uid: string) => void
  openMenu: OnMenu
  play: (uid: string) => void
  target: (slotId: string) => void
  dispatch: (action: Action) => void
}

/** One player's side of the table: Prize cards and piles, Active Spot, Bench and hand. */
function PlayerSide({ game, player, viewer, far, showHand, selectedUid, pending, openPile, setOpenPile, select, openMenu, play, target, dispatch }: SideProps) {
  const p = game.players[player]
  const versus = game.mode === 'versus'
  const who = versus ? `${p.name} · ` : ''
  const lastDiscard = p.discard[p.discard.length - 1]
  const pile = openPile?.player === player ? openPile.pile : null
  const togglePile = (name: Pile) => setOpenPile(pile === name ? null : { player, pile: name })
  // While picking a target, every Pokémon on the card's own side is a target except the one the card is part of.
  const pendingOwner = pending ? locate(game, pending.uid)?.owner : undefined
  const isTargetable = (slot: PokemonInPlay) => pending !== null && pendingOwner === player && findSlot(game, pending.uid)?.slot.id !== slot.id
  const pokemonProps = { selectedUid, onSelect: select, onTarget: target, onMenu: openMenu }
  const activeWidth = far ? 'w-24 sm:w-28' : 'w-28 sm:w-36'
  const benchWidth = far ? 'w-[calc((100%-1rem)/3-0.5px)] sm:w-20' : 'w-[calc((100%-1rem)/3-0.5px)] sm:w-24'
  const handWidth = far ? 'w-14 sm:w-16' : 'w-20 sm:w-24'
  const stadium = p.stadium

  const piles = (
    <div key="piles" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      <Zone title={`Prize cards · ${p.prizes.length}`} label={`${who}Prize cards`}>
        <button type="button" className={btn} disabled={p.prizes.length === 0} onClick={() => dispatch({ type: 'TAKE_PRIZE', uid: p.prizes[0].uid })}>
          Take a Prize
        </button>
      </Zone>
      <Zone title={`Deck · ${p.deck.length}`} label={`${who}Deck`}>
        <div className="flex flex-wrap gap-1">
          <button type="button" className={btn} onClick={() => dispatch({ type: 'SHUFFLE_DECK', player })}>
            Shuffle
          </button>
          <button type="button" className={btn} aria-expanded={pile === 'deck'} onClick={() => togglePile('deck')}>
            Search
          </button>
        </div>
      </Zone>
      <Zone title={`Discard · ${p.discard.length}`} label={`${who}Discard`}>
        <div className="flex flex-wrap items-center gap-1">
          <button type="button" className={btn} disabled={p.discard.length === 0} aria-expanded={pile === 'discard'} onClick={() => togglePile('discard')}>
            View
          </button>
          {p.lostZone.length > 0 && (
            <button type="button" className={btn} aria-expanded={pile === 'lostZone'} onClick={() => togglePile('lostZone')}>
              Lost Zone · {p.lostZone.length}
            </button>
          )}
          {lastDiscard && <span className="min-w-0 truncate text-[11px] text-slate-400">Top: {lastDiscard.card.name}</span>}
        </div>
      </Zone>
      {versus ? (
        <Zone title="Hand" label={`${who}Hand size`}>
          <p className="py-1.5 text-xs text-slate-300">{p.hand.length} cards</p>
        </Zone>
      ) : (
        <Zone title="Stadium">
          {stadium ? (
            <button
              type="button"
              aria-pressed={selectedUid === stadium.uid}
              onClick={() => select(stadium.uid)}
              onContextMenu={(e) => openMenu(stadium.uid, e)}
              className={`w-full truncate rounded-md px-2 py-1.5 text-left text-xs font-medium ${selectedUid === stadium.uid ? 'bg-amber-400 text-slate-950' : 'bg-slate-800 hover:bg-slate-700'}`}
            >
              {stadium.card.name}
            </button>
          ) : (
            <p className="py-1.5 text-xs text-slate-500">None in play</p>
          )}
        </Zone>
      )}
    </div>
  )

  const pileView = pile && (
    <Zone key="pile" title={`${who}${PILE_TITLE[pile]} · ${p[pile].length}`}>
      {pile === 'deck' && <p className="mb-2 text-xs text-slate-400">Pick a card to move it. Shuffle the deck when you are done searching.</p>}
      {p[pile].length === 0 ? (
        <p className="text-xs text-slate-500">Empty.</p>
      ) : (
        <div className="flex max-h-72 flex-wrap gap-2 overflow-y-auto p-0.5">
          {p[pile].map((c) => (
            <CardButton key={c.uid} instance={c} width="w-16 sm:w-20" selected={selectedUid === c.uid} onSelect={select} onMenu={openMenu} />
          ))}
        </div>
      )}
    </Zone>
  )

  const active = (
    <Zone key="active" title="Active Spot" label={`${who}Active Spot`}>
      <div className="flex justify-center p-0.5">
        {p.active ? (
          <PokemonView slot={p.active} width={activeWidth} targetable={isTargetable(p.active)} {...pokemonProps} />
        ) : (
          <p className={`flex aspect-[5/7] ${activeWidth} items-center justify-center rounded-lg border border-dashed border-slate-700 p-2 text-center text-xs text-slate-500`}>Empty</p>
        )}
      </div>
    </Zone>
  )

  const bench = (
    <Zone key="bench" title={`Bench · ${p.bench.length}`} label={`${who}Bench`}>
      {p.bench.length === 0 ? (
        <p className={`${far ? 'py-3' : 'py-6'} text-center text-xs text-slate-500`}>No Benched Pokémon</p>
      ) : (
        <div className="flex flex-wrap justify-center gap-2 p-0.5 sm:mx-auto sm:w-fit sm:max-w-full sm:flex-nowrap sm:justify-start sm:overflow-x-auto sm:pb-1">
          {p.bench.map((slot) => (
            <PokemonView key={slot.id} slot={slot} width={benchWidth} targetable={isTargetable(slot)} {...pokemonProps} />
          ))}
        </div>
      )}
    </Zone>
  )

  const hand = (
    <Zone key="hand" title={`Hand · ${p.hand.length}`} label={`${who}Hand`}>
      {p.hand.length === 0 ? (
        <p className="py-4 text-center text-xs text-slate-500">No cards in hand</p>
      ) : showHand ? (
        <div className="flex flex-wrap gap-2 p-0.5">
          {p.hand.map((c) => (
            <CardButton key={c.uid} instance={c} width={handWidth} selected={selectedUid === c.uid} onSelect={select} onMenu={openMenu} onPlay={player === viewer ? play : undefined} />
          ))}
        </div>
      ) : (
        <div className="flex flex-wrap gap-1.5 p-0.5" aria-label={`${p.hand.length} hidden cards`}>
          {p.hand.map((c) => (
            <CardBack key={c.uid} width="w-8 sm:w-10" />
          ))}
        </div>
      )}
    </Zone>
  )

  const sections = [piles, pileView, active, bench, hand].filter(Boolean)
  return <div className="min-w-0 space-y-3">{far ? sections.reverse() : sections}</div>
}

export default function PlaytestScreen() {
  const game = usePlaytestGame()
  const ctx = useValidationContext()
  const [selectedUid, setSelectedUid] = useState<string | null>(null)
  const [pending, setPending] = useState<Pending | null>(null)
  const [openPile, setOpenPile] = useState<OpenPile | null>(null)
  const [menu, setMenu] = useState<Menu | null>(null)
  /** Versus: whose side is at the bottom. It follows the turn when a turn ends. */
  const [viewer, setViewer] = useState(0)
  const [showOpponentHand, setShowOpponentHand] = useState(false)

  useEffect(() => {
    if (!menu) return
    const close = (e: KeyboardEvent) => e.key === 'Escape' && setMenu(null)
    window.addEventListener('keydown', close)
    return () => window.removeEventListener('keydown', close)
  }, [menu])

  // Derived with useMemo, not inside a store selector: a selector returning a new array re-renders forever.
  const warnings = useMemo(() => (game ? computeWarnings(game) : []), [game])
  const validations = useMemo(() => (game ? game.players.map((p) => validateDeck(p.deckEntries, ctx)) : []), [game, ctx])

  const exit = () => {
    usePlaytestStore.getState().exit()
    useUiStore.getState().setView('builder')
  }

  if (!game || validations.length === 0) {
    return (
      <div className="p-6 text-sm text-slate-300">
        <p>No playtest in progress.</p>
        <button type="button" className={`${btn} mt-3`} onClick={exit}>
          Back to deck
        </button>
      </div>
    )
  }

  const versus = game.mode === 'versus'
  const me = versus ? viewer : 0
  const them = opponentOf(me)
  const turnOwner = currentPlayer(game)
  const nameOf = (player: number) => game.players[player]?.name ?? ''

  const dispatch = (action: Action) => {
    usePlaytestStore.getState().dispatch(action)
    setPending(null)
    setMenu(null)
    if (!KEEPS_SELECTION.includes(action.type)) setSelectedUid(null)
    if (versus && (action.type === 'END_TURN' || action.type === 'START_GAME')) {
      const next = usePlaytestStore.getState().game
      if (next) setViewer(currentPlayer(next))
    }
  }
  const select = (uid: string) => {
    setPending(null)
    setSelectedUid((current) => (current === uid ? null : uid))
  }
  /** Runs an action from the action bar, the right-click menu or a double-click. */
  const perform = (action: CardAction, uid: string) => {
    if ('run' in action) return dispatch(action.run)
    setMenu(null)
    setSelectedUid(uid)
    setPending({ kind: action.pick, uid })
  }
  const play = (uid: string) => {
    const action = defaultAction(game, uid)
    if (action) perform(action, uid)
  }
  const openMenu: OnMenu = (uid, event) => {
    event.preventDefault()
    setPending(null)
    setSelectedUid(uid)
    setMenu({ uid, x: event.clientX, y: event.clientY })
  }
  const target = (slotId: string) => {
    if (pending) dispatch({ type: pending.kind, uid: pending.uid, target: slotId })
  }
  const restart = () => {
    if (game.phase === 'setup' || window.confirm(versus ? 'Start over with both decks freshly shuffled?' : 'Start over with a freshly shuffled deck?')) {
      setOpenPile(null)
      setViewer(0)
      dispatch({ type: 'RESET' })
    }
  }

  const selected = selectedUid ? locate(game, selectedUid) : null
  const actions = selected ? actionsFor(game, selected.card.uid, me) : []
  const menuActions = menu ? actionsFor(game, menu.uid, me) : []
  const menuCard = menu ? locate(game, menu.uid) : null
  const sideProps = { game, viewer: me, selectedUid, pending, openPile, setOpenPile, select, openMenu, play, target, dispatch }
  const stadium = stadiumInPlay(game)
  const meP = game.players[me]
  const turnP = game.players[turnOwner]

  const deckStatus = (i: number) => {
    const v = validations[i]
    return `${v.total} cards · ${v.valid ? 'Standard legal' : `${v.errors.length} deck issue${v.errors.length === 1 ? '' : 's'}`}`
  }

  return (
    <div className="flex h-full flex-col">
      <header className="flex flex-wrap items-center gap-2 border-b border-slate-800 bg-slate-950 px-3 py-2">
        <h1 className="mr-auto min-w-0 truncate text-base font-semibold">
          Playtest{' '}
          <span className="font-normal text-slate-500">· {versus ? `${nameOf(0)} vs ${nameOf(1)}` : nameOf(0)}</span>
        </h1>
        {!versus && <span className="text-xs text-slate-400">{deckStatus(0)}</span>}
        {versus && (
          <>
            <div role="group" aria-label="Side at the bottom" className="flex rounded-md bg-slate-800 p-0.5">
              {[0, 1].map((i) => (
                <button
                  key={i}
                  type="button"
                  aria-pressed={me === i}
                  title={deckStatus(i)}
                  onClick={() => setViewer(i)}
                  className={`max-w-36 truncate rounded px-2 py-1 text-xs font-medium ${me === i ? 'bg-slate-600 text-white' : 'text-slate-300 hover:text-white'}`}
                >
                  {nameOf(i)}
                </button>
              ))}
            </div>
            <label className="flex items-center gap-1.5 text-xs text-slate-300">
              <input type="checkbox" className="accent-amber-400" checked={showOpponentHand} onChange={(e) => setShowOpponentHand(e.target.checked)} />
              Show {nameOf(them)}’s hand
            </label>
          </>
        )}
        <button type="button" className={btn} onClick={restart}>
          Restart
        </button>
        <button type="button" className={btn} onClick={exit}>
          Back to deck
        </button>
      </header>

      <div className="flex flex-wrap items-center gap-2 border-b border-slate-800 bg-slate-900 px-3 py-2" aria-live="polite">
        {game.phase === 'setup' ? (
          versus ? (
            <>
              <p className="mr-auto text-sm">
                <span className="font-semibold">Setup.</span> Each player puts a Basic Pokémon in the Active Spot and benches any others. Use the side switch to set up {nameOf(them)}.
                {meP.mulligans > 0 && <span className="text-slate-400"> {nameOf(me)} mulligans: {meP.mulligans}.</span>}
              </p>
              <button type="button" className={btn} onClick={() => dispatch({ type: 'MULLIGAN', player: me })}>
                Mulligan {nameOf(me)}
              </button>
              <button type="button" className={btn} onClick={() => dispatch({ type: 'FLIP_COIN' })}>
                Flip coin
              </button>
              <button type="button" className={primaryBtn} onClick={() => dispatch({ type: 'START_GAME', goingFirst: true })}>
                {nameOf(0)} goes first
              </button>
              <button type="button" className={primaryBtn} onClick={() => dispatch({ type: 'START_GAME', goingFirst: false })}>
                {nameOf(1)} goes first
              </button>
            </>
          ) : (
            <>
              <p className="mr-auto text-sm">
                <span className="font-semibold">Setup.</span> Put a Basic Pokémon in the Active Spot, bench any others, then start.
                {meP.mulligans > 0 && <span className="text-slate-400"> Mulligans: {meP.mulligans}.</span>}
              </p>
              <button type="button" className={btn} onClick={() => dispatch({ type: 'MULLIGAN' })}>
                Mulligan
              </button>
              <button type="button" className={primaryBtn} onClick={() => dispatch({ type: 'START_GAME', goingFirst: true })}>
                Start, going first
              </button>
              <button type="button" className={primaryBtn} onClick={() => dispatch({ type: 'START_GAME', goingFirst: false })}>
                Start, going second
              </button>
            </>
          )
        ) : (
          <>
            <p className="mr-auto text-sm">
              <span className="font-semibold">Turn {game.turn}</span>
              {versus ? (
                <span className="text-slate-400">
                  {' '}
                  · <span className="text-amber-300">{turnP.name}</span>’s turn ({ownTurn(game, turnOwner) === 1 ? 'their first' : `their turn ${ownTurn(game, turnOwner)}`})
                  {turnOwner !== me && <span className="text-slate-500"> · showing {nameOf(me)}’s side</span>}
                </span>
              ) : (
                <span className="text-slate-400"> · going {meP.goingFirst ? 'first' : 'second'}</span>
              )}
            </p>
            <button type="button" className={primaryBtn} disabled={turnP.deck.length === 0} onClick={() => dispatch({ type: 'DRAW', count: 1, player: turnOwner })}>
              {versus ? `Draw for ${turnP.name}` : 'Draw'}
            </button>
            <button type="button" className={btn} onClick={() => dispatch({ type: 'FLIP_COIN' })}>
              Flip coin
            </button>
            <button type="button" className={btn} onClick={() => dispatch({ type: 'END_TURN' })}>
              End turn
            </button>
          </>
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto pb-40 lg:pb-28">
        <div className="mx-auto grid max-w-7xl gap-3 p-3 lg:grid-cols-[minmax(0,1fr)_20rem]">
          {versus ? (
            <div className="min-w-0 space-y-3">
              <div className={`rounded-2xl p-2 ring-1 ${turnOwner === them && game.phase === 'playing' ? 'ring-amber-400/40' : 'ring-slate-800'}`}>
                <h2 className="mb-2 px-1 text-xs font-semibold text-slate-300">
                  {nameOf(them)}
                  <span className="font-normal text-slate-500"> · {game.players[them].prizes.length} Prize cards left</span>
                </h2>
                <PlayerSide player={them} far showHand={showOpponentHand} {...sideProps} />
              </div>
              <div className="flex items-center justify-center gap-3 rounded-xl border border-slate-800 bg-slate-900/80 px-3 py-2 text-xs">
                <span className="text-slate-400">Stadium:</span>
                {stadium ? (
                  <button
                    type="button"
                    aria-pressed={selectedUid === stadium.card.uid}
                    onClick={() => select(stadium.card.uid)}
                    onContextMenu={(e) => openMenu(stadium.card.uid, e)}
                    className={`truncate rounded-md px-2 py-1 font-medium ${selectedUid === stadium.card.uid ? 'bg-amber-400 text-slate-950' : 'bg-slate-800 hover:bg-slate-700'}`}
                  >
                    {stadium.card.card.name} <span className="font-normal opacity-70">({nameOf(stadium.owner)})</span>
                  </button>
                ) : (
                  <span className="text-slate-500">None in play</span>
                )}
              </div>
              <div className={`rounded-2xl p-2 ring-1 ${turnOwner === me && game.phase === 'playing' ? 'ring-amber-400/40' : 'ring-slate-800'}`}>
                <h2 className="mb-2 px-1 text-xs font-semibold text-slate-300">
                  {nameOf(me)}
                  <span className="font-normal text-slate-500"> · {meP.prizes.length} Prize cards left</span>
                </h2>
                <PlayerSide player={me} far={false} showHand {...sideProps} />
              </div>
            </div>
          ) : (
            <PlayerSide player={0} far={false} showHand {...sideProps} />
          )}

          <div className="space-y-3">
            <Zone title={`Warnings · ${warnings.length}`}>
              {warnings.length === 0 ? (
                <p className="text-xs text-slate-500">Nothing unusual.</p>
              ) : (
                <ul className="space-y-1 text-xs text-amber-300" aria-live="polite">
                  {warnings.map((w, i) => (
                    <li key={`${w.player}-${w.code}-${i}`} className="flex gap-1.5">
                      <span aria-hidden>!</span>
                      <span>
                        {versus && <span className="font-semibold">{nameOf(w.player)}: </span>}
                        {w.message}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Zone>
            <Zone title="Log">
              <ol className="max-h-80 space-y-1 overflow-y-auto text-xs text-slate-300">
                {game.log
                  .slice()
                  .reverse()
                  .map((entry) => (
                    <li key={entry.n} className="flex gap-2">
                      <span className="w-6 shrink-0 text-right tabular-nums text-slate-600">{entry.n}</span>
                      <span>
                        {versus && entry.player !== undefined && <span className={entry.player === 0 ? 'font-semibold text-sky-300' : 'font-semibold text-rose-300'}>{nameOf(entry.player)}: </span>}
                        {entry.text}
                      </span>
                    </li>
                  ))}
              </ol>
            </Zone>
          </div>
        </div>
      </div>

      {selected && (
        <ActionBar key={selected.card.uid}>
          <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-1.5">
            <p className="mr-2 min-w-0 text-sm">
              {versus && <span className="text-slate-400">{nameOf(selected.owner)} · </span>}
              <span className="font-semibold">{selected.card.card.name}</span>
              <span className="text-slate-400"> · {subtitle(selected.card.card)}</span>
            </p>
            {pending ? (
              <>
                <p className="text-sm text-emerald-300">{pending.kind === 'EVOLVE' ? 'Choose the Pokémon to evolve.' : 'Choose the Pokémon to attach it to.'}</p>
                <button type="button" className={btn} onClick={() => setPending(null)}>
                  Cancel
                </button>
              </>
            ) : (
              <>
                {actions.map((action) => (
                  <button key={action.label} type="button" className={toneClass(action.tone)} onClick={() => perform(action, selected.card.uid)}>
                    {action.label}
                  </button>
                ))}
                <button type="button" className={`${btn} ml-auto`} onClick={() => setSelectedUid(null)}>
                  Close
                </button>
              </>
            )}
          </div>
        </ActionBar>
      )}

      {menu && menuCard && menuActions.length > 0 && (
        <>
          <div
            className="fixed inset-0 z-40"
            onClick={() => setMenu(null)}
            onContextMenu={(e) => {
              e.preventDefault()
              setMenu(null)
            }}
          />
          <div
            role="menu"
            aria-label={`Actions for ${menuCard.card.card.name}`}
            className="fixed z-50 max-h-[80vh] w-56 overflow-y-auto rounded-lg border border-slate-700 bg-slate-900 py-1 shadow-2xl"
            style={{
              left: Math.max(8, Math.min(menu.x, window.innerWidth - 232)),
              top: Math.max(8, Math.min(menu.y, window.innerHeight - Math.min(menuActions.length * 30 + 44, window.innerHeight * 0.8) - 8)),
            }}
            onContextMenu={(e) => e.preventDefault()}
          >
            <p className="truncate border-b border-slate-800 px-3 pb-1.5 pt-1 text-xs font-semibold text-slate-300">{menuCard.card.card.name}</p>
            {menuActions.map((action) => (
              <button
                key={action.label}
                type="button"
                role="menuitem"
                className={`block w-full px-3 py-1.5 text-left text-xs hover:bg-slate-800 ${action.tone === 'primary' ? 'font-semibold text-amber-300' : action.tone === 'danger' ? 'text-red-300' : 'text-slate-100'}`}
                onClick={() => perform(action, menu.uid)}
              >
                {action.label}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  )
}
