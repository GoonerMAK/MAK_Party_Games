import { useState } from 'react'
import { todaysRestrictions } from './engine/engine'
import type { GameState, PlayerId } from './engine/types'
import { dayReminders } from './announcements'
import { formatClock } from './useNow'
import styles from './Werewolf.module.css'

type DayScreenProps = {
  state: GameState
  endsAt: number
  eliminationsLeft: number
  now: number
  onVote: (playerId: PlayerId | null) => void
}

export function DayScreen({ state, endsAt, eliminationsLeft, now, onVote }: DayScreenProps) {
  const [selected, setSelected] = useState<PlayerId | null>(null)
  const { sentAway, silenced } = todaysRestrictions(state)
  const reminders = dayReminders(state.setup.deck, state.players, sentAway, silenced)
  return (
    <section className={styles.screen} data-testid="day-screen">
      <p className={styles.timer} data-testid="day-timer">
        {formatClock(endsAt - now)}
      </p>
      <p>
        Eliminations left: <span data-testid="eliminations-left">{eliminationsLeft}</span>
      </p>
      <ul className={styles.info} data-testid="day-reminders">
        {reminders.map((reminder) => (
          <li key={reminder}>{reminder}</li>
        ))}
      </ul>
      <p>Hands up. Tap who was voted out.</p>
      <div className={styles.targets}>
        {state.players
          .filter((p) => p.alive)
          .map((player) => (
            <button
              key={player.id}
              type="button"
              aria-pressed={selected === player.id}
              className={selected === player.id ? styles.selected : undefined}
              data-testid={`vote-target-${player.id}`}
              onClick={() => setSelected(player.id)}
            >
              {player.name}
            </button>
          ))}
      </div>
      <div className={styles.row}>
        <button type="button" className={styles.primary} data-testid="vote-confirm" disabled={selected === null} onClick={() => onVote(selected)}>
          Vote out
        </button>
        <button type="button" data-testid="vote-nobody" onClick={() => onVote(null)}>
          Nobody
        </button>
      </div>
    </section>
  )
}
