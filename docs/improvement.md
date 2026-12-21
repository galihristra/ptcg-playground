# Playtester improvement plan

This plan builds on PR #8, which adds the two-player hot-seat versus mode and the full-screen playmat. It lists what is missing after that PR and proposes an order to build it in.

Status: in progress. Done: 1.1, 1.2, 1.3, 1.5, 3.1, 3.3, 4.1. The rest is a proposal. Automating the game (autoplay and card effects) has its own plan at the end.

## Principles

These apply to every phase:

- **The engine stays pure.** New behaviour goes into `src/lib/playtest` as reducer actions, selectors or warnings, with unit tests. The UI only dispatches actions and shows derived state.
- **Warnings advise, they don't block.** Card effects bend most rules, so new rule checks are warnings (see `warnings.ts`), not rejected actions.
- **Solo mode doesn't change** unless a change is useful in solo too. Solo log text stays the same.
- **Every phase ships on its own,** with tests, `tsc -b`, `oxlint` and a manual check in the browser in both solo and versus.

## Phase 1: Finish the versus game loop

The goal is that a full versus game can be played from setup to a winner without workarounds.

### 1.1 Draw the mulligan bonus cards

**Problem.** `START_GAME` logs that the player without mulligans may draw extra cards, but the only **Draw** button draws for the player whose turn it is (`PlaytestScreen.tsx`). On turn 1 that is often the wrong player, so the extra cards have to be moved one by one from the deck pop-up.

**Plan.**
- Engine: add `mulliganBonus: number` to `PlayerState`, set in `startGame` to the opponent's mulligan count. Add an action `{ type: 'DRAW_MULLIGAN_BONUS'; player: number; count: number }` that draws up to the remaining bonus and lowers it. Any count from 0 to the bonus is allowed because the draw is optional.
- UI: while a player's `mulliganBonus` is above 0, show a "Draw extra cards (up to N)" control on that player's side, and a "Skip" button that sets it to 0.
- Tests: the bonus is set correctly for one-sided and two-sided mulligans, a draw can't go above the bonus, and the deck running out is handled.

Done. The control sits in the action panel, labelled with the player's name, with the other prompts from 1.2.

### 1.2 Prize cards after a Knock Out

**Problem.** `KNOCK_OUT` discards the Pokémon, but taking Prize cards and promoting a new Active Pokémon are left entirely to the player.

**Plan.**
- Engine: in `knockOut`, record the Knock Out on the opponent: `pendingPrizes: number` on the opponent's `PlayerState`, using `prizeValue()` from `src/lib/types.ts` (1, 2 for an ex, 3 for a Mega Evolution ex). In solo, record it on the single player, since a goldfish Knock Out is usually of a dummy target. `TAKE_PRIZE` lowers `pendingPrizes` while it is above 0.
- Selector: `needsPromotion(state, player)` is true when the player has no Active Pokémon but has Benched Pokémon during `playing`.
- UI: after a Knock Out, the action panel shows "Take N Prize cards" for the opponent and "Choose a new Active Pokémon" for the owner, with the Bench Pokémon highlighted as targets (reusing the `pending` targeting style).
- Warning: `prizes-not-taken` when `pendingPrizes > 0` at End turn.

Done, with two additions: `TAKE_PENDING_PRIZES` takes everything owed as one action (one log line, one undo step later), and `SKIP_PENDING_PRIZES` clears what is owed after a mistaken Knock Out. The `prizes-not-taken` warning shows from the Knock Out on rather than only after End turn: warnings are derived from state, and tracking the turn of the Knock Out wasn't worth the extra field.

### 1.3 Detect a winner

**Problem.** The game never ends on its own.

