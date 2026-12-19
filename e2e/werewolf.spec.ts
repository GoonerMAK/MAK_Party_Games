import { expect, test, type Page } from '@playwright/test'

const NAMES = ['Ann', 'Ben', 'Cal', 'Dee', 'Eve', 'Fay']
const CLASSIC = ['werewolf', 'seer', 'villager', 'villager', 'villager', 'villager']

type DeckChange = { add?: string[]; remove?: string[] }

async function openFresh(page: Page) {
  await page.clock.install()
  await page.goto('/werewolf')
  await page.evaluate('localStorage.clear()')
  await page.reload()
  await expect(page.getByTestId('setup-screen')).toBeVisible()
}

async function setPlayers(page: Page, names: string[]) {
  const inputs = page.locator('[data-testid^="player-name-input-"]')
  while ((await inputs.count()) < names.length) await page.getByTestId('add-player').click()
  while ((await inputs.count()) > names.length) {
    await page.getByTestId(`remove-player-${(await inputs.count()) - 1}`).click()
  }
  for (const [seat, name] of names.entries()) await page.getByTestId(`player-name-input-${seat}`).fill(name)
}

async function setUpCardsGame(page: Page, quickPick: string, change: DeckChange = {}, minTurn?: number) {
  await setPlayers(page, NAMES)
  await page.getByTestId(`quick-pick-${quickPick}`).click()
  for (const role of change.remove ?? []) await page.getByTestId(`role-remove-${role}`).click()
  for (const role of change.add ?? []) await page.getByTestId(`role-add-${role}`).click()
  if (minTurn !== undefined) await page.getByTestId('setting-min-turn').fill(String(minTurn))
  await page.getByTestId('deal-mode-cards').click()
  await expect(page.getByTestId('setup-errors')).toHaveCount(0)
  await page.getByTestId('start-game').click()
}

async function openGate(page: Page, seat: number) {
  await expect(page.getByTestId('pass-gate-name')).toHaveText(NAMES[seat])
  await page.getByTestId('pass-gate-ready').click()
}

async function drawCard(page: Page, role: string, lovers: number[] = [], waitMs = 5000) {
  await page.getByTestId(`deal-card-option-${role}`).click()
  if (role === 'cupid') for (const lover of lovers) await page.getByTestId(`lover-${lover}`).click()
  await expect(page.getByTestId('deal-seen')).toBeDisabled()
  await page.clock.runFor(waitMs)
  await page.getByTestId('deal-seen').click()
}

async function drawCards(page: Page, roles: string[], lovers: number[] = [], waitMs = 5000) {
  for (const [seat, role] of roles.entries()) {
    await openGate(page, seat)
    await drawCard(page, role, lovers, waitMs)
  }
}

async function nightTurn(page: Page, seat: number, targets: number[]) {
  await openGate(page, seat)
  await expect(page.getByTestId('night-turn')).toBeVisible()
  for (const target of targets) await page.getByTestId(`target-${target}`).click()
  await page.getByTestId('confirm-action').click()
  await page.clock.runFor(5000)
  await page.getByTestId('end-turn').click()
}

async function playNight(page: Page, targets: number[][]) {
  for (const [seat, picks] of targets.entries()) await nightTurn(page, seat, picks)
}

