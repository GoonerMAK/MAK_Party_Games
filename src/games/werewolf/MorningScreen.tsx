import type { ReactNode } from 'react'
import { ROLES } from './engine/roles'
import type { MorningNews } from './engine/types'
import styles from './Werewolf.module.css'

type MorningScreenProps = { players: { name: string }[]; news: Omit<MorningNews, 'wolvesCannotHuntTonight'>; children?: ReactNode }

export function MorningScreen({ players, news, children }: MorningScreenProps) {
  return (
    <section className={styles.screen} data-testid="morning-news">
      <h2>Morning {news.night}</h2>
      <ul className={styles.info}>
        {news.deaths.map((death) => (
          <li key={death.playerId} data-testid={`news-death-${death.playerId}`}>
            {players[death.playerId].name} died.
            {death.role && ` They were the ${ROLES[death.role].name}.`}
          </li>
        ))}
        {news.deaths.length === 0 && <li data-testid="news-no-deaths">Nobody died last night.</li>}
        {news.sentAway !== null && <li data-testid="news-sent-away">{players[news.sentAway].name} is sent away today: no talking or voting.</li>}
        {news.silenced !== null && <li data-testid="news-silenced">{players[news.silenced].name} is silenced today.</li>}
        {news.ghostLetter && <li data-testid="news-ghost-letter">The Ghost whispers: {news.ghostLetter}</li>}
      </ul>
      {children}
    </section>
  )
}
