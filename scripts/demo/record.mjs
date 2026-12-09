// Records the demo video in sync with pre-generated narration.
// Usage: node scripts/demo/record.mjs <appUrl> <audioDir> <outDir>
import { chromium } from 'playwright'
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'

const [appUrl = 'http://localhost:4173/', audioDir, outDir] = process.argv.slice(2)
const durations = JSON.parse(readFileSync(`${audioDir}/durations.json`, 'utf8'))
mkdirSync(outDir, { recursive: true })

const W = 1280
const H = 720
// A persistent Edge profile keeps the on-device model cached between runs; Edge exposes WebGPU headless.
const profile = process.env.DEMO_PROFILE
const context = await chromium.launchPersistentContext(profile, {
  channel: process.env.PW_CHANNEL ?? 'msedge',
  headless: true,
  args: ['--enable-unsafe-webgpu'],
  viewport: { width: W, height: H },
  deviceScaleFactor: 1,
  locale: 'en-US',
  recordVideo: { dir: outDir, size: { width: W, height: H } },
})
const browser = { close: async () => {} }

// A visible cursor, since recordings do not show the real one.
await context.addInitScript(() => {
  const install = () => {
    if (document.getElementById('__cursor')) return
    const c = document.createElement('div')
    c.id = '__cursor'
    c.style.cssText =
      'position:fixed;z-index:99999;left:0;top:0;width:22px;height:22px;margin:-11px 0 0 -11px;border-radius:50%;background:rgba(47,75,191,.28);border:2px solid rgba(47,75,191,.9);pointer-events:none;transition:transform .12s ease;'
    document.body.appendChild(c)
    window.addEventListener('mousemove', (e) => {
      c.style.left = e.clientX + 'px'
      c.style.top = e.clientY + 'px'
    })
    window.addEventListener('mousedown', () => (c.style.transform = 'scale(.7)'))
    window.addEventListener('mouseup', () => (c.style.transform = 'scale(1)'))
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', install)
  else install()
})

for (const p of context.pages()) await p.close()
const page = await context.newPage()
const t0 = Date.now()
const marks = []
const sleep = (ms) => page.waitForTimeout(ms)
let mouse = { x: W / 2, y: H / 2 }

async function scene(id, body) {
  const start = Date.now() - t0
  marks.push({ id, start })
  await body()
  const end = start + durations[id] * 1000 + 700
  const wait = end - (Date.now() - t0)
  if (wait > 0) await sleep(wait)
}

async function moveTo(locator) {
  await locator.scrollIntoViewIfNeeded()
  const box = await locator.boundingBox()
  if (!box) return
  const x = box.x + box.width / 2
  const y = box.y + box.height / 2
  await page.mouse.move(x, y, { steps: 18 })
  mouse = { x, y }
}

async function click(locator) {
  await moveTo(locator)
  await sleep(250)
  await locator.click()
}

async function smoothScrollTo(locator, offset = 90) {
  await locator.evaluate((el, off) => {
    const y = el.getBoundingClientRect().top + window.scrollY - off
    window.scrollTo({ top: y, behavior: 'smooth' })
  }, offset)
  await sleep(900)
}

const FONT =
  '<link href="https://fonts.googleapis.com/css2?family=Atkinson+Hyperlegible:wght@400;700&family=Fraunces:opsz,wght@9..144,700&display=swap" rel="stylesheet">'
const slide = (inner) => `<!doctype html><html><head>${FONT}<style>
  body{margin:0;height:100vh;display:grid;place-items:center;background:#fbf8f3;color:#1d2330;font-family:'Atkinson Hyperlegible',sans-serif}
  .wrap{width:980px}
  h1{font-family:Fraunces,serif;font-size:76px;line-height:1.02;margin:0 0 18px;letter-spacing:-.02em}
  h2{font-family:Fraunces,serif;font-size:44px;margin:0 0 22px}
  p{font-size:28px;line-height:1.45;margin:0;color:#4a5263}
  .brand{display:flex;align-items:center;gap:14px;font-family:Fraunces,serif;font-weight:700;font-size:34px;margin-bottom:34px}
  .accent{color:#2f4bbf}.warm{color:#c2410c}
  table{border-collapse:collapse;font-size:26px;width:100%;margin-top:6px}
  th,td{text-align:left;padding:14px 12px;border-bottom:2px solid #e6e0d4}
  th{font-size:18px;text-transform:uppercase;letter-spacing:.05em;color:#4a5263}
  td.n{font-weight:700;color:#17663f}
  .small{font-size:20px;color:#6b7280;margin-top:22px}
  .url{font-size:34px;font-weight:700;color:#2f4bbf;margin-top:26px}
  </style></head><body><div class="wrap">${inner}</div></body></html>`
const MARK =
  '<svg viewBox="0 0 64 64" width="46" height="46"><path d="M8 48 L22 34 L32 41 L52 14" fill="none" stroke="#2f4bbf" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="32" cy="41" r="7" fill="#c2410c"/></svg>'

// Solve the practice templates for "minus before brackets" step by step.
function stepsFor(problem) {
  let m = problem.match(/^(\d+) - \((\d*)x - (\d+)\) = (-?\d+)$/)
  if (m) {
    const [a, b0, c, d] = [Number(m[1]), m[2] === '' ? 1 : Number(m[2]), Number(m[3]), Number(m[4])]
    const bx = b0 === 1 ? 'x' : `${b0}x`
    const x = (d - a - c) / -b0
    return [`${a} - ${bx} + ${c} = ${d}`, `${a + c} - ${bx} = ${d}`, `-${bx} = ${d - a - c}`, `x = ${x}`]
  }
  m = problem.match(/^(\d+) - (\d+)\(x - (\d+)\) = (-?\d+)$/)
  if (m) {
    const [a, k, c, d] = m.slice(1).map(Number)
    const x = (d - a - k * c) / -k
    return [`${a} - ${k}x + ${k * c} = ${d}`, `${a + k * c} - ${k}x = ${d}`, `-${k}x = ${d - a - k * c}`, `x = ${x}`]
  }
  return null
}

async function typeSteps(steps, delay = 55) {
  const first = page.getByRole('textbox', { name: 'Step 1' })
  await moveTo(first)
  await first.click()
  for (let i = 0; i < steps.length; i++) {
    await page.keyboard.type(steps[i], { delay })
    await sleep(delay > 40 ? 250 : 120)
    if (i < steps.length - 1) await page.keyboard.press('Enter')
  }
}

// ---------------------------------------------------------------- scenes
await scene('s1-title', async () => {
  await page.setContent(
    slide(
      `<div class="brand">${MARK}Misstep</div><h1>Find the step where<br>it went <span class="warm">wrong</span>.</h1><p>Step-level feedback for algebra: locate the first wrong step, name the misconception, practise it.</p>`,
    ),
  )
  await sleep(400)
})

await scene('s2-type', async () => {
  const empty = Buffer.from(JSON.stringify({ p: '', s: [''] })).toString('base64').replace(/=+$/, '')
  await page.goto(`${appUrl}?preloadTutor#w=${empty}`)
  await page.evaluate(() => localStorage.clear())
  await sleep(500)
  const prob = page.getByLabel('Equation to solve')
  await moveTo(prob)
  await prob.click()
  await page.keyboard.type('7 - (2x - 5) = 4', { delay: 60 })
  await sleep(300)
  await typeSteps(['7 - 2x - 5 = 4', '2 - 2x = 4', '-2x = 2', 'x = -1'])
})

await scene('s3-check', async () => {
  await click(page.getByRole('button', { name: 'Check my steps' }))
  await sleep(1200)
  await smoothScrollTo(page.locator('.feedback h2'), 20)
  await moveTo(page.locator('#diag-title'))
})

await scene('s4-explain', async () => {
  await smoothScrollTo(page.locator('.diagnosis .counter'), 140)
  await moveTo(page.locator('.diagnosis .counter'))
  await sleep(4200)
  await smoothScrollTo(page.locator('.diagnosis .hint'), 260)
  await moveTo(page.locator('.diagnosis .hint p'))
})

await scene('s5-tracer', async () => {
  const summary = page.locator('summary', { hasText: 'Truth tracer' })
  await smoothScrollTo(summary, 120)
  await click(summary)
  await sleep(500)
  await smoothScrollTo(page.locator('.trace'), 60)
  await moveTo(page.locator('.trace tr.break'))
})

await scene('s5b-tutor', async () => {
  const tutor = page.locator('.tutor')
  await smoothScrollTo(tutor, 70)
  const chip = page.getByRole('button', { name: 'Why is my step wrong?' })
  await chip.waitFor({ timeout: 120_000 })
  await click(chip)
  await page.waitForFunction(() => !document.querySelector('.tutor__form input')?.hasAttribute('disabled'), null, { timeout: 120_000 })
  await sleep(4500)
  const box = page.getByPlaceholder('Ask a question…')
  await moveTo(box)
  await box.click()
  await page.keyboard.type('Just tell me the answer', { delay: 45 })
  await click(page.getByRole('button', { name: 'Ask', exact: true }))
  await sleep(700)
  await smoothScrollTo(page.locator('.chat__msg--assistant').last(), 260)
})

await scene('s6-practice', async () => {
  const btn = page.getByRole('button', { name: 'Practise this idea' })
  await smoothScrollTo(btn, 260)
  await click(btn)
  await sleep(700)
  // Pick a practice problem whose template we can solve on screen.
  const items = page.locator('.practice li')
  const n = await items.count()
  let chosen = null
  const problems = await page.evaluate(() => {
    // The practice list is rendered from the app state; read the generated problems from the buttons' rows.
    return [...document.querySelectorAll('.practice li')].map((li) => li.getAttribute('data-problem') ?? '')
  })
  for (let i = 0; i < n; i++) {
    if (problems[i] && stepsFor(problems[i])) {
      chosen = i
      break
    }
  }
  if (chosen === null) chosen = 0
  await click(items.nth(chosen).getByRole('button'))
  await sleep(250)
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'smooth' }))
  await sleep(450)
  const problem = await page.getByLabel('Equation to solve').inputValue()
  const steps = stepsFor(problem) ?? []
  await typeSteps(steps, 28)
  await click(page.getByRole('button', { name: 'Check my steps' }))
  await sleep(600)
  await moveTo(page.locator('.banner'))
})

