import { expect, test, type Page } from '@playwright/test'

/** Sbírá chyby z konzole a nezachycené výjimky – na konci testu musí být seznam prázdný. */
function collectErrors(page: Page): string[] {
  const errors: string[] = []
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text())
  })
  page.on('pageerror', (err) => errors.push(err.message))
  return errors
}

const step = (page: Page, track: string, n: number) => page.getByRole('button', { name: `${track}, krok ${n}`, exact: true })

test('stránka se načte s výchozím patternem a hash odkazem', async ({ page }) => {
  const errors = collectErrors(page)
  await page.goto('./')
  await expect(page).toHaveTitle(/web-synth/)
  await expect(page.getByRole('heading', { name: 'web-synth' })).toBeVisible()
  await expect(page.locator('.drum-grid .step')).toHaveCount(6 * 16)
  await expect(page.locator('.roll-grid .cell')).toHaveCount(24 * 16)
  // výchozí předvolba House: kopák na první době s akcentem
  await expect(step(page, 'Kopák', 1)).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('#bpm')).toHaveValue('124')
  await expect(page).toHaveURL(/#p=[\w-]+$/)
  expect(errors).toEqual([])
})

test('kliknutí na krok změní URL a odkaz pattern obnoví', async ({ page }) => {
  await page.goto('./')
  const before = page.url()
  const cell = step(page, 'Tom', 3)
  await expect(cell).toHaveAttribute('aria-pressed', 'false')

  await cell.click()
  await expect(cell).toHaveAttribute('aria-pressed', 'true')
  await expect.poll(() => page.url()).not.toBe(before)
  const shared = page.url()

  // stejný odkaz v nové stránce = stejný pattern
  const other = await page.context().newPage()
  await other.goto(shared)
  await expect(step(other, 'Tom', 3)).toHaveAttribute('aria-pressed', 'true')
  await expect(step(other, 'Tom', 4)).toHaveAttribute('aria-pressed', 'false')

  // druhé kliknutí krok vypne a URL se vrátí na původní
  await cell.click()
  await expect(cell).toHaveAttribute('aria-pressed', 'false')
  await expect.poll(() => page.url()).toBe(before)
})

test('Shift+klik nastaví akcent', async ({ page }) => {
  await page.goto('./')
  const cell = step(page, 'Virbl', 2)
  await cell.click({ modifiers: ['Shift'] })
  await expect(cell).toHaveClass(/accent/)
  await cell.click()
  await expect(cell).not.toHaveClass(/on/)
})

test('klavírní roll a tempo se ukládají do odkazu', async ({ page }) => {
  await page.goto('./')
  await page.getByRole('button', { name: 'Vymazat' }).click()
  await page.locator('.roll-grid .cell[data-pitch="7"][data-step="5"]').click()
  await page.locator('#bpm').fill('97')
  await page.locator('#bpm').press('Enter')
  await page.reload()
  await expect(page.locator('.roll-grid .cell.on')).toHaveCount(1)
  await expect(page.locator('.roll-grid .cell[data-pitch="7"][data-step="5"]')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('.drum-grid .step.on')).toHaveCount(0)
  await expect(page.locator('#bpm')).toHaveValue('97')
})

test('play spustí přehrávání bez chyb v konzoli', async ({ page }) => {
  const errors = collectErrors(page)
  await page.goto('./')
  const play = page.locator('#play')
  await play.click()
  await expect(play).toHaveAttribute('aria-pressed', 'true')
  await expect(play).toHaveAccessibleName('Zastavit')
  // ukazatel kroku se pohybuje podle zvukových hodin
  await expect(page.locator('.drum-grid .step.playing').first()).toBeVisible()
  const first = await page.locator('.drum-grid .step.playing').first().getAttribute('data-step')
  await expect
    .poll(async () => page.locator('.drum-grid .step.playing').first().getAttribute('data-step'))
    .not.toBe(first)

  // změna zvuku a efektů za běhu
  await page.locator('#synth-cutoff').fill('100')
  await page.locator('#fx-reverbDecay').fill('20')
  await page.locator('#preset').selectOption('Techno')
  await expect(page.locator('#bpm')).toHaveValue('132')

  await play.click()
  await expect(play).toHaveAttribute('aria-pressed', 'false')
  await expect(page.locator('.step.playing')).toHaveCount(0)
  expect(errors).toEqual([])
})

test('hraní z klávesnice rozsvítí klávesu', async ({ page }) => {
  const errors = collectErrors(page)
  await page.goto('./')
  await page.locator('body').click({ position: { x: 5, y: 5 } })
  await page.keyboard.down('a')
  await expect(page.locator('.key.active')).toHaveCount(1)
  await expect(page.locator('.key.active')).toHaveAttribute('aria-label', 'C4')
  await page.keyboard.up('a')
  await expect(page.locator('.key.active')).toHaveCount(0)
  // X = o oktávu výš
  await page.keyboard.press('x')
  await expect(page.locator('#octave-label')).toHaveText('od C5')
  expect(errors).toEqual([])
})

test('poškozený odkaz načte výchozí pattern', async ({ page }) => {
  const errors = collectErrors(page)
  await page.goto('./#p=tohle-neni-pattern')
  await expect(page.locator('#bpm')).toHaveValue('124')
  await expect(page).toHaveURL(/#p=[\w-]+$/)
  expect(errors).toEqual([])
})
