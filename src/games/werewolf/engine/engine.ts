import { ROLES } from './roles'
import { nextRandom, shuffle } from './rng'
import type {
  ActionError,
  ApplyResult,
  Death,
  DeathCause,
  DeckError,
  GameAction,
  GameResult,
  GameSetup,
  GameState,
  MorningNews,
  Player,
  PlayerId,
  RoleId,
  Settings,
  Team,
  TurnInfo,
  TurnInput,
  TurnResult,
  TurnView,
  WolfNote,
} from './types'

export const MIN_PLAYERS = 5
export const MAX_PLAYERS = 20
export const MIN_TURN_SECONDS = { min: 1, max: 60 }
export const DAY_TIMER_SECONDS = { min: 30, max: 1800 }

export const DEFAULT_SETTINGS: Settings = {
  wolvesKillNight1: true,
  revealRoleOnDeath: false,
  readAloud: false,
  minTurnSeconds: 5,
  dayTimerSeconds: 180,
}

const PACK_ROLES: RoleId[] = ['werewolf', 'wolfCub', 'loneWolf']

type Turn = {
  startedAt: number | null
  acted: boolean
  result: TurnResult | null
}

type NightRecord = {
  order: PlayerId[]
  wolfTaps: { playerId: PlayerId; targetIds: PlayerId[] }[]
  wolfNotes: { playerId: PlayerId; note: WolfNote }[]
  victims: PlayerId[]
  bodyguardTarget: PlayerId | null
  witchHeal: boolean
  witchPoison: PlayerId | null
  sentAway: PlayerId | null
  silenced: PlayerId | null
  ghostLetter: string | null
  troublemaker: boolean
  wolfKillCount: number
  wolvesCannotHunt: boolean
}

type DayRecord = { day: number; eliminationsLeft: number; endsAt: number }

type Internal = {
  drawn: (RoleId | null)[]
  dealtLovers?: { cupidId: PlayerId; pair: [PlayerId, PlayerId] } | null
  turn: Turn
  night: NightRecord
  day: DayRecord | null
  currentNight: number
  initialPackSize: number
  nextWolfKillCount: number
  nextWolvesCannotHunt: boolean
  nextEliminations: number
  lastBodyguardTarget: PlayerId | null
  spellcasterHistory: PlayerId[]
  blessed: PlayerId | null
  priestUsed: boolean
  piUsed: boolean
  troublemakerUsed: boolean
  witchHealUsed: boolean
  witchPoisonUsed: boolean
  princeUsed: boolean
  lovers: [PlayerId, PlayerId] | null
  hoodlumTargets: [PlayerId, PlayerId] | null
  doppelgangerTarget: PlayerId | null
  cult: PlayerId[]
  toughGuyDue: { playerId: PlayerId; night: number }[]
  pendingInfo: Record<number, TurnInfo[]>
  pendingHunters: PlayerId[]
  sentAway: PlayerId | null
  silenced: PlayerId | null
}

class ActionFailure extends Error {
  readonly code: ActionError
  constructor(code: ActionError) {
    super(code)
    this.code = code
  }
}

function fail(code: ActionError): never {
  throw new ActionFailure(code)
}

function internalOf(state: GameState): Internal {
  return state.internal as Internal
}

export function isPackRole(role: RoleId): boolean {
  return PACK_ROLES.includes(role)
}

export function readsAsWolf(role: RoleId): boolean {
  return isPackRole(role) || role === 'lycan'
}

export function readsAsSpecial(role: RoleId): boolean {
  return role !== 'villager' && role !== 'werewolf'
}

function teamOf(role: RoleId): Team {
  return ROLES[role].team
}

export function loversOf(state: GameState): [PlayerId, PlayerId] | null {
  const lovers = internalOf(state).lovers
  return lovers ? [lovers[0], lovers[1]] : null
}

export function todaysRestrictions(state: GameState): { sentAway: PlayerId | null; silenced: PlayerId | null } {
  const internal = internalOf(state)
  return { sentAway: internal.sentAway, silenced: internal.silenced }
}

export function balanceScore(deck: RoleId[]): number {
  return deck.reduce((sum, role) => sum + ROLES[role].weight, 0)
}

