import { expect, test } from '@playwright/test'
import type { Browser, Page } from '@playwright/test'
import { createRoom, joinWithName, newPhone } from './phones.ts'

const GUESTS = ['Ben', 'Cal', 'Dee', 'Eve', 'Fay']
const ROLE_NAMES: Record<string, string> = { villager: 'Villager', seer: 'Seer', werewolf: 'Werewolf' }

function recordFrames(page: Page): string[] {
  const frames: string[] = []
  page.on('websocket', (socket) => socket.on('framereceived', (frame) => frames.push(String(frame.payload))))
  return frames
}

function rolesIn(frames: string[]): Set<string> {
  return new Set(frames.flatMap((frame) => [...frame.matchAll(/"role":"(\w+)"/g)].map((match) => match[1])))
}

async function fillRoom(host: Page, browser: Browser) {
  const hostFrames = recordFrames(host)
  const code = await createRoom(host, 'Ann')
  const guests: Page[] = []
  const frames: string[][] = [hostFrames]
  for (const name of GUESTS) {
    const phone = await newPhone(browser)
    frames.push(recordFrames(phone))
    await phone.goto(`/werewolf/room/${code}`)
    await joinWithName(phone, name)
    guests.push(phone)
  }
  return { code, phones: [host, ...guests], frames }
}

test('the host sets up live for everyone, and each phone gets only its own role', async ({ page: host, browser }) => {
  const { phones, frames } = await fillRoom(host, browser)
  const guest = phones[3]

  await expect(host.getByTestId('start-game')).toBeDisabled()
  await expect(guest.getByTestId('start-game')).toHaveCount(0)
  await expect(guest.getByTestId('role-add-seer')).toBeDisabled()

  await host.getByTestId('quick-pick-classic').tap()
  await expect(guest.getByTestId('role-count-villager')).toHaveText('4')
  await expect(guest.getByTestId('role-count-werewolf')).toHaveText('1')
  await host.getByTestId('setting-reveal-role').tap()
  await expect(guest.getByTestId('setting-reveal-role')).toBeChecked()

  await host.getByTestId('role-add-villager').tap()
  await expect(host.getByTestId('start-game')).toBeDisabled()
  await expect(guest.getByTestId('setup-errors')).toBeVisible()
  await host.getByTestId('role-remove-villager').tap()
  await expect(host.getByTestId('start-game')).toBeEnabled()
  await host.getByTestId('start-game').tap()

  const shown: string[] = []
  for (const [index, phone] of phones.entries()) {
    await expect(phone.getByTestId('my-role')).toHaveCount(0)
    await phone.getByTestId('deal-reveal').tap()
    shown.push((await phone.getByTestId('my-role-name').textContent())!.trim())
    await phone.getByTestId('deal-seen').tap()
    if (index < phones.length - 1) await expect(phone.getByTestId('deal-waiting')).toContainText(`${phones.length - 1 - index} more`)
  }
  expect(shown.sort()).toEqual(['Seer', 'Villager', 'Villager', 'Villager', 'Villager', 'Werewolf'])

  for (const [index, phone] of phones.entries()) {
    await expect(phone.getByTestId('night-clock')).toBeVisible()
    const received = [...rolesIn(frames[index])].map((role) => ROLE_NAMES[role])
    expect(received).toEqual([(await phone.getByTestId('turn-role').textContent())!.trim()])
  }

  await host.getByTestId('end-game').tap()
  for (const phone of phones) await expect(phone.getByTestId('lobby')).toBeVisible()
  await expect(guest.getByTestId('role-count-villager')).toHaveText('4')
})

test('real cards: a mismatch makes everyone pick again without naming anyone', async ({ page: host, browser }) => {
  const { phones } = await fillRoom(host, browser)
  await host.getByTestId('quick-pick-classic').tap()
  await host.getByTestId('deal-mode-cards').tap()
  await expect(phones[1].getByTestId('deal-mode-cards')).toBeChecked()
  await host.getByTestId('start-game').tap()

  for (const phone of phones) await phone.getByTestId('deal-card-option-villager').tap()
  for (const phone of phones) {
    await expect(phone.getByTestId('deal-mismatch')).toBeVisible()
    for (const name of ['Ann', ...GUESTS]) await expect(phone.getByTestId('room-play')).not.toHaveText(new RegExp(`\\b${name}\\b`))
  }

  const cards = ['werewolf', 'villager', 'seer', 'villager', 'villager', 'villager']
  for (const [index, phone] of phones.entries()) await phone.getByTestId(`deal-card-option-${cards[index]}`).tap()
  for (const [index, phone] of phones.entries()) {
    await expect(phone.getByTestId('turn-role')).toHaveText(ROLE_NAMES[cards[index]])
  }
})

test('start waits for a player whose phone is offline', async ({ page: host, browser }) => {
  const { phones } = await fillRoom(host, browser)
  await host.getByTestId('quick-pick-classic').tap()
  await expect(host.getByTestId('start-game')).toBeEnabled()

  await phones[5].close()
  await expect(host.getByTestId('setup-offline')).toHaveText('Waiting for Fay to reconnect.')
  await expect(host.getByTestId('start-game')).toBeDisabled()
})

test('the night runs on every phone at once and only the right phones learn anything', async ({ page: host, browser }) => {
  const { phones, frames } = await fillRoom(host, browser)
  await host.getByTestId('quick-pick-classic').tap()
  await host.getByTestId('deal-mode-cards').tap()
  await host.getByTestId('setting-min-night').fill('5')
  await expect(phones[1].getByTestId('setting-min-night')).toHaveValue('5')
  await host.getByTestId('start-game').tap()

  const cards = ['werewolf', 'villager', 'seer', 'villager', 'villager', 'villager']
  for (const [index, phone] of phones.entries()) await phone.getByTestId(`deal-card-option-${cards[index]}`).tap()
  for (const phone of phones) await expect(phone.getByTestId('night-clock')).toContainText('Night 1')
  const nightStart = frames.map((received) => received.length)

  const [wolf, , seer] = phones
  await wolf.getByTestId('target-3').tap()
  await wolf.getByTestId('confirm-action').tap()
  await expect(wolf.getByTestId('wolf-lock')).toBeVisible()
  await expect(wolf.getByTestId('night-waiting')).toBeVisible({ timeout: 10_000 })

  await seer.getByTestId('target-0').tap()
  await seer.getByTestId('confirm-action').tap()
  await expect(seer.getByTestId('turn-result')).toHaveText('Ann IS a werewolf')

  for (const phone of [phones[1], phones[3], phones[4], phones[5]]) {
    await phone.getByTestId('target-0').tap()
    await phone.getByTestId('confirm-action').tap()
    await expect(phone.getByTestId('night-waiting')).toHaveText('Waiting for the night to end.')
  }

  for (const phone of phones) await expect(phone.getByTestId('night-over')).toBeVisible({ timeout: 15_000 })
  for (const [index, received] of frames.entries()) {
    const night = received.slice(nightStart[index]).join('')
    expect(night.includes('isWolf')).toBe(index === 2)
    expect(night.includes('wolfTaps')).toBe(index === 0)
  }
})
