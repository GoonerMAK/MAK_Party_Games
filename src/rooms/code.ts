const CODE_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ'
const CODE_LENGTH = 4

function cryptoRandomIndex(size: number): number {
  return crypto.getRandomValues(new Uint32Array(1))[0] % size
}

export function newRoomCode(randomIndex: (size: number) => number = cryptoRandomIndex): string {
  return Array.from({ length: CODE_LENGTH }, () => CODE_LETTERS[randomIndex(CODE_LETTERS.length)]).join('')
}

export function normalizeRoomCode(input: string): string {
  return input.trim().toUpperCase()
}

export function isRoomCode(code: string): boolean {
  return /^[A-Z]{4}$/.test(code)
}

export function roomPath(game: string, code: string): string {
  return `/${game}/room/${code}`
}
