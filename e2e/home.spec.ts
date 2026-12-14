import { expect, test } from '@playwright/test'

test('home lists Werewolf and opens it on tap', async ({ page }) => {
  await page.goto('/')
  const card = page.getByTestId('game-card-werewolf')
  await expect(card).toBeVisible()
  await card.tap()
  await expect(page).toHaveURL(/\/werewolf$/)
  await expect(page.getByTestId('werewolf-page')).toBeVisible()
})

test('home has no horizontal scroll', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByTestId('home-page')).toBeVisible()
  const [scrollWidth, innerWidth] = await page.evaluate<[number, number]>(
    '[document.documentElement.scrollWidth, window.innerWidth]',
  )
  expect(scrollWidth).toBeLessThanOrEqual(innerWidth)
})
