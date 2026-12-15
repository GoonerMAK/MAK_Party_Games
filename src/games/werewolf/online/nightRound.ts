import { apply, previewAct, turnFor } from '../engine/engine'
import type { GameState, PlayerId, TurnInfo, TurnInput, TurnResult, TurnView, WolfNote, WolfNotePreset } from '../engine/types'

export const WOLF_LOCK_MS = 3000
export const WITCH_EXTRA_MS = 30_000
export const NOTE_MAX_LENGTH = 140

export type NightRound = {
  night: number
  startedAt: number
  minEndsAt: number
  deadline: number
  endsAt: number
  seats: PlayerId[]
  wolves: PlayerId[]
  witch: PlayerId | null
  inputs: (TurnInput | null)[]
  results: (TurnResult | null)[]
  news: TurnInfo[][]
  lockAt: number | null
  witchInput: TurnInput | null
  witchReadyAt: number | null
  firstLapFed: boolean
}

export type NightTiming = { minNightSeconds: number; nightTimerSeconds: number }

const NOTE_PRESETS: WolfNotePreset[] = ['kill', 'notThem', 'iAmSuspected', 'seerMightBe', 'followMyPick']

export function startRound(game: GameState, now: number, timing: NightTiming): NightRound | null {
  const phase = game.phase
  if (phase.kind !== 'night') return null
  const turns = game.players.map((player) => turnFor(game, player.id, 1)).filter((turn) => turn !== null)
  const witch = game.players.find((player) => turnFor(game, player.id, 2)?.allowed.includes('witch'))
  const deadline = now + timing.nightTimerSeconds * 1000
  return {
    night: phase.night,
    startedAt: now,
    minEndsAt: now + timing.minNightSeconds * 1000,
    deadline,
    endsAt: deadline + (game.setup.deck.includes('witch') ? WITCH_EXTRA_MS : 0),
    seats: turns.map((turn) => turn.playerId),
    wolves: turns.filter((turn) => turn.allowed.includes('wolfKill')).map((turn) => turn.playerId),
    witch: witch && game.setup.deck.includes('witch') ? witch.id : null,
    inputs: game.players.map(() => null),
    results: game.players.map(() => null),
    news: game.players.map(() => []),
    lockAt: null,
    witchInput: null,
    witchReadyAt: null,
    firstLapFed: false,
  }
}

export function wolvesDoneAt(round: NightRound): number {
  if (round.wolves.length === 0) return round.startedAt
  return round.lockAt ?? round.deadline
}

export function witchEndsAt(round: NightRound): number {
  const ready = Math.max(wolvesDoneAt(round), round.witchReadyAt ?? round.deadline)
  return Math.min(ready + WITCH_EXTRA_MS, round.endsAt)
}

export function witchOpen(round: NightRound, now: number): boolean {
  if (round.witch === null || round.witchInput !== null || now >= witchEndsAt(round)) return false
  return now >= wolvesDoneAt(round) && (round.inputs[round.witch] !== null || now >= round.deadline)
}

function firstLapComplete(round: NightRound, now: number): boolean {
  if (now >= round.deadline) return true
  const othersDone = round.seats.every((id) => round.wolves.includes(id) || round.inputs[id] !== null)
  return othersDone && now >= wolvesDoneAt(round)
}

function witchComplete(round: NightRound, now: number): boolean {
  return round.witch === null || round.witchInput !== null || now >= witchEndsAt(round)
}

function sameTargets(a: PlayerId[], b: PlayerId[]): boolean {
  const left = [...a].sort((x, y) => x - y)
  const right = [...b].sort((x, y) => x - y)
  return left.length === right.length && left.every((id, index) => id === right[index])
}

function packAgrees(round: NightRound): boolean {
  const picks = round.wolves.map((id) => round.inputs[id])
  if (picks.some((input) => input?.kind !== 'wolfKill')) return false
  const targets = picks.map((input) => (input as Extract<TurnInput, { kind: 'wolfKill' }>).targetIds)
  return targets.every((ids) => sameTargets(ids, targets[0]))
}

