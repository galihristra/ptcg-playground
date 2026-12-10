import { useEffect, useMemo, useState, type CSSProperties, type MouseEvent, type ReactNode } from 'react'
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

/** A size container: children can size themselves with cqw/cqh, so cards scale to the space they have. */
const cq = 'min-h-0 min-w-0 [container-type:size]'
const box = 'rounded-xl border border-slate-800 bg-slate-900/50'
/** The height of a card that has to fit `count` cards side by side in its container (5:7 cards). */
const fitHeight = (count: number, gapPx = 6) => `min(100cqh, calc((100cqw - ${(count - 1) * gapPx}px) / ${count} * 1.4))`

interface CardButtonProps {
  instance: CardInstance
  selected: boolean
  /** Size classes; the card keeps a 5:7 shape, so one dimension is enough. */
  className?: string
  style?: CSSProperties
  onSelect: (uid: string) => void
  onMenu: OnMenu
  /** Double-click: play the card. Only cards in the hand at the bottom have it. */
  onPlay?: (uid: string) => void
}

function CardButton({ instance, selected, className = '', style, onSelect, onMenu, onPlay }: CardButtonProps) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      aria-label={`${instance.card.name}, ${subtitle(instance.card)}`}
      onClick={() => onSelect(instance.uid)}
      onDoubleClick={onPlay && (() => onPlay(instance.uid))}
      onContextMenu={(e) => onMenu(instance.uid, e)}
      style={style}
      className={`${className} block aspect-[5/7] shrink-0 rounded-lg ring-2 transition ${selected ? 'ring-amber-400' : 'ring-transparent hover:ring-slate-500'}`}
    >
      <CardFace card={instance.card} />
    </button>
  )
}

/** A face-down card. */
function CardBack({ className = '', style }: { className?: string; style?: CSSProperties }) {
  return (
    <span
      aria-hidden
      style={style}
      className={`${className} block aspect-[5/7] shrink-0 rounded-lg border border-indigo-300/30 bg-[radial-gradient(circle_at_50%_45%,rgb(129_140_248/0.5),transparent_35%),linear-gradient(135deg,rgb(49_46_129),rgb(15_23_42))]`}
    />
  )
}