test.describe('werewolf', () => {
  test('full pass-the-phone loop to a village win', async ({ page }) => {
    await openFresh(page)
    await setUpCardsGame(page, 'classic')
    await drawCards(page, CLASSIC)
    await playNight(page, [[4], [0], [3], [2], [2], [2]])

    await expect(page.getByTestId('morning-news')).toBeVisible()
    await expect(page.getByTestId('news-death-4')).toBeVisible()
    await page.getByTestId('news-continue').click()

    await expect(page.getByTestId('day-screen')).toBeVisible()
    await expect(page.getByTestId('day-timer')).toHaveText('3:00')
    await page.clock.runFor(60_000)
    await expect(page.getByTestId('day-timer')).toHaveText('2:00')
    await expect(page.getByTestId('eliminations-left')).toHaveText('1')
    await expect(page.getByTestId('vote-target-4')).toHaveCount(0)
    await page.getByTestId('vote-target-0').click()
    await page.getByTestId('vote-confirm').click()

    await expect(page.getByTestId('game-over')).toBeVisible()
    await expect(page.getByTestId('game-winner')).toHaveText('The village wins')
    await expect(page.getByTestId('final-role-0')).toContainText('Ann')
    await expect(page.getByTestId('night-log')).toBeVisible()
  })

  test('a tie is broken at random and said on screen until the next step', async ({ page }) => {
    await openFresh(page)
    await setUpCardsGame(page, 'classic')
    await drawCards(page, CLASSIC)
    await playNight(page, [[4], [0], [3], [2], [2], [2]])
    await page.getByTestId('news-continue').click()

    await page.getByTestId('vote-tie').click()
    await page.getByTestId('vote-target-2').click()
    await expect(page.getByTestId('vote-tie-confirm')).toBeDisabled()
    await page.getByTestId('vote-target-3').click()
    await page.getByTestId('vote-tie-confirm').click()

    await expect(page.getByTestId('tie-notice')).toHaveText(/^Tie between Cal and Dee\. The game picked (Cal|Dee)\.$/)
    await openGate(page, 0)
    await expect(page.getByTestId('tie-notice')).toHaveCount(0)
  })

  test('screens slide in, taps vibrate, and nothing animates when the phone asks for reduced motion', async ({ page }) => {
    await page.addInitScript(() => {
      const buzzes: unknown[] = []
      Object.assign(globalThis, { buzzes })
      Object.defineProperty(navigator, 'vibrate', { configurable: true, value: (pattern: unknown) => buzzes.push(pattern) })
    })
    await openFresh(page)
    const setup = page.getByTestId('setup-screen')
    expect(await setup.evaluate((el) => el.ownerDocument.defaultView?.getComputedStyle(el).animationDuration)).toBe('0.24s')

    await setUpCardsGame(page, 'classic')
    await drawCards(page, CLASSIC)
    await nightTurn(page, 0, [4])
    expect(await page.evaluate(() => (globalThis as unknown as { buzzes: unknown[] }).buzzes)).toContain(20)

    await page.emulateMedia({ reducedMotion: 'reduce' })
    await openGate(page, 1)
    expect(await page.getByTestId('night-turn').evaluate((el) => el.ownerDocument.defaultView?.getComputedStyle(el).animationDuration)).toBe('0s')
  })

  test('wolves win when they match the village', async ({ page }) => {
    await openFresh(page)
    await setUpCardsGame(page, 'twoWolves')
    await drawCards(page, ['werewolf', 'werewolf', 'seer', 'bodyguard', 'villager', 'villager'])
    await playNight(page, [[4], [4], [0], [2], [0], [0]])

    await expect(page.getByTestId('news-death-4')).toBeVisible()
    await page.getByTestId('news-continue').click()
    await page.getByTestId('vote-target-5').click()
    await page.getByTestId('vote-confirm').click()

    await expect(page.getByTestId('game-winner')).toHaveText('The wolves win')
  })

  test('minimum turn time blocks end turn', async ({ page }) => {
    await openFresh(page)
    await setUpCardsGame(page, 'classic', {}, 10)
    await drawCards(page, CLASSIC, [], 10_000)

    await openGate(page, 0)
    const endTurn = page.getByTestId('end-turn')
    await expect(endTurn).toBeDisabled()
    await page.getByTestId('target-4').click()
    await page.getByTestId('confirm-action').click()
    await expect(endTurn).toBeDisabled()
    await page.clock.runFor(9000)
    await expect(endTurn).toBeDisabled()
    await page.clock.runFor(1000)
    await expect(endTurn).toBeEnabled()
    await endTurn.click()
    await expect(page.getByTestId('pass-gate-name')).toHaveText('Ben')
  })

  test('hunter dies with a lover and shoots the wolf', async ({ page }) => {
    await openFresh(page)
    await setUpCardsGame(page, 'classic', { remove: ['villager', 'villager'], add: ['hunter', 'cupid'] })
    await drawCards(page, ['werewolf', 'seer', 'hunter', 'cupid', 'villager', 'villager'], [2, 4])
    await nightTurn(page, 0, [4])
    await nightTurn(page, 1, [0])
    await openGate(page, 2)
    await expect(page.getByTestId('turn-info')).toContainText('You are in love with Eve')
    await page.getByTestId('target-0').click()
    await page.getByTestId('confirm-action').click()
    await page.clock.runFor(5000)
    await page.getByTestId('end-turn').click()
    for (const seat of [3, 4, 5]) await nightTurn(page, seat, [0])

    await expect(page.getByTestId('news-death-4')).toBeVisible()
    await expect(page.getByTestId('news-death-2')).toContainText('Hunter')
    await page.getByTestId('news-continue').click()

    await expect(page.getByTestId('hunter-screen')).toBeVisible()
    await page.getByTestId('hunter-target-0').click()
    await page.getByTestId('hunter-confirm').click()

    await expect(page.getByTestId('game-winner')).toHaveText('The village wins')
  })

  test('refresh mid-night resumes the same turn', async ({ page }) => {
    await openFresh(page)
    await setUpCardsGame(page, 'classic')
    await drawCards(page, CLASSIC)
    await nightTurn(page, 0, [4])
    await nightTurn(page, 1, [0])
    await expect(page.getByTestId('pass-gate-name')).toHaveText('Cal')

    await page.reload()

    await expect(page.getByTestId('pass-gate-name')).toHaveText('Cal')
    await page.getByTestId('pass-gate-ready').click()
    await expect(page.getByTestId('night-turn')).toBeVisible()
    await expect(page.getByTestId('turn-role')).toHaveText('Villager')
  })

  test('cards mode mismatch, then redeal', async ({ page }) => {
    await openFresh(page)
    await setUpCardsGame(page, 'classic')
    await drawCards(page, ['werewolf', 'seer', 'villager', 'villager', 'villager'])
    await openGate(page, 5)
    await drawCard(page, 'werewolf')

    await expect(page.getByTestId('deal-mismatch')).toBeVisible()
    await page.getByTestId('deal-redeal').click()

    await expect(page.getByTestId('pass-gate-name')).toHaveText('Ann')
    await drawCards(page, CLASSIC)
    await expect(page.getByTestId('pass-gate-name')).toHaveText('Ann')
    await page.getByTestId('pass-gate-ready').click()
    await expect(page.getByTestId('night-turn')).toBeVisible()
  })
})