export function validateSetup(setup: GameSetup): DeckError[] {
  const errors: DeckError[] = []
  const players = setup.playerNames.length
  if (players < MIN_PLAYERS || players > MAX_PLAYERS) {
    errors.push({ kind: 'playerCount', min: MIN_PLAYERS, max: MAX_PLAYERS, actual: players })
  }
  const seen = new Set<string>()
  setup.playerNames.forEach((raw, seat) => {
    const name = raw.trim()
    if (name === '') {
      errors.push({ kind: 'emptyName', seat })
      return
    }
    const key = name.toLowerCase()
    if (seen.has(key)) errors.push({ kind: 'duplicateName', name })
    seen.add(key)
  })
  if (setup.deck.length !== players) {
    errors.push({ kind: 'deckSize', players, deck: setup.deck.length })
  }
  const counts = countRoles(setup.deck)
  for (const [role, count] of counts) {
    const max = ROLES[role].maxCount
    if (count > max) errors.push({ kind: 'tooMany', role, max, actual: count })
  }
  const wolves = setup.deck.filter(isPackRole).length
  if (wolves === 0) errors.push({ kind: 'noWolves' })
  else if (wolves >= setup.deck.length - wolves) errors.push({ kind: 'tooManyWolves', wolves, others: setup.deck.length - wolves })
  for (const [setting, range] of [['minTurnSeconds', MIN_TURN_SECONDS], ['dayTimerSeconds', DAY_TIMER_SECONDS]] as const) {
    const value = setup.settings[setting]
    if (!Number.isInteger(value) || value < range.min || value > range.max) errors.push({ kind: 'badSetting', setting, ...range })
  }
  return errors
}

function countRoles(deck: RoleId[]): Map<RoleId, number> {
  const counts = new Map<RoleId, number>()
  for (const role of deck) counts.set(role, (counts.get(role) ?? 0) + 1)
  return counts
}

function sameMultiset(a: RoleId[], b: RoleId[]): boolean {
  if (a.length !== b.length) return false
  const counts = countRoles(a)
  for (const role of b) {
    const left = counts.get(role) ?? 0
    if (left === 0) return false
    counts.set(role, left - 1)
  }
  return true
}

function emptyNight(): NightRecord {
  return {
    order: [],
    wolfTaps: [],
    wolfNotes: [],
    victims: [],
    bodyguardTarget: null,
    witchHeal: false,
    witchPoison: null,
    sentAway: null,
    silenced: null,
    ghostLetter: null,
    troublemaker: false,
    wolfKillCount: 1,
    wolvesCannotHunt: false,
  }
}

export function createGame(setup: GameSetup): GameState {
  if (validateSetup(setup).length > 0) throw new Error('invalid setup')
  let rngState = setup.seed | 0
  let roles = [...setup.deck]
  if (setup.dealMode === 'app') {
    ;[roles, rngState] = shuffle(setup.deck, rngState)
  }
  const players: Player[] = setup.playerNames.map((name, id) => ({
    id,
    name: name.trim(),
    role: roles[id],
    originalRole: roles[id],
    alive: true,
    revealed: false,
  }))
  const internal: Internal = {
    drawn: setup.playerNames.map(() => null),
    turn: { startedAt: null, acted: false, result: null },
    night: emptyNight(),
    day: null,
    currentNight: 0,
    initialPackSize: setup.deck.filter(isPackRole).length,
    nextWolfKillCount: 1,
    nextWolvesCannotHunt: false,
    nextEliminations: 1,
    lastBodyguardTarget: null,
    spellcasterHistory: [],
    blessed: null,
    priestUsed: false,
    piUsed: false,
    troublemakerUsed: false,
    witchHealUsed: false,
    witchPoisonUsed: false,
    princeUsed: false,
    lovers: null,
    hoodlumTargets: null,
    doppelgangerTarget: null,
    cult: players.filter((p) => p.role === 'cultLeader').map((p) => p.id),
    toughGuyDue: [],
    pendingInfo: {},
    pendingHunters: [],
    sentAway: null,
    silenced: null,
  }
  return {
    version: 1,
    setup,
    players,
    phase: { kind: 'deal', seat: 0 },
    rngState,
    log: [],
    internal,
  }
}

export function apply(state: GameState, action: GameAction): ApplyResult {
  const next = structuredClone(state)
  try {
    reduce(next, action)
    return { ok: true, state: next }
  } catch (error) {
    if (error instanceof ActionFailure) return { ok: false, error: error.code }
    throw error
  }
}

function reduce(state: GameState, action: GameAction): void {
  switch (action.type) {
    case 'drawCard':
      return drawCard(state, action.playerId, action.role, action.lovers)
    case 'redeal':
      return redeal(state)
    case 'seenRole':
      return seenRole(state, action.lovers)
    case 'startTurn':
      return startTurn(state, action.now)
    case 'act':
      return act(state, action.input)
    case 'pass':
      return pass(state)
    case 'endTurn':
      return endTurn(state, action.now)
    case 'continue':
      return continueGame(state, action.now)
    case 'hunterShoot':
      return hunterShoot(state, action.targetId, action.now)
    case 'voteOut':
      return voteOut(state, action.playerId, action.now)
    case 'voteTie':
      return voteTie(state, action.playerIds, action.now)
  }
}

