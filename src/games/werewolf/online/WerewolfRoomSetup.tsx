import { Check } from 'lucide-react'
import { useState } from 'react'
import roomStyles from '../../../rooms/Room.module.css'
import type { RoomScreenProps } from '../../../rooms/roomScreens'
import { MIN_PLAYERS, validateSetup } from '../engine/engine'
import { describeError } from '../describeError'
import { SetupFields } from '../SetupFields'
import styles from '../Werewolf.module.css'
import { gameSetup, initialDraft, MIN_NIGHT_SECONDS, NIGHT_TIMER_SECONDS, parseDraft } from './werewolfRoom'
import type { Voting, WerewolfDraft } from './werewolfRoom'

export function WerewolfRoomSetup({ room, you, controls }: RoomScreenProps) {
  const isHost = room.hostId === you
  const serverDraft = parseDraft(room.draft) ?? initialDraft()
  const [hostDraft, setHostDraft] = useState<WerewolfDraft>(serverDraft)
  const draft = isHost ? hostDraft : serverDraft
  const host = room.players.find((player) => player.id === room.hostId)
  const errors = validateSetup(gameSetup(draft, room.players.map((player) => player.name)))
  const offline = room.players.filter((player) => !player.online)

  function change(patch: Partial<WerewolfDraft>) {
    const next = { ...draft, ...patch }
    setHostDraft(next)
    controls.setup(next)
  }

  const invited = room.players.length >= MIN_PLAYERS
  const decked = errors.length === 0
  const steps = [
    { label: invited ? `${room.players.length} players in` : `Invite ${MIN_PLAYERS - room.players.length} more`, done: invited },
    { label: 'Choose the cards', done: invited && decked },
    { label: 'Start the game', done: false },
  ]
  const now = steps.findIndex((step) => !step.done)

  function votingOption(value: Voting, label: string) {
    return (
      <label className={styles.setting}>
        <input
          type="radio"
          name="voting"
          disabled={!isHost}
          checked={draft.voting === value}
          onChange={() => change({ voting: value })}
          data-testid={`voting-${value}`}
        />
        {label}
      </label>
    )
  }

  return (
    <section className={styles.screen} data-testid="room-setup">
      <ol className={roomStyles.steps} data-testid="room-steps">
        {steps.map((step, index) => (
          <li
            key={step.label}
            className={`${roomStyles.step} ${step.done ? roomStyles.stepDone : ''} ${index === now ? roomStyles.stepNow : ''}`}
            data-testid={`room-step-${index + 1}`}
            data-done={step.done}
          >
            <span className={roomStyles.stepDot}>{step.done ? <Check className="size-4" aria-hidden /> : index + 1}</span>
            {step.label}
          </li>
        ))}
      </ol>
      <h2>Game setup</h2>
      {!isHost && host && <p className={styles.muted}>{host.name} chooses the cards and rules.</p>}
      <SetupFields
        deck={draft.deck}
        settings={draft.settings}
        dealMode={draft.dealMode}
        readOnly={!isHost}
        showMinTurn={false}
        readAloudLabel="Read aloud on the host’s phone"
        onDeck={(deck) => change({ deck })}
        onSettings={(settings) => change({ settings })}
        onDealMode={(dealMode) => change({ dealMode })}
      />

      <h2>Voting</h2>
      {votingOption('phones', 'Vote on phones')}
      {votingOption('handsUp', 'Hands up, host records')}
      <label className={styles.setting}>
        Minimum night length (s)
        <input
          type="number"
          min={MIN_NIGHT_SECONDS.min}
          max={MIN_NIGHT_SECONDS.max}
          disabled={!isHost}
          value={draft.minNightSeconds}
          onChange={(event) => change({ minNightSeconds: Number(event.target.value) })}
          data-testid="setting-min-night"
        />
      </label>
      <label className={styles.setting}>
        Night timer (s)
        <input
          type="number"
          min={Math.max(NIGHT_TIMER_SECONDS.min, draft.minNightSeconds)}
          max={NIGHT_TIMER_SECONDS.max}
          disabled={!isHost}
          value={draft.nightTimerSeconds}
          onChange={(event) => change({ nightTimerSeconds: Number(event.target.value) })}
          data-testid="setting-night-timer"
        />
      </label>

      {errors.length > 0 && (
        <ul className={styles.errors} data-testid="setup-errors">
          {errors.map((error, i) => (
            <li key={i}>{describeError(error)}</li>
          ))}
        </ul>
      )}
      {offline.length > 0 && (
        <p className={styles.errors} data-testid="setup-offline">
          Waiting for {offline.map((player) => player.name).join(', ')} to reconnect.
        </p>
      )}
      {isHost && (
        <button
          type="button"
          className={styles.primary}
          disabled={errors.length > 0 || offline.length > 0}
          onClick={controls.start}
          data-testid="start-game"
        >
          Start game
        </button>
      )}
    </section>
  )
}
