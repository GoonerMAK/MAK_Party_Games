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

async function fillRoom(host: Page, browser: Browser, prepare: (phone: Page) => Promise<void> = async () => {}) {
  const hostFrames = recordFrames(host)
  await prepare(host)
  const code = await createRoom(host, 'Ann')
  const guests: Page[] = []
  const frames: string[][] = [hostFrames]
  for (const name of GUESTS) {
    const phone = await newPhone(browser)
    frames.push(recordFrames(phone))
    await prepare(phone)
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

  for (const phone of [phones[1], phones[3], phones[4]]) {
    await phone.getByTestId('target-0').tap()
    await phone.getByTestId('confirm-action').tap()
    await expect(phone.getByTestId('night-waiting')).toHaveText('Waiting for the night to end.')
  }
  await phones[5].getByTestId('target-0').tap()
  await phones[5].getByTestId('confirm-action').tap()

  for (const phone of phones) await expect(phone.getByTestId('morning-news')).toBeVisible({ timeout: 15_000 })
  for (const [index, received] of frames.entries()) {
    const night = received.slice(nightStart[index]).join('')
    expect(night.includes('isWolf')).toBe(index === 2)
    expect(night.includes('wolfTaps')).toBe(index === 0)
  }
})

type SpeechWindow = { spoken: string[] }

async function recordSpeech(phone: Page) {
  await phone.addInitScript(() => {
    const spoken: string[] = []
    Object.assign(globalThis, { spoken })
    Object.defineProperty(globalThis, 'speechSynthesis', {
      configurable: true,
      value: { cancel: () => {}, speak: (utterance: { text: string }) => spoken.push(utterance.text) },
    })
  })
}

async function spokenOn(phone: Page): Promise<string[]> {
  return phone.evaluate(() => (globalThis as unknown as SpeechWindow).spoken)
}

async function dealCards(host: Page, phones: Page[], cards: string[], lovers: number[] = []) {
  await host.getByTestId('deal-mode-cards').tap()
  await host.getByTestId('setting-min-night').fill('5')
  await expect(phones[1].getByTestId('setting-min-night')).toHaveValue('5')
  await host.getByTestId('start-game').tap()
  for (const [index, phone] of phones.entries()) {
    await phone.getByTestId(`deal-card-option-${cards[index]}`).tap()
    if (cards[index] !== 'cupid') continue
    for (const lover of lovers) await phone.getByTestId(`lover-${lover}`).tap()
    await phone.getByTestId('deal-seen').tap()
  }
  for (const phone of phones) await expect(phone.getByTestId('night-clock')).toContainText('Night 1')
}

async function tap(phone: Page, target: number) {
  await phone.getByTestId(`target-${target}`).tap()
  await phone.getByTestId('confirm-action').tap()
}

function plusMinute(clock: string): string {
  const [minutes, seconds] = clock.split(':')
  return `${Number(minutes) + 1}:${seconds}`
}

test('morning, the Hunter’s shot and the day timer reach every phone, and only the host speaks', async ({ page: host, browser }) => {
  const { phones } = await fillRoom(host, browser, recordSpeech)
  await host.getByTestId('quick-pick-classic').tap()
  await host.getByTestId('role-remove-villager').tap()
  await host.getByTestId('role-add-hunter').tap()
  await host.getByTestId('setting-read-aloud').tap()
  await expect(phones[1].getByTestId('setting-read-aloud')).toBeChecked()
  await dealCards(host, phones, ['werewolf', 'hunter', 'seer', 'villager', 'villager', 'villager'])

  const [wolf, hunter, seer, dee] = phones
  await tap(wolf, 1)
  await tap(seer, 0)
  for (const phone of [hunter, dee, phones[4], phones[5]]) await tap(phone, 0)

  for (const phone of phones) {
    await expect(phone.getByTestId('news-death-1')).toHaveText('Ben died. They were the Hunter.', { timeout: 15_000 })
  }
  await expect(dee.getByTestId('news-waiting')).toBeVisible()
  await expect(dee.getByTestId('news-continue')).toHaveCount(0)
  expect(await spokenOn(host)).toEqual(['Ben died. They were the Hunter.'])
  for (const phone of phones.slice(1)) expect(await spokenOn(phone)).toEqual([])

  await host.getByTestId('news-continue').tap()
  await expect(dee.getByTestId('hunter-waiting')).toBeVisible()
  await hunter.getByTestId('hunter-target-3').tap()
  await hunter.getByTestId('hunter-confirm').tap()

  for (const phone of phones) await expect(phone.getByTestId('hunter-shots')).toHaveText('Ben the Hunter took Dee down.')
  await expect(hunter.getByTestId('dead-banner')).toBeVisible()
  await expect(dee.getByTestId('dead-banner')).toBeVisible()
  await expect(seer.getByTestId('dead-banner')).toHaveCount(0)

  await expect(seer.getByTestId('timer-pause')).toHaveCount(0)
  await host.getByTestId('timer-pause').tap()
  await expect(seer.getByTestId('day-paused')).toBeVisible()
  const paused = (await host.getByTestId('day-timer').textContent())!.trim()
  await expect(seer.getByTestId('day-timer')).toHaveText(paused)
  await host.getByTestId('timer-add').tap()
  await expect(seer.getByTestId('day-timer')).toHaveText(plusMinute(paused))
  await host.getByTestId('timer-remove').tap()
  await expect(seer.getByTestId('day-timer')).toHaveText(paused)
})

