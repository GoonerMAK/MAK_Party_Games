import type { MemberId } from '../../../rooms/protocol'
import type { ActResult, RoomGame, Seat } from '../../../rooms/roomGame'
import { apply, createGame, DEFAULT_SETTINGS, validateSetup } from '../engine/engine'
import { ROLE_IDS, ROLES } from '../engine/roles'
import type { DealMode, GameSetup, GameState, RoleId, Settings } from '../engine/types'

export type Voting = 'phones' | 'handsUp'

export const MIN_NIGHT_SECONDS = { min: 5, max: 120, initial: 15 }
export const DAY_TIMER_SECONDS = { min: 30, max: 1800 }
const MAX_DECK = 20

export type WerewolfDraft = {
  deck: RoleId[]
  settings: Settings
  dealMode: DealMode
  voting: Voting
  minNightSeconds: number
}

export type WerewolfMatch = {
  seats: MemberId[]
  game: GameState
  voting: Voting
  minNightSeconds: number
  seen: boolean[]
  drawn: (RoleId | null)[]
  mismatchRound: number
}

export type WerewolfAction = { type: 'seen' } | { type: 'draw'; role: RoleId }

export type WerewolfView =
  | { stage: 'deal'; mode: 'app'; role: RoleId | null; seen: boolean; waiting: number }
  | { stage: 'deal'; mode: 'cards'; options: RoleId[]; picked: RoleId | null; waiting: number; mismatchRound: number; watching: boolean }
  | { stage: 'dealt'; role: RoleId | null }

function clamp(value: unknown, min: number, max: number, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.min(Math.max(Math.round(value), min), max) : fallback
}

function isRoleId(value: unknown): value is RoleId {
  return typeof value === 'string' && value in ROLES
}

function parseSettings(value: unknown): Settings | null {
  if (typeof value !== 'object' || value === null) return null
  const raw = value as Record<string, unknown>
  const flags = ['wolvesKillNight1', 'revealRoleOnDeath', 'readAloud'] as const
  if (!flags.every((flag) => typeof raw[flag] === 'boolean')) return null
  return {
    wolvesKillNight1: raw.wolvesKillNight1 as boolean,
    revealRoleOnDeath: raw.revealRoleOnDeath as boolean,
    readAloud: raw.readAloud as boolean,
    minTurnSeconds: DEFAULT_SETTINGS.minTurnSeconds,
    dayTimerSeconds: clamp(raw.dayTimerSeconds, DAY_TIMER_SECONDS.min, DAY_TIMER_SECONDS.max, DEFAULT_SETTINGS.dayTimerSeconds),
  }
}

export function initialDraft(): WerewolfDraft {
  return { deck: [], settings: DEFAULT_SETTINGS, dealMode: 'app', voting: 'phones', minNightSeconds: MIN_NIGHT_SECONDS.initial }
}

export function parseDraft(value: unknown): WerewolfDraft | null {
  if (typeof value !== 'object' || value === null) return null
  const raw = value as Record<string, unknown>
  if (!Array.isArray(raw.deck) || raw.deck.length > MAX_DECK || !raw.deck.every(isRoleId)) return null
  const settings = parseSettings(raw.settings)
  if (!settings) return null
  if (raw.dealMode !== 'app' && raw.dealMode !== 'cards') return null
  if (raw.voting !== 'phones' && raw.voting !== 'handsUp') return null
  return {
    deck: [...raw.deck].sort((a, b) => ROLE_IDS.indexOf(a) - ROLE_IDS.indexOf(b)),
    settings,
    dealMode: raw.dealMode,
    voting: raw.voting,
    minNightSeconds: clamp(raw.minNightSeconds, MIN_NIGHT_SECONDS.min, MIN_NIGHT_SECONDS.max, MIN_NIGHT_SECONDS.initial),
  }
}

export function gameSetup(draft: WerewolfDraft, names: string[], seed = 0): GameSetup {
  return { playerNames: names, deck: draft.deck, settings: draft.settings, dealMode: draft.dealMode, seed }
}

function canStart(draft: WerewolfDraft, seats: Seat[]): boolean {
  return validateSetup(gameSetup(draft, seats.map((seat) => seat.name))).length === 0
}

function start(draft: WerewolfDraft, seats: Seat[], seed: number): WerewolfMatch {
  return {
    seats: seats.map((seat) => seat.id),
    game: createGame(gameSetup(draft, seats.map((seat) => seat.name), seed)),
    voting: draft.voting,
    minNightSeconds: draft.minNightSeconds,
    seen: seats.map(() => false),
    drawn: seats.map(() => null),
    mismatchRound: 0,
  }
}

function parseAction(value: unknown): WerewolfAction | null {
  if (typeof value !== 'object' || value === null) return null
  const raw = value as Record<string, unknown>
  if (raw.type === 'seen') return { type: 'seen' }
  if (raw.type === 'draw' && isRoleId(raw.role)) return { type: 'draw', role: raw.role }
  return null
}

function finishAppDeal(match: WerewolfMatch): WerewolfMatch {
  let game = match.game
  for (let seat = 0; seat < match.seats.length; seat++) {
    const result = apply(game, { type: 'seenRole' })
    if (!result.ok) return match
    game = result.state
  }
  return { ...match, game }
}

function finishCardDeal(match: WerewolfMatch, drawn: RoleId[]): WerewolfMatch {
  let game = match.game
  for (const [seat, role] of drawn.entries()) {
    const result = apply(game, { type: 'drawCard', playerId: seat, role })
    if (!result.ok) return { ...match, drawn: match.seats.map(() => null), mismatchRound: match.mismatchRound + 1 }
    game = result.state
  }
  return { ...match, game, drawn }
}

function act(match: WerewolfMatch, memberId: MemberId, value: unknown): ActResult<WerewolfMatch> {
  const seat = match.seats.indexOf(memberId)
  const action = parseAction(value)
  if (seat < 0 || !action || match.game.phase.kind !== 'deal') return { ok: false }
  const mode = match.game.setup.dealMode

  if (action.type === 'seen') {
    if (mode !== 'app') return { ok: false }
    const seen = match.seen.map((done, index) => done || index === seat)
    const next = { ...match, seen }
    return { ok: true, state: seen.every(Boolean) ? finishAppDeal(next) : next }
  }

  if (mode !== 'cards' || !match.game.setup.deck.includes(action.role)) return { ok: false }
  const drawn = match.drawn.map((role, index) => (index === seat ? action.role : role))
  if (drawn.some((role) => role === null)) return { ok: true, state: { ...match, drawn } }
  return { ok: true, state: finishCardDeal(match, drawn as RoleId[]) }
}

function view(match: WerewolfMatch, memberId: MemberId): WerewolfView {
  const seat = match.seats.indexOf(memberId)
  const role = seat >= 0 ? match.game.players[seat].role : null
  if (match.game.phase.kind !== 'deal') return { stage: 'dealt', role }
  if (match.game.setup.dealMode === 'app') {
    return { stage: 'deal', mode: 'app', role, seen: seat >= 0 && match.seen[seat], waiting: match.seen.filter((done) => !done).length }
  }
  return {
    stage: 'deal',
    mode: 'cards',
    options: ROLE_IDS.filter((id) => match.game.setup.deck.includes(id)),
    picked: seat >= 0 ? match.drawn[seat] : null,
    waiting: match.drawn.filter((picked) => picked === null).length,
    mismatchRound: match.mismatchRound,
    watching: seat < 0,
  }
}

export const werewolfRoom: RoomGame<WerewolfDraft, WerewolfMatch> = { initialDraft, parseDraft, canStart, start, act, view }
