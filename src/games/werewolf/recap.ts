import { describeTie } from './announcements'
import { readsAsSpecial, readsAsWolf } from './engine/engine'
import { ROLES } from './engine/roles'
import type { DeathCause, LogEntry, Player, PlayerId, RoleId, TurnInput } from './engine/types'

export type RecapRound = { title: string; lines: string[] }

export type CoverTaps = { title: string; lines: string[] }

type Tracker = { roles: RoleId[]; alive: boolean[] }

type WolfPick = { wolf: string; targetIds: PlayerId[] }

type RoundDraft = RecapRound & { wolfPicks: WolfPick[]; wolfAt: number }

const DEATH_TEXT: Record<DeathCause, string> = {
  wolves: 'was killed by the wolves',
  poison: 'died',
  vote: 'was voted out',
  hunter: 'was shot by the Hunter',
  lover: 'died of a broken heart',
  toughGuy: 'died of their wounds',
  oldMan: 'died of old age',
  ghost: 'faded away as the Ghost',
}

const NOBODY_DIED = 'Nobody died last night.'

const SAVED_BY: Record<'bodyguard' | 'priest' | 'witch', string> = {
  bodyguard: 'the Bodyguard',
  priest: "the Priest's blessing",
  witch: "the Witch's heal",
}

function joinNames(names: string[]): string {
  if (names.length <= 1) return names.join('')
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}

function roundTitle(entry: LogEntry): string | null {
  switch (entry.kind) {
    case 'nightAction':
    case 'saved':
    case 'converted':
      return `Night ${entry.night}`
    case 'death':
      return `Day ${entry.night ?? entry.day}`
    case 'tieBreak':
      return `Day ${entry.day}`
    case 'roleChange':
      return null
  }
}

function livingNeighbours(tracker: Tracker, id: PlayerId): PlayerId[] {
  const count = tracker.alive.length
  const found: PlayerId[] = []
  for (const step of [-1, 1]) {
    for (let offset = 1; offset < count; offset++) {
      const candidate = (id + step * offset + count * count) % count
      if (tracker.alive[candidate] && candidate !== id) {
        if (!found.includes(candidate)) found.push(candidate)
        break
      }
    }
  }
  return found
}

function describeAction(players: Player[], tracker: Tracker, actorId: PlayerId, input: TurnInput): string | null {
  const name = (id: PlayerId) => players[id].name
  const actor = `${name(actorId)} (${ROLES[tracker.roles[actorId]].name})`
  switch (input.kind) {
    case 'cover':
    case 'deadCover':
    case 'wolfKill':
      return null
    case 'ghost':
      return `${actor} gave the village the letter ${input.letter}.`
    case 'seer':
      return `${actor} checked ${name(input.targetId)}: ${readsAsWolf(tracker.roles[input.targetId]) ? 'a werewolf' : 'not a werewolf'}.`
    case 'auraSeer':
      return `${actor} checked ${name(input.targetId)}: ${readsAsSpecial(tracker.roles[input.targetId]) ? 'a special role' : 'no special role'}.`
    case 'sorceress':
      return `${actor} checked ${name(input.targetId)}: ${tracker.roles[input.targetId] === 'seer' ? 'the Seer' : 'not the Seer'}.`
    case 'pi': {
      if (input.targetId === null) return null
      const checked = [input.targetId, ...livingNeighbours(tracker, input.targetId)]
      const found = checked.some((id) => readsAsWolf(tracker.roles[id]))
      return `${actor} checked ${name(input.targetId)} and their neighbours: ${found ? 'a werewolf among them' : 'no werewolf'}.`
    }
    case 'bodyguard':
      return `${actor} guarded ${name(input.targetId)}.`
    case 'priest':
      return input.targetId === null ? null : `${actor} blessed ${name(input.targetId)}.`
    case 'witch': {
      const parts: string[] = []
      if (input.heal) parts.push('used the heal')
      if (input.poisonTargetId !== null) parts.push(`poisoned ${name(input.poisonTargetId)}`)
      return parts.length === 0 ? null : `${actor} ${parts.join(' and ')}.`
    }
    case 'oldHag':
      return `${actor} sent ${name(input.targetId)} away for the day.`
    case 'spellcaster':
      return `${actor} silenced ${name(input.targetId)}.`
    case 'troublemaker':
      return input.use ? `${actor} called for two eliminations the next day.` : null
    case 'cupid':
      return `${actor} made ${name(input.targetIds[0])} and ${name(input.targetIds[1])} lovers.`
    case 'hoodlum':
      return `${actor} picked ${name(input.targetIds[0])} and ${name(input.targetIds[1])}.`
    case 'doppelganger':
      return `${actor} chose to copy ${name(input.targetId)}.`
    case 'cultLeader':
      return `${actor} added ${name(input.targetId)} to the cult.`
  }
}

