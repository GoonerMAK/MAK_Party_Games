import type { MemberId } from '../../../rooms/protocol'
import type { ShownDeath, ShownNews } from '../announcements'
import type { ActResult, RoomGame, Seat } from '../../../rooms/roomGame'
import { apply, createGame, DAY_TIMER_SECONDS, DEFAULT_SETTINGS, todaysRestrictions, validateSetup } from '../engine/engine'
import { ROLE_IDS, ROLES } from '../engine/roles'
import type {
  DealMode,
  Death,
  GameAction,
  GameResult,
  GameSetup,
  GameState,
  LogEntry,
  MorningNews,
  Player,
  PlayerId,
  RoleId,
  Settings,
  TurnInfo,
  TurnInput,
  TurnResult,
  TurnView,
} from '../engine/types'
import { advance, liveTurn, nextWake, parseTurnInput, startRound, submit, submitWitch, witchEndsAt, witchOpen, witchTurn } from './nightRound'
import type { NightRound } from './nightRound'
import { canVote, cast, choicesFor, decide, openVote, totals, voteKey } from './dayVote'
import { chatsFor, parseChat, sendChat } from './nightChat'
import type { ChatMessage, ChatRoom, ChatSend } from './nightChat'
import type { Ballot, Decision, Total, VoteRound } from './dayVote'

export type Voting = 'phones' | 'handsUp'

export const MIN_NIGHT_SECONDS = { min: 5, max: 120, initial: 15 }
export const NIGHT_TIMER_SECONDS = { min: 30, max: 300, initial: 90 }
export const MORNING_AUTO_MS = 15_000
export const HUNTER_MS = 30_000
export const TIMER_STEP_MS = 60_000
export const VERDICT_MS = 15_000
const TIMER_OPS = ['pause', 'resume', 'add', 'remove'] as const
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
  dealLovers?: { seat: number; pair: [PlayerId, PlayerId] } | null
  mismatchRound: number
  night: NightRound | null
  clock: { key: string; endsAt: number } | null
  dayTimer: DayTimer | null
  shots: HunterShot[]
  vote: VoteRound | null
  verdict: Verdict | null
  chat: ChatMessage[]
}

export type DayTimer = { day: number; endsAt: number | null; leftMs: number }
export type HunterShot = { hunterId: PlayerId; deaths: (ShownDeath & { shot: boolean })[] }
export type TimerOp = (typeof TIMER_OPS)[number]
export type PublicNews = ShownNews
export type Verdict = {
  out: PlayerId | null
  role: RoleId | null
  tie: PlayerId[] | null
  tieVotes: number | null
  totals: Total[] | null
  princeSurvived: boolean
  endsAt: number
}

export type WerewolfAction =
  | { type: 'seen'; lovers?: [PlayerId, PlayerId] }
  | { type: 'draw'; role: RoleId; lovers?: [PlayerId, PlayerId] }
  | { type: 'night'; input: TurnInput }
  | { type: 'continue' }
  | { type: 'shoot'; targetId: PlayerId }
  | { type: 'timer'; op: TimerOp }
  | { type: 'startVote' }
  | { type: 'vote'; choice: Ballot }
  | { type: 'closeVote' }
  | { type: 'record'; choice: Ballot }
  | { type: 'recordTie'; playerIds: PlayerId[] }
  | ({ type: 'chat' } & ChatSend)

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
  chats: { room: ChatRoom; messages: ChatMessage[] }[]
}

type Onlooker = { now: number; players: NightPlayer[]; role: RoleId | null; alive: boolean | null; readAloud: boolean }

export type MorningView = Onlooker & { stage: 'morning'; news: PublicNews; autoAt: number }

export type HunterView = Onlooker & { stage: 'hunter'; hunterId: PlayerId; endsAt: number; shooting: boolean }

