import { todaysRestrictions } from '../engine/engine'
import type { GameState, PlayerId } from '../engine/types'

export const VOTE_CLOSE_MS = 5000

export type Ballot = PlayerId | 'abstain'
export type VoteRound = { key: string; votes: (Ballot | null)[]; closesAt: number | null }
export type Total = { choice: Ballot; votes: number }
export type Decision = { kind: 'abstain' } | { kind: 'out'; playerId: PlayerId } | { kind: 'tie'; playerIds: PlayerId[] }
export type Choices = { abstain: boolean; players: boolean }

export function voteKey(game: GameState): string | null {
  const phase = game.phase
  return phase.kind === 'day' ? `${phase.day}-${phase.eliminationsLeft}` : null
}

export function canVote(game: GameState, seat: PlayerId): boolean {
  const player = game.players[seat]
  return player !== undefined && player.alive && todaysRestrictions(game).sentAway !== seat
}

export function choicesFor(game: GameState, seat: PlayerId): Choices {
  const role = game.players[seat]?.role
  if (role === 'villageIdiot') return { abstain: false, players: true }
  if (role === 'pacifist') return { abstain: true, players: false }
  return { abstain: true, players: true }
}

export function openVote(game: GameState, key: string): VoteRound {
  return { key, votes: game.players.map(() => null), closesAt: null }
}

function allowed(game: GameState, seat: PlayerId, choice: Ballot): boolean {
  const choices = choicesFor(game, seat)
  if (choice === 'abstain') return choices.abstain
  return choices.players && game.players[choice]?.alive === true
}

export function cast(game: GameState, round: VoteRound, seat: PlayerId, choice: Ballot, now: number): VoteRound | null {
  if (!canVote(game, seat) || (round.closesAt !== null && now >= round.closesAt) || !allowed(game, seat, choice)) return null
  const votes = round.votes.map((current, id) => (id === seat ? choice : current))
  const everyone = game.players.every((player) => !canVote(game, player.id) || votes[player.id] !== null)
  return { ...round, votes, closesAt: round.closesAt ?? (everyone ? now + VOTE_CLOSE_MS : null) }
}

function weightOf(game: GameState, seat: PlayerId): number {
  return game.players[seat].role === 'mayor' ? 2 : 1
}

export function totals(game: GameState, round: VoteRound): Total[] {
  const counts = new Map<Ballot, number>()
  round.votes.forEach((choice, seat) => {
    if (choice === null || !canVote(game, seat)) return
    counts.set(choice, (counts.get(choice) ?? 0) + weightOf(game, seat))
  })
  const rank = (choice: Ballot) => (choice === 'abstain' ? Number.MAX_SAFE_INTEGER : choice)
  return [...counts]
    .map(([choice, votes]) => ({ choice, votes }))
    .sort((a, b) => b.votes - a.votes || rank(a.choice) - rank(b.choice))
}

export function decide(counted: Total[]): Decision {
  const abstain = counted.find((total) => total.choice === 'abstain')?.votes ?? 0
  const players = counted.filter((total): total is { choice: PlayerId; votes: number } => total.choice !== 'abstain')
  const best = Math.max(0, ...players.map((total) => total.votes))
  if (best === 0 || abstain >= best) return { kind: 'abstain' }
  const top = players.filter((total) => total.votes === best).map((total) => total.choice)
  return top.length === 1 ? { kind: 'out', playerId: top[0] } : { kind: 'tie', playerIds: top }
}
