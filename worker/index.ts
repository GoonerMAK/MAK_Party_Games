import { routePartykitRequest, Server } from 'partyserver'
import type { Connection, WSMessage } from 'partyserver'
import { isRoomCode } from '../src/rooms/code'
import { parseClientMessage } from '../src/rooms/protocol'
import type { ClientMessage, MemberId, RoomError, ServerMessage } from '../src/rooms/protocol'
import { createRoom, join, remove, reorder, toPublic } from '../src/rooms/room'
import type { JoinResult, Room } from '../src/rooms/room'

const EMPTY_ROOM_LIFETIME_MS = 30 * 60 * 1000
const REMOVED_CLOSE_CODE = 4000

type Seat = { memberId: MemberId }
type Hello = Extract<ClientMessage, { type: 'hello' }>

function send(connection: Connection, message: ServerMessage) {
  connection.send(JSON.stringify(message))
}

function sendError(connection: Connection, error: RoomError) {
  send(connection, { type: 'error', error })
}

export class RoomServer extends Server<Env> {
  static options = { hibernate: true }

  room: Room | null = null

  async onStart() {
    this.room = (await this.ctx.storage.get<Room>('room')) ?? null
  }

  async onConnect() {
    await this.ctx.storage.deleteAlarm()
  }

  async onMessage(connection: Connection<Seat>, raw: WSMessage) {
    const message = parseClientMessage(raw)
    if (!message) return sendError(connection, 'badMessage')
    if (message.type === 'hello') return this.hello(connection, message)

    const actorId = connection.state?.memberId
    if (!this.room || !actorId) return sendError(connection, 'notFound')
    const result = message.type === 'reorder' ? reorder(this.room, actorId, message.order) : remove(this.room, actorId, message.memberId)
    if (!result.ok) return sendError(connection, result.error)
    if (message.type === 'remove') this.dropMember(message.memberId)
    await this.save(result.room)
  }

  async onClose(connection: Connection) {
    await this.leave(connection)
  }

  async onError(connection: Connection) {
    await this.leave(connection)
  }

  private async leave(connection: Connection) {
    const remaining = [...this.getConnections()].filter((other) => other.id !== connection.id)
    if (remaining.length === 0) {
      await this.ctx.storage.setAlarm(Date.now() + EMPTY_ROOM_LIFETIME_MS)
      return
    }
    this.broadcastRoom(connection.id)
  }

  async onAlarm() {
    if ([...this.getConnections()].length > 0) return
    this.room = null
    await this.ctx.storage.deleteAll()
  }

  private async hello(connection: Connection<Seat>, hello: Hello) {
    const result = this.admit(hello)
    if (!result.ok) return sendError(connection, result.error)
    connection.setState({ memberId: result.memberId })
    await this.save(result.room)
  }

  private admit(hello: Hello): JoinResult {
    const newcomer = { id: crypto.randomUUID(), key: hello.key, name: hello.name }
    if (!this.room) {
      if (!hello.create) return { ok: false, error: 'noRoom' }
      const created = createRoom(this.name, hello.game, newcomer)
      return created.ok ? { ok: true, room: created.room, memberId: newcomer.id } : created
    }
    if (this.room.game !== hello.game) return { ok: false, error: 'wrongGame' }
    const joined = join(this.room, newcomer)
    if (hello.create && joined.ok && joined.memberId === newcomer.id) return { ok: false, error: 'codeTaken' }
    if (hello.create && !joined.ok) return { ok: false, error: 'codeTaken' }
    return joined
  }

  private dropMember(memberId: MemberId) {
    for (const connection of this.getConnections<Seat>()) {
      if (connection.state?.memberId !== memberId) continue
      send(connection, { type: 'removed' })
      connection.setState(null)
      connection.close(REMOVED_CLOSE_CODE, 'removed')
    }
  }

  private async save(room: Room) {
    this.room = room
    await this.ctx.storage.put('room', room)
    this.broadcastRoom()
  }

  private broadcastRoom(closingId?: string) {
    if (!this.room) return
    const seated = [...this.getConnections<Seat>()].filter((connection) => connection.id !== closingId && connection.state?.memberId)
    const online = new Set(seated.map((connection) => connection.state!.memberId))
    const room = toPublic(this.room, online)
    for (const connection of seated) send(connection, { type: 'room', room, you: connection.state!.memberId })
  }
}

export default {
  async fetch(request, env) {
    const response = await routePartykitRequest(request, env, {
      onBeforeConnect: (_request, lobby) => (isRoomCode(lobby.name) ? undefined : new Response('Unknown room code', { status: 400 })),
    })
    return response ?? new Response('Not found', { status: 404 })
  },
} satisfies ExportedHandler<Env>
