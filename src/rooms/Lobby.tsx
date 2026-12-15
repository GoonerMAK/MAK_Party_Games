import { Share2, X } from 'lucide-react'
import { showToast } from '../ui/toastStore'
import type { MemberId, PublicRoom } from './protocol'
import { QrCode } from './QrCode'
import { SeatList } from './SeatList'
import styles from './Room.module.css'

type Props = {
  room: PublicRoom
  you: MemberId
  link: string
  onReorder: (order: MemberId[]) => void
  onRemove: (memberId: MemberId) => void
}

export function Lobby({ room, you, link, onReorder, onRemove }: Props) {
  const isHost = room.hostId === you
  const host = room.players.find((player) => player.id === room.hostId)

  async function share() {
    if (navigator.share) {
      await navigator.share({ title: 'Join my game', url: link }).catch(() => undefined)
      return
    }
    await navigator.clipboard?.writeText(link)
    showToast('Link copied. Send it to your friends.')
  }

  return (
    <section className={styles.lobby} data-testid="lobby">
      <div className={styles.invite}>
        <p className={styles.codeLabel}>Room code</p>
        <p className={styles.code} data-testid="room-code">
          {room.code}
        </p>
        <QrCode value={link} label={`QR code to join room ${room.code}`} />
        <a className={styles.link} href={link} data-testid="room-link">
          {link}
        </a>
        <button type="button" className={styles.primary} onClick={share} data-testid="room-share">
          <Share2 className="size-4" aria-hidden />
          Share link
        </button>
      </div>

      <h2>Players ({room.players.length})</h2>
      {isHost && <p className={styles.muted}>Drag the handle to change seats. Seat order is the turn order.</p>}
      <SeatList
        players={room.players}
        hostId={room.hostId}
        you={you}
        canEdit={isHost}
        onReorder={onReorder}
        onRemove={onRemove}
      />

      {room.watchers.length > 0 && (
        <>
          <h2>Watching ({room.watchers.length})</h2>
          <ul className={styles.watchers} data-testid="lobby-watchers">
            {room.watchers.map((watcher) => (
              <li key={watcher.id} data-testid={`lobby-watcher-${watcher.id}`}>
                {watcher.name}
                {isHost && (
                  <button
                    type="button"
                    className={`${styles.remove} ml-auto`}
                    aria-label={`Remove ${watcher.name}`}
                    title={`Remove ${watcher.name}`}
                    onClick={() => onRemove(watcher.id)}
                    data-testid={`lobby-remove-${watcher.id}`}
                  >
                    <X className="size-5" aria-hidden />
                  </button>
                )}
              </li>
            ))}
          </ul>
        </>
      )}

      {!isHost && host && <p className={styles.muted} data-testid="lobby-waiting">Waiting for {host.name} to set up the game.</p>}
    </section>
  )
}