function drawCard(state: GameState, playerId: PlayerId, role: RoleId, lovers: PlayerId[] | undefined): void {
  const phase = state.phase
  if (phase.kind !== 'deal' || state.setup.dealMode !== 'cards') fail('wrongPhase')
  if (playerId !== phase.seat) fail('notYourTurn')
  if (!state.setup.deck.includes(role)) fail('invalidTarget')
  const internal = internalOf(state)
  if (role === 'cupid') internal.dealtLovers = { cupidId: playerId, pair: requireLovers(state, lovers) }
  else if (lovers !== undefined) fail('notAllowed')
  const drawn = [...internal.drawn]
  drawn[playerId] = role
  const isLast = phase.seat === state.players.length - 1
  if (!isLast) {
    internal.drawn = drawn
    state.phase = { kind: 'deal', seat: phase.seat + 1 }
    return
  }
  const roles = drawn as RoleId[]
  if (!sameMultiset(roles, state.setup.deck)) fail('cardCountMismatch')
  internal.drawn = drawn
  state.players.forEach((player, seat) => {
    player.role = roles[seat]
    player.originalRole = roles[seat]
  })
  internal.cult = state.players.filter((p) => p.role === 'cultLeader').map((p) => p.id)
  if (internal.dealtLovers) linkLovers(state, internal.dealtLovers.cupidId, internal.dealtLovers.pair)
  internal.dealtLovers = null
  startNight(state, 1)
}

function redeal(state: GameState): void {
  if (state.phase.kind !== 'deal') fail('wrongPhase')
  const internal = internalOf(state)
  internal.drawn = state.players.map(() => null)
  internal.dealtLovers = null
  state.phase = { kind: 'deal', seat: 0 }
}

function requireLovers(state: GameState, lovers: PlayerId[] | undefined): [PlayerId, PlayerId] {
  if (!lovers || lovers.length !== 2 || lovers[0] === lovers[1] || !lovers.every((id) => state.players[id] !== undefined)) fail('invalidTarget')
  return [lovers[0], lovers[1]]
}

function linkLovers(state: GameState, cupidId: PlayerId, pair: [PlayerId, PlayerId]): void {
  const internal = internalOf(state)
  internal.lovers = pair
  addPendingInfo(internal, pair[0], { kind: 'lover', playerId: pair[1] })
  addPendingInfo(internal, pair[1], { kind: 'lover', playerId: pair[0] })
  state.log.push({ kind: 'nightAction', night: 1, playerId: cupidId, input: { kind: 'cupid', targetIds: pair } })
}

function seenRole(state: GameState, lovers: PlayerId[] | undefined): void {
  const phase = state.phase
  if (phase.kind !== 'deal' || state.setup.dealMode !== 'app') fail('wrongPhase')
  if (state.players[phase.seat].role === 'cupid') linkLovers(state, phase.seat, requireLovers(state, lovers))
  else if (lovers !== undefined) fail('notAllowed')
  if (phase.seat === state.players.length - 1) {
    startNight(state, 1)
    return
  }
  state.phase = { kind: 'deal', seat: phase.seat + 1 }
}

function deckHas(state: GameState, role: RoleId): boolean {
  return state.setup.deck.includes(role)
}

function deadTakeTurns(state: GameState): boolean {
  return deckHas(state, 'ghost') && !state.setup.settings.revealRoleOnDeath
}

function startNight(state: GameState, night: number): void {
  const internal = internalOf(state)
  const record = emptyNight()
  record.order = state.players.filter((p) => p.alive || p.role === 'ghost' || deadTakeTurns(state)).map((p) => p.id)
  record.wolfKillCount = internal.nextWolfKillCount
  record.wolvesCannotHunt = internal.nextWolvesCannotHunt
  internal.nextWolfKillCount = 1
  internal.nextWolvesCannotHunt = false
  internal.night = record
  internal.day = null
  internal.currentNight = night
  resetTurn(internal)
  state.phase = { kind: 'night', night, lap: 1, seat: record.order[0] }
}

function resetTurn(internal: Internal): void {
  internal.turn = { startedAt: null, acted: false, result: null }
}

function nightPhase(state: GameState) {
  const phase = state.phase
  if (phase.kind !== 'night') fail('wrongPhase')
  return phase
}

function startTurn(state: GameState, now: number): void {
  nightPhase(state)
  const internal = internalOf(state)
  if (internal.turn.startedAt !== null) return
  internal.turn.startedAt = now
}

function living(state: GameState): Player[] {
  return state.players.filter((p) => p.alive)
}

function livingPack(state: GameState): Player[] {
  return living(state).filter((p) => isPackRole(p.role))
}

function wolvesCanHunt(state: GameState, night: number): boolean {
  const internal = internalOf(state)
  if (night === 1 && !state.setup.settings.wolvesKillNight1) return false
  return !internal.night.wolvesCannotHunt
}

