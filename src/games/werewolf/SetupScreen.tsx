import { useState } from 'react'
import { balanceScore, DEFAULT_SETTINGS, validateSetup } from './engine/engine'
import { QUICK_PICKS, ROLE_IDS, ROLES } from './engine/roles'
import type { DealMode, DeckError, GameSetup, RoleId, Settings } from './engine/types'
import styles from './Werewolf.module.css'

type SetupScreenProps = {
  initialNames: string[]
  onStart: (setup: GameSetup) => void
}

function formatScore(score: number): string {
  return score > 0 ? `+${score}` : String(score)
}

function describeError(error: DeckError): string {
  switch (error.kind) {
    case 'playerCount':
      return `Need ${error.min}–${error.max} players (have ${error.actual}).`
    case 'deckSize':
      return `Deck has ${error.deck} roles for ${error.players} players.`
    case 'tooMany':
      return `At most ${error.max} ${ROLES[error.role].name} (have ${error.actual}).`
    case 'noWolves':
      return 'Add at least one Werewolf, Wolf Cub or Lone Wolf.'
    case 'duplicateName':
      return `Name "${error.name}" is used twice.`
    case 'emptyName':
      return `Player ${error.seat + 1} needs a name.`
  }
}

function deckFromCounts(counts: Partial<Record<RoleId, number>>): RoleId[] {
  return ROLE_IDS.flatMap((role) => Array.from({ length: counts[role] ?? 0 }, () => role))
}

function countsFromDeck(deck: RoleId[]): Partial<Record<RoleId, number>> {
  const counts: Partial<Record<RoleId, number>> = {}
  for (const role of deck) counts[role] = (counts[role] ?? 0) + 1
  return counts
}

export function SetupScreen({ initialNames, onStart }: SetupScreenProps) {
  const [names, setNames] = useState<string[]>(initialNames)
  const [counts, setCounts] = useState<Partial<Record<RoleId, number>>>({})
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS)
  const [dealMode, setDealMode] = useState<DealMode>('app')

  const deck = deckFromCounts(counts)
  const setup: GameSetup = { playerNames: names, deck, settings, dealMode, seed: 0 }
  const errors = validateSetup(setup)

  function changeCount(role: RoleId, delta: number) {
    setCounts((current) => ({ ...current, [role]: Math.max(0, (current[role] ?? 0) + delta) }))
  }

  function updateSetting<K extends keyof Settings>(key: K, value: Settings[K]) {
    setSettings((current) => ({ ...current, [key]: value }))
  }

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
            <button type="button" data-testid={`remove-player-${seat}`} onClick={() => setNames(names.filter((_, i) => i !== seat))}>
              Remove
            </button>
          </li>
        ))}
      </ol>
      <button type="button" data-testid="add-player" onClick={() => setNames([...names, ''])}>
        Add player
      </button>

      <h2>Quick picks (6 players)</h2>
      <div className={styles.row}>
        {QUICK_PICKS.map((pick) => (
          <button key={pick.id} type="button" data-testid={`quick-pick-${pick.id}`} onClick={() => setCounts(countsFromDeck(pick.deck))}>
            {pick.name}
          </button>
        ))}
      </div>

      <h2>
        Deck ({deck.length}) · Balance <span data-testid="balance-score">{formatScore(balanceScore(deck))}</span>
      </h2>
      <ul className={styles.roles}>
        {ROLE_IDS.map((role) => (
          <li key={role} className={styles.roleRow}>
            <span className={styles.roleName}>
              {ROLES[role].name} <small>({ROLES[role].weight > 0 ? '+' : ''}{ROLES[role].weight})</small>
            </span>
            <button type="button" aria-label={`Remove ${ROLES[role].name}`} data-testid={`role-remove-${role}`} onClick={() => changeCount(role, -1)}>
              −
            </button>
            <span data-testid={`role-count-${role}`}>{counts[role] ?? 0}</span>
            <button type="button" aria-label={`Add ${ROLES[role].name}`} data-testid={`role-add-${role}`} onClick={() => changeCount(role, 1)}>
              +
            </button>
          </li>
        ))}
      </ul>

      <h2>Settings</h2>
      <label className={styles.setting}>
        <input
          type="checkbox"
          data-testid="setting-wolves-night1"
          checked={settings.wolvesKillNight1}
          onChange={(event) => updateSetting('wolvesKillNight1', event.target.checked)}
        />
        Wolves kill on Night 1
      </label>
      <label className={styles.setting}>
        <input
          type="checkbox"
          data-testid="setting-reveal-role"
          checked={settings.revealRoleOnDeath}
          onChange={(event) => updateSetting('revealRoleOnDeath', event.target.checked)}
        />
        Reveal role on death
      </label>
      <label className={styles.setting}>
        <input
          type="checkbox"
          data-testid="setting-read-aloud"
          checked={settings.readAloud}
          onChange={(event) => updateSetting('readAloud', event.target.checked)}
        />
        Read aloud
      </label>
      <label className={styles.setting}>
        Minimum turn (s)
        <input
          type="number"
          min={1}
          max={60}
          data-testid="setting-min-turn"
          value={settings.minTurnSeconds}
          onChange={(event) => updateSetting('minTurnSeconds', Number(event.target.value))}
        />
      </label>
      <label className={styles.setting}>
        Day timer (s)
        <input
          type="number"
          min={30}
          max={1800}
          data-testid="setting-day-timer"
          value={settings.dayTimerSeconds}
          onChange={(event) => updateSetting('dayTimerSeconds', Number(event.target.value))}
        />
      </label>

      <h2>Dealing</h2>
      <label className={styles.setting}>
        <input type="radio" name="deal-mode" data-testid="deal-mode-app" checked={dealMode === 'app'} onChange={() => setDealMode('app')} />
        App deals
      </label>
      <label className={styles.setting}>
        <input type="radio" name="deal-mode" data-testid="deal-mode-cards" checked={dealMode === 'cards'} onChange={() => setDealMode('cards')} />
        Real cards
      </label>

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
