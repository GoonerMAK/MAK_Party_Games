import { useState } from 'react'
import type { ReactNode } from 'react'
import type { PlayerId } from './engine/types'
import { buzz } from '../../ui/haptics'
import styles from './Werewolf.module.css'

type HunterScreenProps = {
  players: { id: PlayerId; name: string; alive: boolean }[]
  hunterId: PlayerId
  children?: ReactNode
  onShoot: (targetId: PlayerId) => void
}

export function HunterScreen({ players, hunterId, children, onShoot }: HunterScreenProps) {
  const [target, setTarget] = useState<PlayerId | null>(null)

  function shoot() {
    if (target === null) return
    buzz('confirm')
    onShoot(target)
  }

  return (
    <section className={styles.screen} data-testid="hunter-screen">
      <h2>{players[hunterId].name} was the Hunter</h2>
      {children}
      <div className={styles.targets}>
        {players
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
      <button type="button" className={styles.primary} data-testid="hunter-confirm" disabled={target === null} onClick={shoot}>
        Shoot
      </button>
    </section>
  )
}
