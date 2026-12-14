import { ROLES } from './engine/roles'
import type { GameResult, GameState, MorningNews } from './engine/types'

export const WINNER_TEXT: Record<GameResult['winner'], string> = {
  village: 'The village wins',
  wolves: 'The wolves win',
  tanner: 'The Tanner wins',
  cult: 'The cult wins',
  lovers: 'The lovers win',
}

export function describeMorning(state: GameState, news: MorningNews): string[] {
  const lines = news.deaths.map((death) => {
    const name = state.players[death.playerId].name
    return death.role ? `${name} died. They were the ${ROLES[death.role].name}.` : `${name} died.`
  })
  if (news.deaths.length === 0) lines.push('Nobody died last night.')
  if (news.sentAway !== null) lines.push(`${state.players[news.sentAway].name} is sent away today: no talking or voting.`)
  if (news.silenced !== null) lines.push(`${state.players[news.silenced].name} is silenced today.`)
  if (news.ghostLetter) lines.push(`The Ghost whispers: ${news.ghostLetter}`)
  return lines
}

export function describeGameOver(state: GameState, result: GameResult): string {
  const names = result.winningPlayerIds.map((id) => state.players[id].name).join(', ')
  return `${WINNER_TEXT[result.winner]}: ${names}.`
}