export type DayView = Onlooker & {
  stage: 'day'
  day: number
  eliminationsLeft: number
  timer: DayTimer
  deck: RoleId[]
  sentAway: PlayerId | null
  silenced: PlayerId | null
  shots: HunterShot[]
  voting: Voting
  vote: VoteView | null
}

export type VoteView = {
  ballots: { playerId: PlayerId; choice: Ballot | null }[]
  closesAt: number | null
  mine: Ballot | null
  canVote: boolean
  abstain: boolean
  players: boolean
}

export type VerdictView = Onlooker & { stage: 'verdict' } & Omit<Verdict, 'endsAt'> & { autoAt: number }

export type OverView = { stage: 'over'; result: GameResult; players: Player[]; log: LogEntry[]; readAloud: boolean }

export type WerewolfView =
  | { stage: 'deal'; mode: 'app'; role: RoleId | null; seen: boolean; waiting: number; players?: NightPlayer[] }
  | { stage: 'deal'; mode: 'cards'; options: RoleId[]; picked: RoleId | null; waiting: number; mismatchRound: number; watching: boolean; players?: NightPlayer[] }
  | NightView
  | MorningView
  | HunterView
  | DayView
  | VerdictView
  | OverView

function clamp(value: unknown, min: number, max: number, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.min(Math.max(Math.round(value), min), max) : fallback
}

function isPlayerId(value: unknown): value is PlayerId {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0
}

function loversPair(value: unknown): [PlayerId, PlayerId] | undefined | null {
  if (value === undefined) return undefined
  return Array.isArray(value) && value.length === 2 && value.every(isPlayerId) ? [value[0], value[1]] : null
}

function isTimerOp(value: unknown): value is TimerOp {
  return TIMER_OPS.some((op) => op === value)
}

function isBallot(value: unknown): value is Ballot {
  return value === 'abstain' || isPlayerId(value)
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
    clock: null,
    dayTimer: null,
    shots: [],
    vote: null,
    verdict: null,
    chat: [],
  }
}

function parseAction(value: unknown): WerewolfAction | null {
  if (typeof value !== 'object' || value === null) return null
  const raw = value as Record<string, unknown>
  if (raw.type === 'seen' || raw.type === 'draw') {
    const lovers = loversPair(raw.lovers)
    if (lovers === null) return null
    if (raw.type === 'seen') return lovers ? { type: 'seen', lovers } : { type: 'seen' }
    if (isRoleId(raw.role)) return lovers ? { type: 'draw', role: raw.role, lovers } : { type: 'draw', role: raw.role }
    return null
  }
  if (raw.type === 'night') {
    const input = parseTurnInput(raw.input)
    return input ? { type: 'night', input } : null
  }
  if (raw.type === 'continue') return { type: 'continue' }
  if (raw.type === 'shoot' && isPlayerId(raw.targetId)) return { type: 'shoot', targetId: raw.targetId }
  if (raw.type === 'timer' && isTimerOp(raw.op)) return { type: 'timer', op: raw.op }
  if (raw.type === 'startVote' || raw.type === 'closeVote') return { type: raw.type }
  if (raw.type === 'chat') {
    const chat = parseChat(raw)
    return chat ? { type: 'chat', ...chat } : null
  }
  if ((raw.type === 'vote' || raw.type === 'record') && isBallot(raw.choice)) return { type: raw.type, choice: raw.choice }
  if (raw.type === 'recordTie' && Array.isArray(raw.playerIds) && raw.playerIds.every(isPlayerId)) return { type: 'recordTie', playerIds: raw.playerIds }
  return null
}

function finishAppDeal(match: WerewolfMatch): WerewolfMatch {
  let game = match.game
  for (let seat = 0; seat < match.seats.length; seat++) {
    const lovers = match.dealLovers?.seat === seat ? match.dealLovers.pair : undefined
    const result = apply(game, lovers ? { type: 'seenRole', lovers } : { type: 'seenRole' })
    if (!result.ok) return match
    game = result.state
  }
  return { ...match, game }
}

