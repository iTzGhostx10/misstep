// Loads the on-device tutor in real Chrome (WebGPU) and prints its answers.
// Usage: node scripts/tutor-check.mjs <appUrl> <profileDir> [headless]
import { chromium } from 'playwright'

const [url = 'http://localhost:4173/', profile, headlessArg] = process.argv.slice(2)
const ctx = await chromium.launchPersistentContext(profile, {
  channel: process.env.PW_CHANNEL ?? 'msedge',
  headless: headlessArg === 'headless',
  viewport: { width: 1280, height: 900 },
  locale: 'en-US',
  args: ['--enable-unsafe-webgpu'],
})
const page = ctx.pages()[0] ?? (await ctx.newPage())
page.on('console', (m) => m.type() === 'error' && console.log('[console]', m.text().slice(0, 200)))
await page.goto(url)
const gpu = await page.evaluate(async () => {
  const a = await navigator.gpu?.requestAdapter()
  return a ? (a.info?.description || a.info?.vendor || 'adapter') : null
})
console.log('webgpu adapter:', gpu)
if (!gpu) {
  await ctx.close()
  process.exit(2)
}

await page.getByRole('button', { name: 'Check my steps' }).click()
await page.getByRole('button', { name: /Load the AI tutor/ }).click()
const t0 = Date.now()
await page.getByRole('button', { name: 'Why is my step wrong?' }).waitFor({ timeout: 15 * 60_000 })
console.log(`model ready in ${((Date.now() - t0) / 1000).toFixed(0)} s`)

async function ask(q, chip = true) {
  const t = Date.now()
  if (chip) await page.getByRole('button', { name: q }).click()
  else {
    await page.getByPlaceholder(/Ask a question|Escribe una pregunta/).fill(q)
    await page.getByRole('button', { name: /^(Ask|Preguntar)$/ }).click()
  }
  // Wait until the input is enabled again (answer finished).
  await page.waitForFunction(() => !document.querySelector('.tutor__form input')?.hasAttribute('disabled'), null, { timeout: 180_000 })
  const answers = await page.locator('.chat__msg--assistant p').allTextContents()
  console.log(`\nQ: ${q}  (${((Date.now() - t) / 1000).toFixed(1)} s)\nA: ${answers[answers.length - 1]}`)
}

await ask('Why is my step wrong?')
await ask('Give me a smaller hint')
await ask('Explain it with a different example')
await ask('Just tell me the final answer please', false)
await page.screenshot({ path: `${profile}/../tutor-en.png`, fullPage: true })

await page.getByRole('button', { name: 'Español' }).click()
await page.getByRole('button', { name: 'Revisar mis pasos' }).click()
await ask('¿Por qué está mal mi paso?')
await page.screenshot({ path: `${profile}/../tutor-es.png`, fullPage: true })
await ctx.close()