**Plan.**
- Selector `winner(state): { player: number; reason: 'prizes' | 'no-pokemon' | 'deck-out' } | null`:
  - **prizes:** a player has taken all their Prize cards (`prizes.length === 0` after the game started);
  - **no-pokemon:** the opponent has no Pokémon in play during `playing`;
  - **deck-out:** a player had to draw at the start of their turn with an empty deck (needs 1.4's draw tracking).
- If both players win at the same time, report a draw. Sudden Death is out of scope.
- UI: a banner over the board with the result and buttons for "Keep playing" (dismiss) and "Restart". It is derived, not stored, so moving cards back clears it.
- In solo, only `prizes` and `deck-out` apply.

Done as `gameResult(state): { winner: number | null; reasons: WinReason[] } | null`. `winner` is null for a draw, and in solo for a deck-out loss. The `cardsDrawn` counter from 1.4 was added for deck-out: a player decks out when it is their turn, their deck is empty and they haven't drawn yet.

### 1.4 Turn reminders

**Problem.** The turn structure isn't tracked, so common slips go unnoticed.

**Plan.** New warnings, derived from state:
- `no-draw-this-turn`: the player whose turn it is hasn't drawn yet. Needs a `cardsDrawn` counter in `TurnCounts`, raised by `DRAW`. Once a player has played or moved a card this turn, it changes to a stronger message: they probably forgot to draw.
- `no-active-pokemon`: a player has no Active Pokémon during `playing` and isn't waiting to promote one after a Knock Out (1.2).
- `no-active-at-start`: at `START_GAME`, a player has no Active Pokémon. In versus this is easy to miss for the side not on screen.
- `retreat-while-asleep-or-paralyzed`: a `RETREAT` from an Active Pokémon that is Asleep or Paralyzed. Needs `retreat` to record that the Pokémon had one of these conditions (for example, in `TurnCounts`).

### 1.5 Pokémon Checkup between turns

**Problem.** Poison, Burn, Asleep and Paralysis are markers only.

**Plan.**
- Engine: an action `{ type: 'POKEMON_CHECKUP' }`, run by `END_TURN` before the turn changes:
  - Poisoned: add 10 damage.
  - Burned: add 20 damage, then flip a coin with the game rng. Heads removes Burned.
  - Asleep: flip a coin. Heads wakes the Pokémon.
  - Paralyzed: removed if the player whose turn just ended is the owner and the Pokémon was Paralyzed during their opponent's turn. Track this with a `conditionSinceTurn` field on `PokemonInPlay`.
- Every step writes a log line, so it can be undone by hand (or with undo, see 3.1).
- Setting: "Automatic Pokémon Checkup", on by default in versus and off in solo. When it is off, End turn only lists what is due as reminders.
- Tests: each condition, combined Poison and Burn, deterministic coin flips for a fixed seed.

## Phase 2: Hot-seat polish

### 2.1 Pass screen between turns

**Problem.** On End turn the view flips straight to the next player and shows their hand.

**Plan.** An optional "Pass to {name}" screen that covers the board after End turn, with a "Show my side" button. Controlled by a "Hide hands between turns" setting in the header, off by default. UI only.

### 2.2 Opponent's cards are view-only

**Problem.** With "Show hand" on, the opponent's hand cards can be selected and offered every action.

**Plan.** In `actionsFor`, when `viewer` isn't the owner and the card is in the hand, deck or Prize cards, return no actions (or only "View"). Keep the actions on the opponent's Pokémon in play (damage, conditions, Knock Out, Switch to Active), since attacks and Boss's Orders need them. Add `cardActions.test.ts` cases for this.

### 2.3 Keyboard shortcuts

`D` draw, `E` end turn, `F` flip a coin, `S` switch sides, `L` toggle the log, `Z` undo, `Shift+Z` redo (once 3.1 exists). Ignored while an input or a dialog has focus. List them in a "?" pop-up.

## Phase 3: Robustness

### 3.1 Undo and redo

**Problem.** A misclick can't be taken back, and versus games are long.

**Plan.** The state is plain data and `reduce` is pure, so keep a history in `playtestStore`: `past: GameState[]` and `future: GameState[]`, capped at around 200 entries. `dispatch` pushes the previous state only when the reducer returned a new reference. Add `undo()` and `redo()`, with buttons in the header. `RESET` clears the history. Store tests cover undo, redo, the cap, and that no-op actions don't add history.

Done. Undo and Redo sit at the start of the header's controls, with Ctrl+Z (⌘Z) and Ctrl+Shift+Z / Ctrl+Y (⌘Shift+Z) as shortcuts, ignored while typing in a field. Starting a new game and exiting clear the history too. Undo or redo drops the selection and any half-done pick, and in versus the view follows the turn when undo crosses an End turn. The log is part of the state, so undone actions leave it as well.

### 3.2 Keep the game across a reload

Save `{ game, past }` to `sessionStorage` after each dispatch (debounced), and restore it when the playtest view opens. Add a `version` field so an old snapshot is dropped instead of crashing when `GameState` changes shape. If a restored snapshot fails `assertConservation`, drop it.

### 3.3 Run the conservation check in dev

In `playtestStore.dispatch`, call `assertConservation(next)` when `import.meta.env.DEV` is true and log the error to the console with the action that caused it. It stays out of production builds. Done.

### 3.4 Store the card owner explicitly

**Problem.** The owner is read from a `b:` uid prefix (`ownerOfUid`). This would break if a card id ever started with `b:`, and doesn't extend past two players.

**Plan.** Add `owner: number` to `CardInstance`, set in `expandDeck`. Replace `ownerOfUid` with `card.owner` in `invariants.ts` and anywhere else it is used. Keep the uid prefix only to keep uids unique across the two decks. Mechanical change, covered by the existing tests.

## Phase 4: Code health

### 4.1 Split `PlaytestScreen.tsx`

At 762 lines it is hard to change safely. Move the pieces into `src/features/playtest/`:
- `CardFace.tsx` (`CardFace`, `CardButton`, `CardBack`, `CountBadge`, `EmptySpot`)
- `PokemonView.tsx`
- `PlayerRow.tsx`, `HandStrip.tsx`, `ActiveSpot.tsx`
- `PilePopup.tsx`, `CardMenu.tsx`, `Sidebar.tsx` (warnings and log)
- `useBoard.ts`: the selection, targeting and dispatch logic, now the `Board` object

Done. The split also added `ActionPanel.tsx` (action buttons and the selected-card summary), `PlaytestHeader.tsx` and `ui.ts` (shared class names and `subtitle`). No change in behaviour. Do this **before** phase 1's UI work so those changes land in small files.

### 4.2 Component tests

Add a few React Testing Library tests for the main versus flows: start a versus game, switch sides, End turn flips the view, an opponent's hidden hand shows card backs only.

## Suggested order

| Step | Items | Why this order |
| --- | --- | --- |
| 1 | 4.1, 3.3 | Small, no behaviour change. Makes the rest easier and safer. |
| 2 | 1.1, 1.2, 1.3 | Makes a versus game playable to the end. |
| 3 | 3.1 | Undo makes the automatic steps in 1.5 safe to add. |
| 4 | 1.4, 1.5 | Rule reminders and the Pokémon Checkup. |
| 5 | 2.1, 2.2, 2.3 | Hot-seat polish. |
| 6 | 3.2, 3.4, 4.2 | Robustness and tests. |

## Attacking

Done. `{ type: 'ATTACK', index, damage? }` has the Active Pokémon of the player whose turn it is use an attack, then ends the turn. In versus the damage goes on the opponent's Active Pokémon, which is Knocked Out (and the attacker owed its Prize cards) when the damage reaches its HP; in solo it is only logged. Clicking your Active Pokémon during your turn (or "Attack…" in its actions) opens a dialog listing its attacks with their Energy cost, damage and text, whether the attached Energy pays for each, and the rules that forbid attacking (going first on turn 1, Asleep, Paralyzed) or need a coin flip (Confused). The damage can be adjusted before use, with Weakness ×2 and Resistance toggles that start on when the card data has them (`weaknesses` and `resistances` are now mapped from TCGdex; older saved decks don't have them). Helpers are in `lib/playtest/attacks.ts`.

