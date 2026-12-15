import { Crown, GripVertical, X } from 'lucide-react'
import { useRef, useState } from 'react'
import type { KeyboardEvent, PointerEvent } from 'react'
import type { MemberId, PublicMember } from './protocol'
import { clampIndex, dragShift, moveItem } from './seats'
import styles from './Room.module.css'

type Props = {
  players: PublicMember[]
  hostId: MemberId
  you: MemberId
  canEdit: boolean
  onReorder: (order: MemberId[]) => void
  onRemove: (memberId: MemberId) => void
}

type Drag = { from: number; to: number; step: number }
type Gesture = { pointerId: number; startY: number; row: HTMLElement }

function rowStep(list: HTMLElement | null, row: HTMLElement): number {
  const rows = list ? [...list.children] : []
  if (rows.length < 2) return row.getBoundingClientRect().height
  return rows[1].getBoundingClientRect().top - rows[0].getBoundingClientRect().top
}

type PendingOrder = { basis: string; order: MemberId[] }

function orderKey(players: PublicMember[]): string {
  return players.map((player) => player.id).join('|')
}

function inOrder(players: PublicMember[], pending: PendingOrder | null): PublicMember[] {
  if (!pending || pending.basis !== orderKey(players)) return players
  const byId = new Map(players.map((player) => [player.id, player]))
  return pending.order.flatMap((id) => byId.get(id) ?? [])
}

export function SeatList({ players: serverPlayers, hostId, you, canEdit, onReorder, onRemove }: Props) {
  const [pendingOrder, setPendingOrder] = useState<PendingOrder | null>(null)
  const [drag, setDrag] = useState<Drag | null>(null)
  const listRef = useRef<HTMLOListElement>(null)
  const gesture = useRef<Gesture | null>(null)
  const players = inOrder(serverPlayers, pendingOrder)

  function commit(from: number, to: number) {
    if (from === to) return
    const order = moveItem(players, from, to).map((player) => player.id)
    setPendingOrder({ basis: orderKey(serverPlayers), order })
    onReorder(order)
  }

  function startDrag(event: PointerEvent<HTMLButtonElement>, index: number) {
    const row = event.currentTarget.closest('li')
    if (!row) return
    event.currentTarget.setPointerCapture(event.pointerId)
    gesture.current = { pointerId: event.pointerId, startY: event.clientY, row }
    setDrag({ from: index, to: index, step: rowStep(listRef.current, row) })
  }

  function moveDrag(event: PointerEvent<HTMLButtonElement>) {
    const current = gesture.current
    if (!current || !drag || event.pointerId !== current.pointerId) return
    const dy = event.clientY - current.startY
    current.row.style.transform = `translateY(${dy}px)`
    const to = clampIndex(drag.from + Math.round(dy / drag.step), players.length)
    if (to !== drag.to) setDrag({ ...drag, to })
  }

  function endDrag(event: PointerEvent<HTMLButtonElement>, keep = true) {
    const current = gesture.current
    if (!current || !drag || event.pointerId !== current.pointerId) return
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId)
    current.row.style.transform = ''
    gesture.current = null
    setDrag(null)
    if (keep) commit(drag.from, drag.to)
  }

  function keyMove(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const delta = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0
    if (delta === 0) return
    event.preventDefault()
    commit(index, clampIndex(index + delta, players.length))
  }

  return (
    <ol className={styles.seats} ref={listRef} data-testid="lobby-players">
      {players.map((player, index) => {
        const shift = drag ? dragShift(index, drag.from, drag.to) * drag.step : 0
        const dragging = drag?.from === index
        return (
          <li
            key={player.id}
            className={dragging ? `${styles.seat} ${styles.dragging}` : styles.seat}
            style={dragging || shift === 0 ? undefined : { transform: `translateY(${shift}px)` }}
            data-testid={`lobby-player-${player.id}`}
            data-name={player.name}
          >
            <span className={styles.seatNumber}>{index + 1}</span>
            <span role="img" className={player.online ? styles.online : styles.offline} aria-label={player.online ? 'online' : 'offline'} />
            <span className={styles.seatName}>
              {player.name}
              {player.id === hostId && (
                <span className={styles.tag}>
                  <Crown className="mr-1 inline size-3 align-[-1px]" aria-hidden />
                  host
                </span>
              )}
              {player.id === you && <span className={styles.tag}>you</span>}
            </span>
            {canEdit && player.id !== hostId && (
              <button
                type="button"
                className={styles.remove}
                aria-label={`Remove ${player.name}`}
                title={`Remove ${player.name}`}
                onClick={() => onRemove(player.id)}
                data-testid={`lobby-remove-${player.id}`}
              >
                <X className="size-5" aria-hidden />
              </button>
            )}
            {canEdit && (
              <button
                type="button"
                className={styles.handle}
                aria-label={`Move ${player.name}`}
                onPointerDown={(event) => startDrag(event, index)}
                onPointerMove={moveDrag}
                onPointerUp={endDrag}
                onPointerCancel={(event) => endDrag(event, false)}
                onKeyDown={(event) => keyMove(event, index)}
                data-testid={`lobby-handle-${player.id}`}
              >
                <GripVertical className="size-5" aria-hidden />
              </button>
            )}
          </li>
        )
      })}
    </ol>
  )
}
