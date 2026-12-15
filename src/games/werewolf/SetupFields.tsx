import { Minus, Plus } from 'lucide-react'
import { balanceScore, DAY_TIMER_SECONDS, MIN_TURN_SECONDS } from './engine/engine'
import { QUICK_PICKS, ROLE_IDS, ROLES } from './engine/roles'
import type { DealMode, RoleId, Settings, Team } from './engine/types'
import styles from './Werewolf.module.css'

const TEAMS: { team: Team; label: string }[] = [
  { team: 'village', label: 'Village' },
  { team: 'wolves', label: 'Wolves' },
  { team: 'alone', label: 'On their own' },
]

type SetupFieldsProps = {
  deck: RoleId[]
  settings: Settings
  dealMode: DealMode
  readOnly?: boolean
  showMinTurn?: boolean
  readAloudLabel?: string
  onDeck?: (deck: RoleId[]) => void
  onSettings?: (settings: Settings) => void
  onDealMode?: (dealMode: DealMode) => void
}

function formatScore(score: number): string {
  return score > 0 ? `+${score}` : String(score)
}

function sortDeck(deck: RoleId[]): RoleId[] {
  return [...deck].sort((a, b) => ROLE_IDS.indexOf(a) - ROLE_IDS.indexOf(b))
}

function withCount(deck: RoleId[], role: RoleId, delta: number): RoleId[] {
  if (delta > 0) return sortDeck([...deck, role])
  const index = deck.lastIndexOf(role)
  return index < 0 ? deck : deck.filter((_, i) => i !== index)
}

export function SetupFields({ deck, settings, dealMode, readOnly = false, showMinTurn = true, readAloudLabel = 'Read aloud', onDeck, onSettings, onDealMode }: SetupFieldsProps) {
  const count = (role: RoleId) => deck.filter((r) => r === role).length

  function updateSetting<K extends keyof Settings>(key: K, value: Settings[K]) {
    onSettings?.({ ...settings, [key]: value })
  }

  return (
    <>
      <h2>Quick picks (6 players)</h2>
      <div className={styles.row}>
        {QUICK_PICKS.map((pick) => (
          <button key={pick.id} type="button" disabled={readOnly} data-testid={`quick-pick-${pick.id}`} onClick={() => onDeck?.(sortDeck(pick.deck))}>
            {pick.name}
          </button>
        ))}
      </div>

      <h2>
        Deck ({deck.length}) · Balance <span data-testid="balance-score">{formatScore(balanceScore(deck))}</span>
      </h2>
      {TEAMS.map(({ team, label }) => {
        const roles = ROLE_IDS.filter((role) => ROLES[role].team === team)
        const picked = roles.reduce((sum, role) => sum + count(role), 0)
        return (
          <section key={team} className={styles.notes} data-testid={`team-${team}`}>
            <h3>
              {label} <span className={styles.muted}>· {picked} in deck</span>
            </h3>
            <ul className={styles.roles}>
              {roles.map((role) => (
                <li key={role} className={`${styles.roleRow} ${count(role) > 0 ? styles.roleOn : ''}`}>
                  <span className={styles.roleName}>
                    {ROLES[role].name} <small className={styles.muted}>({ROLES[role].weight > 0 ? '+' : ''}{ROLES[role].weight})</small>
                  </span>
                  <button
                    type="button"
                    className="btn-icon"
                    disabled={readOnly || count(role) === 0}
                    aria-label={`Remove ${ROLES[role].name}`}
                    data-testid={`role-remove-${role}`}
                    onClick={() => onDeck?.(withCount(deck, role, -1))}
                  >
                    <Minus className="size-4" aria-hidden />
                  </button>
                  <span className="font-semibold tabular-nums" data-testid={`role-count-${role}`}>
                    {count(role)}
                  </span>
                  <button
                    type="button"
                    className="btn-icon"
                    disabled={readOnly}
                    aria-label={`Add ${ROLES[role].name}`}
                    data-testid={`role-add-${role}`}
                    onClick={() => onDeck?.(withCount(deck, role, 1))}
                  >
                    <Plus className="size-4" aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )
      })}

      <h2>Settings</h2>
      <label className={styles.setting}>
        <input
          type="checkbox"
          disabled={readOnly}
          data-testid="setting-wolves-night1"
          checked={settings.wolvesKillNight1}
          onChange={(event) => updateSetting('wolvesKillNight1', event.target.checked)}
        />
        Wolves kill on Night 1
      </label>
      <label className={styles.setting}>
        <input
          type="checkbox"
          disabled={readOnly}
          data-testid="setting-reveal-role"
          checked={settings.revealRoleOnDeath}
          onChange={(event) => updateSetting('revealRoleOnDeath', event.target.checked)}
        />
        Reveal role on death
      </label>
      <label className={styles.setting}>
        <input
          type="checkbox"
          disabled={readOnly}
          data-testid="setting-read-aloud"
          checked={settings.readAloud}
          onChange={(event) => updateSetting('readAloud', event.target.checked)}
        />
        {readAloudLabel}
      </label>
      {showMinTurn && (
        <label className={styles.setting}>
          Minimum turn (s)
          <input
            type="number"
            min={MIN_TURN_SECONDS.min}
            max={MIN_TURN_SECONDS.max}
            disabled={readOnly}
            data-testid="setting-min-turn"
            value={settings.minTurnSeconds}
            onChange={(event) => updateSetting('minTurnSeconds', Number(event.target.value))}
          />
        </label>
      )}
      <label className={styles.setting}>
        Day timer (s)
        <input
          type="number"
          min={DAY_TIMER_SECONDS.min}
          max={DAY_TIMER_SECONDS.max}
          disabled={readOnly}
          data-testid="setting-day-timer"
          value={settings.dayTimerSeconds}
          onChange={(event) => updateSetting('dayTimerSeconds', Number(event.target.value))}
        />
      </label>

      <h2>Dealing</h2>
      <label className={styles.setting}>
        <input
          type="radio"
          name="deal-mode"
          disabled={readOnly}
          data-testid="deal-mode-app"
          checked={dealMode === 'app'}
          onChange={() => onDealMode?.('app')}
        />
        App deals
      </label>
      <label className={styles.setting}>
        <input
          type="radio"
          name="deal-mode"
          disabled={readOnly}
          data-testid="deal-mode-cards"
          checked={dealMode === 'cards'}
          onChange={() => onDealMode?.('cards')}
        />
        Real cards
      </label>
    </>
  )
}
