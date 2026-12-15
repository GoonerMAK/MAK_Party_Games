import { describe, expect, it } from 'vitest'
import { parseClientMessage, ROOM_CAPACITY } from './protocol'
import { beginGame, cleanName, createRoom, endGame, HOST_TAKEOVER_MS, hostLeft, hostReturned, join, remove, reorder, setDraft, takeHost, toPublic } from './room'
import type { Room } from './room'

const KEY = (n: number) => `key-${String(n).padStart(16, '0')}`
const DRAFT = { deck: [] }

function startGame(room: Room): Room {
  const result = beginGame(room, room.hostId, new Set(room.players.map((p) => p.id)), { started: true })
  if (!result.ok) throw new Error(result.error)
  return result.room
}

function hostRoom(): Room {
  const result = createRoom('WOLF', 'werewolf', { id: 'h', key: KEY(0), name: 'Host' }, DRAFT)
  if (!result.ok) throw new Error(result.error)
  return result.room
}

function withPlayers(room: Room, names: string[]): Room {
  return names.reduce((current, name, index) => {
    const result = join(current, { id: `p${index + 1}`, key: KEY(index + 1), name })
    if (!result.ok) throw new Error(result.error)
    return result.room
  }, room)
}

describe('cleanName', () => {
  it('trims and collapses spaces', () => {
    expect(cleanName('  Ana   Lee ')).toBe('Ana Lee')
  })

  it('rejects empty and too long names', () => {
    expect(cleanName('   ')).toBeNull()
    expect(cleanName(undefined)).toBeNull()
    expect(cleanName('x'.repeat(21))).toBeNull()
    expect(cleanName('x'.repeat(20))).toBe('x'.repeat(20))
  })
})

describe('createRoom', () => {
  it('makes the creator host and first seat', () => {
    const room = hostRoom()
    expect(room).toMatchObject({ code: 'WOLF', game: 'werewolf', hostId: 'h', phase: 'lobby', watchers: [] })
    expect(room.players.map((p) => p.name)).toEqual(['Host'])
  })

  it('needs a valid name', () => {
    expect(createRoom('WOLF', 'werewolf', { id: 'h', key: KEY(0) }, DRAFT)).toEqual({ ok: false, error: 'needName' })
    expect(createRoom('WOLF', 'werewolf', { id: 'h', key: KEY(0), name: ' ' }, DRAFT)).toEqual({ ok: false, error: 'badName' })
  })
})

describe('join', () => {
  it('adds players to the end of the seat order', () => {
    const room = withPlayers(hostRoom(), ['Ann', 'Ben'])
    expect(room.players.map((p) => p.name)).toEqual(['Host', 'Ann', 'Ben'])
  })

  it('returns the same seat for a known key, ignoring the name', () => {
    const room = withPlayers(hostRoom(), ['Ann'])
    const again = join(room, { id: 'new', key: KEY(1), name: 'Someone else' })
    expect(again).toEqual({ ok: true, room, memberId: 'p1' })
  })

  it('asks for a name from an unknown key without one', () => {
    expect(join(hostRoom(), { id: 'x', key: KEY(9) })).toEqual({ ok: false, error: 'needName' })
  })

  it('refuses a name already in the room, ignoring case', () => {
    const room = withPlayers(hostRoom(), ['Ann'])
    expect(join(room, { id: 'x', key: KEY(9), name: ' ann ' })).toEqual({ ok: false, error: 'nameTaken' })
  })

  it('refuses a bad name', () => {
    expect(join(hostRoom(), { id: 'x', key: KEY(9), name: '' })).toEqual({ ok: false, error: 'badName' })
  })

  it('holds at most 20 people, players and watchers together', () => {
    const names = Array.from({ length: ROOM_CAPACITY - 2 }, (_, i) => `P${i}`)
    const started = startGame(withPlayers(hostRoom(), names))
    const watched = join(started, { id: 'w', key: KEY(50), name: 'Watcher' })
    if (!watched.ok) throw new Error(watched.error)
    expect(join(watched.room, { id: 'x', key: KEY(51), name: 'Late' })).toEqual({ ok: false, error: 'roomFull' })
  })

  it('lets a known key back in even when the room is full', () => {
    const names = Array.from({ length: ROOM_CAPACITY - 1 }, (_, i) => `P${i}`)
    const room = withPlayers(hostRoom(), names)
    expect(join(room, { id: 'x', key: KEY(3) })).toMatchObject({ ok: true, memberId: 'p3' })
  })

  it('makes newcomers watchers once the game has started', () => {
    const room = startGame(withPlayers(hostRoom(), ['Ann']))
    const result = join(room, { id: 'w', key: KEY(9), name: 'Late' })
    if (!result.ok) throw new Error(result.error)
    expect(result.room.players.map((p) => p.name)).toEqual(['Host', 'Ann'])
    expect(result.room.watchers.map((p) => p.name)).toEqual(['Late'])
  })
})

