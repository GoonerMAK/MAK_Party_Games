import { describe, expect, it } from 'vitest'
import { isRoomCode, newRoomCode, normalizeRoomCode, roomPath } from './code'
import { clampIndex, dragShift, moveItem } from './seats'

describe('room codes', () => {
  it('makes 4 capital letters without I or O', () => {
    for (let i = 0; i < 200; i++) {
      const code = newRoomCode()
      expect(code).toMatch(/^[A-HJ-NP-Z]{4}$/)
    }
  })

  it('uses the given random source', () => {
    expect(newRoomCode(() => 0)).toBe('AAAA')
    expect(newRoomCode((size) => size - 1)).toBe('ZZZZ')
  })

  it('normalizes typed codes and checks their shape', () => {
    expect(normalizeRoomCode(' wolf ')).toBe('WOLF')
    expect(isRoomCode('WOLF')).toBe(true)
    expect(isRoomCode('WOL')).toBe(false)
    expect(isRoomCode('wolf')).toBe(false)
    expect(isRoomCode('WO1F')).toBe(false)
  })

  it('builds the join path', () => {
    expect(roomPath('werewolf', 'WOLF')).toBe('/werewolf/room/WOLF')
  })
})

describe('seat moves', () => {
  it('moves an item to a new index', () => {
    expect(moveItem(['a', 'b', 'c', 'd'], 0, 2)).toEqual(['b', 'c', 'a', 'd'])
    expect(moveItem(['a', 'b', 'c', 'd'], 3, 1)).toEqual(['a', 'd', 'b', 'c'])
    expect(moveItem(['a', 'b'], 1, 1)).toEqual(['a', 'b'])
  })

  it('clamps an index into the list', () => {
    expect(clampIndex(-2, 4)).toBe(0)
    expect(clampIndex(9, 4)).toBe(3)
    expect(clampIndex(2, 4)).toBe(2)
  })

  it('shifts the rows between the drag start and target', () => {
    expect([0, 1, 2, 3].map((i) => dragShift(i, 0, 2))).toEqual([0, -1, -1, 0])
    expect([0, 1, 2, 3].map((i) => dragShift(i, 3, 1))).toEqual([0, 1, 1, 0])
    expect([0, 1, 2].map((i) => dragShift(i, 1, 1))).toEqual([0, 0, 0])
  })
})