function finishCardDeal(match: WerewolfMatch, drawn: RoleId[]): WerewolfMatch {
  let game = match.game
  for (const [seat, role] of drawn.entries()) {
    const lovers = match.dealLovers?.seat === seat ? match.dealLovers.pair : undefined
    const result = apply(game, lovers ? { type: 'drawCard', playerId: seat, role, lovers } : { type: 'drawCard', playerId: seat, role })
    if (!result.ok) return { ...match, drawn: match.seats.map(() => null), dealLovers: null, mismatchRound: match.mismatchRound + 1 }
    game = result.state
  }
  return { ...match, game, drawn }
}

function withNight(match: WerewolfMatch, now: number): WerewolfMatch {
  const phase = match.game.phase
  if (phase.kind !== 'night' || match.night?.night === phase.night) return match
  return { ...match, night: startRound(match.game, now, match) }
}

function settleNight(match: WerewolfMatch, now: number): WerewolfMatch {
  const started = withNight(match, now)
  if (!started.night || started.game.phase.kind !== 'night') return started
  const { game, round } = advance(started.game, started.night, now)
  return { ...started, game, night: round }
}

function applyGame(match: WerewolfMatch, action: GameAction): WerewolfMatch | null {
  const result = apply(match.game, action)
  return result.ok ? { ...match, game: result.state } : null
}

function shown({ playerId, role }: Death): ShownDeath {
  return { playerId, role }
}

function fire(match: WerewolfMatch, targetId: PlayerId | null, now: number): WerewolfMatch | null {
  const phase = match.game.phase
  if (phase.kind !== 'hunter') return null
  const next = applyGame(match, { type: 'hunterShoot', targetId, now })
  if (!next) return null
  const deaths = next.game.log
    .slice(match.game.log.length)
    .flatMap((entry) => (entry.kind === 'death' ? [{ ...shown(entry.death), shot: entry.death.cause === 'hunter' }] : []))
  return { ...next, shots: [...match.shots, { hunterId: phase.hunterId, deaths }] }
}

function withClock(match: WerewolfMatch, now: number): WerewolfMatch {
  const phase = match.game.phase
  const key = phase.kind === 'morning' ? `morning-${phase.news.night}` : phase.kind === 'hunter' ? `hunter-${phase.hunterId}` : null
  if (key === null) return match.clock === null ? match : { ...match, clock: null }
  if (match.clock?.key === key) return match
  if (phase.kind === 'morning') return { ...match, clock: { key, endsAt: now + MORNING_AUTO_MS }, shots: [] }
  return { ...match, clock: { key, endsAt: now + HUNTER_MS } }
}

function expire(match: WerewolfMatch, now: number): WerewolfMatch {
  if (!match.clock || now < match.clock.endsAt) return match
  const phase = match.game.phase
  if (phase.kind === 'morning') return applyGame(match, { type: 'continue', now }) ?? match
  if (phase.kind === 'hunter') return fire(match, null, now) ?? match
  return match
}

function withDayTimer(match: WerewolfMatch, now: number): WerewolfMatch {
  const phase = match.game.phase
  if (phase.kind !== 'day' || match.dayTimer?.day === phase.day) return match
  const leftMs = match.game.setup.settings.dayTimerSeconds * 1000
  return { ...match, dayTimer: { day: phase.day, endsAt: now + leftMs, leftMs } }
}

function withVote(match: WerewolfMatch): WerewolfMatch {
  if (!match.vote || match.vote.key === voteKey(match.game)) return match
  return { ...match, vote: null }
}

function settleFlow(match: WerewolfMatch, now: number): WerewolfMatch {
  const timed = withClock(expire(withClock(settleNight(match, now), now), now), now)
  return withVote(withNight(withDayTimer(timed, now), now))
}

