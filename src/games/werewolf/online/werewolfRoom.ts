import type { MemberId } from '../../../rooms/protocol'
import type { ActResult, RoomGame, Seat } from '../../../rooms/roomGame'
import { apply, createGame, DEFAULT_SETTINGS, validateSetup } from '../engine/engine'
import { ROLE_IDS, ROLES } from '../engine/roles'
import type { DealMode, GameSetup, GameState, PlayerId, RoleId, Settings, TurnInfo, TurnInput, TurnResult, TurnView } from '../engine/types'
import { advance, liveTurn, nextWake, parseTurnInput, startRound, submit, submitWitch, witchEndsAt, witchOpen, witchTurn } from './nightRound'
import type { NightRound } from './nightRound'

export type Voting = 'phones' | 'handsUp'

export const MIN_NIGHT_SECONDS = { min: 5, max: 120, initial: 15 }
export const NIGHT_TIMER_SECONDS = { min: 30, max: 300, initial: 90 }
export const DAY_TIMER_SECONDS = { min: 30, max: 1800 }
const MAX_DECK = 20

export type WerewolfDraft = {
  deck: RoleId[]
  settings: Settings
  dealMode: DealMode
  voting: Voting
  minNightSeconds: number
  nightTimerSeconds: number
}

export type WerewolfMatch = {
  seats: MemberId[]
  game: GameState
  voting: Voting
  minNightSeconds: number
  nightTimerSeconds: number
  seen: boolean[]
  drawn: (RoleId | null)[]
  mismatchRound: number
  night: NightRound | null
}

export type WerewolfAction = { type: 'seen' } | { type: 'draw'; role: RoleId } | { type: 'night'; input: TurnInput }

export type NightPlayer = { id: PlayerId; name: string; alive: boolean }

export type NightView = {
  stage: 'night'
  now: number
  night: number
  endsAt: number
  players: NightPlayer[]
  role: RoleId | null
  turn: TurnView | null
  acted: boolean
  result: TurnResult | null
  news: TurnInfo[]
  lockAt: number | null
  witch: { turn: TurnView; endsAt: number } | null
}

export type WerewolfView =
  | { stage: 'deal'; mode: 'app'; role: RoleId | null; seen: boolean; waiting: number }
  | { stage: 'deal'; mode: 'cards'; options: RoleId[]; picked: RoleId | null; waiting: number; mismatchRound: number; watching: boolean }
  | NightView
  | { stage: 'nightOver'; role: RoleId | null }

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
  return {
    deck: [],
    settings: DEFAULT_SETTINGS,
    dealMode: 'app',
    voting: 'phones',
    minNightSeconds: MIN_NIGHT_SECONDS.initial,
    nightTimerSeconds: NIGHT_TIMER_SECONDS.initial,
  }
}

export function parseDraft(value: unknown): WerewolfDraft | null {
  if (typeof value !== 'object' || value === null) return null
  const raw = value as Record<string, unknown>
  if (!Array.isArray(raw.deck) || raw.deck.length > MAX_DECK || !raw.deck.every(isRoleId)) return null
  const settings = parseSettings(raw.settings)
  if (!settings) return null
  if (raw.dealMode !== 'app' && raw.dealMode !== 'cards') return null
  if (raw.voting !== 'phones' && raw.voting !== 'handsUp') return null
  const minNightSeconds = clamp(raw.minNightSeconds, MIN_NIGHT_SECONDS.min, MIN_NIGHT_SECONDS.max, MIN_NIGHT_SECONDS.initial)
  const nightTimerSeconds = clamp(raw.nightTimerSeconds, NIGHT_TIMER_SECONDS.min, NIGHT_TIMER_SECONDS.max, NIGHT_TIMER_SECONDS.initial)
  return {
    deck: [...raw.deck].sort((a, b) => ROLE_IDS.indexOf(a) - ROLE_IDS.indexOf(b)),
    settings,
    dealMode: raw.dealMode,
    voting: raw.voting,
    minNightSeconds,
    nightTimerSeconds: Math.max(nightTimerSeconds, minNightSeconds),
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
    nightTimerSeconds: draft.nightTimerSeconds,
    seen: seats.map(() => false),
    drawn: seats.map(() => null),
    mismatchRound: 0,
    night: null,
  }
}