function describeWolfPicks(players: Player[], picks: WolfPick[]): string[] {
  const byTarget = new Map<string, string[]>()
  for (const pick of picks) {
    const key = [...pick.targetIds].sort((a, b) => a - b).join(',')
    byTarget.set(key, [...(byTarget.get(key) ?? []), pick.wolf])
  }
  return [...byTarget].map(([key, wolves]) => {
    const targets = joinNames(key.split(',').map((id) => players[Number(id)].name))
    return `${joinNames(wolves)} picked ${targets}.`
  })
}

export function buildRecap(players: Player[], log: LogEntry[]): RecapRound[] {
  const tracker: Tracker = { roles: players.map((p) => p.originalRole), alive: players.map(() => true) }
  const name = (id: PlayerId) => players[id].name
  const rounds: RoundDraft[] = []
  const nightsWithDeaths = new Set<number>()
  const roundFor = (title: string): RoundDraft => {
    const last = rounds[rounds.length - 1]
    if (last && last.title === title) return last
    const round: RoundDraft = { title, lines: [], wolfPicks: [], wolfAt: -1 }
    rounds.push(round)
    return round
  }
  for (const entry of log) {
    const title = roundTitle(entry) ?? rounds[rounds.length - 1]?.title ?? 'Night 1'
    const round = roundFor(title)
    switch (entry.kind) {
      case 'nightAction': {
        if (entry.input.kind === 'wolfKill') {
          if (round.wolfAt < 0) round.wolfAt = round.lines.length
          round.wolfPicks.push({ wolf: `${name(entry.playerId)} (${ROLES[tracker.roles[entry.playerId]].name})`, targetIds: entry.input.targetIds })
          break
        }
        const line = describeAction(players, tracker, entry.playerId, entry.input)
        if (line) round.lines.push(line)
        break
      }
      case 'death': {
        const { playerId, cause } = entry.death
        round.lines.push(`${name(playerId)} (${ROLES[tracker.roles[playerId]].name}) ${DEATH_TEXT[cause]}.`)
        if (entry.night !== null) nightsWithDeaths.add(entry.night)
        tracker.alive[playerId] = false
        break
      }
      case 'saved':
        round.lines.push(`${name(entry.playerId)} was attacked but saved by ${SAVED_BY[entry.by]}.`)
        break
      case 'converted':
        round.lines.push(`${name(entry.playerId)} (Cursed) was attacked and became a Werewolf.`)
        tracker.roles[entry.playerId] = 'werewolf'
        break
      case 'roleChange':
        round.lines.push(`${name(entry.playerId)} (${ROLES[entry.from].name}) became the ${ROLES[entry.to].name}.`)
        tracker.roles[entry.playerId] = entry.to
        break
      case 'tieBreak':
        round.lines.push(describeTie(players, entry.playerIds, entry.picked))
        break
    }
  }
  const recap: RecapRound[] = []
  for (const { title, lines, wolfPicks, wolfAt } of rounds) {
    recap.push({ title, lines: wolfAt < 0 ? lines : [...lines.slice(0, wolfAt), ...describeWolfPicks(players, wolfPicks), ...lines.slice(wolfAt)] })
  }
  for (let i = recap.length - 1; i >= 0; i--) {
    const night = Number(recap[i].title.replace('Night ', ''))
    if (!recap[i].title.startsWith('Night') || nightsWithDeaths.has(night)) continue
    const day = recap[i + 1]
    if (day && day.title === `Day ${night}`) day.lines.unshift(NOBODY_DIED)
    else recap.splice(i + 1, 0, { title: `Day ${night}`, lines: [NOBODY_DIED] })
  }
  return recap
}

export function buildCoverTaps(players: Player[], log: LogEntry[]): CoverTaps[] {
  const nights = new Map<number, string[]>()
  for (const entry of log) {
    if (entry.kind !== 'nightAction') continue
    const { input } = entry
    const who = players[entry.playerId].name
    const line =
      input.kind === 'cover' ? `${who} tapped ${players[input.targetId].name}` : input.kind === 'deadCover' ? `${who} (dead) tapped the letter ${input.letter}` : null
    if (line) nights.set(entry.night, [...(nights.get(entry.night) ?? []), line])
  }
  return [...nights].map(([night, lines]) => ({ title: `Night ${night}`, lines }))
}