test('game over shows every phone the winner and the whole story, then the host starts again', async ({ page: host, browser }) => {
  const { phones } = await fillRoom(host, browser)
  await host.getByTestId('quick-pick-classic').tap()
  await host.getByTestId('role-remove-seer').tap()
  await host.getByTestId('role-add-werewolf').tap()
  await host.getByTestId('role-add-cupid').tap()
  await host.getByTestId('role-remove-villager').tap()
  await dealCards(host, phones, ['werewolf', 'werewolf', 'cupid', 'villager', 'villager', 'villager'], [3, 4])

  for (const wolf of phones.slice(0, 2)) await tap(wolf, 3)
  await tap(phones[2], 0)
  await tap(phones[3], 5)
  await tap(phones[4], 5)
  await tap(phones[5], 4)

  for (const phone of phones) {
    await expect(phone.getByTestId('game-winner')).toHaveText('The wolves win', { timeout: 15_000 })
    await expect(phone.getByTestId('final-role-3')).toContainText(/Dee\s*Villager/)
    await expect(phone.getByTestId('most-cover-taps')).toHaveText('Most tapped as cover: Fay (2 taps)')
  }
  await expect(phones[2].getByTestId('over-waiting')).toBeVisible()
  await expect(phones[2].getByTestId('new-game')).toHaveCount(0)

  await host.getByTestId('new-game').tap()
  for (const phone of phones) await expect(phone.getByTestId('lobby')).toBeVisible()
})

async function playToDay(host: Page, phones: Page[]) {
  await dealCards(host, phones, ['werewolf', 'villager', 'seer', 'villager', 'villager', 'villager'])
  await tap(phones[0], 5)
  await tap(phones[2], 0)
  for (const phone of [phones[1], phones[3], phones[4], phones[5]]) await tap(phone, 0)
  await expect(host.getByTestId('news-continue')).toBeVisible({ timeout: 15_000 })
  await host.getByTestId('news-continue').tap()
  for (const phone of phones) await expect(phone.getByTestId('day-timer')).toBeVisible()
}

test('a phone vote shows every vote live, and a tie is broken at random on every phone', async ({ page: host, browser }) => {
  const { phones } = await fillRoom(host, browser)
  await host.getByTestId('quick-pick-classic').tap()
  await playToDay(host, phones)

  await expect(phones[3].getByTestId('vote-waiting')).toBeVisible()
  await host.getByTestId('vote-start').tap()
  await expect(phones[5].getByTestId('vote-cannot')).toBeVisible()
  await phones[0].getByTestId('cast-1').tap()
  await expect(phones[4].getByTestId('ballot-0')).toHaveText('Ann → Ben')
  await phones[1].getByTestId('cast-0').tap()
  await phones[2].getByTestId('cast-0').tap()
  await phones[3].getByTestId('cast-1').tap()
  await expect(phones[3].getByTestId('vote-closing')).toHaveCount(0)
  await phones[4].getByTestId('cast-abstain').tap()
  await expect(phones[3].getByTestId('vote-closing')).toBeVisible()

  for (const phone of phones) {
    await expect(phone.getByTestId('verdict')).toContainText('Tie between Ann and Ben (2 votes each). The game picked', { timeout: 10_000 })
    await expect(phone.getByTestId('verdict-totals')).toHaveText('Ann: 2 · Ben: 2 · Abstain: 1')
  }
  await host.getByTestId('verdict-continue').tap()
  await expect(phones[3].getByTestId('game-winner').or(phones[3].getByTestId('night-clock'))).toBeVisible()
})