describe('setDraft', () => {
  it('lets only the host change the setup, and only in the lobby', () => {
    const room = withPlayers(hostRoom(), ['Ann'])
    const changed = setDraft(room, 'h', { deck: ['seer'] })
    expect(changed).toMatchObject({ ok: true, room: { draft: { deck: ['seer'] } } })
    expect(setDraft(room, 'p1', { deck: [] })).toEqual({ ok: false, error: 'notHost' })
    expect(setDraft(startGame(room), 'h', { deck: [] })).toEqual({ ok: false, error: 'notInLobby' })
  })
})

describe('beginGame', () => {
  it('starts the match when the host asks and every player is online', () => {
    const room = withPlayers(hostRoom(), ['Ann'])
    const result = beginGame(room, 'h', new Set(['h', 'p1']), { round: 1 })
    expect(result).toMatchObject({ ok: true, room: { phase: 'playing', match: { round: 1 } } })
  })

  it('refuses non-hosts, offline players and a second start', () => {
    const room = withPlayers(hostRoom(), ['Ann'])
    expect(beginGame(room, 'p1', new Set(['h', 'p1']), {})).toEqual({ ok: false, error: 'notHost' })
    expect(beginGame(room, 'h', new Set(['h']), {})).toEqual({ ok: false, error: 'playersOffline' })
    expect(beginGame(startGame(room), 'h', new Set(['h', 'p1']), {})).toEqual({ ok: false, error: 'notInLobby' })
  })

  it('needs former watchers online too once they have seats', () => {
    const watched = join(startGame(withPlayers(hostRoom(), ['Ann'])), { id: 'w', key: KEY(9), name: 'Late' })
    if (!watched.ok) throw new Error(watched.error)
    const ended = endGame(watched.room, 'h')
    if (!ended.ok) throw new Error(ended.error)
    expect(beginGame(ended.room, 'h', new Set(['h', 'p1']), {})).toEqual({ ok: false, error: 'playersOffline' })
  })
})

describe('endGame', () => {
  it('returns to the lobby, clears the match and seats watchers after the players', () => {
    const result = join(startGame(withPlayers(hostRoom(), ['Ann'])), { id: 'w', key: KEY(9), name: 'Late' })
    if (!result.ok) throw new Error(result.error)
    const ended = endGame(result.room, 'h')
    if (!ended.ok) throw new Error(ended.error)
    expect(ended.room).toMatchObject({ phase: 'lobby', match: null, watchers: [] })
    expect(ended.room.players.map((p) => p.name)).toEqual(['Host', 'Ann', 'Late'])
  })

  it('refuses non-hosts and a room that is not playing', () => {
    const room = withPlayers(hostRoom(), ['Ann'])
    expect(endGame(startGame(room), 'p1')).toEqual({ ok: false, error: 'notHost' })
    expect(endGame(room, 'h')).toEqual({ ok: false, error: 'notPlaying' })
  })
})

