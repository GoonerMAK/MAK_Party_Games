import { useState } from 'react'
import type { GameState, PlayerId } from './engine/types'
import styles from './Werewolf.module.css'

type HunterScreenProps = { state: GameState; hunterId: PlayerId; onShoot: (targetId: PlayerId) => void }

export function HunterScreen({ state, hunterId, onShoot }: HunterScreenProps) {
  const [target, setTarget] = useState<PlayerId | null>(null)
  return (
    <section className={styles.screen} data-testid="hunter-screen">
      <h2>{state.players[hunterId].name} was the Hunter</h2>
      <p>Hand them the phone. They take someone down with them.</p>
      <div className={styles.targets}>
        {state.players
          .filter((p) => p.alive)
          .map((player) => (
            <button
              key={player.id}
              type="button"
              aria-pressed={target === player.id}
              className={target === player.id ? styles.selected : undefined}
              data-testid={`hunter-target-${player.id}`}
              onClick={() => setTarget(player.id)}
            >
              {player.name}
            </button>
          ))}
      </div>
      <button type="button" className={styles.primary} data-testid="hunter-confirm" disabled={target === null} onClick={() => target !== null && onShoot(target)}>
        Shoot
      </button>
    </section>
  )
}
