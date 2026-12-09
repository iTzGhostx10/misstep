// Takes review screenshots of the built app served by `vite preview`.
// Usage: node scripts/shots.mjs http://localhost:4173 out-dir
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'

const base = process.argv[2] ?? 'http://localhost:4173'
const out = process.argv[3] ?? 'shots'
mkdirSync(out, { recursive: true })

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1360, height: 900 }, deviceScaleFactor: 1, locale: 'en-US' })
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))

await page.goto(base)
await page.waitForTimeout(800)
await page.screenshot({ path: `${out}/1-initial.png`, fullPage: true })

await page.getByRole('button', { name: 'Check my steps' }).click()
await page.waitForTimeout(600)
await page.screenshot({ path: `${out}/2-checked.png`, fullPage: true })

await page.getByRole('button', { name: 'Practise this idea' }).click()
await page.waitForTimeout(400)
await page.screenshot({ path: `${out}/3-practice.png`, fullPage: true })

await page.selectOption('select', 'transpose')
await page.getByRole('button', { name: 'Check my steps' }).click()
await page.waitForTimeout(500)
await page.screenshot({ path: `${out}/4-transpose.png`, fullPage: true })

await page.selectOption('select', 'correct')
await page.getByRole('button', { name: 'Check my steps' }).click()
await page.waitForTimeout(500)
await page.screenshot({ path: `${out}/5-correct.png`, fullPage: true })

const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'es-ES' })
await mobile.goto(base)
await mobile.waitForTimeout(800)
await mobile.getByRole('button', { name: 'Revisar mis pasos' }).click()
await mobile.waitForTimeout(500)
await mobile.screenshot({ path: `${out}/6-mobile-es.png`, fullPage: true })

console.log(errors.length ? `ERRORS:\n${errors.join('\n')}` : 'no page errors')
await browser.close()
