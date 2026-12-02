import { test } from '@playwright/test'

// Spouští se zvlášť: `npm run screenshot` – obrázek do README.
test('screenshot do README', async ({ page }) => {
  await page.goto(process.env.SCREENSHOT_URL ?? './')
  await page.locator('#preset').selectOption('Arpeggio')
  await page.locator('#play').click()
  await page.waitForTimeout(1500)
  await page.screenshot({ path: 'docs/screenshot.png', fullPage: false })
  await page.locator('#play').click()
})