describe('during a game', () => {
  it('keeps seats fixed but still lets the host remove a watcher', () => {
    const watched = join(startGame(withPlayers(hostRoom(), ['Ann'])), { id: 'w', key: KEY(9), name: 'Late' })
    if (!watched.ok) throw new Error(watched.error)
    expect(reorder(watched.room, 'h', ['p1', 'h'])).toEqual({ ok: false, error: 'notInLobby' })
    expect(remove(watched.room, 'h', 'p1')).toEqual({ ok: false, error: 'notInLobby' })
    expect(remove(watched.room, 'h', 'w')).toMatchObject({ ok: true })
  })
})

describe('reorder', () => {
  it('lets the host set a new seat order', () => {
    const room = withPlayers(hostRoom(), ['Ann', 'Ben'])
    const result = reorder(room, 'h', ['p2', 'h', 'p1'])
    if (!result.ok) throw new Error(result.error)
    expect(result.room.players.map((p) => p.name)).toEqual(['Ben', 'Host', 'Ann'])
  })

  it('refuses anyone but the host', () => {
    const room = withPlayers(hostRoom(), ['Ann'])
    expect(reorder(room, 'p1', ['p1', 'h'])).toEqual({ ok: false, error: 'notHost' })
  })

  it('refuses an order that is not exactly the current players', () => {
    const room = withPlayers(hostRoom(), ['Ann', 'Ben'])
    expect(reorder(room, 'h', ['p1', 'h'])).toEqual({ ok: false, error: 'badOrder' })
    expect(reorder(room, 'h', ['p1', 'h', 'h'])).toEqual({ ok: false, error: 'badOrder' })
    expect(reorder(room, 'h', ['p1', 'h', 'zz'])).toEqual({ ok: false, error: 'badOrder' })
  })
})

describe('remove', () => {
  it('lets the host remove a player or watcher', () => {
    const room = withPlayers(hostRoom(), ['Ann', 'Ben'])
    const result = remove(room, 'h', 'p1')
    if (!result.ok) throw new Error(result.error)
    expect(result.room.players.map((p) => p.name)).toEqual(['Host', 'Ben'])
  })

  it('frees the name and key, so the phone can join again as a new player', () => {
    const removed = remove(withPlayers(hostRoom(), ['Ann']), 'h', 'p1')
    if (!removed.ok) throw new Error(removed.error)
    expect(join(removed.room, { id: 'again', key: KEY(1) })).toEqual({ ok: false, error: 'needName' })
    expect(join(removed.room, { id: 'again', key: KEY(7), name: 'Ann' })).toMatchObject({ ok: true, memberId: 'again' })
  })

  it('refuses non-hosts, the host themself and unknown ids', () => {
    const room = withPlayers(hostRoom(), ['Ann'])
    expect(remove(room, 'p1', 'h')).toEqual({ ok: false, error: 'notHost' })
    expect(remove(room, 'h', 'h')).toEqual({ ok: false, error: 'notFound' })
    expect(remove(room, 'h', 'zz')).toEqual({ ok: false, error: 'notFound' })
  })
})

describe('toPublic', () => {
  it('never includes the secret keys and marks who is online', () => {
    const room = withPlayers(hostRoom(), ['Ann'])
    const view = toPublic(room, new Set(['p1']), 0)
    expect(JSON.stringify(view)).not.toContain('key-')
    expect(view.players).toEqual([
      { id: 'h', name: 'Host', online: false },
      { id: 'p1', name: 'Ann', online: true },
    ])
  })
})

