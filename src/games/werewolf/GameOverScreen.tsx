import type { ReactNode } from 'react'
import { ROLES } from './engine/roles'
import { describeTie, mostCoverTapped, WINNER_TEXT } from './announcements'
import type { GameResult, LogEntry, Player } from './engine/types'
import styles from './Werewolf.module.css'

type GameOverScreenProps = { players: Player[]; log: LogEntry[]; result: GameResult; children?: ReactNode }

function describeEntry(players: Player[], entry: LogEntry): string {
  const name = (id: number) => players[id].name
  switch (entry.kind) {
    case 'nightAction':
      return `${name(entry.playerId)}: ${entry.input.kind}`
    case 'death':
      return `${name(entry.death.playerId)} died (${entry.death.cause})`
    case 'saved':
      return `${name(entry.playerId)} saved by ${entry.by}`
    case 'converted':
      return `${name(entry.playerId)} turned into a werewolf`
    case 'roleChange':
      return `${name(entry.playerId)} became ${ROLES[entry.to].name}`
    case 'tieBreak':
      return describeTie(players, entry.playerIds, entry.picked)
  }
}

function entryNight(entry: LogEntry): string {
  if (entry.kind === 'death') return entry.night !== null ? `Night ${entry.night}` : `Day ${entry.day}`
  if (entry.kind === 'roleChange') return 'Changes'
  if (entry.kind === 'tieBreak') return `Day ${entry.day}`
  return `Night ${entry.night}`
}

export function GameOverScreen({ players, log, result, children }: GameOverScreenProps) {
  const groups = new Map<string, LogEntry[]>()
  for (const entry of log) {
    const key = entryNight(entry)
    groups.set(key, [...(groups.get(key) ?? []), entry])
  }
  const covered = mostCoverTapped(log)
  return (
    <section className={styles.screen} data-testid="game-over">
      <h2>{WINNER_TEXT[result.winner]}</h2>
      <p className={styles.muted} data-testid="game-winner">
        {result.winner}
      </p>
      <ul className={styles.info}>
        {players.map((player) => (
          <li key={player.id} data-testid={`final-role-${player.id}`}>
            {player.name}: {ROLES[player.role].name}
            {player.role !== player.originalRole && ` (was ${ROLES[player.originalRole].name})`} · {player.alive ? 'alive' : 'dead'}
            {result.winningPlayerIds.includes(player.id) && ' · winner'}
            {result.sideWinnerIds.includes(player.id) && ' · also wins'}
          </li>
        ))}
      </ul>
      {covered && (
        <p data-testid="most-cover-taps">
          Most tapped as cover: {covered.playerIds.map((id) => players[id].name).join(', ')} ({covered.taps === 1 ? '1 tap' : `${covered.taps} taps`})
        </p>
      )}
      <div data-testid="night-log">
        {[...groups].map(([title, entries]) => (
          <details key={title}>
            <summary>{title}</summary>
            <ul>
              {entries.map((entry, i) => (
                <li key={i}>{describeEntry(players, entry)}</li>
              ))}
            </ul>
          </details>
        ))}
      </div>
      {children}
    </section>
  )
}
