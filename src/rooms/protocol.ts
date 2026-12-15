export const ROOM_CAPACITY = 20
export const NAME_MAX_LENGTH = 20
export const ROOM_PARTY = 'room'

export type MemberId = string
export type RoomPhase = 'lobby' | 'playing'

export type PublicMember = { id: MemberId; name: string; online: boolean }

export type PublicRoom = {
  code: string
  game: string
  hostId: MemberId
  phase: RoomPhase
  hostAway: boolean
  canTakeHost: boolean
  players: PublicMember[]
  watchers: PublicMember[]
  draft: unknown
}

export type RoomError =
  | 'noRoom'
  | 'codeTaken'
  | 'wrongGame'
  | 'needName'
  | 'badName'
  | 'nameTaken'
  | 'roomFull'
  | 'notHost'
  | 'badOrder'
  | 'notFound'
  | 'badMessage'
  | 'notInLobby'
  | 'notPlaying'
  | 'playersOffline'
  | 'badSetup'
  | 'cannotStart'
  | 'badAction'
  | 'cannotTakeHost'

export type ClientMessage =
  | { type: 'hello'; key: string; game: string; name?: string; create?: boolean }
  | { type: 'reorder'; order: MemberId[] }
  | { type: 'remove'; memberId: MemberId }
  | { type: 'setup'; draft: unknown }
  | { type: 'start' }
  | { type: 'act'; action: unknown }
  | { type: 'end' }
  | { type: 'takeHost' }

export type ServerMessage =
  | { type: 'room'; room: PublicRoom; you: MemberId; match: unknown }
  | { type: 'error'; error: RoomError }
  | { type: 'removed' }

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string')
}

export function parseClientMessage(raw: unknown): ClientMessage | null {
  if (typeof raw !== 'string') return null
  let data: unknown
  try {
    data = JSON.parse(raw)
  } catch {
    return null
  }
  if (typeof data !== 'object' || data === null) return null
  const message = data as Record<string, unknown>
  switch (message.type) {
    case 'hello': {
      const { key, game, name, create } = message
      if (typeof key !== 'string' || key.length < 16 || key.length > 64 || typeof game !== 'string') return null
      if (name !== undefined && typeof name !== 'string') return null
      if (create !== undefined && typeof create !== 'boolean') return null
      return { type: 'hello', key, game, name, create }
    }
    case 'reorder':
      return isStringArray(message.order) ? { type: 'reorder', order: message.order } : null
    case 'remove':
      return typeof message.memberId === 'string' ? { type: 'remove', memberId: message.memberId } : null
    case 'setup':
      return 'draft' in message ? { type: 'setup', draft: message.draft } : null
    case 'act':
      return 'action' in message ? { type: 'act', action: message.action } : null
    case 'start':
    case 'end':
    case 'takeHost':
      return { type: message.type }
    default:
      return null
  }
}
