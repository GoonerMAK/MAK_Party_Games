import { apply, createGame, currentTurn, DEFAULT_SETTINGS } from '../engine'
import type {
  ApplyResult,
  DealMode,
  GameAction,
  GameResult,
  GameSetup,
  GameState,
  MorningNews,
  PlayerId,
  RoleId,
  Settings,
  TurnInput,
  TurnView,
  WolfNote,
} from '../types'

export const NAMES = [
  'Ann', 'Ben', 'Cal', 'Dee', 'Eve', 'Fay', 'Gus', 'Hal', 'Ivy', 'Jon',
  'Kim', 'Lou', 'Max', 'Ned', 'Oli', 'Pam', 'Quin', 'Rex', 'Sam', 'Tia',
]

export type Ref = PlayerId | RoleId | `${RoleId}#${number}`
export type Resolve = (ref: Ref) => PlayerId
export type Spec = TurnInput | ((id: Resolve) => TurnInput)
export type NightKey = Ref | 'pack'
export type Acts = [NightKey, Spec][]

export type Step =
  | { type: 'night'; acts: Acts; lap2: Acts }
  | { type: 'continue' }
  | { type: 'vote'; target: Ref | null }
  | { type: 'shoot'; target: Ref }
  | { type: 'news'; expected: (id: Resolve) => Partial<MorningNews> }

export type SetupOptions = {
  names?: string[]
  settings?: Partial<Settings>
  dealMode?: DealMode
  seed?: number
  lovers?: [Ref, Ref]
}

export function makeSetup(deck: RoleId[], opts: SetupOptions = {}): GameSetup {
  return {
    playerNames: opts.names ?? NAMES.slice(0, deck.length),
    deck,
    settings: { ...DEFAULT_SETTINGS, ...opts.settings },
    dealMode: opts.dealMode ?? 'app',
    seed: opts.seed ?? 42,
  }
}

export function resolveRef(state: GameState, ref: Ref): PlayerId {
  if (typeof ref === 'number') return ref
  const [role, nth] = ref.split('#')
  const holders = state.players.filter((p) => p.originalRole === role)
  if (nth === undefined) {
    if (holders.length !== 1) throw new Error(`ref ${ref} matches ${holders.length} players`)
    return holders[0].id
  }
  const holder = holders[Number(nth)]
  if (!holder) throw new Error(`ref ${ref} matches no player`)
  return holder.id
}

export function expectOk(result: ApplyResult): GameState {
  if (!result.ok) throw new Error(`expected ok, got ${result.error}`)
  return result.state
}

export const kill = (...refs: Ref[]): Spec => (id) => ({ kind: 'wolfKill', targetIds: refs.map(id) })
export const killWithNote = (note: WolfNote, ...refs: Ref[]): Spec => (id) => ({
  kind: 'wolfKill',
  targetIds: refs.map(id),
  note,
})
export const cover = (ref: Ref): Spec => (id) => ({ kind: 'cover', targetId: id(ref) })
export const see = (ref: Ref): Spec => (id) => ({ kind: 'seer', targetId: id(ref) })
export const aura = (ref: Ref): Spec => (id) => ({ kind: 'auraSeer', targetId: id(ref) })
export const sorc = (ref: Ref): Spec => (id) => ({ kind: 'sorceress', targetId: id(ref) })
export const pi = (ref: Ref | null): Spec => (id) => ({ kind: 'pi', targetId: ref === null ? null : id(ref) })
export const guard = (ref: Ref): Spec => (id) => ({ kind: 'bodyguard', targetId: id(ref) })
export const bless = (ref: Ref | null): Spec => (id) => ({ kind: 'priest', targetId: ref === null ? null : id(ref) })
export const witch = (heal: boolean, poison: Ref | null = null): Spec => (id) => ({
  kind: 'witch',
  heal,
  poisonTargetId: poison === null ? null : id(poison),
})
export const hag = (ref: Ref): Spec => (id) => ({ kind: 'oldHag', targetId: id(ref) })
export const spell = (ref: Ref): Spec => (id) => ({ kind: 'spellcaster', targetId: id(ref) })
export const trouble = (use: boolean): Spec => ({ kind: 'troublemaker', use })
export const cupid = (a: Ref, b: Ref): Spec => (id) => ({ kind: 'cupid', targetIds: [id(a), id(b)] })
export const hood = (a: Ref, b: Ref): Spec => (id) => ({ kind: 'hoodlum', targetIds: [id(a), id(b)] })
export const dopp = (ref: Ref): Spec => (id) => ({ kind: 'doppelganger', targetId: id(ref) })
export const cult = (ref: Ref): Spec => (id) => ({ kind: 'cultLeader', targetId: id(ref) })
export const ghost = (letter: string): Spec => ({ kind: 'ghost', letter })
export const dead = (letter: string): Spec => ({ kind: 'deadCover', letter })