function allowedFor(state: GameState, player: Player, night: number, lap: 1 | 2): TurnInput['kind'][] {
  const internal = internalOf(state)
  if (!player.alive) {
    if (lap === 1 && player.role === 'ghost' && night > 1) return ['ghost']
    return ['deadCover']
  }
  if (lap === 2) {
    if (player.role === 'witch' && (!internal.witchHealUsed || !internal.witchPoisonUsed)) return ['witch']
    return ['cover']
  }
  const role = player.role
  if (isPackRole(role)) return wolvesCanHunt(state, night) ? ['wolfKill'] : ['cover']
  switch (role) {
    case 'seer':
      return ['seer']
    case 'auraSeer':
      return ['auraSeer']
    case 'sorceress':
      return ['sorceress']
    case 'bodyguard':
      return ['bodyguard']
    case 'oldHag':
      return ['oldHag']
    case 'spellcaster':
      return canCast(state, player) ? ['spellcaster'] : ['cover']
    case 'cultLeader':
      return ['cultLeader']
    case 'pi':
      return internal.piUsed ? ['cover'] : ['pi']
    case 'priest':
      return internal.priestUsed ? ['cover'] : ['priest']
    case 'troublemaker':
      return internal.troublemakerUsed ? ['cover'] : ['troublemaker']
    case 'hoodlum':
      return night === 1 ? ['hoodlum'] : ['cover']
    case 'doppelganger':
      return night === 1 ? ['doppelganger'] : ['cover']
    default:
      return ['cover']
  }
}

function canCast(state: GameState, caster: Player): boolean {
  const used = internalOf(state).spellcasterHistory
  return living(state).some((p) => p.id !== caster.id && !used.includes(p.id))
}

function infoFor(state: GameState, player: Player, night: number, lap: 1 | 2): TurnInfo[] {
  const internal = internalOf(state)
  const record = internal.night
  const info: TurnInfo[] = []
  if (player.alive && isPackRole(player.role)) {
    info.push({ kind: 'pack', playerIds: livingPack(state).map((p) => p.id) })
    if (lap === 1) {
      if (record.wolvesCannotHunt) info.push({ kind: 'wolvesCannotHunt' })
      if (wolvesCanHunt(state, night)) {
        info.push({ kind: 'wolfKillCount', count: record.wolfKillCount })
        info.push({ kind: 'wolfTaps', taps: record.wolfTaps.map((t) => ({ playerId: t.playerId, targetIds: [...t.targetIds] })) })
        info.push({ kind: 'wolfNotes', notes: record.wolfNotes.map((n) => ({ playerId: n.playerId, note: n.note })) })
      }
    }
  }
  if (player.alive && night === 1 && lap === 1) {
    if (player.role === 'minion') info.push({ kind: 'pack', playerIds: livingPack(state).map((p) => p.id) })
    if (player.role === 'mason') {
      const others = state.players.filter((p) => p.role === 'mason' && p.id !== player.id).map((p) => p.id)
      info.push({ kind: 'masons', playerIds: others })
    }
  }
  if (lap === 2 && player.alive && player.role === 'witch' && allowedFor(state, player, night, lap).includes('witch')) {
    info.push({ kind: 'witchVictims', playerIds: [...record.victims], canHeal: !internal.witchHealUsed, canPoison: !internal.witchPoisonUsed })
  }
  info.push(...(internal.pendingInfo[player.id] ?? []))
  return info
}

export function currentTurn(state: GameState): TurnView | null {
  const phase = state.phase
  if (phase.kind !== 'night') return null
  const internal = internalOf(state)
  const startedAt = internal.turn.startedAt
  return {
    ...turnFor(state, phase.seat, phase.lap)!,
    started: startedAt !== null,
    acted: internal.turn.acted,
    result: internal.turn.result,
    canEndAt: startedAt === null ? null : startedAt + state.setup.settings.minTurnSeconds * 1000,
  }
}

export function turnFor(state: GameState, playerId: PlayerId, lap: 1 | 2): TurnView | null {
  const phase = state.phase
  if (phase.kind !== 'night' || !internalOf(state).night.order.includes(playerId)) return null
  const player = state.players[playerId]
  return {
    playerId,
    night: phase.night,
    lap,
    role: player.role,
    allowed: allowedFor(state, player, phase.night, lap),
    info: infoFor(state, player, phase.night, lap),
    started: false,
    acted: false,
    result: null,
    canEndAt: null,
  }
}

export type PreviewResult = { ok: true; result: TurnResult } | { ok: false; error: ActionError }

export function previewAct(state: GameState, playerId: PlayerId, input: TurnInput, lap: 1 | 2): PreviewResult {
  const phase = state.phase
  if (phase.kind !== 'night' || !internalOf(state).night.order.includes(playerId)) return { ok: false, error: 'wrongPhase' }
  const trial = structuredClone(state)
  trial.phase = { ...phase, lap, seat: playerId }
  resetTurn(internalOf(trial))
  internalOf(trial).turn.startedAt = 0
  try {
    act(trial, input)
    return { ok: true, result: internalOf(trial).turn.result ?? { kind: 'none' } }
  } catch (error) {
    if (error instanceof ActionFailure) return { ok: false, error: error.code }
    throw error
  }
}

