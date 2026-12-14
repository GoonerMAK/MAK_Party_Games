import { ROLES } from './engine/roles'
import type { GameState, MorningNews } from './engine/types'
import styles from './Werewolf.module.css'

type MorningScreenProps = { state: GameState; news: MorningNews; onContinue: () => void }

export function MorningScreen({ state, news, onContinue }: MorningScreenProps) {
  return (
    <section className={styles.screen} data-testid="morning-news">
      <h2>Morning {news.night}</h2>
      <ul className={styles.info}>
        {news.deaths.map((death) => (
          <li key={death.playerId} data-testid={`news-death-${death.playerId}`}>
            {state.players[death.playerId].name} died.
            {death.role && ` They were the ${ROLES[death.role].name}.`}
          </li>
        ))}
        {news.deaths.length === 0 && <li data-testid="news-no-deaths">Nobody died last night.</li>}
        {news.sentAway !== null && <li data-testid="news-sent-away">{state.players[news.sentAway].name} is sent away today: no talking or voting.</li>}
        {news.silenced !== null && <li data-testid="news-silenced">{state.players[news.silenced].name} is silenced today.</li>}
        {news.ghostLetter && <li data-testid="news-ghost-letter">The Ghost whispers: {news.ghostLetter}</li>}
      </ul>
      <button type="button" className={styles.primary} data-testid="news-continue" onClick={onContinue}>
        Continue
      </button>
    </section>
  )
}