function newsFor(input: TurnInput, round: NightRound): NightRound['news'] {
  const news = round.news.map((items) => [...items])
  if (input.kind === 'cupid') {
    const [a, b] = input.targetIds
    news[a].push({ kind: 'lover', playerId: b })
    news[b].push({ kind: 'lover', playerId: a })
  }
  if (input.kind === 'cultLeader') news[input.targetId].push({ kind: 'inCult' })
  return news
}

export function submit(game: GameState, round: NightRound, playerId: PlayerId, input: TurnInput, now: number): NightRound | null {
  if (round.firstLapFed || now >= round.deadline || !round.seats.includes(playerId)) return null

  if (round.wolves.includes(playerId)) {
    if (input.kind !== 'wolfKill' || (round.lockAt !== null && now >= round.lockAt)) return null
    if (!previewAct(game, playerId, input, 1).ok) return null
    const next = { ...round, inputs: round.inputs.map((current, id) => (id === playerId ? input : current)) }
    return { ...next, lockAt: packAgrees(next) ? (round.lockAt ?? now + WOLF_LOCK_MS) : null }
  }

  if (round.inputs[playerId] !== null) return null
  const preview = previewAct(game, playerId, input, 1)
  if (!preview.ok) return null
  return {
    ...round,
    inputs: round.inputs.map((current, id) => (id === playerId ? input : current)),
    results: round.results.map((current, id) => (id === playerId ? preview.result : current)),
    news: newsFor(input, round),
    witchReadyAt: playerId === round.witch ? now : round.witchReadyAt,
  }
}

export function submitWitch(game: GameState, round: NightRound, playerId: PlayerId, input: TurnInput, now: number): NightRound | null {
  if (playerId !== round.witch || input.kind !== 'witch' || !witchOpen(round, now)) return null
  if (input.heal && agreedVictims(round).length === 0) return null
  if (!previewAct(game, playerId, { ...input, heal: false }, 2).ok) return null
  if (input.heal && witchTurn(game, round)?.info.some((item) => item.kind === 'witchVictims' && !item.canHeal)) return null
  return { ...round, witchInput: input }
}

function feedLap(game: GameState, lap: 1 | 2, now: number, choose: (id: PlayerId) => TurnInput | null): GameState {
  let state = game
  const finishAt = now + state.setup.settings.minTurnSeconds * 1000
  while (state.phase.kind === 'night' && state.phase.lap === lap) {
    const seat = state.phase.seat
    const started = apply(state, { type: 'startTurn', now })
    if (!started.ok) return state
    const input = choose(seat)
    const acted = input ? apply(started.state, { type: 'act', input }) : null
    const done = acted?.ok ? acted : apply(started.state, { type: 'pass' })
    if (!done.ok) return state
    const ended = apply(done.state, { type: 'endTurn', now: finishAt })
    if (!ended.ok) return state
    state = ended.state
  }
  return state
}

export function advance(game: GameState, round: NightRound, now: number): { game: GameState; round: NightRound } {
  let state = game
  let next = round
  const hasSecondLap = game.setup.deck.includes('witch')
  if (!next.firstLapFed && firstLapComplete(next, now) && (hasSecondLap || now >= next.minEndsAt)) {
    state = feedLap(state, 1, now, (id) => next.inputs[id])
    next = { ...next, firstLapFed: true }
  }
  if (next.firstLapFed && state.phase.kind === 'night' && state.phase.lap === 2 && witchComplete(next, now) && now >= next.minEndsAt) {
    state = feedLap(state, 2, now, (id) => (id === next.witch ? next.witchInput : null))
  }
  return { game: state, round: next }
}

export function nextWake(round: NightRound, now: number): number | null {
  const times = [round.lockAt, round.minEndsAt, round.deadline, round.witch === null ? null : witchEndsAt(round), round.endsAt]
  const future = times.filter((time): time is number => time !== null && time > now)
  return future.length > 0 ? Math.min(...future) : null
}