function requireLiving(state: GameState, id: PlayerId | null | undefined): Player {
  if (id === null || id === undefined) fail('invalidTarget')
  const player = state.players[id]
  if (!player || !player.alive) fail('invalidTarget')
  return player
}

function requireOther(state: GameState, actor: Player, id: PlayerId | null | undefined): Player {
  const target = requireLiving(state, id)
  if (target.id === actor.id) fail('invalidTarget')
  return target
}

function requireLetter(letter: string): string {
  if (!/^[a-z]$/i.test(letter)) fail('invalidTarget')
  return letter.toUpperCase()
}

function requireDistinctPair(state: GameState, ids: PlayerId[], actor: Player, allowSelf: boolean): [PlayerId, PlayerId] {
  if (ids.length !== 2 || ids[0] === ids[1]) fail('invalidTarget')
  for (const id of ids) {
    const target = requireLiving(state, id)
    if (!allowSelf && target.id === actor.id) fail('invalidTarget')
  }
  return [ids[0], ids[1]]
}

function validateNote(note: WolfNote | undefined): WolfNote | undefined {
  if (!note) return undefined
  if (note.kind === 'text') {
    const text = note.text.trim()
    if (text.length < 1 || text.length > 140) fail('notAllowed')
    return { kind: 'text', text }
  }
  return note
}

function addPendingInfo(internal: Internal, playerId: PlayerId, info: TurnInfo): void {
  internal.pendingInfo[playerId] = [...(internal.pendingInfo[playerId] ?? []), info]
}

function act(state: GameState, input: TurnInput): void {
  const phase = nightPhase(state)
  const internal = internalOf(state)
  const record = internal.night
  if (internal.turn.startedAt === null) fail('notYourTurn')
  if (internal.turn.acted) fail('alreadyActed')
  const actor = state.players[phase.seat]
  if (!allowedFor(state, actor, phase.night, phase.lap).includes(input.kind)) fail('notAllowed')
  let result: TurnResult = { kind: 'none' }
  let logged: TurnInput = input
  switch (input.kind) {
    case 'cover':
      requireOther(state, actor, input.targetId)
      break
    case 'deadCover':
      logged = { kind: 'deadCover', letter: requireLetter(input.letter) }
      break
    case 'ghost': {
      const letter = requireLetter(input.letter)
      record.ghostLetter = letter
      logged = { kind: 'ghost', letter }
      break
    }
    case 'wolfKill': {
      const ids = input.targetIds
      if (ids.length !== record.wolfKillCount || new Set(ids).size !== ids.length) fail('invalidTarget')
      for (const id of ids) {
        const target = requireLiving(state, id)
        if (isPackRole(target.role)) fail('invalidTarget')
      }
      const note = validateNote(input.note)
      record.wolfTaps.push({ playerId: actor.id, targetIds: [...ids] })
      if (note) record.wolfNotes.push({ playerId: actor.id, note })
      logged = note ? { kind: 'wolfKill', targetIds: [...ids], note } : { kind: 'wolfKill', targetIds: [...ids] }
      break
    }
    case 'seer': {
      const target = requireOther(state, actor, input.targetId)
      result = { kind: 'isWolf', targetId: target.id, isWolf: readsAsWolf(target.role) }
      break
    }
    case 'auraSeer': {
      const target = requireOther(state, actor, input.targetId)
      result = { kind: 'isSpecial', targetId: target.id, isSpecial: readsAsSpecial(target.role) }
      break
    }
    case 'sorceress': {
      const target = requireOther(state, actor, input.targetId)
      result = { kind: 'isSeer', targetId: target.id, isSeer: target.role === 'seer' }
      break
    }
    case 'pi': {
      if (input.targetId === null) break
      const target = requireLiving(state, input.targetId)
      internal.piUsed = true
      const checked = [target, ...livingNeighbours(state, target.id)]
      result = { kind: 'isWolf', targetId: target.id, isWolf: checked.some((p) => readsAsWolf(p.role)) }
      break
    }
    case 'bodyguard': {
      const target = requireLiving(state, input.targetId)
      if (internal.lastBodyguardTarget === target.id) fail('sameTargetTwice')
      record.bodyguardTarget = target.id
      break
    }
    case 'priest': {
      if (input.targetId === null) break
      const target = requireLiving(state, input.targetId)
      internal.priestUsed = true
      internal.blessed = target.id
      break
    }
    case 'witch': {
      if (input.heal && internal.witchHealUsed) fail('oneUseSpent')
      if (input.heal && record.victims.length === 0) fail('notAllowed')
      if (input.poisonTargetId !== null) {
        if (internal.witchPoisonUsed) fail('oneUseSpent')
        requireOther(state, actor, input.poisonTargetId)
      }
      if (input.heal) {
        internal.witchHealUsed = true
        record.witchHeal = true
      }
      if (input.poisonTargetId !== null) {
        internal.witchPoisonUsed = true
        record.witchPoison = input.poisonTargetId
      }
      break
    }
    case 'oldHag':
      record.sentAway = requireOther(state, actor, input.targetId).id
      break
    case 'spellcaster': {
      const target = requireOther(state, actor, input.targetId)
      if (internal.spellcasterHistory.includes(target.id)) fail('sameTargetTwice')
      internal.spellcasterHistory.push(target.id)
      record.silenced = target.id
      break
    }
    case 'troublemaker':
      if (input.use) {
        internal.troublemakerUsed = true
        record.troublemaker = true
      }
      break
    case 'hoodlum':
      internal.hoodlumTargets = requireDistinctPair(state, input.targetIds, actor, false)
      break
    case 'doppelganger':
      internal.doppelgangerTarget = requireOther(state, actor, input.targetId).id
      break
    case 'cultLeader': {
      const target = requireOther(state, actor, input.targetId)
      if (internal.cult.includes(target.id)) fail('invalidTarget')
      internal.cult.push(target.id)
      addPendingInfo(internal, target.id, { kind: 'inCult' })
      break
    }
  }
  internal.turn.acted = true
  internal.turn.result = result
  state.log.push({ kind: 'nightAction', night: phase.night, playerId: actor.id, input: logged })
}

