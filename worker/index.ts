import { routePartykitRequest, Server } from 'partyserver'
import type { Connection, WSMessage } from 'partyserver'
import { isRoomCode } from '../src/rooms/code'
import { ROOM_GAMES } from '../src/rooms/games'
import { parseClientMessage } from '../src/rooms/protocol'
import type { ClientMessage, MemberId, RoomError, ServerMessage } from '../src/rooms/protocol'
import { beginGame, createRoom, endGame, hostLeft, hostReturned, join, remove, reorder, setDraft, takeHost, takeoverAt, toPublic } from '../src/rooms/room'
import type { JoinResult, Room, RoomResult } from '../src/rooms/room'

const EMPTY_ROOM_LIFETIME_MS = 30 * 60 * 1000
const REMOVED_CLOSE_CODE = 4000

type ConnectionSeat = { memberId: MemberId }
type Hello = Extract<ClientMessage, { type: 'hello' }>
type RoomCommand = Exclude<ClientMessage, Hello>

function send(connection: Connection, message: ServerMessage) {
  connection.send(JSON.stringify(message))
}

function sendError(connection: Connection, error: RoomError) {
  send(connection, { type: 'error', error })
}

function randomSeed(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0] & 0x7fffffff
}

export class RoomServer extends Server<Env> {
  static options = { hibernate: true }

  room: Room | null = null
  expiresAt: number | null = null

  async onStart() {
    const stored = await this.ctx.storage.get<Room>('room')
    this.room = stored ? { ...stored, hostAwaySince: stored.hostAwaySince ?? null, draft: stored.draft ?? ROOM_GAMES[stored.game]?.initialDraft() ?? null, match: stored.match ?? null } : null
    this.expiresAt = (await this.ctx.storage.get<number>('expiresAt')) ?? null
  }

  async onConnect() {
    this.expiresAt = null
    await this.ctx.storage.delete('expiresAt')
    await this.schedule()
  }

  async onMessage(connection: Connection<ConnectionSeat>, raw: WSMessage) {
    const message = parseClientMessage(raw)
    if (!message) return sendError(connection, 'badMessage')
    if (message.type === 'hello') return this.hello(connection, message)

    const actorId = connection.state?.memberId
    if (!this.room || !actorId) return sendError(connection, 'notFound')
    const result = this.command(this.room, actorId, message)
    if (!result.ok) return sendError(connection, result.error)
    if (message.type === 'remove') this.dropMember(message.memberId)
    await this.save(result.room)
    await this.schedule()
  }

  async onClose(connection: Connection<ConnectionSeat>) {
    await this.leave(connection)
  }

  async onError(connection: Connection<ConnectionSeat>) {
    await this.leave(connection)
  }

  async onAlarm() {
    const now = Date.now()
    if (this.expiresAt !== null && now >= this.expiresAt && [...this.getConnections()].length === 0) {
      this.room = null
      this.expiresAt = null
      await this.ctx.storage.deleteAll()
      return
    }
    const room = this.room
    if (room && room.phase === 'playing') await this.save({ ...room, match: ROOM_GAMES[room.game].tick(room.match, now) })
    else this.broadcastRoom()
    await this.schedule()
  }

  private async schedule(closingId?: string) {
    const room = this.room
    const now = Date.now()
    const wake = room && room.phase === 'playing' ? ROOM_GAMES[room.game].wake(room.match, now) : null
    const takeover = room ? takeoverAt(room, this.onlineIds(closingId)) : null
    const times = [wake, takeover !== null && takeover > now ? takeover : null, this.expiresAt].filter((time): time is number => time !== null)
    if (times.length === 0) return this.ctx.storage.deleteAlarm()
    await this.ctx.storage.setAlarm(Math.min(...times))
  }