function parseAction(value: unknown): WerewolfAction | null {
  if (typeof value !== 'object' || value === null) return null
  const raw = value as Record<string, unknown>
  if (raw.type === 'seen') return { type: 'seen' }
  if (raw.type === 'draw' && isRoleId(raw.role)) return { type: 'draw', role: raw.role }
  if (raw.type === 'night') {
    const input = parseTurnInput(raw.input)
    return input ? { type: 'night', input } : null
  }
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

function withNight(match: WerewolfMatch, now: number): WerewolfMatch {
  const phase = match.game.phase
  if (phase.kind !== 'night' || match.night?.night === phase.night) return match
  return { ...match, night: startRound(match.game, now, match) }
}

function settle(match: WerewolfMatch, now: number): WerewolfMatch {
  const started = withNight(match, now)
  if (!started.night || started.game.phase.kind !== 'night') return started
  const { game, round } = advance(started.game, started.night, now)
  return { ...started, game, night: round }
}

function dealAct(match: WerewolfMatch, seat: number, action: WerewolfAction): WerewolfMatch | null {
  const mode = match.game.setup.dealMode
  if (action.type === 'seen') {
    if (mode !== 'app') return null
    const seen = match.seen.map((done, index) => done || index === seat)
    const next = { ...match, seen }
    return seen.every(Boolean) ? finishAppDeal(next) : next
  }
  if (action.type !== 'draw' || mode !== 'cards' || !match.game.setup.deck.includes(action.role)) return null
  const drawn = match.drawn.map((role, index) => (index === seat ? action.role : role))
  if (drawn.some((role) => role === null)) return { ...match, drawn }
  return finishCardDeal(match, drawn as RoleId[])
}

function nightAct(match: WerewolfMatch, seat: number, input: TurnInput, now: number): WerewolfMatch | null {
  const round = match.night
  if (!round || match.game.phase.kind !== 'night') return null
  const next = input.kind === 'witch' ? submitWitch(match.game, round, seat, input, now) : submit(match.game, round, seat, input, now)
  return next ? { ...match, night: next } : null
}

function act(match: WerewolfMatch, memberId: MemberId, value: unknown, now: number): ActResult<WerewolfMatch> {
  const seat = match.seats.indexOf(memberId)
  const action = parseAction(value)
  if (seat < 0 || !action) return { ok: false }
  const current = settle(match, now)
  const next =
    current.game.phase.kind === 'deal'
      ? dealAct(current, seat, action)
      : action.type === 'night'
        ? nightAct(current, seat, action.input, now)
        : null
  return next ? { ok: true, state: settle(next, now) } : { ok: false }
}

function tick(match: WerewolfMatch, now: number): WerewolfMatch {
  return settle(match, now)
}

function wake(match: WerewolfMatch, now: number): number | null {
  if (match.game.phase.kind !== 'night' || !match.night) return null
  return nextWake(match.night, now)
}

function nightView(match: WerewolfMatch, round: NightRound, seat: number, now: number): NightView {
  const role = seat >= 0 ? match.game.players[seat].role : null
  const seated = seat >= 0 && round.seats.includes(seat)
  const isWolf = round.wolves.includes(seat)
  const locked = round.lockAt !== null && now >= round.lockAt
  const open = !round.firstLapFed && now < round.deadline
  const needsTurn = seated && open && (isWolf ? !locked : round.inputs[seat] === null)
  const witch = seat === round.witch && witchOpen(round, now) ? witchTurn(match.game, round) : null
  return {
    stage: 'night',
    now,
    night: round.night,
    endsAt: round.endsAt,
    players: match.game.players.map(({ id, name, alive }) => ({ id, name, alive })),
    role,
    turn: needsTurn ? liveTurn(match.game, round, seat) : null,
    acted: seated && !needsTurn,
    result: seated ? round.results[seat] : null,
    news: seat >= 0 ? round.news[seat] : [],
    lockAt: isWolf && open && !locked ? round.lockAt : null,
    witch: witch ? { turn: witch, endsAt: witchEndsAt(round) } : null,
  }
}

function view(match: WerewolfMatch, memberId: MemberId, now: number): WerewolfView {
  const seat = match.seats.indexOf(memberId)
  const role = seat >= 0 ? match.game.players[seat].role : null
  const phase = match.game.phase.kind
  if (phase === 'night' && match.night) return nightView(match, match.night, seat, now)
  if (phase !== 'deal') return { stage: 'nightOver', role }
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

export const werewolfRoom: RoomGame<WerewolfDraft, WerewolfMatch> = { initialDraft, parseDraft, canStart, start, act, view, tick, wake }
