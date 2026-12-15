import { afterEach, describe, expect, it, vi } from 'vitest'
import { buzz } from './haptics'

describe('buzz', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('vibrates with a short pattern per kind of tap', () => {
    const vibrate = vi.fn()
    vi.stubGlobal('navigator', { vibrate })
    buzz()
    buzz('confirm')
    buzz('reveal')
    expect(vibrate.mock.calls).toEqual([[10], [20], [[30, 40, 30]]])
  })

  it('does nothing on phones without vibration', () => {
    vi.stubGlobal('navigator', {})
    expect(() => buzz('confirm')).not.toThrow()
  })
})