export const night = (acts: Acts = [], lap2: Acts = []): Step => ({ type: 'night', acts, lap2 })
export const C: Step = { type: 'continue' }
export const vote = (target: Ref | null): Step => ({ type: 'vote', target })
export const shoot = (target: Ref): Step => ({ type: 'shoot', target })
export const news = (expected: (id: Resolve) => Partial<MorningNews>): Step => ({ type: 'news', expected })

export class Game {
  state: GameState
  now = 1_000_000
  turns: { night: number; lap: 1 | 2; playerId: PlayerId }[] = []

  constructor(setup: GameSetup) {
    this.state = createGame(setup)
  }

  static start(deck: RoleId[], opts: SetupOptions = {}): Game {
    const game = new Game(makeSetup(deck, opts))
    game.deal(opts.lovers)
    return game
  }

  static cards(deck: RoleId[], opts: SetupOptions = {}): Game {
    return Game.start(deck, { ...opts, dealMode: 'cards' })
  }

  get minTurnMs(): number {
    return this.state.setup.settings.minTurnSeconds * 1000
  }

  id: Resolve = (ref) => resolveRef(this.state, ref)

  player(ref: Ref) {
    return this.state.players[this.id(ref)]
  }

  try(action: GameAction): ApplyResult {
    const result = apply(this.state, action)
    if (result.ok) this.state = result.state
    return result
  }

  do(action: GameAction): GameState {
    const result = this.try(action)
    if (!result.ok) {
      throw new Error(`${JSON.stringify(action)} failed: ${result.error} in ${JSON.stringify(this.state.phase)}`)
    }
    return this.state
  }

  deal(loverRefs?: [Ref, Ref]): void {
    const count = this.state.players.length
    const pair: [PlayerId, PlayerId] | undefined = loverRefs && [this.id(loverRefs[0]), this.id(loverRefs[1])]
    for (let seat = 0; seat < count; seat++) {
      const lovers = this.state.players[seat].role === 'cupid' ? pair : undefined
      if (this.state.setup.dealMode === 'app') this.do(lovers ? { type: 'seenRole', lovers } : { type: 'seenRole' })
      else this.do(lovers ? { type: 'drawCard', playerId: seat, role: this.state.setup.deck[seat], lovers } : { type: 'drawCard', playerId: seat, role: this.state.setup.deck[seat] })
    }
  }

  view(): TurnView {
    const view = currentTurn(this.state)
    if (!view) throw new Error(`no turn in ${JSON.stringify(this.state.phase)}`)
    return view
  }

  input(spec: Spec): TurnInput {
    return typeof spec === 'function' ? spec(this.id) : spec
  }

  begin(): void {
    this.do({ type: 'startTurn', now: this.now })
  }

  act(spec: Spec): ApplyResult {
    return this.try({ type: 'act', input: this.input(spec) })
  }

  finish(): void {
    this.now += this.minTurnMs
    this.do({ type: 'endTurn', now: this.now })
    this.now += 1
  }

  turn(spec?: Spec): TurnView {
    const before = this.view()
    this.turns.push({ night: before.night, lap: before.lap, playerId: before.playerId })
    this.begin()
    if (spec) this.do({ type: 'act', input: this.input(spec) })
    else this.actDefault(before)
    const after = this.view()
    this.finish()
    return after
  }

  private actDefault(view: TurnView): void {
    const others = this.state.players.filter((p) => p.alive && p.id !== view.playerId).map((p) => p.id)
    const firstOk = (make: (target: PlayerId) => TurnInput) => {
      for (const target of others) {
        if (this.try({ type: 'act', input: make(target) }).ok) return
      }
      throw new Error(`no default target worked for player ${view.playerId} (${view.allowed.join(',')})`)
    }
    const kind = view.allowed[0]
    switch (kind) {
      case 'cover':
        return firstOk((targetId) => ({ kind: 'cover', targetId }))
      case 'seer':
        return firstOk((targetId) => ({ kind: 'seer', targetId }))
      case 'auraSeer':
        return firstOk((targetId) => ({ kind: 'auraSeer', targetId }))
      case 'sorceress':
        return firstOk((targetId) => ({ kind: 'sorceress', targetId }))
      case 'oldHag':
        return firstOk((targetId) => ({ kind: 'oldHag', targetId }))
      case 'spellcaster':
        return firstOk((targetId) => ({ kind: 'spellcaster', targetId }))
      case 'deadCover':
        this.do({ type: 'act', input: { kind: 'deadCover', letter: 'A' } })
        return
      case 'ghost':
        this.do({ type: 'act', input: { kind: 'ghost', letter: 'A' } })
        return
      case 'pi':
        this.do({ type: 'act', input: { kind: 'pi', targetId: null } })
        return
      case 'priest':
        this.do({ type: 'act', input: { kind: 'priest', targetId: null } })
        return
      case 'troublemaker':
        this.do({ type: 'act', input: { kind: 'troublemaker', use: false } })
        return
      case 'witch':
        this.do({ type: 'act', input: { kind: 'witch', heal: false, poisonTargetId: null } })
        return
      default:
        throw new Error(`night ${view.night} lap ${view.lap}: no script for player ${view.playerId} (${kind})`)
    }
  }