function resolve(match: WerewolfMatch, decision: Decision, counted: Total[] | null, now: number): WerewolfMatch | null {
  const action: GameAction =
    decision.kind === 'tie'
      ? { type: 'voteTie', playerIds: decision.playerIds, now }
      : { type: 'voteOut', playerId: decision.kind === 'out' ? decision.playerId : null, now }
  const next = applyGame(match, action)
  if (!next) return null
  const added = next.game.log.slice(match.game.log.length)
  const tie = added.find((entry) => entry.kind === 'tieBreak')
  const out = decision.kind === 'out' ? decision.playerId : tie?.kind === 'tieBreak' ? tie.picked : null
  const death = added.find((entry) => entry.kind === 'death' && entry.death.playerId === out)
  const tied = decision.kind === 'tie' ? decision.playerIds : null
  return {
    ...next,
    vote: null,
    verdict: {
      out,
      role: death?.kind === 'death' ? death.death.role : null,
      tie: tied,
      tieVotes: tied && counted ? (counted.find((total) => total.choice === tied[0])?.votes ?? null) : null,
      totals: counted,
      princeSurvived: next.game.phase.kind === 'princeSaved',
      endsAt: now + VERDICT_MS,
    },
  }
}

function conclude(match: WerewolfMatch, now: number): WerewolfMatch | null {
  if (!match.vote || match.game.phase.kind !== 'day') return null
  const counted = totals(match.game, match.vote)
  return resolve(match, decide(counted), counted, now)
}

function endVerdict(match: WerewolfMatch, now: number): WerewolfMatch {
  const cleared = { ...match, verdict: null }
  return cleared.game.phase.kind === 'princeSaved' ? (applyGame(cleared, { type: 'continue', now }) ?? cleared) : cleared
}

function settle(match: WerewolfMatch, now: number): WerewolfMatch {
  const due = match.vote && match.vote.closesAt !== null && now >= match.vote.closesAt ? (conclude(match, now) ?? match) : match
  if (!due.verdict) return settleFlow(due, now)
  return now < due.verdict.endsAt ? due : settleFlow(endVerdict(due, now), now)
}

function changeTimer(timer: DayTimer, op: TimerOp, now: number): DayTimer | null {
  const running = timer.endsAt !== null
  const left = timer.endsAt !== null ? Math.max(0, timer.endsAt - now) : timer.leftMs
  if (op === 'pause') return running ? { ...timer, endsAt: null, leftMs: left } : null
  if (op === 'resume') return running ? null : { ...timer, endsAt: now + left, leftMs: left }
  const leftMs = Math.max(0, left + (op === 'add' ? TIMER_STEP_MS : -TIMER_STEP_MS))
  return { ...timer, endsAt: running ? now + leftMs : null, leftMs }
}

function validLovers(match: WerewolfMatch, lovers: [PlayerId, PlayerId] | undefined): boolean {
  return lovers !== undefined && lovers[0] !== lovers[1] && lovers.every((id) => id < match.seats.length)
}

function dealAct(match: WerewolfMatch, seat: number, action: WerewolfAction): WerewolfMatch | null {
  const mode = match.game.setup.dealMode
  if (seat < 0) return null
  if (action.type === 'seen') {
    if (mode !== 'app') return null
    const isCupid = match.game.players[seat].role === 'cupid'
    if (isCupid !== validLovers(match, action.lovers)) return null
    const seen = match.seen.map((done, index) => done || index === seat)
    const next = { ...match, seen, dealLovers: isCupid && action.lovers ? { seat, pair: action.lovers } : match.dealLovers }
    return seen.every(Boolean) ? finishAppDeal(next) : next
  }
  if (action.type !== 'draw' || mode !== 'cards' || !match.game.setup.deck.includes(action.role)) return null
  const isCupid = action.role === 'cupid'
  if (isCupid !== validLovers(match, action.lovers)) return null
  const kept = match.dealLovers?.seat === seat ? null : (match.dealLovers ?? null)
  const dealLovers = isCupid && action.lovers ? { seat, pair: action.lovers } : kept
  const drawn = match.drawn.map((role, index) => (index === seat ? action.role : role))
  if (drawn.some((role) => role === null)) return { ...match, drawn, dealLovers }
  return finishCardDeal({ ...match, dealLovers }, drawn as RoleId[])
}

