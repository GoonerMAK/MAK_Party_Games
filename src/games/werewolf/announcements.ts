import { ROLES } from './engine/roles'
import type { GameResult, LogEntry, PlayerId, RoleId } from './engine/types'

type Named = { name: string }

export type ShownDeath = { playerId: PlayerId; role: RoleId | null }

export type ShownNews = { night: number; deaths: ShownDeath[]; sentAway: PlayerId | null; silenced: PlayerId | null; ghostLetter: string | null }

export const WINNER_TEXT: Record<GameResult['winner'], string> = {
  village: 'The village wins',
  wolves: 'The wolves win',
  tanner: 'The Tanner wins',
  cult: 'The cult wins',
  lovers: 'The lovers win',
}

export function describeMorning(players: Named[], news: ShownNews): string[] {
  const lines = news.deaths.map((death) => {
    const name = players[death.playerId].name
    return death.role ? `${name} died. They were the ${ROLES[death.role].name}.` : `${name} died.`
  })
  if (news.deaths.length === 0) lines.push('Nobody died last night.')
  if (news.sentAway !== null) lines.push(`${players[news.sentAway].name} is sent away today: no talking or voting.`)
  if (news.silenced !== null) lines.push(`${players[news.silenced].name} is silenced today.`)
  if (news.ghostLetter) lines.push(`The Ghost whispers: ${news.ghostLetter}`)
  return lines
}

export function describeGameOver(players: Named[], result: GameResult): string {
  const names = result.winningPlayerIds.map((id) => players[id].name).join(', ')
  return `${WINNER_TEXT[result.winner]}: ${names}.`
}

export function dayReminders(deck: RoleId[], players: { name: string }[], sentAway: PlayerId | null, silenced: PlayerId | null): string[] {
  const reminders: string[] = []
  if (deck.includes('mayor')) reminders.push("The Mayor's hand counts twice.")
  if (deck.includes('villageIdiot')) reminders.push('The Village Idiot always votes to eliminate.')
  if (deck.includes('pacifist')) reminders.push('The Pacifist always votes to spare.')
  if (sentAway !== null) reminders.push(`${players[sentAway].name} is sent away: no talking or voting.`)
  if (silenced !== null) reminders.push(`${players[silenced].name} is silenced: no talking.`)
  return reminders
}

export function mostCoverTapped(log: LogEntry[]): { playerIds: PlayerId[]; taps: number } | null {
  const counts = new Map<PlayerId, number>()
  for (const entry of log) {
    if (entry.kind === 'nightAction' && entry.input.kind === 'cover') counts.set(entry.input.targetId, (counts.get(entry.input.targetId) ?? 0) + 1)
  }
  if (counts.size === 0) return null
  const taps = Math.max(...counts.values())
  const playerIds = [...counts].filter(([, count]) => count === taps).map(([id]) => id).sort((a, b) => a - b)
  return { playerIds, taps }
}

export function describeTie(players: Named[], playerIds: PlayerId[], picked: PlayerId, votes?: number): string {
  const names = playerIds.map((id) => players[id].name)
  const each = votes === undefined ? '' : ` (${votes === 1 ? '1 vote' : `${votes} votes`} each)`
  return `Tie between ${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}${each}. The game picked ${players[picked].name}.`
}
