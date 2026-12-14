import { devices, expect } from '@playwright/test'
import type { Browser, Page } from '@playwright/test'

export const BASE_URL = 'http://localhost:4173'

export async function newPhone(browser: Browser): Promise<Page> {
  const context = await browser.newContext({ ...devices['Pixel 7'], baseURL: BASE_URL })
  return context.newPage()
}

export async function createRoom(page: Page, name: string): Promise<string> {
  await page.goto('/werewolf')
  await page.getByTestId('play-own-phones').tap()
  await page.getByTestId('create-room-name').fill(name)
  await page.getByTestId('create-room-submit').tap()
  await expect(page.getByTestId('lobby')).toBeVisible()
  return (await page.getByTestId('room-code').textContent())!.trim()
}

export async function joinWithName(page: Page, name: string) {
  await page.getByTestId('join-room-name').fill(name)
  await page.getByTestId('join-room-submit').tap()
  await expect(page.getByTestId('lobby')).toBeVisible()
}

export async function seatNames(page: Page): Promise<string[]> {
  return page.getByTestId('lobby-players').locator('li').evaluateAll((rows) => rows.map((row) => row.getAttribute('data-name') ?? ''))
}

export async function joinRoom(browser: Browser, code: string, name: string): Promise<Page> {
  const phone = await newPhone(browser)
  await phone.goto(`/werewolf/room/${code}`)
  await joinWithName(phone, name)
  return phone
}