describe('parseClientMessage', () => {
  it('accepts well-formed messages', () => {
    expect(parseClientMessage(JSON.stringify({ type: 'hello', key: KEY(1), game: 'werewolf', name: 'Ann', create: true }))).toEqual({
      type: 'hello',
      key: KEY(1),
      game: 'werewolf',
      name: 'Ann',
      create: true,
    })
    expect(parseClientMessage(JSON.stringify({ type: 'reorder', order: ['a', 'b'] }))).toEqual({ type: 'reorder', order: ['a', 'b'] })
    expect(parseClientMessage(JSON.stringify({ type: 'remove', memberId: 'a' }))).toEqual({ type: 'remove', memberId: 'a' })
  })

  it('rejects malformed messages', () => {
    expect(parseClientMessage('not json')).toBeNull()
    expect(parseClientMessage(new ArrayBuffer(2))).toBeNull()
    expect(parseClientMessage(JSON.stringify({ type: 'hello', key: 'short', game: 'werewolf' }))).toBeNull()
    expect(parseClientMessage(JSON.stringify({ type: 'reorder', order: [1] }))).toBeNull()
    expect(parseClientMessage(JSON.stringify({ type: 'nope' }))).toBeNull()
  })
})

describe('host hand-over', () => {
  const everyone = new Set(['h', 'p1', 'p2'])
  const withoutHost = new Set(['p1', 'p2'])

  it('lets an online player take over 30 s after the host’s phone left, in the lobby or mid-game', () => {
    for (const room of [withPlayers(hostRoom(), ['Ann', 'Ben']), startGame(withPlayers(hostRoom(), ['Ann', 'Ben']))]) {
      const away = hostLeft(room, 1000)
      expect(toPublic(away, withoutHost, 1000 + HOST_TAKEOVER_MS - 1)).toMatchObject({ hostAway: true, canTakeHost: false })
      expect(takeHost(away, 'p1', withoutHost, 1000 + HOST_TAKEOVER_MS - 1)).toEqual({ ok: false, error: 'cannotTakeHost' })
      expect(toPublic(away, withoutHost, 1000 + HOST_TAKEOVER_MS)).toMatchObject({ hostAway: true, canTakeHost: true })
      const taken = takeHost(away, 'p1', withoutHost, 1000 + HOST_TAKEOVER_MS)
      if (!taken.ok) throw new Error(taken.error)
      expect(taken.room).toMatchObject({ hostId: 'p1', hostAwaySince: null, phase: room.phase, match: room.match })
      expect(takeHost(taken.room, 'p2', withoutHost, 99_999)).toEqual({ ok: false, error: 'cannotTakeHost' })
    }
  })

  it('refuses watchers, offline players, and anyone while the host is back', () => {
    const room = startGame(withPlayers(hostRoom(), ['Ann', 'Ben']))
    const watching = join(room, { id: 'w', key: KEY(9), name: 'Wes' })
    if (!watching.ok) throw new Error(watching.error)
    const away = hostLeft(watching.room, 0)
    expect(takeHost(away, 'w', new Set(['w', 'p1']), HOST_TAKEOVER_MS)).toEqual({ ok: false, error: 'cannotTakeHost' })
    expect(takeHost(away, 'p2', new Set(['p1']), HOST_TAKEOVER_MS)).toEqual({ ok: false, error: 'cannotTakeHost' })
    expect(takeHost(away, 'p1', everyone, HOST_TAKEOVER_MS)).toEqual({ ok: false, error: 'cannotTakeHost' })
    expect(takeHost(hostReturned(away), 'p1', withoutHost, HOST_TAKEOVER_MS)).toEqual({ ok: false, error: 'cannotTakeHost' })
    expect(toPublic(away, everyone, HOST_TAKEOVER_MS)).toMatchObject({ hostAway: false, canTakeHost: false })
  })

  it('keeps the first leave time when the host drops again', () => {
    expect(hostLeft(hostLeft(hostRoom(), 5), 50).hostAwaySince).toBe(5)
  })

  it('accepts the take-over message', () => {
    expect(parseClientMessage(JSON.stringify({ type: 'takeHost' }))).toEqual({ type: 'takeHost' })
  })
})