function CountBadge({ count }: { count: number }) {
  return <span className="absolute -right-1 -top-1 min-w-5 rounded-full bg-red-600 px-1 text-center text-xs font-bold leading-5 text-white shadow">{count}</span>
}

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
function PokemonView({ slot, style, selectedUid, targetable, onSelect, onTarget, onMenu }: PokemonProps) {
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
        <ul className="absolute inset-x-0.5 bottom-0.5 flex flex-wrap-reverse justify-center gap-0.5">
          {slot.attached.map((c) => (
            <li key={c.uid} className="min-w-0 max-w-full">
              <button
                type="button"
                aria-pressed={selectedUid === c.uid}
                aria-label={`${c.card.name}, attached to ${top.card.name}`}
                onClick={() => onSelect(c.uid)}
                onContextMenu={(e) => onMenu(c.uid, e)}
                className={`block max-w-full truncate rounded px-1 text-[10px] font-semibold leading-4 shadow ${selectedUid === c.uid ? 'bg-amber-400 text-slate-950' : c.card.category === 'Energy' ? 'bg-emerald-800 text-emerald-50' : 'bg-sky-800 text-sky-50'}`}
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

function EmptySpot({ label, style }: { label?: string; style: CSSProperties }) {
  return (
    <span style={style} className="flex aspect-[5/7] shrink-0 items-center justify-center rounded-lg border border-dashed border-slate-700 p-1 text-center text-[11px] text-slate-500">
      {label}
    </span>
  )
}

function Zone({ title, children, className = '' }: { title: string; children: ReactNode; className?: string }) {
  return (
    <section aria-label={title} className={`${box} p-2 ${className}`}>
      <h2 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400">{title}</h2>
      {children}
    </section>
  )
}

/** What every part of the board needs to show cards and act on them. */
interface Board {
  game: GameState
  selectedUid: string | null
  pending: Pending | null
  select: (uid: string) => void
  openMenu: OnMenu
  play: (uid: string) => void
  target: (slotId: string) => void
  dispatch: (action: Action) => void
  showPile: (player: number, pile: Pile) => void
}

/** While picking a target, every Pokémon on the card's own side is a target, except the one the card is part of. */
function isTargetable(b: Board, player: number, slot: PokemonInPlay): boolean {
  if (!b.pending || locate(b.game, b.pending.uid)?.owner !== player) return false
  return findSlot(b.game, b.pending.uid)?.slot.id !== slot.id
}

function pokemonProps(b: Board, player: number, slot: PokemonInPlay) {
  return { slot, selectedUid: b.selectedUid, targetable: isTargetable(b, player, slot), onSelect: b.select, onTarget: b.target, onMenu: b.openMenu }
}

/** One player's row: Prize cards, Bench, then Deck and Discard. */
function PlayerRow({ b, player }: { b: Board; player: number }) {
  const p = b.game.players[player]
  const versus = b.game.mode === 'versus'
  const who = versus ? `${p.name} · ` : ''
  const isTurn = versus && b.game.phase === 'playing' && currentPlayer(b.game) === player
  const benchSlots = Math.max(5, p.bench.length)
  const benchHeight = { height: fitHeight(benchSlots) }
  const piles = p.lostZone.length > 0 ? 3 : 2
  const pileHeight = { height: fitHeight(piles, 8) }
  const lastDiscard = p.discard[p.discard.length - 1]
  const pileLabel = 'pointer-events-none absolute inset-x-0 bottom-0 rounded-b-lg bg-slate-950/75 py-0.5 text-center text-[10px] font-medium text-slate-100'

  return (
    <div className={cq}>
      <div className="grid h-full grid-cols-[minmax(0,1fr)_minmax(0,4.5fr)_minmax(0,1.7fr)] gap-2">
        <section aria-label={`${who}Prize cards`} className={`${box} flex min-h-0 flex-col p-1.5 ${isTurn ? 'border-amber-400/50' : ''}`}>
          <p className="truncate text-[11px] font-semibold">
            {versus && <span className={isTurn ? 'text-amber-300' : 'text-slate-200'}>{p.name} </span>}
            <span className="font-normal text-slate-400">Prizes</span>
          </p>
          <div className={`${cq} flex flex-1 items-center justify-center`}>
            <button
              type="button"
              disabled={p.prizes.length === 0}
              title="Take a Prize card"
              aria-label={`Take a Prize card, ${p.prizes.length} left`}
              onClick={() => b.dispatch({ type: 'TAKE_PRIZE', uid: p.prizes[0].uid })}
              className="relative aspect-[5/7] rounded-lg ring-2 ring-transparent hover:ring-slate-500 disabled:opacity-40 disabled:hover:ring-transparent"
              style={{ height: 'min(calc(100cqh - 4px), calc(100cqw * 1.4 - 4px))' }}
            >
              {p.prizes.length > 0 ? <CardBack className="h-full" /> : <EmptySpot style={{ height: '100%' }} />}
              <CountBadge count={p.prizes.length} />
            </button>
          </div>
        </section>

        <section aria-label={`${who}Bench`} className={`${box} ${cq} flex items-center justify-center gap-1.5 p-1.5`}>
          {p.bench.map((slot) => (
            <PokemonView key={slot.id} style={benchHeight} {...pokemonProps(b, player, slot)} />
          ))}
          {Array.from({ length: Math.max(0, 5 - p.bench.length) }, (_, i) => (
            <EmptySpot key={i} style={benchHeight} label={i === 0 && p.bench.length === 0 ? 'Bench' : undefined} />
          ))}
        </section>

        <section aria-label={`${who}Deck and discard`} className={`${box} ${cq} flex items-center justify-center gap-2 p-1.5`}>
          <button type="button" title="Search the deck" aria-label={`Deck, ${p.deck.length} cards. Search`} onClick={() => b.showPile(player, 'deck')} className="relative rounded-lg ring-2 ring-transparent hover:ring-slate-500" style={pileHeight}>
            {p.deck.length > 0 ? <CardBack className="h-full" /> : <EmptySpot style={{ height: '100%' }} />}
            <span className={pileLabel}>Deck</span>
            <CountBadge count={p.deck.length} />
          </button>
          <button
            type="button"
            title="View the discard pile"
            aria-label={`Discard pile, ${p.discard.length} cards. View`}
            onClick={() => b.showPile(player, 'discard')}
            className="relative aspect-[5/7] rounded-lg ring-2 ring-transparent hover:ring-slate-500"
            style={pileHeight}
          >
            {lastDiscard ? <CardFace card={lastDiscard.card} /> : <EmptySpot style={{ height: '100%' }} />}
            <span className={pileLabel}>Discard</span>
            <CountBadge count={p.discard.length} />
          </button>
          {p.lostZone.length > 0 && (
            <button type="button" title="View the Lost Zone" onClick={() => b.showPile(player, 'lostZone')} className="relative aspect-[5/7] rounded-lg ring-2 ring-transparent hover:ring-slate-500" style={pileHeight}>
              <CardFace card={p.lostZone[p.lostZone.length - 1].card} />
              <span className={pileLabel}>Lost Zone</span>
              <CountBadge count={p.lostZone.length} />
            </button>
          )}
        </section>
      </div>
    </div>
  )
}

/** A hand as a fan along the edge of the board. Cards overlap once there are too many to fit side by side. */
function HandStrip({ b, player, faceUp, playable }: { b: Board; player: number; faceUp: boolean; playable: boolean }) {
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

function ActiveSpot({ b, player, height }: { b: Board; player: number; height: string }) {
  const p = b.game.players[player]
  const label = `${b.game.mode === 'versus' ? `${p.name} · ` : ''}Active Spot`
  return (
    <section aria-label={label}>
      {p.active ? <PokemonView style={{ height }} {...pokemonProps(b, player, p.active)} /> : <EmptySpot style={{ height }} label="Active Spot" />}
    </section>
  )
}

/** The actions for one card, as buttons. */
function ActionButtons({ actions, onRun }: { actions: CardAction[]; onRun: (action: CardAction) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {actions.map((action) => (
        <button key={action.label} type="button" className={toneClass(action.tone)} onClick={() => onRun(action)}>
          {action.label}
        </button>
      ))}
    </div>
  )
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
  /** Below the xl breakpoint the log and warnings open in a drawer instead of a side column. */
  const [logOpen, setLogOpen] = useState(false)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      if (menu) setMenu(null)
      else if (pending) setPending(null)
      else if (openPile) setOpenPile(null)
      else if (logOpen) setLogOpen(false)
      else setSelectedUid(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [menu, pending, openPile, logOpen])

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
  /** Runs an action from the action panel, the right-click menu or a double-click. */
  const perform = (action: CardAction, uid: string) => {
    if ('run' in action) return dispatch(action.run)
    // Picking a target happens on the board, so a pile that covers it closes.
    setMenu(null)
    setOpenPile(null)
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

  const b: Board = { game, selectedUid, pending, select, openMenu, play, target, dispatch, showPile: (player, pile) => setOpenPile({ player, pile }) }
  const selected = selectedUid ? locate(game, selectedUid) : null
  const actions = selected ? actionsFor(game, selected.card.uid, me) : []
  const menuActions = menu ? actionsFor(game, menu.uid, me) : []
  const menuCard = menu ? locate(game, menu.uid) : null
  const stadium = stadiumInPlay(game)
  const meP = game.players[me]
  const turnP = game.players[turnOwner]
  const pileCards = openPile ? game.players[openPile.player][openPile.pile] : []
  const selectedInPile = selected !== null && pileCards.some((c) => c.uid === selected.card.uid)

  const deckStatus = (i: number) => {
    const v = validations[i]
    return `${v.total} cards · ${v.valid ? 'Standard legal' : `${v.errors.length} deck issue${v.errors.length === 1 ? '' : 's'}`}`
  }

  /** One line about the selected card: whose it is, what it is, and its HP or evolution when in play. */
  const selectedSummary = () => {
    if (!selected) return null
    const inPlay = findSlot(game, selected.card.uid)
    const isTop = inPlay && topCard(inPlay.slot).uid === selected.card.uid
    const hp = selected.card.card.hp
    const extra: string[] = []
    if (isTop && hp) extra.push(`${Math.max(0, hp - inPlay.slot.damage)} / ${hp} HP left`)
    if (isTop && inPlay.slot.stack.length > 1) extra.push(`on ${inPlay.slot.stack[inPlay.slot.stack.length - 2].card.name}`)
    if (inPlay && !isTop) extra.push(`attached to ${topCard(inPlay.slot).card.name}`)
    return (
      <p className="text-sm">
        {versus && <span className="text-slate-400">{nameOf(selected.owner)} · </span>}
        <span className="font-semibold">{selected.card.card.name}</span>
        <span className="text-slate-400"> · {[subtitle(selected.card.card), ...extra].join(' · ')}</span>
      </p>
    )
  }

  const sidebar = (
    <>
      <Zone title={`Warnings · ${warnings.length}`} className="shrink-0">
        {warnings.length === 0 ? (
          <p className="text-xs text-slate-500">Nothing unusual.</p>
        ) : (
          <ul className="max-h-40 space-y-1 overflow-y-auto text-xs text-amber-300" aria-live="polite">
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
      <Zone title="Log" className="flex min-h-0 flex-1 flex-col">
        <ol className="min-h-0 flex-1 space-y-1 overflow-y-auto text-xs text-slate-300">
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
    </>
  )

  const hint =
    game.phase === 'setup'
      ? versus
        ? `Set up ${nameOf(me)}: double-click a Basic Pokémon to put it in the Active Spot, then bench any others. Switch sides at the top to set up ${nameOf(them)}, then choose who goes first.`
        : 'Double-click a Basic Pokémon to put it in the Active Spot, bench any others, then start.'
      : 'Click a card to see what you can do with it. Double-click a card in your hand to play it, or right-click any card for its menu.'

  return (
    <div className="flex h-dvh flex-col overflow-hidden">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-slate-800 bg-slate-950 px-3 py-1.5">
        <button type="button" className={btn} onClick={exit}>
          Back to deck
        </button>
        <h1 className="min-w-0 truncate text-sm font-semibold" title={versus ? `${nameOf(0)}: ${deckStatus(0)}\n${nameOf(1)}: ${deckStatus(1)}` : deckStatus(0)}>
          {versus ? `${nameOf(0)} vs ${nameOf(1)}` : nameOf(0)}
        </h1>
        <p className="text-xs text-slate-400" aria-live="polite">
          {game.phase === 'setup' ? (
            <span className="font-semibold text-slate-200">Setup{meP.mulligans > 0 ? ` · ${versus ? `${nameOf(me)} ` : ''}mulligans: ${meP.mulligans}` : ''}</span>
          ) : versus ? (
            <>
              <span className="font-semibold text-slate-200">Turn {game.turn}</span> · <span className="text-amber-300">{turnP.name}</span>’s turn ({ownTurn(game, turnOwner) === 1 ? 'their first' : `their turn ${ownTurn(game, turnOwner)}`})
            </>
          ) : (
            <>
              <span className="font-semibold text-slate-200">Turn {game.turn}</span> · going {meP.goingFirst ? 'first' : 'second'}
            </>
          )}
        </p>

        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          {game.phase === 'setup' ? (
            <>
              <button type="button" className={btn} onClick={() => dispatch({ type: 'MULLIGAN', player: me })}>
                {versus ? `Mulligan ${nameOf(me)}` : 'Mulligan'}
              </button>
              <button type="button" className={btn} onClick={() => dispatch({ type: 'FLIP_COIN' })}>
                Flip coin
              </button>
              <button type="button" className={primaryBtn} onClick={() => dispatch({ type: 'START_GAME', goingFirst: true })}>
                {versus ? `${nameOf(0)} goes first` : 'Start, going first'}
              </button>
              <button type="button" className={primaryBtn} onClick={() => dispatch({ type: 'START_GAME', goingFirst: false })}>
                {versus ? `${nameOf(1)} goes first` : 'Start, going second'}
              </button>
            </>
          ) : (
            <>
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
          {versus && (
            <>
              <span className="mx-1 h-5 w-px bg-slate-800" aria-hidden />
              <div role="group" aria-label="Side at the bottom" className="flex rounded-md bg-slate-800 p-0.5">
                {[0, 1].map((i) => (
                  <button
                    key={i}
                    type="button"
                    aria-pressed={me === i}
                    onClick={() => setViewer(i)}
                    className={`max-w-32 truncate rounded px-2 py-1 text-xs font-medium ${me === i ? 'bg-slate-600 text-white' : 'text-slate-300 hover:text-white'}`}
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
          <button type="button" className={`${btn} relative xl:hidden`} aria-expanded={logOpen} onClick={() => setLogOpen((v) => !v)}>
            Log
            {warnings.length > 0 && <span className="ml-1.5 rounded-full bg-amber-400 px-1.5 text-[10px] font-bold text-slate-950">{warnings.length}</span>}
          </button>
          <button type="button" className={btn} onClick={restart}>
            Restart
          </button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        <main className="min-h-0 min-w-0 flex-1 p-2">
          <div
            className={`grid h-full gap-2 ${versus ? 'grid-rows-[minmax(0,6fr)_minmax(0,17fr)_minmax(0,36fr)_minmax(0,17fr)_minmax(0,20fr)]' : 'grid-rows-[minmax(0,42fr)_minmax(0,25fr)_minmax(0,27fr)]'}`}
          >
            {versus && <HandStrip b={b} player={them} faceUp={showOpponentHand} playable={false} />}
            {versus && <PlayerRow b={b} player={them} />}

            <div className={cq}>
              <div className="grid h-full grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] gap-3">
                <section aria-label="Stadium" className={`${cq} flex flex-col items-center justify-center gap-1`}>
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    Stadium{stadium && versus ? <span className="normal-case tracking-normal"> · {nameOf(stadium.owner)}</span> : null}
                  </p>
                  {stadium ? (
                    <CardButton
                      instance={stadium.card}
                      style={{ height: 'min(calc(100cqh - 1.5rem), 60cqh, calc(100cqw * 1.4))' }}
                      selected={selectedUid === stadium.card.uid}
                      onSelect={select}
                      onMenu={openMenu}
                    />
                  ) : (
                    <EmptySpot style={{ height: 'min(calc(100cqh - 1.5rem), 45cqh, calc(100cqw * 1.4))' }} label="None" />
                  )}
                </section>

                <div className="flex h-full flex-col items-center justify-center gap-2">
                  {versus ? (
                    <>
                      <ActiveSpot b={b} player={them} height="calc(50cqh - 4px)" />
                      <ActiveSpot b={b} player={me} height="calc(50cqh - 4px)" />
                    </>
                  ) : (
                    <ActiveSpot b={b} player={0} height="100cqh" />
                  )}
                </div>

                <section aria-label="Card actions" className="flex min-h-0 flex-col justify-center">
                  <div className={`${box} max-h-full space-y-2 overflow-y-auto p-2.5`}>
                    {pending ? (
                      <>
                        {selectedSummary()}
                        <p className="text-sm text-emerald-300">{pending.kind === 'EVOLVE' ? 'Choose the Pokémon to evolve.' : 'Choose the Pokémon to attach it to.'}</p>
                        <button type="button" className={btn} onClick={() => setPending(null)}>
                          Cancel
                        </button>
                      </>
                    ) : selected && !selectedInPile ? (
                      <>
                        {selectedSummary()}
                        <ActionButtons actions={actions} onRun={(a) => perform(a, selected.card.uid)} />
                        <button type="button" className={`${btn} text-slate-400`} onClick={() => setSelectedUid(null)}>
                          Close
                        </button>
                      </>
                    ) : (
                      <p className="text-xs leading-relaxed text-slate-400">{hint}</p>
                    )}
                  </div>
                </section>
              </div>
            </div>

            <PlayerRow b={b} player={me} />
            <HandStrip b={b} player={me} faceUp playable />
          </div>
        </main>

        <aside className="hidden w-72 shrink-0 flex-col gap-2 border-l border-slate-800 p-2 xl:flex">{sidebar}</aside>
      </div>

      {logOpen && (
        <div className="fixed inset-0 z-40 xl:hidden">
          <button type="button" aria-label="Close log" className="absolute inset-0 bg-black/50" onClick={() => setLogOpen(false)} />
          <aside aria-label="Log and warnings" className="absolute inset-y-0 right-0 flex w-80 max-w-[90vw] flex-col gap-2 border-l border-slate-800 bg-slate-950 p-2 shadow-2xl">
            <button type="button" className={`${btn} self-end`} onClick={() => setLogOpen(false)}>
              Close
            </button>
            {sidebar}
          </aside>
        </div>
      )}

      {openPile && (
        <div className="fixed inset-0 z-40 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label={`${versus ? `${nameOf(openPile.player)} · ` : ''}${PILE_TITLE[openPile.pile]}`}>
          <button type="button" aria-label="Close" className="absolute inset-0 bg-black/60" onClick={() => setOpenPile(null)} />
          <div className="relative flex max-h-[85dvh] w-full max-w-4xl flex-col gap-2 rounded-xl border border-slate-800 bg-slate-950 p-3 shadow-2xl">
            <div className="flex items-center gap-2">
              <h2 className="mr-auto text-sm font-semibold">
                {versus && <span className="text-slate-400">{nameOf(openPile.player)} · </span>}
                {PILE_TITLE[openPile.pile]} · {pileCards.length}
              </h2>
              {openPile.pile === 'deck' && (
                <button type="button" className={btn} onClick={() => dispatch({ type: 'SHUFFLE_DECK', player: openPile.player })}>
                  Shuffle
                </button>
              )}
              <button type="button" className={btn} onClick={() => setOpenPile(null)}>
                Close
              </button>
            </div>
            {openPile.pile === 'deck' && <p className="text-xs text-slate-400">Pick a card to move it. Shuffle the deck when you are done searching.</p>}
            {pileCards.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500">Empty.</p>
            ) : (
              <div className="flex min-h-0 flex-wrap gap-2 overflow-y-auto p-0.5">
                {pileCards.map((c) => (
                  <CardButton key={c.uid} instance={c} className="w-16 sm:w-20" selected={selectedUid === c.uid} onSelect={select} onMenu={openMenu} />
                ))}
              </div>
            )}
            {selected && selectedInPile && (
              <div className="space-y-2 border-t border-slate-800 pt-2">
                {selectedSummary()}
                <ActionButtons actions={actions} onRun={(a) => perform(a, selected.card.uid)} />
              </div>
            )}
          </div>
        </div>
      )}

      {menu && menuCard && menuActions.length > 0 && (
        <>
          <div
            className="fixed inset-0 z-50"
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