function pass(state: GameState): void {
  nightPhase(state)
  const internal = internalOf(state)
  if (internal.turn.startedAt === null) fail('notYourTurn')
  if (internal.turn.acted) fail('alreadyActed')
  internal.turn.acted = true
  internal.turn.result = { kind: 'none' }
}

function livingNeighbours(state: GameState, id: PlayerId): Player[] {
  const count = state.players.length
  const found: Player[] = []
  for (const step of [-1, 1]) {
    for (let offset = 1; offset < count; offset++) {
      const candidate = state.players[(id + step * offset + count * count) % count]
      if (candidate.alive && candidate.id !== id) {
        if (!found.includes(candidate)) found.push(candidate)
        break
      }
    }
  }
  return found
}

function endTurn(state: GameState, now: number): void {
  const phase = nightPhase(state)
  const internal = internalOf(state)
  const turn = internal.turn
  if (turn.startedAt === null) fail('notYourTurn')
  if (!turn.acted) fail('notActed')
  if (now < turn.startedAt + state.setup.settings.minTurnSeconds * 1000) fail('tooSoon')
  delete internal.pendingInfo[phase.seat]
  resetTurn(internal)
  const order = internal.night.order
  const index = order.indexOf(phase.seat)
  if (index < order.length - 1) {
    state.phase = { ...phase, seat: order[index + 1] }
    return
  }
  if (phase.lap === 1) {
    internal.night.victims = pickVictims(state)
    if (deckHas(state, 'witch')) {
      state.phase = { kind: 'night', night: phase.night, lap: 2, seat: order[0] }
      return
    }
  }
  dawn(state, phase.night)
}

function pickVictims(state: GameState): PlayerId[] {
  const record = internalOf(state).night
  const counts = new Map<PlayerId, number>()
  for (const tap of record.wolfTaps) {
    for (const id of tap.targetIds) counts.set(id, (counts.get(id) ?? 0) + 1)
  }
  if (counts.size === 0) return []
  const [shuffled, rngState] = shuffle([...counts.keys()].sort((a, b) => a - b), state.rngState)
  state.rngState = rngState
  const ranked = shuffled.sort((a, b) => (counts.get(b) ?? 0) - (counts.get(a) ?? 0))
  return ranked.slice(0, record.wolfKillCount)
}

type DeathBatch = { deaths: Death[]; night: number | null; day: number | null }

function kill(state: GameState, batch: DeathBatch, id: PlayerId, cause: DeathCause): void {
  const player = state.players[id]
  if (!player.alive) return
  const internal = internalOf(state)
  player.alive = false
  const showRole = state.setup.settings.revealRoleOnDeath || player.role === 'hunter'
  if (showRole) player.revealed = true
  const death: Death = { playerId: id, cause, role: showRole ? player.role : null }
  batch.deaths.push(death)
  state.log.push({ kind: 'death', night: batch.night, day: batch.day, death })
  if (player.role === 'wolfCub') internal.nextWolfKillCount = 2
  if (player.role === 'hunter') internal.pendingHunters.push(id)
  const lovers = internal.lovers
  if (lovers && lovers.includes(id)) {
    const partner = lovers[0] === id ? lovers[1] : lovers[0]
    kill(state, batch, partner, 'lover')
  }
}