function nightAct(match: WerewolfMatch, seat: number, input: TurnInput, now: number): WerewolfMatch | null {
  const round = match.night
  if (!round || match.game.phase.kind !== 'night') return null
  const plain: TurnInput = input.kind === 'wolfKill' ? { kind: 'wolfKill', targetIds: input.targetIds } : input
  const next = plain.kind === 'witch' ? submitWitch(match.game, round, seat, plain, now) : submit(match.game, round, seat, plain, now)
  return next ? { ...match, night: next } : null
}

function dayAct(match: WerewolfMatch, seat: number, isHost: boolean, action: WerewolfAction, now: number): WerewolfMatch | null {
  const phones = match.voting === 'phones'
  const key = voteKey(match.game)
  switch (action.type) {
    case 'timer': {
      const timer = isHost && match.dayTimer ? changeTimer(match.dayTimer, action.op, now) : null
      return timer ? { ...match, dayTimer: timer } : null
    }
    case 'startVote':
      return isHost && phones && !match.vote && key ? { ...match, vote: openVote(match.game, key) } : null
    case 'vote': {
      const round = phones && match.vote ? cast(match.game, match.vote, seat, action.choice, now) : null
      return round ? { ...match, vote: round } : null
    }
    case 'closeVote':
      return isHost && match.vote ? conclude(match, now) : null
    case 'record':
      return isHost && !phones ? resolve(match, action.choice === 'abstain' ? { kind: 'abstain' } : { kind: 'out', playerId: action.choice }, null, now) : null
    case 'recordTie':
      return isHost && !phones ? resolve(match, { kind: 'tie', playerIds: action.playerIds }, null, now) : null
    default:
      return null
  }
}

function route(match: WerewolfMatch, seat: number, isHost: boolean, action: WerewolfAction, now: number): WerewolfMatch | null {
  if (match.verdict) return action.type === 'continue' && isHost ? endVerdict(match, now) : null
  const phase = match.game.phase
  switch (phase.kind) {
    case 'deal':
      return dealAct(match, seat, action)
    case 'night': {
      if (action.type === 'night') return nightAct(match, seat, action.input, now)
      if (action.type !== 'chat') return null
      const chat = sendChat(match.game, match.chat ?? [], seat, action)
      return chat ? { ...match, chat } : null
    }
    case 'morning':
      return action.type === 'continue' && isHost ? applyGame(match, { type: 'continue', now }) : null
    case 'hunter':
      return action.type === 'shoot' && seat === phase.hunterId ? fire(match, action.targetId, now) : null
    case 'day':
      return dayAct(match, seat, isHost, action, now)
    default:
      return null
  }
}

function act(match: WerewolfMatch, memberId: MemberId, value: unknown, now: number, hostId: MemberId): ActResult<WerewolfMatch> {
  const seat = match.seats.indexOf(memberId)
  const action = parseAction(value)
  if (seat < 0 || !action) return { ok: false }
  const current = settle(match, now)
  const next = route(current, seat, memberId === hostId, action, now)
  return next ? { ok: true, state: settle(next, now) } : { ok: false }
}

function tick(match: WerewolfMatch, now: number): WerewolfMatch {
  return settle(match, now)
}

function wake(match: WerewolfMatch, now: number): number | null {
  if (match.verdict) return match.verdict.endsAt
  if (match.vote && match.vote.closesAt !== null) return match.vote.closesAt
  const phase = match.game.phase.kind
  if (phase === 'night' && match.night) return nextWake(match.night, now)
  if ((phase === 'morning' || phase === 'hunter') && match.clock) return match.clock.endsAt
  return null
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
    chats: seat >= 0 ? chatsFor(match.game, match.chat ?? [], seat) : [],
  }
}

