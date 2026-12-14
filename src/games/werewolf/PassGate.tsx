import styles from './Werewolf.module.css'

type PassGateProps = { name: string; onReady: () => void }

export function PassGate({ name, onReady }: PassGateProps) {
  return (
    <section className={styles.screen} data-testid="pass-gate">
      <p className={styles.muted}>Pass the phone to</p>
      <h2 data-testid="pass-gate-name">{name}</h2>
      <p className={styles.muted}>Nobody else should see the screen.</p>
      <button type="button" className={styles.primary} data-testid="pass-gate-ready" onClick={onReady}>
        I'm {name}
      </button>
    </section>
  )
}
