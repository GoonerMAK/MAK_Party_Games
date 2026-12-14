import { describe, expect, it } from 'vitest'
import { nextRandom, shuffle } from './rng'

describe('nextRandom', () => {
  it('gives the same value and next state for the same state', () => {
    expect(nextRandom(12345)).toEqual(nextRandom(12345))
  })

  it('gives the same sequence for the same seed', () => {
    const run = (seed: number) => {
      const values: number[] = []
      let state = seed
      for (let i = 0; i < 20; i++) {
        const [value, next] = nextRandom(state)
        values.push(value)
        state = next
      }
      return values
    }
    expect(run(99)).toEqual(run(99))
    expect(run(99)).not.toEqual(run(100))
  })

  it('stays in [0, 1) and spreads values', () => {
    let state = 7
    const seen = new Set<number>()
    let low = 0
    for (let i = 0; i < 2000; i++) {
      const [value, next] = nextRandom(state)
      expect(value).toBeGreaterThanOrEqual(0)
      expect(value).toBeLessThan(1)
      if (value < 0.5) low++
      seen.add(value)
      state = next
    }
    expect(seen.size).toBeGreaterThan(1900)
    expect(low).toBeGreaterThan(800)
    expect(low).toBeLessThan(1200)
  })
})

describe('shuffle', () => {
  const items = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']

  it('keeps the same multiset', () => {
    const withDupes = ['x', 'x', 'y', 'z', 'z', 'z']
    const [shuffled] = shuffle(withDupes, 3)
    expect([...shuffled].sort()).toEqual([...withDupes].sort())
  })

  it('is deterministic for the same state', () => {
    expect(shuffle(items, 42)).toEqual(shuffle(items, 42))
  })

  it('does not change the input', () => {
    const copy = [...items]
    shuffle(items, 5)
    expect(items).toEqual(copy)
  })

  it('gives different orders for different seeds', () => {
    const orders = new Set<string>()
    for (let seed = 1; seed <= 20; seed++) orders.add(shuffle(items, seed)[0].join(''))
    expect(orders.size).toBeGreaterThan(5)
  })

  it('returns a next state usable for another draw', () => {
    const [, next] = shuffle(items, 11)
    expect(typeof next).toBe('number')
    expect(shuffle(items, 11)[1]).toBe(next)
  })
})