test('hands up: the host records who was voted out in one tap', async ({ page: host, browser }) => {
  const { phones } = await fillRoom(host, browser)
  await host.getByTestId('quick-pick-classic').tap()
  await host.getByTestId('voting-handsUp').tap()
  await expect(phones[1].getByTestId('voting-handsUp')).toBeChecked()
  await playToDay(host, phones)

  await expect(phones[2].getByTestId('handsup-waiting')).toBeVisible()
  await host.getByTestId('vote-target-3').tap()
  await host.getByTestId('vote-confirm').tap()
  for (const phone of phones) await expect(phone.getByTestId('verdict')).toHaveText('Dee is voted out.')
  await expect(phones[3].getByTestId('dead-banner')).toBeVisible()
  await host.getByTestId('verdict-continue').tap()
  for (const phone of phones) await expect(phone.getByTestId('night-clock')).toContainText('Night 2')
})

test('when the host’s phone goes away mid-game, another player takes over and finishes the game', async ({ page: host, browser }) => {
  test.setTimeout(120_000)
  const { phones, code } = await fillRoom(host, browser)
  await host.getByTestId('quick-pick-classic').tap()
  await dealCards(host, phones, ['villager', 'villager', 'werewolf', 'seer', 'villager', 'villager'])
  const [, ben, cal, dee] = phones
  await tap(host, 1)
  await tap(cal, 5)
  await tap(dee, 2)
  for (const phone of [ben, phones[4], phones[5]]) await tap(phone, 0)
  await host.close()

  await expect(ben.getByTestId('host-away')).toContainText('Ann’s phone is away.')
  await expect(ben.getByTestId('take-host')).toHaveCount(0)
  await expect(ben.getByTestId('day-timer')).toBeVisible({ timeout: 30_000 })
  await expect(ben.getByTestId('take-host')).toBeVisible({ timeout: 30_000 })
  await ben.getByTestId('take-host').tap()
  for (const phone of phones.slice(1)) await expect(phone.getByTestId('host-away')).toHaveCount(0)

  await ben.getByTestId('vote-start').tap()
  for (const phone of [ben, dee, phones[4]]) await phone.getByTestId('cast-2').tap()
  await ben.getByTestId('vote-close').tap()
  await expect(dee.getByTestId('verdict')).toHaveText('Cal is voted out.')
  await ben.getByTestId('verdict-continue').tap()
  for (const phone of phones.slice(1)) await expect(phone.getByTestId('game-winner')).toHaveText('The village wins')
  await ben.getByTestId('new-game').tap()
  await expect(ben.getByTestId('start-game')).toBeVisible()

  const ann = await host.context().newPage()
  await ann.goto(`/werewolf/room/${code}`)
  await expect(ann.getByTestId('lobby')).toBeVisible()
  await expect(ann.getByTestId('start-game')).toHaveCount(0)
  await expect(ben.getByTestId('start-game')).toBeVisible()
})

test('wolves and lovers chat at night, a wolf lover switches chats, and no other phone ever receives them', async ({ page: host, browser }) => {
  const { phones, frames } = await fillRoom(host, browser)
  await host.getByTestId('quick-pick-classic').tap()
  await host.getByTestId('role-remove-villager').tap()
  await host.getByTestId('role-add-werewolf').tap()
  await host.getByTestId('role-remove-villager').tap()
  await host.getByTestId('role-add-cupid').tap()
  await dealCards(host, phones, ['werewolf', 'werewolf', 'cupid', 'seer', 'villager', 'villager'], [0, 4])
  const [ann, ben, cal, dee, eve] = phones

  await expect(ann.getByTestId('chat-tab-lovers')).toBeVisible()
  await expect(dee.getByTestId('chat-messages')).toHaveCount(0)

  await ann.getByTestId('chat-input').fill('Eve is mine')
  await ann.getByTestId('chat-send').tap()
  await expect(ben.getByTestId('chat-messages')).toContainText('Ann: Eve is mine')
  await ben.getByTestId('chat-quick-kill').tap()
  await ben.getByTestId('chat-target-5').tap()
  await expect(ann.getByTestId('chat-messages')).toContainText('Ben: Kill: Fay')

  await eve.getByTestId('chat-quick-shareRole').tap()
  await ann.getByTestId('chat-tab-lovers').tap()
  await expect(ann.getByTestId('chat-messages')).toContainText("Eve: I'm the Villager.")
  await expect(eve.getByTestId('chat-messages')).not.toContainText('Eve is mine')

  await tap(ann, 5)
  await tap(ben, 5)
  await tap(cal, 0)
  await tap(dee, 0)
  for (const phone of [eve, phones[5]]) await tap(phone, 0)
  for (const phone of phones) await expect(phone.getByTestId('morning-news')).toBeVisible({ timeout: 15_000 })
  await expect(ann.getByTestId('chat-messages')).toHaveCount(0)

  for (const [index, received] of frames.entries()) {
    const all = received.join('')
    expect(all.includes('Eve is mine')).toBe(index === 0 || index === 1)
    expect(all.includes('shareRole') || all.includes('"kind":"role"')).toBe(index === 0 || index === 4)
  }
})