function onlooker(game: GameState, seat: number, now: number): Onlooker {
  return {
    now,
    players: game.players.map(({ id, name, alive }) => ({ id, name, alive })),
    role: seat >= 0 ? game.players[seat].role : null,
    alive: seat >= 0 ? game.players[seat].alive : null,
    readAloud: game.setup.settings.readAloud,
  }
}

function publicNews({ night, deaths, sentAway, silenced, ghostLetter }: MorningNews): PublicNews {
  return { night, deaths: deaths.map(shown), sentAway, silenced, ghostLetter }
}

function dayView(match: WerewolfMatch, seat: number, now: number, day: number, eliminationsLeft: number): DayView {
  const { sentAway, silenced } = todaysRestrictions(match.game)
  return {
    ...onlooker(match.game, seat, now),
    stage: 'day',
    day,
    eliminationsLeft,
    timer: match.dayTimer ?? { day, endsAt: null, leftMs: 0 },
    deck: match.game.setup.deck,
    sentAway,
    silenced,
    shots: match.shots,
    voting: match.voting,
    vote: match.vote ? voteView(match.game, match.vote, seat) : null,
  }
}

function voteView(game: GameState, round: VoteRound, seat: number): VoteView {
  const voter = seat >= 0 && canVote(game, seat)
  const choices = voter ? choicesFor(game, seat) : { abstain: false, players: false }
  return {
    ballots: game.players.filter((player) => canVote(game, player.id)).map((player) => ({ playerId: player.id, choice: round.votes[player.id] })),
    closesAt: round.closesAt,
    mine: voter ? round.votes[seat] : null,
    canVote: voter,
    ...choices,
  }
}

function view(match: WerewolfMatch, memberId: MemberId, now: number): WerewolfView {
  const seat = match.seats.indexOf(memberId)
  const role = seat >= 0 ? match.game.players[seat].role : null
  const game = match.game
  const phase = game.phase
  if (match.verdict) {
    const { endsAt, ...verdict } = match.verdict
    return { ...onlooker(game, seat, now), stage: 'verdict', ...verdict, autoAt: endsAt }
  }
  switch (phase.kind) {
    case 'night':
      if (match.night) return nightView(match, match.night, seat, now)
      break
    case 'morning':
      return { ...onlooker(game, seat, now), stage: 'morning', news: publicNews(phase.news), autoAt: match.clock?.endsAt ?? now }
    case 'hunter':
      return { ...onlooker(game, seat, now), stage: 'hunter', hunterId: phase.hunterId, endsAt: match.clock?.endsAt ?? now, shooting: seat === phase.hunterId }
    case 'day':
      return dayView(match, seat, now, phase.day, phase.eliminationsLeft)
    case 'princeSaved':
      return dayView(match, seat, now, match.dayTimer?.day ?? 1, 0)
    case 'over':
      return { stage: 'over', result: phase.result, players: game.players, log: game.log, readAloud: game.setup.settings.readAloud }
  }
  if (game.setup.dealMode === 'app') {
    const own = { stage: 'deal' as const, mode: 'app' as const, role, seen: seat >= 0 && match.seen[seat], waiting: match.seen.filter((done) => !done).length }
    return role === 'cupid' ? { ...own, players: onlooker(game, seat, now).players } : own
  }
  return {
    stage: 'deal',
    mode: 'cards',
    options: ROLE_IDS.filter((id) => match.game.setup.deck.includes(id)),
    picked: seat >= 0 ? match.drawn[seat] : null,
    waiting: match.drawn.filter((picked) => picked === null).length,
    mismatchRound: match.mismatchRound,
    watching: seat < 0,
    ...(seat >= 0 && game.setup.deck.includes('cupid') ? { players: onlooker(game, seat, now).players } : {}),
  }
}

export const werewolfRoom: RoomGame<WerewolfDraft, WerewolfMatch> = { initialDraft, parseDraft, canStart, start, act, view, tick, wake }
