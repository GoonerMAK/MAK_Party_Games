import PartySocket from 'partysocket'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ROOM_PARTY } from './protocol'
import type { ClientMessage, MemberId, PublicRoom, RoomError, ServerMessage } from './protocol'

export type RoomIntent = { create?: boolean; name?: string }

export type RoomView =
  | { status: 'connecting' }
  | { status: 'needName'; error?: RoomError; removed?: boolean }
  | { status: 'joined'; room: PublicRoom; you: MemberId; match: unknown; error?: RoomError; errorId?: number }
  | { status: 'failed'; error: RoomError }

const NAME_ERRORS: RoomError[] = ['needName', 'badName', 'nameTaken', 'roomFull']
const FATAL_ERRORS: RoomError[] = ['noRoom', 'wrongGame']

function storageKey(code: string) {
  return `room-key:${code}`
}

function seatKey(code: string): string {
  const existing = localStorage.getItem(storageKey(code))
  if (existing) return existing
  const created = crypto.randomUUID()
  localStorage.setItem(storageKey(code), created)
  return created
}

function forgetSeatKey(code: string) {
  localStorage.removeItem(storageKey(code))
}

export function useRoom(code: string, game: string, intent: RoomIntent, onCodeTaken: () => void) {
  const [view, setView] = useState<RoomView>({ status: 'connecting' })
  const socketRef = useRef<PartySocket | null>(null)
  const pending = useRef<RoomIntent>(intent)
  const codeTaken = useRef(onCodeTaken)
  const errorCount = useRef(0)

  useEffect(() => {
    codeTaken.current = onCodeTaken
  }, [onCodeTaken])

  useEffect(() => {
    const socket = new PartySocket({ host: location.host, party: ROOM_PARTY, room: code })
    socketRef.current = socket

    const hello = () => {
      const message: ClientMessage = { type: 'hello', key: seatKey(code), game, name: pending.current.name, create: pending.current.create }
      socket.send(JSON.stringify(message))
    }

    const receive = (event: MessageEvent) => {
      const message = JSON.parse(String(event.data)) as ServerMessage
      if (message.type === 'room') {
        pending.current = {}
        setView({ status: 'joined', room: message.room, you: message.you, match: message.match })
        return
      }
      if (message.type === 'removed') {
        forgetSeatKey(code)
        pending.current = {}
        setView({ status: 'needName', removed: true })
        return
      }
      const { error } = message
      if (error === 'codeTaken') return codeTaken.current()
      if (FATAL_ERRORS.includes(error)) return setView({ status: 'failed', error })
      if (NAME_ERRORS.includes(error)) {
        pending.current = { create: pending.current.create }
        setView((current) => ({ status: 'needName', error: error === 'needName' ? undefined : error, removed: current.status === 'needName' && current.removed }))
        return
      }
      errorCount.current += 1
      const errorId = errorCount.current
      setView((current) => (current.status === 'joined' ? { ...current, error, errorId } : current))
    }

    socket.addEventListener('open', hello)
    socket.addEventListener('message', receive)
    return () => {
      socket.removeEventListener('open', hello)
      socket.removeEventListener('message', receive)
      socket.close()
      socketRef.current = null
    }
  }, [code, game])

  const send = useCallback((message: ClientMessage) => socketRef.current?.send(JSON.stringify(message)), [])

  const joinAs = useCallback(
    (name: string) => {
      pending.current = { ...pending.current, name }
      send({ type: 'hello', key: seatKey(code), game, name, create: pending.current.create })
    },
    [code, game, send],
  )

  const reorder = useCallback((order: MemberId[]) => send({ type: 'reorder', order }), [send])
  const remove = useCallback((memberId: MemberId) => send({ type: 'remove', memberId }), [send])
  const setup = useCallback((draft: unknown) => send({ type: 'setup', draft }), [send])
  const start = useCallback(() => send({ type: 'start' }), [send])
  const act = useCallback((action: unknown) => send({ type: 'act', action }), [send])
  const end = useCallback(() => send({ type: 'end' }), [send])
  const takeHost = useCallback(() => send({ type: 'takeHost' }), [send])

  return { view, joinAs, reorder, remove, takeHost, controls: { setup, start, act, end } }
}
