// Effects read from the card text. Only whole texts where every sentence is a known pattern are
// read, so a card with any extra rule ("You can't use this card during your first turn", a
// condition, a choice) gets no suggestion rather than a wrong one.

import type { CardEffect, CardFilter, EffectStep } from './types'

const NUMBER: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8 }
const num = (word: string) => NUMBER[word.toLowerCase()] ?? Number(word)

type Pattern = { re: RegExp; steps: (m: RegExpMatchArray) => EffectStep[] }

const energyFilter = (basic: string | undefined): CardFilter => (basic ? { basicEnergy: true } : { category: 'Energy' })

const PATTERNS: Pattern[] = [
  { re: /^draw (\d+|a|an|one|two|three|four|five|six|seven|eight) cards?$/i, steps: (m) => [{ kind: 'draw', count: num(m[1]) }] },
  { re: /^discard your hand and draw (\d+|\w+) cards$/i, steps: (m) => [{ kind: 'discardHand' }, { kind: 'draw', count: num(m[1]) }] },
  { re: /^shuffle your hand into your deck$/i, steps: () => [{ kind: 'handToDeck', position: 'shuffle' }] },
  { re: /^then,? draw (\d+|\w+) cards?$/i, steps: (m) => [{ kind: 'draw', count: num(m[1]) }] },
  { re: /^heal (\d+) damage from your active pokémon$/i, steps: (m) => [{ kind: 'heal', amount: Number(m[1]), target: 'active' }] },
  { re: /^heal (\d+) damage from 1 of your pokémon$/i, steps: (m) => [{ kind: 'heal', amount: Number(m[1]), target: 'choose' }] },
  { re: /^switch your active pokémon with 1 of your benched pokémon$/i, steps: () => [{ kind: 'switchSelf' }] },
  { re: /^switch in 1 of your opponent's benched pokémon to the active spot$/i, steps: () => [{ kind: 'gust' }] },
  {
    re: /^search your deck for (up to (\d+)|a) basic pokémon(?: with (\d+) hp or less)?,? and put (?:it|them) onto your bench$/i,
    steps: (m) => [
      {
        kind: 'search',
        from: 'deck',
        filter: { basicPokemon: true, ...(m[3] ? { maxHp: Number(m[3]) } : {}) },
        max: m[2] ? Number(m[2]) : 1,
        to: 'bench',
        label: `${m[1]} Basic Pokémon${m[3] ? ` with ${m[3]} HP or less` : ''}`,
      },
    ],
  },
  {
    re: /^search your deck for (up to (\d+)|a|an) (basic )?(?:\w+ )?energy cards?,? reveal (?:it|them),? and put (?:it|them) into your hand$/i,
    steps: (m) => [{ kind: 'search', from: 'deck', filter: energyFilter(m[3]), max: m[2] ? Number(m[2]) : 1, to: 'hand', label: `${m[1]} ${m[3] ? 'Basic ' : ''}Energy` }],
  },
  {
    re: /^put (up to (\d+)|a|an) (basic )?energy cards? from your discard pile into your hand$/i,
    steps: (m) => [{ kind: 'search', from: 'discard', filter: energyFilter(m[3]), max: m[2] ? Number(m[2]) : 1, to: 'hand', label: `${m[1]} ${m[3] ? 'Basic ' : ''}Energy` }],
  },
  // Searches already shuffle the deck, so the sentence that says so adds no step.
  { re: /^then,? shuffle your deck$/i, steps: () => [] },
]

/** Splits text into sentences, without the final period. Typographic apostrophes become plain ones. */
function sentences(text: string): string[] {
  return text
    .replace(/[’`]/g, "'")
    .split(/(?<=[.!])\s+/)
    .map((s) => s.trim().replace(/[.!]$/, ''))
    .filter((s) => s.length > 0)
}

/** The effect a card's text describes, or null unless every sentence is a known pattern. */
export function effectFromText(text: string | undefined): CardEffect | null {
  if (!text) return null
  const parts = sentences(text)
  if (parts.length === 0) return null
  const steps: EffectStep[] = []
  for (const part of parts) {
    const pattern = PATTERNS.find((p) => p.re.test(part))
    if (!pattern) return null
    steps.push(...pattern.steps(part.match(pattern.re)!))
  }
  if (steps.length === 0) return null
  return { summary: text.trim(), steps, source: 'text' }
}