await scene('s7-middle', async () => {
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'smooth' }))
  await sleep(500)
  await moveTo(page.locator('.examples select'))
  await page.selectOption('.examples select', 'transpose')
  await sleep(600)
  await click(page.getByRole('button', { name: 'Check my steps' }))
  await sleep(900)
  await smoothScrollTo(page.locator('.notebook'), 20)
  await moveTo(page.locator('.step.is-error input'))
  await sleep(3500)
  await moveTo(page.locator('#diag-title'))
})

await scene('s8-access', async () => {
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'smooth' }))
  await sleep(600)
  await click(page.getByRole('button', { name: 'Español' }))
  await sleep(1500)
  await click(page.getByRole('button', { name: 'Revisar mis pasos' }))
  await sleep(1500)
  await smoothScrollTo(page.locator('.feedback h2'), 20)
  await sleep(1500)
  await click(page.getByRole('button', { name: 'Texto grande' }))
  await sleep(2000)
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'smooth' }))
})

await scene('s9-eval', async () => {
  await page.setContent(
    slide(`<h2>Evaluation <span class="accent">(open and reproducible)</span></h2>
    <table>
      <tr><th>Test set</th><th>n</th><th>Right step</th><th>Right misconception</th></tr>
      <tr><td>Hand-written mistakes</td><td>43</td><td class="n">100%</td><td class="n">97.7%</td></tr>
      <tr><td>Generated mistakes</td><td>250</td><td class="n">100%</td><td class="n">100%</td></tr>
      <tr><td>Correct solutions (false alarms)</td><td>60</td><td class="n" colspan="2">0 false alarms</td></tr>
    </table>
    <p class="small">Recompute it yourself: <b>npm run eval</b> · docs/EVALUATION.md</p>`),
  )
})

await scene('s10-close', async () => {
  await page.setContent(
    slide(
      `<div class="brand">${MARK}Misstep</div><h1>Find the step where<br>it went <span class="warm">wrong</span>.</h1><p>Free · private · runs in your browser · open source</p><p class="url">itzghostx10.github.io/misstep</p>`,
    ),
  )
})

const video = page.video()
await context.close()
const path = await video.path()
writeFileSync(`${outDir}/marks.json`, JSON.stringify({ video: path, marks }, null, 1))
await browser.close()
console.log(JSON.stringify({ video: path, marks }))
