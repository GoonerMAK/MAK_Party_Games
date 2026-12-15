export type Buzz = 'tap' | 'confirm' | 'reveal'

const PATTERNS: Record<Buzz, number | number[]> = { tap: 10, confirm: 20, reveal: [30, 40, 30] }

export function buzz(kind: Buzz = 'tap'): void {
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return
  navigator.vibrate(PATTERNS[kind])
}
