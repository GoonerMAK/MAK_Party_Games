import { todaysRestrictions } from './engine/engine'
import type { GameState, PlayerId } from './engine/types'
import { dayReminders } from './announcements'
import { formatClock } from './useNow'
import { VoteRecorder } from './VoteRecorder'
import styles from './Werewolf.module.css'

type DayScreenProps = {
  state: GameState
  endsAt: number
  eliminationsLeft: number
  now: number
  onVote: (playerId: PlayerId | null) => void
  onTie: (playerIds: PlayerId[]) => void
}

export function DayScreen({ state, endsAt, eliminationsLeft, now, onVote, onTie }: DayScreenProps) {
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
      <VoteRecorder players={state.players} onOut={onVote} onAbstain={() => onVote(null)} onTie={onTie} />
    </section>
  )
}
