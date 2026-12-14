export function moveItem<T>(items: readonly T[], from: number, to: number): T[] {
  const next = [...items]
  const [moved] = next.splice(from, 1)
  next.splice(to, 0, moved)
  return next
}

export function clampIndex(index: number, length: number): number {
  return Math.min(Math.max(index, 0), length - 1)
}

export function dragShift(index: number, from: number, to: number): -1 | 0 | 1 {
  if (index === from) return 0
  if (from < to && index > from && index <= to) return -1
  if (from > to && index >= to && index < from) return 1
  return 0
}
