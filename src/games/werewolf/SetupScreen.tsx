import { Plus, X } from 'lucide-react'
import { useState } from 'react'
import { DEFAULT_SETTINGS, validateSetup } from './engine/engine'
import type { DealMode, GameSetup, RoleId, Settings } from './engine/types'
import { describeError } from './describeError'
import { SetupFields } from './SetupFields'
import styles from './Werewolf.module.css'

type SetupScreenProps = {
  initialNames: string[]
  onStart: (setup: GameSetup) => void
}

export function SetupScreen({ initialNames, onStart }: SetupScreenProps) {
  const [names, setNames] = useState<string[]>(initialNames)
  const [deck, setDeck] = useState<RoleId[]>([])
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS)
  const [dealMode, setDealMode] = useState<DealMode>('app')

  const setup: GameSetup = { playerNames: names, deck, settings, dealMode, seed: 0 }
  const errors = validateSetup(setup)

  function start() {
    onStart({ ...setup, playerNames: names.map((n) => n.trim()), seed: Date.now() % 2147483647 })
  }

  return (
    <section className={styles.screen} data-testid="setup-screen">
      <h2>Players</h2>
      <ol className={styles.names}>
        {names.map((name, seat) => (
          <li key={seat} className={styles.nameRow}>
            <input
              aria-label={`Player ${seat + 1} name`}
              value={name}
              data-testid={`player-name-input-${seat}`}
              onChange={(event) => setNames(names.map((n, i) => (i === seat ? event.target.value : n)))}
            />
            <button
              type="button"
              className="btn-ghost btn-icon"
              aria-label={`Remove player ${seat + 1}`}
              title="Remove player"
              data-testid={`remove-player-${seat}`}
              onClick={() => setNames(names.filter((_, i) => i !== seat))}
            >
              <X className="size-5" aria-hidden />
            </button>
          </li>
        ))}
      </ol>
      <button type="button" data-testid="add-player" onClick={() => setNames([...names, ''])}>
        <Plus className="size-4" aria-hidden />
        Add player
      </button>

      <SetupFields
        deck={deck}
        settings={settings}
        dealMode={dealMode}
        onDeck={setDeck}
        onSettings={setSettings}
        onDealMode={setDealMode}
      />

      {errors.length > 0 && (
        <ul className={styles.errors} data-testid="setup-errors">
          {errors.map((error, i) => (
            <li key={i}>{describeError(error)}</li>
          ))}
        </ul>
      )}
      <button type="button" className={styles.primary} data-testid="start-game" disabled={errors.length > 0} onClick={start}>
        Start game
      </button>
    </section>
  )
}