function afterDeaths(state: GameState): void {
  const internal = internalOf(state)
  const seerAlive = state.players.some((p) => p.alive && p.role === 'seer')
  if (!seerAlive) {
    const apprentice = state.players.find((p) => p.alive && p.role === 'apprenticeSeer')
    if (apprentice && state.players.some((p) => !p.alive && p.role === 'seer')) {
      changeRole(state, apprentice, 'seer')
    }
  }
  const pick = internal.doppelgangerTarget
  if (pick !== null && !state.players[pick].alive) {
    const doppel = state.players.find((p) => p.alive && p.role === 'doppelganger')
    if (doppel) {
      changeRole(state, doppel, state.players[pick].role)
      addPendingInfo(internal, doppel.id, { kind: 'becameRole', role: doppel.role })
    }
  }
  internal.pendingHunters.sort((a, b) => a - b)
}

function changeRole(state: GameState, player: Player, to: RoleId): void {
  const from = player.role
  player.role = to
  state.log.push({ kind: 'roleChange', playerId: player.id, from, to })
  if (to === 'cultLeader' && !internalOf(state).cult.includes(player.id)) internalOf(state).cult.push(player.id)
}

function dawn(state: GameState, night: number): void {
  const internal = internalOf(state)
  const record = internal.night
  const batch: DeathBatch = { deaths: [], night, day: null }
  const saved = new Set<PlayerId>()
  for (const id of record.victims) {
    if (record.bodyguardTarget === id) {
      saved.add(id)
      state.log.push({ kind: 'saved', night, playerId: id, by: 'bodyguard' })
    } else if (internal.blessed === id) {
      saved.add(id)
      internal.blessed = null
      state.log.push({ kind: 'saved', night, playerId: id, by: 'priest' })
    }
  }
  if (record.witchHeal) {
    for (const id of record.victims) {
      if (saved.has(id)) continue
      saved.add(id)
      state.log.push({ kind: 'saved', night, playerId: id, by: 'witch' })
    }
  }
  if (record.witchPoison !== null) kill(state, batch, record.witchPoison, 'poison')
  for (const id of record.victims) {
    if (saved.has(id)) continue
    const victim = state.players[id]
    if (!victim.alive) continue
    if (victim.role === 'cursed') {
      victim.role = 'werewolf'
      state.log.push({ kind: 'converted', night, playerId: id })
    } else if (victim.role === 'toughGuy') {
      internal.toughGuyDue.push({ playerId: id, night: night + 1 })
    } else if (victim.role === 'diseased') {
      kill(state, batch, id, 'wolves')
      internal.nextWolvesCannotHunt = true
    } else {
      kill(state, batch, id, 'wolves')
    }
  }
  for (const due of internal.toughGuyDue.filter((d) => d.night === night)) kill(state, batch, due.playerId, 'toughGuy')
  internal.toughGuyDue = internal.toughGuyDue.filter((d) => d.night !== night)
  if (night === internal.initialPackSize + 1) {
    for (const p of state.players.filter((p) => p.alive && p.role === 'oldMan')) kill(state, batch, p.id, 'oldMan')
  }
  if (night === 1) {
    for (const p of state.players.filter((p) => p.alive && p.role === 'ghost')) kill(state, batch, p.id, 'ghost')
  }
  afterDeaths(state)
  internal.lastBodyguardTarget = record.bodyguardTarget
  internal.nextEliminations = record.troublemaker ? 2 : 1
  internal.sentAway = record.sentAway
  internal.silenced = record.silenced
  const news: MorningNews = {
    night,
    deaths: [...batch.deaths].sort((a, b) => a.playerId - b.playerId),
    sentAway: record.sentAway,
    silenced: record.silenced,
    ghostLetter: record.ghostLetter,
    wolvesCannotHuntTonight: internal.nextWolvesCannotHunt,
  }
  const result = internal.pendingHunters.length > 0 ? null : checkWin(state)
  if (result) {
    state.phase = { kind: 'over', result }
    return
  }
  state.phase = { kind: 'morning', news }
}

function continueGame(state: GameState, now: number): void {
  const phase = state.phase
  if (phase.kind === 'morning') {
    if (startHunter(state, 'day')) return
    enterDay(state, phase.news.night, now)
    return
  }
  if (phase.kind === 'princeSaved') {
    afterVote(state)
    return
  }
  fail('wrongPhase')
}

function startHunter(state: GameState, then: 'day' | 'night' | 'afterVote'): boolean {
  const internal = internalOf(state)
  const hunterId = internal.pendingHunters[0]
  if (hunterId === undefined) return false
  state.phase = { kind: 'hunter', hunterId, then }
  return true
}

function enterDay(state: GameState, day: number, now: number): void {
  const internal = internalOf(state)
  const record: DayRecord = {
    day,
    eliminationsLeft: internal.nextEliminations,
    endsAt: now + state.setup.settings.dayTimerSeconds * 1000,
  }
  internal.day = record
  state.phase = { kind: 'day', ...record }
}

function currentDay(state: GameState): DayRecord {
  const day = internalOf(state).day
  if (!day) fail('wrongPhase')
  return day
}