## Automating the game

The goal is that the playtester does the routine work of a game by itself, while every step stays visible in the log, can be undone, and can still be done by hand. Built in three phases:

| Phase | What | Notes |
| --- | --- | --- |
| A | Undo and redo (3.1) | Done. Makes every automatic step below safe to take back. |
| B | Generic autoplay | Done except turn reminders (1.4). Rules every card follows, no card text needed. |
| C | Card effects | Per-card Trainer, Ability and attack text. |

### B. Generic autoplay

- **Turn draw:** draw for the player at the start of their turn (setting, on by default in versus). Covers the deck-out loss already in `gameResult`.
- **Pokémon Checkup:** 1.5 as written, run by End turn and by Attack.
- **Attack rules:** Confusion coin flip (tails: no attack, 30 damage to itself), Weakness and Resistance applied by default (already in the dialog), Knock Outs of any Pokémon whose damage reaches its HP after any damage change, not only after an attack.
- **Turn reminders:** 1.4.
- Each automatic step has a setting, and the manual buttons stay.

Done (except 1.4) as `GameState.automation` with four flags: `turnDraw`, `checkup`, `knockOuts`, `confusion`, changed with `SET_AUTOMATION` (logged, undoable) from the header's **Autoplay** pop-up. New games from the app start with everything on, except Checkup in solo (`defaultAutomation`). The engine's own default (`MANUAL_AUTOMATION`, used by tests) is all off except `knockOuts`, which attacks always did. Restart keeps the settings.