export function liveTurn(game: GameState, round: NightRound, playerId: PlayerId): TurnView | null {
  const turn = turnFor(game, playerId, 1)
  if (!turn) return null
  const info: TurnInfo[] = turn.info.filter((item) => item.kind !== 'wolfTaps' && item.kind !== 'wolfNotes')
  if (round.wolves.includes(playerId)) {
    const picks = round.wolves.flatMap((id) => {
      const input = round.inputs[id]
      return input?.kind === 'wolfKill' ? [{ id, input }] : []
    })
    info.push({ kind: 'wolfTaps', taps: picks.map(({ id, input }) => ({ playerId: id, targetIds: [...input.targetIds] })) })
    info.push({ kind: 'wolfNotes', notes: picks.flatMap(({ id, input }) => (input.note ? [{ playerId: id, note: input.note }] : [])) })
  }
  return { ...turn, info: [...info, ...round.news[playerId]], started: true }
}

export function witchTurn(game: GameState, round: NightRound): TurnView | null {
  if (round.witch === null) return null
  const turn = turnFor(game, round.witch, 2)
  if (!turn) return null
  const info = turn.info.flatMap((item) => {
    if (item.kind !== 'witchVictims') return []
    return [round.firstLapFed ? item : { ...item, playerIds: agreedVictims(round) }]
  })
  return { ...turn, info, started: true }
}

function agreedVictims(round: NightRound): PlayerId[] {
  const first = round.wolves.map((id) => round.inputs[id]).find((input) => input?.kind === 'wolfKill')
  return first?.kind === 'wolfKill' ? [...first.targetIds].sort((a, b) => a - b) : []
}

function isId(value: unknown): value is PlayerId {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0
}

function isIdOrNull(value: unknown): value is PlayerId | null {
  return value === null || isId(value)
}

function idPair(value: unknown): [PlayerId, PlayerId] | null {
  return Array.isArray(value) && value.length === 2 && value.every(isId) ? [value[0], value[1]] : null
}

function parseNote(value: unknown): WolfNote | undefined | null {
  if (value === undefined) return undefined
  if (typeof value !== 'object' || value === null) return null
  const raw = value as Record<string, unknown>
  if (raw.kind === 'text') {
    const text = typeof raw.text === 'string' ? raw.text.trim() : ''
    return text.length >= 1 && text.length <= NOTE_MAX_LENGTH ? { kind: 'text', text } : null
  }
  if (raw.kind !== 'preset' || !NOTE_PRESETS.includes(raw.preset as WolfNotePreset)) return null
  if (raw.targetId === undefined) return { kind: 'preset', preset: raw.preset as WolfNotePreset }
  return isId(raw.targetId) ? { kind: 'preset', preset: raw.preset as WolfNotePreset, targetId: raw.targetId } : null
}

export function parseTurnInput(value: unknown): TurnInput | null {
  if (typeof value !== 'object' || value === null) return null
  const raw = value as Record<string, unknown>
  switch (raw.kind) {
    case 'cover':
    case 'seer':
    case 'auraSeer':
    case 'sorceress':
    case 'bodyguard':
    case 'oldHag':
    case 'spellcaster':
    case 'doppelganger':
    case 'cultLeader':
      return isId(raw.targetId) ? { kind: raw.kind, targetId: raw.targetId } : null
    case 'pi':
    case 'priest':
      return isIdOrNull(raw.targetId) ? { kind: raw.kind, targetId: raw.targetId } : null
    case 'deadCover':
    case 'ghost':
      return typeof raw.letter === 'string' ? { kind: raw.kind, letter: raw.letter } : null
    case 'cupid':
    case 'hoodlum': {
      const pair = idPair(raw.targetIds)
      return pair ? { kind: raw.kind, targetIds: pair } : null
    }
    case 'wolfKill': {
      const note = parseNote(raw.note)
      if (!Array.isArray(raw.targetIds) || !raw.targetIds.every(isId) || note === null) return null
      return note ? { kind: 'wolfKill', targetIds: raw.targetIds, note } : { kind: 'wolfKill', targetIds: raw.targetIds }
    }
    case 'witch':
      return typeof raw.heal === 'boolean' && isIdOrNull(raw.poisonTargetId) ? { kind: 'witch', heal: raw.heal, poisonTargetId: raw.poisonTargetId } : null
    case 'troublemaker':
      return typeof raw.use === 'boolean' ? { kind: 'troublemaker', use: raw.use } : null
    default:
      return null
  }
}