function hunterShoot(state: GameState, targetId: PlayerId | null, now: number): void {
  const phase = state.phase
  if (phase.kind !== 'hunter') fail('wrongPhase')
  if (targetId !== null) requireLiving(state, targetId)
  const internal = internalOf(state)
  internal.pendingHunters.shift()
  const day = internal.day
  const batch: DeathBatch = {
    deaths: [],
    night: phase.then === 'day' ? internalOf(state).currentNight : null,
    day: phase.then === 'afterVote' && day ? day.day : null,
  }
  if (targetId !== null) kill(state, batch, targetId, 'hunter')
  afterDeaths(state)
  if (startHunter(state, phase.then)) return
  const result = checkWin(state)
  if (result) {
    state.phase = { kind: 'over', result }
    return
  }
  if (phase.then === 'day') {
    enterDay(state, internalOf(state).currentNight, now)
    return
  }
  afterVote(state)
}

function voteOut(state: GameState, playerId: PlayerId | null, _now: number): void {
  if (state.phase.kind !== 'day') fail('wrongPhase')
  const internal = internalOf(state)
  const day = currentDay(state)
  if (playerId === null) {
    day.eliminationsLeft -= 1
    afterVote(state)
    return
  }
  const target = requireLiving(state, playerId)
  day.eliminationsLeft -= 1
  if (target.role === 'prince' && !internal.princeUsed) {
    internal.princeUsed = true
    target.revealed = true
    state.phase = { kind: 'princeSaved', princeId: target.id }
    return
  }
  if (target.role === 'tanner') {
    const batch: DeathBatch = { deaths: [], night: null, day: day.day }
    kill(state, batch, target.id, 'vote')
    state.phase = { kind: 'over', result: { winner: 'tanner', winningPlayerIds: [target.id], sideWinnerIds: [] } }
    return
  }
  const batch: DeathBatch = { deaths: [], night: null, day: day.day }
  kill(state, batch, target.id, 'vote')
  afterDeaths(state)
  if (startHunter(state, 'afterVote')) return
  const result = checkWin(state)
  if (result) {
    state.phase = { kind: 'over', result }
    return
  }
  afterVote(state)
}

function voteTie(state: GameState, playerIds: PlayerId[], now: number): void {
  if (state.phase.kind !== 'day') fail('wrongPhase')
  const ids = [...new Set(playerIds)].sort((a, b) => a - b)
  if (ids.length < 2) fail('invalidTarget')
  for (const id of ids) requireLiving(state, id)
  const [value, rngState] = nextRandom(state.rngState)
  state.rngState = rngState
  const picked = ids[Math.floor(value * ids.length)]
  state.log.push({ kind: 'tieBreak', day: currentDay(state).day, playerIds: ids, picked })
  voteOut(state, picked, now)
}

function afterVote(state: GameState): void {
  const day = currentDay(state)
  if (day.eliminationsLeft > 0) {
    state.phase = { kind: 'day', ...day }
    return
  }
  startNight(state, day.day + 1)
}

function checkWin(state: GameState): GameResult | null {
  const internal = internalOf(state)
  const alive = living(state)
  const lovers = internal.lovers
  if (lovers && alive.length === 2 && lovers.every((id) => state.players[id].alive)) {
    const [a, b] = lovers.map((id) => teamOf(state.players[id].role))
    if (a !== b) return { winner: 'lovers', winningPlayerIds: [...lovers].sort((x, y) => x - y), sideWinnerIds: [] }
  }
  const leader = alive.find((p) => p.role === 'cultLeader')
  if (leader && alive.every((p) => internal.cult.includes(p.id))) {
    return { winner: 'cult', winningPlayerIds: [leader.id], sideWinnerIds: [] }
  }
  const pack = livingPack(state)
  if (pack.length === 0) {
    return teamWin(state, 'village', state.players.filter((p) => teamOf(p.role) === 'village').map((p) => p.id))
  }
  if (pack.length >= alive.length - pack.length) {
    const loneWolfWins = pack.length === 1 && pack[0].role === 'loneWolf'
    const winners = state.players
      .filter((p) => teamOf(p.role) === 'wolves')
      .filter((p) => p.role !== 'loneWolf' || loneWolfWins)
      .map((p) => p.id)
    return teamWin(state, 'wolves', winners)
  }
  return null
}

function teamWin(state: GameState, winner: 'village' | 'wolves', winningPlayerIds: PlayerId[]): GameResult {
  const internal = internalOf(state)
  const sideWinnerIds: PlayerId[] = []
  const targets = internal.hoodlumTargets
  const hoodlum = state.players.find((p) => p.role === 'hoodlum' && p.alive)
  if (hoodlum && targets && targets.every((id) => !state.players[id].alive)) sideWinnerIds.push(hoodlum.id)
  return { winner, winningPlayerIds: [...winningPlayerIds].sort((a, b) => a - b), sideWinnerIds }
}
