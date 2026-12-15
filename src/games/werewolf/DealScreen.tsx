import { ROLES } from './engine/roles'
import type { GameState, RoleId } from './engine/types'
import styles from './Werewolf.module.css'

type DealScreenProps = {
  state: GameState
  seat: number
  mismatch: boolean
  onSeen: () => void
  onDraw: (role: RoleId) => void
  onRedeal: () => void
}

export function DealScreen({ state, seat, mismatch, onSeen, onDraw, onRedeal }: DealScreenProps) {
  if (state.setup.dealMode === 'app') {
    const role = ROLES[state.players[seat].role]
    return (
      <section className={styles.screen}>
        <p className={styles.muted}>Your role</p>
        <div className={styles.reveal}>
          <h2 data-testid="deal-role">{role.name}</h2>
          <p data-testid="deal-role-description">{role.description}</p>
        </div>
        <button type="button" className={styles.primary} data-testid="deal-seen" onClick={onSeen}>
          Got it, pass the phone
        </button>
      </section>
    )
  }
  const options = [...new Set(state.setup.deck)]
  return (
    <section className={styles.screen}>
      <p>Tap the card you drew.</p>
      <div className={styles.targets}>
        {options.map((role) => (
          <button key={role} type="button" data-testid={`deal-card-option-${role}`} onClick={() => onDraw(role)}>
            {ROLES[role].name}
          </button>
        ))}
      </div>
      {mismatch && (
        <div className={styles.errors}>
          <p data-testid="deal-mismatch">The cards drawn don't match the deck. Shuffle and deal again.</p>
          <button type="button" className={styles.primary} data-testid="deal-redeal" onClick={onRedeal}>
            Deal again
          </button>
        </div>
      )}
    </section>
  )
}
