import type { GameState, PlayerId } from './engine/types'
import styles from './Werewolf.module.css'

type PrinceScreenProps = { state: GameState; princeId: PlayerId; onContinue: () => void }

export function PrinceScreen({ state, princeId, onContinue }: PrinceScreenProps) {
  return (
    <section className={styles.screen} data-testid="prince-saved">
      <h2>{state.players[princeId].name} is the Prince</h2>
      <p>The Prince survives the vote this one time.</p>
      <button type="button" className={styles.primary} data-testid="prince-continue" onClick={onContinue}>
        Continue
      </button>
    </section>
  )
}
