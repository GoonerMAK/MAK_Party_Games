import type { ReactNode } from 'react'
import { ROLES } from './engine/roles'
import { mostCoverTapped, WINNER_TEXT } from './announcements'
import { buildCoverTaps, buildRecap } from './recap'
import type { GameResult, LogEntry, Player } from './engine/types'
import styles from './Werewolf.module.css'

type GameOverScreenProps = { players: Player[]; log: LogEntry[]; result: GameResult; children?: ReactNode }

function PlayerRow({ player, alsoWins }: { player: Player; alsoWins: boolean }) {
  const changed = player.role !== player.originalRole
  return (
    <li className={player.alive ? styles.finalRow : `${styles.finalRow} ${styles.finalDead}`} data-testid={`final-role-${player.id}`}>
      <span className={styles.finalName}>{player.name}</span>
      <span className={styles.finalRole}>{changed ? `was ${ROLES[player.originalRole].name} → ${ROLES[player.role].name}` : ROLES[player.role].name}</span>
      <span className={styles.chips}>
        {!player.alive && <span className={styles.chip}>dead</span>}
        {alsoWins && <span className={styles.chip}>also wins</span>}
      </span>
    </li>
  )
}

export function GameOverScreen({ players, log, result, children }: GameOverScreenProps) {
  const isWinner = (player: Player) => result.winningPlayerIds.includes(player.id) || result.sideWinnerIds.includes(player.id)
  const winners = players.filter(isWinner)
  const others = players.filter((player) => !isWinner(player))
  const covered = mostCoverTapped(log)
  const rounds = buildRecap(players, log)
  const coverTaps = buildCoverTaps(players, log)
  return (
    <section className={styles.screen} data-testid="game-over">
      <h2 className={styles.winnerBanner} data-testid="game-winner" data-winner={result.winner}>
        {WINNER_TEXT[result.winner]}
      </h2>
      <h3>Winners</h3>
      <ul className={styles.info} data-testid="winners">
        {winners.map((player) => (
          <PlayerRow key={player.id} player={player} alsoWins={result.sideWinnerIds.includes(player.id)} />
        ))}
      </ul>
      {others.length > 0 && (
        <>
          <h3>Others</h3>
          <ul className={styles.info} data-testid="others">
            {others.map((player) => (
              <PlayerRow key={player.id} player={player} alsoWins={false} />
            ))}
          </ul>
        </>
      )}
      {covered && (
        <p className={styles.muted} data-testid="most-cover-taps">
          Most tapped as cover: {covered.playerIds.map((id) => players[id].name).join(', ')} ({covered.taps === 1 ? '1 tap' : `${covered.taps} taps`})
        </p>
      )}
      <h3>What happened</h3>
      <ol className={styles.story} data-testid="night-log">
        {rounds.map((round, i) => (
          <li key={i} className={styles.round} data-testid={`round-${i}`}>
            <h4>{round.title}</h4>
            <ul>
              {round.lines.map((line, j) => (
                <li key={j}>{line}</li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
      {coverTaps.length > 0 && (
        <details className={styles.coverTaps} data-testid="cover-taps">
          <summary>Show cover taps</summary>
          {coverTaps.map((night) => (
            <div key={night.title}>
              <h4>{night.title}</h4>
              <ul>
                {night.lines.map((line, j) => (
                  <li key={j}>{line}</li>
                ))}
              </ul>
            </div>
          ))}
        </details>
      )}
      {children}
    </section>
  )
}