  private command(room: Room, actorId: MemberId, message: RoomCommand): RoomResult {
    const game = ROOM_GAMES[room.game]
    switch (message.type) {
      case 'reorder':
        return reorder(room, actorId, message.order)
      case 'remove':
        return remove(room, actorId, message.memberId)
      case 'setup': {
        const draft = game.parseDraft(message.draft)
        return draft === null ? { ok: false, error: 'badSetup' } : setDraft(room, actorId, draft)
      }
      case 'start': {
        const seats = room.players.map(({ id, name }) => ({ id, name }))
        if (!game.canStart(room.draft, seats)) return { ok: false, error: 'cannotStart' }
        return beginGame(room, actorId, this.onlineIds(), game.start(room.draft, seats, randomSeed()))
      }
      case 'act': {
        if (room.phase !== 'playing') return { ok: false, error: 'notPlaying' }
        const result = game.act(room.match, actorId, message.action, Date.now(), room.hostId)
        return result.ok ? { ok: true, room: { ...room, match: result.state } } : { ok: false, error: 'badAction' }
      }
      case 'end':
        return endGame(room, actorId)
      case 'takeHost':
        return takeHost(room, actorId, this.onlineIds(), Date.now())
    }
  }

  private async leave(connection: Connection<ConnectionSeat>) {
    const remaining = [...this.getConnections()].filter((other) => other.id !== connection.id)
    const room = this.room
    if (room && connection.state?.memberId === room.hostId && !this.onlineIds(connection.id).has(room.hostId)) {
      this.room = hostLeft(room, Date.now())
      await this.ctx.storage.put('room', this.room)
    }
    if (remaining.length === 0) {
      this.expiresAt = Date.now() + EMPTY_ROOM_LIFETIME_MS
      await this.ctx.storage.put('expiresAt', this.expiresAt)
      await this.schedule()
      return
    }
    this.broadcastRoom(connection.id)
    await this.schedule(connection.id)
  }

  private async hello(connection: Connection<ConnectionSeat>, hello: Hello) {
    const result = this.admit(hello)
    if (!result.ok) return sendError(connection, result.error)
    connection.setState({ memberId: result.memberId })
    await this.save(result.memberId === result.room.hostId ? hostReturned(result.room) : result.room)
    await this.schedule()
  }

  private admit(hello: Hello): JoinResult {
    const newcomer = { id: crypto.randomUUID(), key: hello.key, name: hello.name }
    if (!this.room) {
      const game = ROOM_GAMES[hello.game]
      if (!hello.create) return { ok: false, error: 'noRoom' }
      if (!game) return { ok: false, error: 'wrongGame' }
      const created = createRoom(this.name, hello.game, newcomer, game.initialDraft())
      return created.ok ? { ok: true, room: created.room, memberId: newcomer.id } : created
    }
    if (this.room.game !== hello.game) return { ok: false, error: 'wrongGame' }
    const joined = join(this.room, newcomer)
    if (hello.create && (!joined.ok || joined.memberId === newcomer.id)) return { ok: false, error: 'codeTaken' }
    return joined
  }

  private dropMember(memberId: MemberId) {
    for (const connection of this.getConnections<ConnectionSeat>()) {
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

  private seated(closingId?: string): Connection<ConnectionSeat>[] {
    return [...this.getConnections<ConnectionSeat>()].filter((connection) => connection.id !== closingId && connection.state?.memberId)
  }

  private onlineIds(closingId?: string): Set<MemberId> {
    return new Set(this.seated(closingId).map((connection) => connection.state!.memberId))
  }

  private broadcastRoom(closingId?: string) {
    if (!this.room) return
    const room = this.room
    const game = ROOM_GAMES[room.game]
    const now = Date.now()
    const publicRoom = toPublic(room, this.onlineIds(closingId), now)
    for (const connection of this.seated(closingId)) {
      const you = connection.state!.memberId
      send(connection, { type: 'room', room: publicRoom, you, match: room.match === null ? null : game.view(room.match, you, now) })
    }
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
