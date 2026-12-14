import { Link } from 'react-router'
import type { GameInfo } from '../../games/registry'
import styles from './Home.module.css'

export type HomeProps = { games: GameInfo[] }

export function Home({ games }: HomeProps) {
  return (
    <main className={styles.page} data-testid="home-page">
      <h1 className={styles.title}>MAK Party Games</h1>
      <ul className={styles.list}>
        {games.map((game) => (
          <li key={game.id}>
            <Link className={styles.card} to={game.path} data-testid={`game-card-${game.id}`}>
              <h2 className={styles.name} data-testid="game-card-name">{game.name}</h2>
              <p className={styles.players} data-testid="game-card-players">
                {game.minPlayers}–{game.maxPlayers} players
              </p>
              <p className={styles.blurb} data-testid="game-card-blurb">{game.blurb}</p>
            </Link>
          </li>
        ))}
      </ul>
    </main>
  )
}
