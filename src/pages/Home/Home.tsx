import { ChevronRight, Gamepad2, Moon, Smartphone, Users } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { Link } from 'react-router'
import type { GameInfo } from '../../games/registry'
import styles from './Home.module.css'

export type HomeProps = { games: GameInfo[] }

const ICONS: Record<string, LucideIcon> = { werewolf: Moon }

export function Home({ games }: HomeProps) {
  return (
    <main className={styles.page} data-testid="home-page">
      <header className={styles.hero}>
        <span className={styles.badge}>
          <Smartphone className="size-4" aria-hidden />
          On one phone or everyone’s
        </span>
        <h1 className={styles.title}>MAK Party Games</h1>
        <p className={styles.lead}>Pick a game. The app runs it, so everyone gets to play.</p>
      </header>
      <ul className={styles.list}>
        {games.map((game) => {
          const Icon = ICONS[game.id] ?? Gamepad2
          return (
            <li key={game.id}>
              <Link className={styles.card} to={game.path} data-testid={`game-card-${game.id}`}>
                <span className={styles.icon}>
                  <Icon className="size-6" aria-hidden />
                </span>
                <div>
                  <h2 className={styles.name} data-testid="game-card-name">
                    {game.name}
                  </h2>
                  <p className={styles.players} data-testid="game-card-players">
                    <Users className="size-3.5" aria-hidden />
                    {game.minPlayers}–{game.maxPlayers} players
                  </p>
                  <p className={styles.blurb} data-testid="game-card-blurb">
                    {game.blurb}
                  </p>
                </div>
                <ChevronRight className={`size-5 ${styles.go}`} aria-hidden />
              </Link>
            </li>
          )
        })}
      </ul>
    </main>
  )
}
