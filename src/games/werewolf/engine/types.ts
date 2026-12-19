export type RoleId =
  | 'villager'
  | 'seer'
  | 'apprenticeSeer'
  | 'auraSeer'
  | 'pi'
  | 'bodyguard'
  | 'priest'
  | 'witch'
  | 'hunter'
  | 'mason'
  | 'troublemaker'
  | 'oldHag'
  | 'spellcaster'
  | 'toughGuy'
  | 'diseased'
  | 'prince'
  | 'mayor'
  | 'villageIdiot'
  | 'pacifist'
  | 'ghost'
  | 'oldMan'
  | 'lycan'
  | 'cursed'
  | 'cupid'
  | 'werewolf'
  | 'wolfCub'
  | 'loneWolf'
  | 'minion'
  | 'sorceress'
  | 'tanner'
  | 'doppelganger'
  | 'hoodlum'
  | 'cultLeader'

export type Team = 'village' | 'wolves' | 'alone'

export type RoleInfo = {
  id: RoleId
  name: string
  team: Team
  weight: number
  maxCount: number
  description: string
}

export type Settings = {
  wolvesKillNight1: boolean
  revealRoleOnDeath: boolean
  readAloud: boolean
  minTurnSeconds: number
  dayTimerSeconds: number
}

export type DealMode = 'app' | 'cards'

export type GameSetup = {
  playerNames: string[]
  deck: RoleId[]
  settings: Settings
  dealMode: DealMode
  seed: number
}

export type DeckError =
  | { kind: 'playerCount'; min: number; max: number; actual: number }
  | { kind: 'deckSize'; players: number; deck: number }
  | { kind: 'tooMany'; role: RoleId; max: number; actual: number }
  | { kind: 'noWolves' }
  | { kind: 'tooManyWolves'; wolves: number; others: number }
  | { kind: 'badSetting'; setting: 'minTurnSeconds' | 'dayTimerSeconds'; min: number; max: number }
  | { kind: 'duplicateName'; name: string }
  | { kind: 'emptyName'; seat: number }

export type PlayerId = number

export type Player = {
  id: PlayerId
  name: string
  role: RoleId
  originalRole: RoleId
  alive: boolean
  revealed: boolean
}

export type WolfNote =
  | { kind: 'preset'; preset: WolfNotePreset; targetId?: PlayerId }
  | { kind: 'text'; text: string }

export type WolfNotePreset = 'kill' | 'notThem' | 'iAmSuspected' | 'seerMightBe' | 'followMyPick'

export type TurnInput =
  | { kind: 'cover'; targetId: PlayerId }
  | { kind: 'deadCover'; letter: string }
  | { kind: 'ghost'; letter: string }
  | { kind: 'wolfKill'; targetIds: PlayerId[]; note?: WolfNote }
  | { kind: 'seer'; targetId: PlayerId }
  | { kind: 'auraSeer'; targetId: PlayerId }
  | { kind: 'pi'; targetId: PlayerId | null }
  | { kind: 'sorceress'; targetId: PlayerId }
  | { kind: 'bodyguard'; targetId: PlayerId }
  | { kind: 'priest'; targetId: PlayerId | null }
  | { kind: 'witch'; heal: boolean; poisonTargetId: PlayerId | null }
  | { kind: 'oldHag'; targetId: PlayerId }
  | { kind: 'spellcaster'; targetId: PlayerId }
  | { kind: 'troublemaker'; use: boolean }
  | { kind: 'cupid'; targetIds: [PlayerId, PlayerId] }
  | { kind: 'hoodlum'; targetIds: [PlayerId, PlayerId] }
  | { kind: 'doppelganger'; targetId: PlayerId }
  | { kind: 'cultLeader'; targetId: PlayerId }

export type TurnResult =
  | { kind: 'isWolf'; targetId: PlayerId; isWolf: boolean }
  | { kind: 'isSpecial'; targetId: PlayerId; isSpecial: boolean }
  | { kind: 'isSeer'; targetId: PlayerId; isSeer: boolean }
  | { kind: 'none' }