- Turn draw happens at `START_GAME` for the player going first (current rules let them draw) and after each End turn. An empty deck logs "Can't draw" and `gameResult` reports the deck-out.
- Checkup runs in `END_TURN` (so also after an attack), the player whose turn ends first. Paralysis uses the new `PokemonInPlay.conditionSinceTurn`. When Checkup is off, a **Checkup** button runs `POKEMON_CHECKUP` by hand.
- Knock Outs (`knockOutAtHp`) run after `ATTACK`, a positive `ADD_DAMAGE` and Checkup. With them off, the attack dialog says the damage reaches the HP instead of "This Knocks Out".
- A Confused attacker flips with the game rng inside `ATTACK`: tails logs the failed attack, puts 30 damage on the attacker and ends the turn.

### C. Card effects

TCGdex has only the effect text, so effects need a definition. An effect is a list of small steps the engine already knows (draw, search the deck for cards matching a filter, discard, heal, put damage, switch, shuffle, flip a coin), with player choices as prompts. Playing a card shows what its effect will do and applies it on a click; the player can skip it and do it by hand. Galih chose both: a hand-written list for staples, which wins, and simple lines read from the text ("Draw 3 cards.", "Heal 30 damage from 1 of your Pokémon.") offered as one-click suggestions for every other card.

First part done, for Trainers, in `src/lib/playtest/effects/`:
- `types.ts`: an effect is `{ summary, steps, source }`. Steps: draw (a number, or one per remaining Prize card), discard the hand, hand into the deck (shuffled or on the bottom), a discard cost, search the deck or discard pile with a filter, heal, switch, gust.
- `registry.ts`: the hand-written list, by `normalizeName`. It starts with long-running staples and will be replaced by Galih's current list. Pokémon effects (Abilities, attacks) will be keyed by card id, since Pokémon with the same name differ.
- `patterns.ts`: reads a Trainer's text only when every sentence is a known pattern, so extra conditions mean no suggestion rather than a wrong one.
- `run.ts`: resolves the steps against a working copy of the game, asking for a choice only when there is one, and returns a single `BATCH` action, so cancelling changes nothing and one undo takes the whole effect back. New generic actions: `BATCH`, `DISCARD_HAND`, `HAND_TO_DECK`.
- UI: a Trainer with a known effect offers **Play with effect** (also on double-click) and **Play (effect by hand)**. The effect dialog asks each question, and applies the effect as soon as the last choice is made, with notes written to the log.

Galih's Supporter list (Dec 2026) is in the registry, written from each card's TCGdex text, which added steps for draw-until, discard down to N or up to N with draws per discard, searches to the top of the deck or to attach, attaching from the deck to several Pokémon, full heals that return Energy, filtered switches, "if you do", choices (Kieran), condition checks shown as warnings, and attack bonuses for the turn (`TurnCounts.attackBonuses`, `ADD_ATTACK_BONUS`), which the attack dialog adds to an attack that does damage. Acerola's Mischief stays manual: its protection lasts through the opponent's turn.

Next: Galih's Items, Tools and Stadiums, Abilities, and attack effects (extra damage, coin flips, Special Conditions) feeding the attack dialog.

## Out of scope

- Online play between two devices.
- Formats other than current Standard.