  private specMap(acts: Acts): Map<string, Spec> {
    const map = new Map<string, Spec>()
    for (const [key, spec] of acts) map.set(key === 'pack' ? 'pack' : String(this.id(key)), spec)
    return map
  }

  private specFor(view: TurnView, map: Map<string, Spec>): string | undefined {
    if (map.has(String(view.playerId))) return String(view.playerId)
    if (view.allowed[0] === 'wolfKill' && map.has('pack')) return 'pack'
    return undefined
  }

  playNight(acts: Acts = [], lap2: Acts = []): void {
    const phase = this.state.phase
    if (phase.kind !== 'night') throw new Error(`expected night, got ${phase.kind}`)
    const nightNumber = phase.night
    const maps = { 1: this.specMap(acts), 2: this.specMap(lap2) }
    const used = new Set<string>()
    while (this.state.phase.kind === 'night' && this.state.phase.night === nightNumber) {
      const view = this.view()
      const key = this.specFor(view, maps[view.lap])
      if (key) used.add(`${view.lap}:${key}`)
      this.turn(key ? maps[view.lap].get(key) : undefined)
    }
    for (const lap of [1, 2] as const) {
      for (const key of maps[lap].keys()) {
        if (!used.has(`${lap}:${key}`)) throw new Error(`night ${nightNumber} lap ${lap}: script for ${key} never used`)
      }
    }
  }

  until(target: Ref, opts: { lap?: 1 | 2; acts?: Acts } = {}): TurnView {
    const lap = opts.lap ?? 1
    const map = this.specMap(opts.acts ?? [])
    const targetId = this.id(target)
    for (;;) {
      const view = this.view()
      if (view.playerId === targetId && view.lap === lap) return view
      const key = view.lap === 1 ? this.specFor(view, map) : undefined
      this.turn(key ? map.get(key) : undefined)
    }
  }

  cont(): void {
    this.do({ type: 'continue', now: this.now })
    this.now += 1
  }

  vote(target: Ref | null): void {
    this.do({ type: 'voteOut', playerId: target === null ? null : this.id(target), now: this.now })
    this.now += 1
  }

  shoot(target: Ref): void {
    this.do({ type: 'hunterShoot', targetId: this.id(target), now: this.now })
    this.now += 1
  }

  news(): MorningNews {
    const phase = this.state.phase
    if (phase.kind !== 'morning') throw new Error(`expected morning, got ${phase.kind}`)
    return phase.news
  }

  run(steps: Step[]): void {
    steps.forEach((step, index) => {
      if (this.state.phase.kind === 'over') {
        if (step.type === 'continue') return
        throw new Error(`game over before step ${index} (${step.type})`)
      }
      switch (step.type) {
        case 'night':
          return this.playNight(step.acts, step.lap2)
        case 'continue':
          return this.cont()
        case 'vote':
          return this.vote(step.target)
        case 'shoot':
          return this.shoot(step.target)
        case 'news': {
          const expected = step.expected(this.id)
          const actual = this.news()
          for (const key of Object.keys(expected) as (keyof MorningNews)[]) {
            if (JSON.stringify(actual[key]) !== JSON.stringify(expected[key])) {
              throw new Error(`news.${key}: expected ${JSON.stringify(expected[key])}, got ${JSON.stringify(actual[key])}`)
            }
          }
          return
        }
      }
    })
    while (this.state.phase.kind === 'morning') this.cont()
  }

  result(): GameResult {
    const phase = this.state.phase
    if (phase.kind !== 'over') throw new Error(`expected game over, got ${JSON.stringify(phase)}`)
    return phase.result
  }

  deaths(): [PlayerId, string][] {
    return this.state.log.flatMap((entry) =>
      entry.kind === 'death' ? [[entry.death.playerId, entry.death.cause] as [PlayerId, string]] : [],
    )
  }

  nextNight(acts: Acts = [], lap2: Acts = []): void {
    this.playNight(acts, lap2)
    this.cont()
    while (this.state.phase.kind === 'day') this.vote(null)
  }
}