export type TurnInfo =
  | { kind: 'pack'; playerIds: PlayerId[] }
  | { kind: 'masons'; playerIds: PlayerId[] }
  | { kind: 'lover'; playerId: PlayerId }
  | { kind: 'wolfTaps'; taps: { playerId: PlayerId; targetIds: PlayerId[] }[] }
  | { kind: 'wolfNotes'; notes: { playerId: PlayerId; note: WolfNote }[] }
  | { kind: 'wolfKillCount'; count: number }
  | { kind: 'wolvesCannotHunt' }
  | { kind: 'witchVictims'; playerIds: PlayerId[]; canHeal: boolean; canPoison: boolean }
  | { kind: 'becameRole'; role: RoleId }
  | { kind: 'inCult' }

export type TurnView = {
  playerId: PlayerId
  night: number
  lap: 1 | 2
  role: RoleId
  allowed: TurnInput['kind'][]
  info: TurnInfo[]
  started: boolean
  acted: boolean
  result: TurnResult | null
  canEndAt: number | null
}

export type DeathCause = 'wolves' | 'poison' | 'vote' | 'hunter' | 'lover' | 'toughGuy' | 'oldMan' | 'ghost'

export type Death = { playerId: PlayerId; cause: DeathCause; role: RoleId | null }

export type MorningNews = {
  night: number
  deaths: Death[]
  sentAway: PlayerId | null
  silenced: PlayerId | null
  ghostLetter: string | null
  wolvesCannotHuntTonight: boolean
}

export type Phase =
  | { kind: 'deal'; seat: number }
  | { kind: 'night'; night: number; lap: 1 | 2; seat: number }
  | { kind: 'morning'; news: MorningNews }
  | { kind: 'hunter'; hunterId: PlayerId; then: 'day' | 'night' | 'afterVote' }
  | { kind: 'day'; day: number; eliminationsLeft: number; endsAt: number }
  | { kind: 'princeSaved'; princeId: PlayerId }
  | { kind: 'over'; result: GameResult }

export type Winner = 'village' | 'wolves' | 'tanner' | 'cult' | 'lovers'

export type GameResult = {
  winner: Winner
  winningPlayerIds: PlayerId[]
  sideWinnerIds: PlayerId[]
}

export type LogEntry =
  | { kind: 'nightAction'; night: number; playerId: PlayerId; input: TurnInput }
  | { kind: 'death'; night: number | null; day: number | null; death: Death }
  | { kind: 'saved'; night: number; playerId: PlayerId; by: 'bodyguard' | 'priest' | 'witch' }
  | { kind: 'converted'; night: number; playerId: PlayerId }
  | { kind: 'roleChange'; playerId: PlayerId; from: RoleId; to: RoleId }
  | { kind: 'tieBreak'; day: number; playerIds: PlayerId[]; picked: PlayerId }

export type GameState = {
  version: 1
  setup: GameSetup
  players: Player[]
  phase: Phase
  rngState: number
  log: LogEntry[]
  internal: unknown
}

export type GameAction =
  | { type: 'drawCard'; playerId: PlayerId; role: RoleId; lovers?: [PlayerId, PlayerId] }
  | { type: 'redeal' }
  | { type: 'seenRole'; lovers?: [PlayerId, PlayerId] }
  | { type: 'startTurn'; now: number }
  | { type: 'act'; input: TurnInput }
  | { type: 'pass' }
  | { type: 'endTurn'; now: number }
  | { type: 'continue'; now: number }
  | { type: 'hunterShoot'; targetId: PlayerId | null; now: number }
  | { type: 'voteOut'; playerId: PlayerId | null; now: number }
  | { type: 'voteTie'; playerIds: PlayerId[]; now: number }

export type ActionError =
  | 'wrongPhase'
  | 'notYourTurn'
  | 'notAllowed'
  | 'invalidTarget'
  | 'tooSoon'
  | 'alreadyActed'
  | 'notActed'
  | 'oneUseSpent'
  | 'sameTargetTwice'
  | 'cardCountMismatch'

export type ApplyResult = { ok: true; state: GameState } | { ok: false; error: ActionError }
