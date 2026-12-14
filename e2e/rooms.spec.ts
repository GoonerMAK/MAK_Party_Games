import { devices, expect, test } from '@playwright/test'
import type { Browser, Page } from '@playwright/test'

const BASE_URL = 'http://localhost:4173'

async function newPhone(browser: Browser): Promise<Page> {
  const context = await browser.newContext({ ...devices['Pixel 7'], baseURL: BASE_URL })
  return context.newPage()
}

async function createRoom(page: Page, name: string): Promise<string> {
  await page.goto('/werewolf')
  await page.getByTestId('play-own-phones').tap()
  await page.getByTestId('create-room-name').fill(name)
  await page.getByTestId('create-room-submit').tap()
  await expect(page.getByTestId('lobby')).toBeVisible()
  return (await page.getByTestId('room-code').textContent())!.trim()
}

async function joinWithName(page: Page, name: string) {
  await page.getByTestId('join-room-name').fill(name)
  await page.getByTestId('join-room-submit').tap()
  await expect(page.getByTestId('lobby')).toBeVisible()
}

async function seatNames(page: Page): Promise<string[]> {
  return page.getByTestId('lobby-players').locator('li').evaluateAll((rows) => rows.map((row) => row.getAttribute('data-name') ?? ''))
}

async function touchDrag(page: Page, start: { x: number; y: number }, endY: number) {
  const cdp = await page.context().newCDPSession(page)
  const at = (y: number) => [{ x: start.x, y }]
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(start.y) })
  for (let step = 1; step <= 10; step++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(start.y + ((endY - start.y) * step) / 10) })
  }
  for (let hold = 0; hold < 3; hold++) {
    await page.waitForTimeout(50)
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(endY) })
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await cdp.detach()
}

function seatOf(page: Page, name: string) {
  return page.getByTestId('lobby-players').locator(`li[data-name="${name}"]`)
}

test('six phones join by link, QR code and room code, and the host arranges seats', async ({ page: host, browser }) => {
  const code = await createRoom(host, 'Host')
  expect(code).toMatch(/^[A-Z]{4}$/)
  const link = await host.getByTestId('room-link').getAttribute('href')
  expect(link).toBe(`${BASE_URL}/werewolf/room/${code}`)
  await expect(host.getByTestId('room-qr')).toHaveAttribute('data-value', link!)

  const byLink = await newPhone(browser)
  await byLink.goto(link!)
  await joinWithName(byLink, 'Ann')

  const byQr = await newPhone(browser)
  await byQr.goto((await host.getByTestId('room-qr').getAttribute('data-value'))!)
  await joinWithName(byQr, 'Ben')

  const byCode: Page[] = []
  for (const name of ['Cal', 'Dee', 'Eve']) {
    const phone = await newPhone(browser)
    await phone.goto('/werewolf')
    await phone.getByTestId('join-code-input').fill(code.toLowerCase())
    await phone.getByTestId('join-code-submit').tap()
    await joinWithName(phone, name)
    byCode.push(phone)
  }

  await expect.poll(() => seatNames(host)).toEqual(['Host', 'Ann', 'Ben', 'Cal', 'Dee', 'Eve'])
  await expect.poll(() => seatNames(byCode[2])).toEqual(['Host', 'Ann', 'Ben', 'Cal', 'Dee', 'Eve'])
  await expect(byLink.locator('[data-testid^="lobby-handle-"]')).toHaveCount(0)
  await expect(byLink.getByTestId('lobby-waiting')).toContainText('Host')

  const duplicate = await newPhone(browser)
  await duplicate.goto(link!)
  await duplicate.getByTestId('join-room-name').fill('ann')
  await duplicate.getByTestId('join-room-submit').tap()
  await expect(duplicate.getByTestId('join-room-error')).toContainText('already has that name')

  const eveHandle = seatOf(host, 'Eve').locator('[data-testid^="lobby-handle-"]')
  await eveHandle.scrollIntoViewIfNeeded()
  const handle = (await eveHandle.boundingBox())!
  const target = (await seatOf(host, 'Ann').boundingBox())!
  await touchDrag(host, { x: handle.x + handle.width / 2, y: handle.y + handle.height / 2 }, target.y + target.height / 2)

  const reordered = ['Host', 'Eve', 'Ann', 'Ben', 'Cal', 'Dee']
  await expect.poll(() => seatNames(host)).toEqual(reordered)
  await expect.poll(() => seatNames(byLink)).toEqual(reordered)

  await seatOf(host, 'Ben').locator('[data-testid^="lobby-remove-"]').tap()
  await expect.poll(() => seatNames(host)).toEqual(['Host', 'Eve', 'Ann', 'Cal', 'Dee'])
  await expect(byQr.getByTestId('room-removed')).toBeVisible()

  await joinWithName(byQr, 'Ben')
  await expect.poll(() => seatNames(host)).toEqual(['Host', 'Eve', 'Ann', 'Cal', 'Dee', 'Ben'])
})

test('a phone that reloads or closes and reopens the link gets its seat back', async ({ page: host, browser }) => {
  const code = await createRoom(host, 'Host')
  const phone = await newPhone(browser)
  await phone.goto(`/werewolf/room/${code}`)
  await joinWithName(phone, 'Ann')
  await expect.poll(() => seatNames(host)).toEqual(['Host', 'Ann'])

  await phone.reload()
  await expect(phone.getByTestId('lobby')).toBeVisible()
  await expect(seatOf(phone, 'Ann')).toContainText('you')

  await phone.close()
  await expect(seatOf(host, 'Ann').getByLabel('offline')).toBeVisible()
  const reopened = await phone.context().newPage()
  await reopened.goto(`/werewolf/room/${code}`)
  await expect(reopened.getByTestId('lobby')).toBeVisible()
  await expect(seatOf(reopened, 'Ann')).toContainText('you')
  await expect(seatOf(host, 'Ann').getByLabel('online')).toBeVisible()
  await expect.poll(() => seatNames(host)).toEqual(['Host', 'Ann'])

  await host.reload()
  await expect(host.locator('[data-testid^="lobby-handle-"]')).toHaveCount(2)
})

test('an unknown room code says there is no room', async ({ page }) => {
  await page.goto('/werewolf/room/QQQQ')
  await expect(page.getByTestId('room-error')).toContainText('no room with this code')
})
